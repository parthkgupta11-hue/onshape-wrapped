import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Onshape, BudgetError } from '../src/api.mjs';
import { collect } from '../src/collect.mjs';
import { buildStats, featureKind, parseEdit, persona } from '../src/stats.mjs';
import { demoYear } from '../src/demo.mjs';
import { render } from '../src/render.mjs';

const edit = (when, description, userId = 'me') => ({ date: new Date(2026, ...when).toISOString(), userId, description });
const doc = (over = {}) => ({ id: 'd', name: 'Bracket', mine: true, createdByMe: true, createdAt: new Date(2026, 0, 5).toISOString(), edits: [], ...over });
const year = docs => ({ year: 2026, me: { id: 'me', firstName: 'Sam' }, docs });

test('reads Onshape edit descriptions', () => {
  assert.deepEqual(parseEdit('Part Studio 1 :: Insert feature : Fillet 2'), { tab: 'Part Studio 1', action: 'Insert feature', target: 'Fillet 2' });
  assert.deepEqual(parseEdit('Arm :: Delete  : Fillet 2'), { tab: 'Arm', action: 'Delete', target: 'Fillet 2' });
  assert.deepEqual(parseEdit('Created document'), { tab: null, action: 'Created document', target: null });
  assert.equal(featureKind('Circular pattern 12'), 'Circular pattern');
  assert.equal(featureKind('Ø 4.3 mm THRU'), 'Hole');
  assert.equal(featureKind('Spur Gear (25 teeth) 1'), 'Spur Gear');
});

test('adds up time, streaks and features', () => {
  const s = buildStats(year([doc({ edits: [
    edit([0, 5, 10, 0], 'A :: Insert feature : Sketch 1'),
    edit([0, 5, 10, 10], 'A :: Insert feature : Extrude 1'), // 10 minutes later: counted
    edit([0, 5, 12, 0], 'A :: Insert feature : Fillet 1'),   // after a long break: 1 minute
    edit([0, 6, 12, 0], 'A :: Undo'),
    edit([0, 8, 12, 0], 'A :: Edit : Fillet 1'),
    edit([0, 8, 12, 1], 'Automatic update'),
    edit([0, 8, 12, 2], 'A :: External API insert instance : X'),
  ] })]));
  assert.equal(s.totals.edits, 5);
  assert.equal(s.totals.minutes, 1 + 10 + 1 + 1 + 1);
  assert.equal(s.totals.activeDays, 3);
  assert.equal(s.totals.streak, 2);
  assert.equal(s.totals.features, 3);
  assert.equal(s.signature.name, 'Fillet');
  assert.equal(s.receipts.undo, 1);
  assert.equal(s.receipts.api, 1);
});

test('teammates appear only as counts', () => {
  const s = buildStats(year([
    doc({ edits: [edit([1, 1, 9], 'A :: Edit : Sketch 1')] }),
    doc({ id: 't', name: 'SECRET TEAM DOC', mine: false, createdByMe: false, image: 'data:SECRETPIC', edits: [
      edit([0, 1, 9], 'SECRET TAB :: Edit : Sketch 1'), edit([0, 1, 10], 'SECRET TAB :: Edit : Sketch 1', 'SECRETUSER')] }),
  ]));
  assert.equal(s.crew.people, 1);
  assert.equal(s.crew.borrowed, 1);
  assert.equal(s.totals.edits, 2);
  assert.ok(!JSON.stringify(s).includes('SECRET'));
});

test('an empty year and a one-edit year do not crash', () => {
  assert.equal(buildStats(year([])).totals.edits, 0);
  assert.ok(render(buildStats(year([doc({ edits: [edit([5, 1, 9], 'Created document')] })]))).includes('</html>'));
});

test('every personality has a name', () => {
  for (const built of [0, 100]) for (const top3 of [0, 100]) for (const night of [0, 100]) {
    const p = persona({ total: 100, built, tweaked: 100 - built, night, top3, crewEdits: 0 });
    assert.ok(p.name && p.tagline && p.desc && p.code.length === 4);
  }
});

test('document names cannot break out of the page', () => {
  const html = render({ name: '</script><script>alert(1)</script>', cost: "$& $'" });
  assert.ok(!html.includes('<script>alert(1)'));
  assert.ok(html.includes("$& $'"));
});

test('the sample year works from start to finish', () => {
  const s = buildStats(demoYear(2026));
  assert.ok(s.totals.edits > 1000 && s.docs.length >= 8 && s.crew.people > 0);
});

test('client: GET only, budget, cache, retry, and the key stays home', async t => {
  const seen = [];
  let busy = 1;
  const server = http.createServer((q, r) => { seen.push(q.method + ' ' + q.url); if (q.url.includes('busy') && busy-- > 0) { r.writeHead(429, { 'retry-after': '1' }); return r.end(); } r.end('{"ok":true}'); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ow-'));
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  const make = budget => new Onshape({ accessKey: 'a', secretKey: 'b', base: `http://127.0.0.1:${server.address().port}`, budget, cacheDir: dir });

  const api = make(2);
  await api.get('/x', { stamp: '1' });
  await api.get('/x', { stamp: '1' });
  assert.equal(api.calls, 1);
  assert.equal(api.cached, 1);
  await api.get('/x', { stamp: '2' });
  await assert.rejects(api.get('/y'), BudgetError);
  assert.equal(seen.length, 2);
  await assert.rejects(api.get('https://example.com/thumb.png'), /Refusing/);
  assert.deepEqual(await make(5).get('/busy'), { ok: true });
  assert.ok(seen.every(s => s.startsWith('GET ')));
});

test('collect: pages through history and stops at the budget', async () => {
  const now = new Date(2026, 5, 1);
  const list = [{ id: 'd1', name: 'One', defaultWorkspace: { id: 'w' }, createdBy: { id: 'me' }, createdAt: now, modifiedAt: now }];
  const page = (from, count) => Array.from({ length: count }, (_, i) => ({ microversionId: 'm' + (from - i), date: new Date(+now + (from - i) * 1000).toISOString(), userId: 'me', description: 'A :: Undo' }));
  const fake = budget => ({ calls: 0, budget, get left() { return this.budget - this.calls; }, async get(route) {
    this.calls++;
    if (route.includes('sessioninfo')) return { id: 'me', firstName: 'Sam' };
    if (route.startsWith('/documents?filter=1')) return { items: list, next: null };
    if (route.startsWith('/documents?')) return { items: [], next: null };
    return route.includes('/w/w/') ? page(120, 50) : page(Number(route.match(/\/m\/m(\d+)/)[1]), 50).filter(e => Number(e.microversionId.slice(1)) > 0);
  } });
  const all = await collect(fake(100), { year: 2026, thumbnails: 0 });
  assert.equal(all.docs[0].edits.length, 120);
  assert.equal(all.unfinished, 0);
  const cut = await collect(fake(4), { year: 2026, thumbnails: 0 });
  assert.equal(cut.unfinished, 1);
});

test('a wrong key gets a clear message', async () => {
  const api = { get: async () => JSON.parse('') };
  await assert.rejects(collect(api, { year: 2026 }), /did not recognise/);
});
