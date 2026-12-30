// A made-up year, built as raw edit history so the demo runs through the same code as a real one.
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const PROJECTS = [
  ['Robot Arm v3', '#2F6BFF', 'arm', 1, 8], ['Planetary Gearbox', '#FFC21A', 'gear', 0, 5], ['Desk Lamp', '#FF5A3C', 'lamp', 2, 3],
  ['Drone Frame', '#12B886', 'cross', 4, 4], ['Camera Mount', '#8FA3B8', 'bracket', 5, 2], ['Go-Kart Hub', '#FF9F1C', 'hub', 7, 3],
  ['Marble Run', '#7BC4F0', 'steps', 8, 2], ['Phone Stand', '#C9D5DF', 'bracket', 9, 1], ['Untitled document', '#C9D5DF', 'steps', 10, 1],
];
const TEAM = [['Team Drivetrain', 3, 4], ['Team Intake', 6, 3]];
const FEATURES = [['Extrude', 30], ['Sketch', 27], ['Fillet', 9], ['Fastened', 7], ['Mirror', 5], ['Chamfer', 4], ['Circular pattern', 4], ['Revolve', 3], ['Revolute', 3], ['Shell', 2], ['Loft', 1]];
const ACTIONS = [['Insert feature', 46], ['Edit', 21], ['Drag', 9], ['Undo', 7], ['Hide', 6], ['Show', 5], ['Delete', 5], ['Move', 3], ['Rename part', 1]];

export function demoYear(year) {
  const r = rng(7), pick = list => { let x = r() * list.reduce((n, [, w]) => n + w, 0); for (const [v, w] of list) if ((x -= w) < 0) return v; return list[0][0]; };
  const doc = (name, month, weight, mine, image) => ({ id: name, name, mine, createdByMe: mine, createdAt: new Date(year, month, 2).toISOString(), modifiedAt: new Date(year, 11, 1).toISOString(), edits: [], image, month, weight });
  const docs = [...PROJECTS.map(([n, c, shape, m, w]) => doc(n, m, w, true, drawPart(shape, c))), ...TEAM.map(([n, m, w]) => doc(n, m, w, false, null))];
  const counters = {};
  let id = 0;
  const cursor = new Date(year, 0, 4);
  for (; cursor < new Date(year, 11, 12); cursor.setDate(cursor.getDate() + 1)) {
    const weekend = cursor.getDay() % 6 === 0;
    if (r() > (weekend ? 0.62 : 0.4)) continue;
    const open = docs.filter(d => d.month <= cursor.getMonth() && (cursor.getMonth() - d.month < 5 || r() < 0.15));
    if (!open.length) continue;
    const d = pick(open.map(x => [x, x.weight]));
    const at = new Date(cursor); at.setHours(weekend ? 10 + Math.floor(r() * 9) : 16 + Math.floor(r() * 7), Math.floor(r() * 60));
    for (let n = 12 + Math.floor(r() * 75); n > 0; n--) {
      at.setTime(at.getTime() + (20 + r() * 160) * 1000);
      const action = pick(ACTIONS), kind = pick(FEATURES), key = d.id + kind;
      const num = action === 'Insert feature' ? (counters[key] = (counters[key] || 0) + 1) : counters[key] || 1;
      const other = !d.mine && r() < 0.55;
      d.edits.push({ date: at.toISOString(), userId: other ? 'mate' + Math.floor(r() * 5) : 'me', microversionId: String(id++), description: action === 'Undo' ? 'Part Studio 1 :: Undo' : `Part Studio 1 :: ${action} : ${kind} ${num}` });
    }
  }
  return { year, me: { id: 'me', firstName: 'Alex' }, docs, unfinished: 0 };
}

// Simple isometric drawings that stand in for real thumbnails.
function drawPart(shape, color) {
  const P = (x, y, z) => [300 + (x - y) * 0.866, 190 + (x + y) * 0.5 - z];
  const shade = k => { const n = parseInt(color.slice(1), 16); return '#' + [16, 8, 0].map(s => Math.round(Math.min(255, ((n >> s) & 255) * k)).toString(16).padStart(2, '0')).join(''); };
  const poly = (pts, k) => `<polygon points="${pts.map(p => P(...p).map(v => v.toFixed(1)).join()).join(' ')}" fill="${shade(k)}" stroke="#14181F" stroke-width="2" stroke-linejoin="round"/>`;
  const box = (x, y, z, w, d, h) => poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], 1.08) + poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], 0.86) + poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], 0.68);
  const disc = (x, y, z, rad, h, teeth = 0) => {
    const pts = Array.from({ length: 120 }, (_, i) => { const a = i / 120 * Math.PI * 2, q = teeth && Math.sin(a * teeth) > 0 ? rad * 1.16 : rad; return [x + q * Math.cos(a), y + q * Math.sin(a)]; });
    const flat = (zz, k) => poly(pts.map(([a, b]) => [a, b, zz]), k);
    let wall = '';
    pts.forEach((p, i) => { const q = pts[(i + 1) % 120]; if ((p[0] + p[1]) / 2 - (x + y) / 2 > -rad * 0.2) wall += `<polygon points="${[[...p, z], [...q, z], [...q, z + h], [...p, z + h]].map(v => P(...v).map(n => n.toFixed(1)).join()).join(' ')}" fill="${shade(0.74)}"/>`; });
    return flat(z, 0.74) + wall + flat(z + h, 1.05);
  };
  const art = {
    arm: () => disc(0, 0, -60, 85, 28) + disc(0, 0, -32, 50, 34) + box(-20, -20, 2, 40, 40, 110) + box(-20, -20, 112, 150, 40, 34) + box(108, -14, 60, 22, 28, 52),
    gear: () => disc(0, 0, -20, 118, 44, 16) + disc(0, 0, 24, 52, 26) + disc(0, 0, 50, 24, 4),
    lamp: () => disc(0, 0, -80, 80, 16) + box(-9, -9, -64, 18, 18, 170) + disc(14, 14, 106, 64, 30),
    cross: () => box(-130, -16, 0, 260, 32, 16) + box(-16, -130, 0, 32, 260, 16) + box(-42, -42, 16, 84, 84, 24) + [[-118, 0], [0, -118], [118, 0], [0, 118]].map(([x, y]) => disc(x, y, 16, 34, 8)).join(''),
    bracket: () => box(-90, -60, -50, 180, 120, 22) + box(-90, -60, -28, 24, 120, 130) + disc(30, 0, -28, 26, 8),
    hub: () => disc(0, 0, -50, 110, 22) + disc(0, 0, -28, 62, 70) + disc(0, 0, 42, 30, 14) + [0, 1, 2, 3, 4].map(i => disc(86 * Math.cos(i * 1.257), 86 * Math.sin(i * 1.257), -28, 10, 10)).join(''),
    steps: () => [0, 1, 2, 3].map(i => box(-100 + i * 50, -50, -60, 50, 100, 150 - i * 36)).join(''),
  }[shape]();
  return 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 340" width="600" height="340">${art}</svg>`).toString('base64');
}
