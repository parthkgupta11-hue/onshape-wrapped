// Turns the raw edit history into the numbers on the slides.
// Teammates only ever leave this file as counts: no names, no document names, no pictures.
import { isAutomatic } from './collect.mjs';

const BREAK_MIN = 15; // a gap longer than this ends a sitting
const LONE_MIN = 1;   // time given to the first edit of a sitting

const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "Part Studio 1 :: Insert feature : Fillet 2" -> { tab, action, target }
export function parseEdit(description) {
  const cut = description.indexOf(' :: ');
  const tab = cut >= 0 ? description.slice(0, cut).trim() : null;
  const rest = cut >= 0 ? description.slice(cut + 4) : description;
  const m = rest.match(/^(.*?)\s+: (.*)$/s);
  return { tab, action: (m ? m[1] : rest).trim(), target: m ? m[2].trim() : null };
}

// Feature names carry a counter ("Fillet 2"), and holes are named by size ("Ø 4.3 mm THRU").
export function featureKind(name) {
  if (/^(Ø|⌀|M\d|#\d|\d+\/\d+)/.test(name) || /\bTHRU\b|↧/.test(name)) return 'Hole';
  return name.replace(/\s+\d+$/, '').replace(/\s*\(.*\)$/, '').trim() || name;
}

// Imported files keep their file name; "arm.snapshot.3.zip" reads better as "arm".
export const tidyName = n => n.replace(/(\.snapshot\.\d+)?\.(zip|step|stp|stl|x_t|sldprt|sldasm|iges|igs|obj|3mf)$/i, '').trim() || n;

const MATES = new Set(['Fastened', 'Revolute', 'Slider', 'Planar', 'Cylindrical', 'Pin slot', 'Ball', 'Parallel', 'Tangent', 'Width']);

export function buildStats(raw) {
  const { year, me } = raw;
  const everyone = new Set();
  const edits = [];
  const docs = [];
  let apiEdits = 0;

  for (const d of raw.docs) {
    const mine = [], others = new Set();
    for (const e of d.edits) {
      if (isAutomatic(e)) continue;
      if (e.userId !== me.id) { if (e.userId) others.add(e.userId); continue; }
      const p = parseEdit(e.description);
      if (/^external api/i.test(p.action)) { apiEdits++; continue; } // a script did it, not a hand
      mine.push({ at: new Date(e.date), doc: d, ...p });
    }
    if (!mine.length) continue;
    others.forEach(u => everyone.add(u));
    edits.push(...mine);
    docs.push({ d, count: mine.length, crew: others.size, days: new Set(mine.map(e => dayKey(e.at))).size });
  }
  edits.sort((a, b) => a.at - b.at);

  const count = test => edits.reduce((n, e) => n + (test(e) ? 1 : 0), 0);
  const action = (...names) => count(e => names.includes(e.action));

  // Features
  const kinds = new Map();
  for (const e of edits) {
    if (e.action !== 'Insert feature' || !e.target) continue;
    const k = featureKind(e.target);
    kinds.set(k, (kinds.get(k) || 0) + 1);
  }
  const ranked = [...kinds].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count);
  const features = ranked.reduce((n, k) => n + k.count, 0);
  const basics = new Set(['Sketch', 'Extrude', 'Plane']);
  const mates = ranked.filter(k => MATES.has(k.name)).reduce((n, k) => n + k.count, 0);

  // Time: walk the edits in order and add up the gaps that are short enough to be work.
  const heat = {}, hours = Array(24).fill(0), weekdays = Array(7).fill(0), months = Array(12).fill(0), dayMin = {};
  const sittings = [];
  let sit = null, prev = null, minutes = 0;
  for (const e of edits) {
    const k = dayKey(e.at);
    heat[k] = (heat[k] || 0) + 1;
    hours[e.at.getHours()]++;
    weekdays[e.at.getDay()]++;
    months[e.at.getMonth()]++;
    const gap = prev ? (e.at - prev) / 60000 : Infinity;
    const add = gap <= BREAK_MIN ? gap : LONE_MIN;
    minutes += add;
    dayMin[k] = (dayMin[k] || 0) + add;
    if (gap <= BREAK_MIN) { sit.minutes += add; sit.edits++; }
    else sittings.push(sit = { date: k, minutes: add, edits: 1 });
    prev = e.at;
  }

  const days = Object.keys(heat).sort();
  let streak = 0, best = 0, bestEnd = null, last = null;
  for (const k of days) {
    const [y, m, d] = k.split('-').map(Number);
    streak = last === dayKey(new Date(y, m - 1, d - 1)) ? streak + 1 : 1;
    if (streak > best) { best = streak; bestEnd = k; }
    last = k;
  }

  const bigKey = days.slice().sort((a, b) => heat[b] - heat[a])[0];
  const biggest = bigKey && {
    date: bigKey,
    edits: heat[bigKey],
    minutes: Math.round(dayMin[bigKey]),
    docs: new Set(edits.filter(e => dayKey(e.at) === bigKey).map(e => e.doc.id)).size,
  };
  const longest = sittings.slice().sort((a, b) => b.minutes - a.minutes)[0];
  const peak = hours.indexOf(Math.max(...hours));

  // Documents. Only your own get a name or a picture.
  docs.sort((a, b) => b.count - a.count);
  const own = docs.filter(x => x.d.mine);
  const crewDocs = docs.filter(x => !x.d.mine);
  const createdThisYear = raw.docs.filter(d => d.createdByMe && new Date(d.createdAt).getFullYear() === year);
  const first = edits.find(e => e.doc.mine && e.target) || edits.find(e => e.doc.mine);

  const total = edits.length;
  const built = action('Insert feature', 'Insert', 'Create dimension', 'Paste', 'Insert view', 'Place projected view');
  const tweaked = count(e => /^(Edit|Drag|Move|Undo|Redo|Delete|Change|Rename|Fix|Unfix)/.test(e.action));
  const night = hours.reduce((n, v, h) => n + (h >= 20 || h < 5 ? v : 0), 0);
  const top3 = docs.slice(0, 3).reduce((n, x) => n + x.count, 0);
  const crewEdits = docs.filter(x => x.crew > 0).reduce((n, x) => n + x.count, 0);

  return {
    version: 1,
    year,
    name: me.firstName,
    through: days.at(-1) || null,
    unfinished: raw.unfinished || 0,
    totals: {
      edits: total,
      minutes: Math.round(minutes),
      hours: Math.round(minutes / 60),
      activeDays: days.length,
      streak: best,
      streakEnd: bestEnd,
      sittings: sittings.length,
      docs: docs.length,
      created: createdThisYear.length,
      features,
      sketches: kinds.get('Sketch') || 0,
      extrudes: kinds.get('Extrude') || 0,
      mates,
    },
    first: first && { date: dayKey(first.at), doc: tidyName(first.doc.name), tab: first.tab, action: first.action, target: first.target },
    features: ranked.slice(0, 8),
    signature: ranked.find(k => !basics.has(k.name) && !MATES.has(k.name)) || null,
    mates: ranked.filter(k => MATES.has(k.name)).slice(0, 5),
    docs: own.slice(0, 9).map(x => ({ name: tidyName(x.d.name), edits: x.count, days: x.days, image: x.d.image || null })),
    heat, hours, weekdays, months,
    peak,
    biggest,
    longest: longest && { date: longest.date, minutes: Math.round(longest.minutes), edits: longest.edits },
    crew: { people: everyone.size, docs: docs.filter(x => x.crew > 0).length, borrowed: crewDocs.length, edits: crewEdits },
    verbs: { built, tweaked },
    receipts: {
      undo: action('Undo'),
      redo: action('Redo'),
      deleted: count(e => /^Delete/.test(e.action)),
      hidden: count(e => /^Hide/.test(e.action)),
      shown: count(e => /^Show/.test(e.action)),
      drags: count(e => /^Drag/.test(e.action)),
      renamed: count(e => /^Rename/.test(e.action)),
      imports: action('Import document'),
      painted: action('Change part appearance'),
      untitled: createdThisYear.filter(d => /^untitled document/i.test(d.name)).length,
      copies: createdThisYear.filter(d => / - Copy( \d+)?$/i.test(d.name)).length,
      api: apiEdits,
    },
    persona: persona({ total, built, tweaked, night, top3, crewEdits }),
  };
}

const NAMES = {
  BFD: ['The Machinist', 'Pick a part. Finish the part.', 'You choose a project and stay with it, adding feature after feature until it looks right. Your feature trees are long, and you remember what every line does.'],
  BFN: ['The Midnight Machinist', 'The best parts get made after dinner.', 'When the house goes quiet, you open the same document again and keep building. Long trees, late hours, very few abandoned ideas.'],
  BED: ['The Prototyper', 'Version one of everything.', 'A new idea gets a new document, and it gets it today. You build fast, learn what you needed, and move on to the next one.'],
  BEN: ['The Mad Inventor', 'It is late and you just had an idea.', 'New documents show up at hours when other people are asleep. Some turn into real machines. All of them were worth trying.'],
  TFD: ['The Perfectionist', 'Off by 0.1 mm is still off.', 'You go back in. You nudge, edit, undo and edit again until a part is exactly right, and you do it on the projects that matter most.'],
  TFN: ['The Night Shift Engineer', 'One more change, then bed.', 'You keep refining the same few projects long after dark. The last edit of the night is rarely the last edit of the night.'],
  TED: ['The Tinkerer', 'What happens if I drag this?', 'You move between projects, adjusting, dragging and rethinking as you go. Nothing in your documents is ever quite finished, and that is the fun of it.'],
  TEN: ['The Night Owl Tinkerer', 'Many tabs open. All of them interesting.', 'Late at night you hop between projects, changing one thing here and another there. Your undo key has earned some rest.'],
};

export function persona({ total, built, tweaked, night, top3, crewEdits }) {
  const share = (a, b) => (b ? a / b : 0);
  const build = share(built, built + tweaked), focus = share(top3, total), dark = share(night, total), crew = share(crewEdits, total);
  const b = build >= 0.45, f = focus >= 0.5, n = dark >= 0.35, c = crew >= 0.3;
  const [name, tagline, desc] = NAMES[(b ? 'B' : 'T') + (f ? 'F' : 'E') + (n ? 'N' : 'D')];
  return {
    name, tagline, desc,
    code: [
      b ? ['B', 'Builds'] : ['T', 'Tweaks'],
      f ? ['F', 'Focused'] : ['E', 'Explores'],
      n ? ['N', 'Night'] : ['D', 'Daylight'],
      c ? ['C', 'Crew'] : ['S', 'Solo'],
    ].map(([letter, word]) => ({ letter, word })),
    traits: [['Building', build], ['Focus', focus], ['After 8 PM', dark], ['Teamwork', crew]].map(([label, value]) => ({ label, value })),
  };
}
