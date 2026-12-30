// Reads one year of Onshape activity. Everything comes from three kinds of read-only calls:
// the document lists, each document's edit history, and a few thumbnails.
import { BudgetError } from './api.mjs';

const PARALLEL = 4;          // documents read at the same time
const PAGE = 20;            // the most Onshape returns per document-list page
const MAX_SHARED_PAGES = 12; // a busy team document can have endless history that isn't yours

async function listDocuments(api, filter, since) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await api.get(`/documents?filter=${filter}&limit=${PAGE}&sortColumn=modifiedAt&sortOrder=desc&offset=${offset}`);
    const items = page.items || [];
    out.push(...items);
    if (!page.next || items.length < PAGE || new Date(items.at(-1).modifiedAt) < since) return out;
  }
}

export async function collect(api, { year, log = () => {}, thumbnails = 9 }) {
  const from = new Date(year, 0, 1), to = new Date(year + 1, 0, 1);
  // With a wrong key Onshape sends back an empty answer here instead of an error.
  const me = await api.get('/users/sessioninfo').catch(e => { if (e instanceof SyntaxError) return null; throw e; });
  if (!me?.id) throw new Error('Onshape did not recognise that API key. Check both halves and try again.');

  const created = await listDocuments(api, 1, from);
  const shared = await listDocuments(api, 2, from);
  const byId = new Map();
  for (const d of [...created, ...shared]) {
    if (byId.has(d.id) || !d.defaultWorkspace?.id) continue;
    byId.set(d.id, {
      id: d.id,
      name: d.name,
      mine: d.createdBy?.id === me.id || d.owner?.id === me.id,
      createdByMe: d.createdBy?.id === me.id,
      createdAt: d.createdAt,
      modifiedAt: d.modifiedAt,
      copies: d.numberOfTimesCopied || 0,
      thumb: pickThumbnail(d.thumbnail),
      edits: [],
      cursor: `w/${d.defaultWorkspace.id}`,
      pages: 0,
      done: new Date(d.modifiedAt) < from,
    });
  }
  const docs = [...byId.values()];
  const live = docs.filter(d => !d.done);
  log(`${live.length} documents changed in ${year}. Reading their edit history.`);

  // One page (50 edits) per document per round, so a tight budget still covers every document.
  // Your own documents go first in each round; shared ones get what is left.
  live.sort((a, b) => b.mine - a.mine);
  let stop = null;
  while (!stop && live.some(d => !d.done)) {
    const before = api.calls;
    await pool(live.filter(d => !d.done), PARALLEL, async d => {
      if (stop) return;
      if (api.left <= thumbnails) { stop = 'budget'; return; }
      try {
        await readPage(api, d, from, to);
      } catch (e) {
        if (e instanceof BudgetError) stop = 'budget';
        else if (e.status === 401 || e.status === 402) stop = e;
        else d.done = d.failed = true; // no access, or the document went away
      }
    });
    if (api.calls > before) log(`  ${live.filter(d => d.done).length} of ${live.length} documents read, ${api.calls} calls used`);
  }
  if (stop instanceof Error) throw stop;

  const mineByEdits = live
    .filter(d => d.mine && d.thumb)
    .map(d => [d, d.edits.filter(e => e.userId === me.id && !isAutomatic(e)).length])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, thumbnails);
  await pool(mineByEdits, PARALLEL, async ([d]) => {
    try {
      const buf = await api.get(d.thumb, { stamp: d.modifiedAt, binary: true });
      d.image = `data:${buf[0] === 0xff ? 'image/jpeg' : 'image/png'};base64,${buf.toString('base64')}`;
    } catch (e) {
      // A missing picture is fine: the slide falls back to a drawn one.
    }
  });

  return {
    year,
    me: { id: me.id, firstName: me.firstName || (me.name || '').split(' ')[0] || null },
    docs,
    unfinished: live.filter(d => !d.done).length,
  };
}

async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

async function readPage(api, d, from, to) {
  const page = await api.get(`/documents/d/${d.id}/${d.cursor}/documenthistory`, { stamp: d.modifiedAt });
  d.pages++;
  const seen = (d.seen ||= new Set());
  let fresh = 0;
  for (const e of page) {
    if (seen.has(e.microversionId)) continue; // pages overlap by one entry
    seen.add(e.microversionId);
    fresh++;
    const at = new Date(e.date);
    if (at >= from && at < to) d.edits.push({ date: e.date, userId: e.userId, description: e.description || '' });
  }
  const last = page.at(-1);
  if (!last || !fresh || new Date(last.date) < from || (!d.mine && d.pages >= MAX_SHARED_PAGES)) d.done = true;
  else d.cursor = `m/${last.microversionId}`;
}

export const isAutomatic = e => /^automatic /i.test(e.description);

function pickThumbnail(t) {
  const sizes = t?.sizes || [];
  const best = sizes.find(s => s.size === '600x340') || sizes.find(s => s.size === '300x300') || sizes[0];
  return best?.href || null;
}
