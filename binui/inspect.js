// "Inspect" layer: which building and floor every drawn piece belongs to, and its area. No DOM.
// Every number is the area of a piece the engine drew, or a number the engine returned; nothing is distributed here.
(function (root) {
  const E = root.Engine || require('./engine.js');
  const HEB = 'אבגדהוזחטיכל';

  // raw = one alternative as returned by Engine.alternatives
  function make(raw) {
    const pieces = [], T = {};
    raw.floors.forEach((f, i) => E.parts(f.ps).forEach(ps => pieces.push({ i, level: f.level, type: f.type, u: f.use, o: !!f.over, roof: !!f.roof, z: f.z, h: f.h, ps, src: f.ps, area: E.area(ps) })));
    // one building = pieces of the same kind (tower / fabric / podium) that touch on a floor or stand on each other
    pieces.forEach(p => { const t = T[p.type] = T[p.type] || {}; (t[p.level] = t[p.level] || []).push(p); });
    const units = [];
    Object.keys(T).forEach(type => {
      const up = [], find = i => up[i] === i ? i : up[i] = find(up[i]), nodes = []; let prev = [];
      const levels = Object.keys(T[type]).map(Number).sort((a, b) => a - b), memo = {};
      levels.forEach(l => {
        const list = T[type][l], key = list.map(p => p.ps[0][0].join() + ':' + p.area.toFixed(2)).join('|');
        const shapes = memo[key] = memo[key] || E.parts(E.offset(list.flatMap(p => p.ps), .1));
        const now = shapes.map(ps => { const n = { ps, id: nodes.length, list: [] }; up.push(n.id); nodes.push(n); return n; });
        list.forEach(p => { p.node = now.length === 1 ? now[0] : now.map(n => ({ n, a: E.area(E.inter(n.ps, p.ps)) })).sort((x, y) => y.a - x.a)[0].n; });
        now.forEach(n => prev.forEach(q => { if (n.ps === q.ps || E.area(E.inter(n.ps, q.ps)) > 1) up[find(n.id)] = find(q.id); }));
        prev = now;
      });
      const by = {}; levels.forEach(l => T[type][l].forEach(p => { const k = find(p.node.id); (by[k] = by[k] || []).push(p); delete p.node; }));
      Object.values(by).forEach(ps => units.push({ type, pieces: ps, area: ps.reduce((s, p) => s + p.area, 0) }));
    });
    const O = { tower: 0, fabric: 1, podium: 2 }, alone = !units.some(u => u.type !== 'fabric');
    units.sort((a, b) => O[a.type] - O[b.type] || b.area - a.area);
    const NAME = { tower: 'מגדל', fabric: alone ? 'בניין' : 'בניין מרקמי', podium: 'מסד' };
    units.forEach((u, id) => {
      const same = units.filter(v => v.type === u.type); u.id = id; u.name = NAME[u.type] + (same.length > 1 ? ' ' + (HEB[same.indexOf(u)] || same.indexOf(u) + 1) : '');
      u.pieces.forEach(p => { p.unit = id; });
    });
    // balconies: each belongs to the home floor it hangs on
    const balcony = []; (raw.balconies || []).forEach(b => E.parts(b.ps).forEach(ps => {
      const c = pieces.filter(p => p.level === b.level && p.u === 'res' && !p.roof), near = c.length > 1 ? E.offset(ps, .3) : null;
      const p = near ? c.map(p => ({ p, a: E.area(E.inter(near, p.ps)) })).sort((x, y) => y.a - x.a)[0].p : c[0];
      balcony.push({ level: b.level, z: b.z, ps, area: E.area(ps), unit: p.unit });
    }));
    // core and corridor: the engine draws them for one typical floor only (same order as Engine.typicalFloor)
    if (raw.plan) {
      const here = pieces.filter(p => p.level === raw.plan.level && p.u === 'res' && p.area >= 35);
      raw.plan.per.forEach((q, i) => { const p = here[i]; if (p && Math.abs(p.area - q.area) < .5) p.core = { core: q.core, homes: q.area - q.core, fit: q.fit }; });
    }
    units.forEach(u => {
      const by = {}; u.pieces.forEach(p => (by[p.level] = by[p.level] || []).push(p));
      u.floors = Object.keys(by).map(Number).sort((a, b) => a - b).map(level => floor(u, level, by[level], balcony));
      u.uses = tally(u.pieces); u.over = u.pieces.reduce((s, p) => s + (p.o ? p.area : 0), 0); u.balc = u.floors.reduce((s, f) => s + f.balc, 0);
    });
    return { units, pieces, balcony, uses: tally(pieces), area: units.reduce((s, u) => s + u.area, 0), balc: units.reduce((s, u) => s + u.balc, 0), typical: raw.plan ? raw.plan.level : null };
  }
  const tally = ps => { const o = {}; ps.forEach(p => { o[p.u] = (o[p.u] || 0) + p.area; }); return o; };
  function floor(u, level, ps, balcony) {
    const homes = ps.filter(p => p.u === 'res'), f = { level, uses: tally(ps), area: ps.reduce((s, p) => s + p.area, 0), roof: ps.every(p => p.roof), over: ps.some(p => p.o), balc: balcony.filter(b => b.unit === u.id && b.level === level).reduce((s, b) => s + b.area, 0), core: null };
    // a floor with exactly the same shape as the typical one has the same core; any other floor was not divided by the engine
    const typ = homes.map(p => p.core ? p : !p.roof && level > 0 ? u.pieces.find(q => q.core && q.src === p.src && Math.abs(q.area - p.area) < .01) : null);
    if (homes.length && typ.every(Boolean)) f.core = { core: typ.reduce((s, p) => s + p.core.core, 0), homes: typ.reduce((s, p) => s + p.core.homes, 0), fit: typ.every(p => p.core.fit), same: !homes.every(p => p.core) };
    return f;
  }
  // floors that look the same become one row
  function rows(u) {
    const out = [], key = f => JSON.stringify([Object.entries(f.uses).map(x => [x[0], Math.round(x[1])]), Math.round(f.balc), f.over, f.roof]);
    u.floors.forEach(f => { const r = out[out.length - 1]; if (r && r.key === key(f) && f.level === r.to + 1 && f.level > 1) { r.to = f.level; r.n++; } else out.push({ key: key(f), from: f.level, to: f.level, n: 1, f }); });
    return out;
  }
  // the piece a line of sight meets first. o, d = start and direction in plot metres (z up); every piece is a prism
  const CROSS = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  function pick(o, d, pieces) {
    let best = null; const hit = (t, p) => { if (t > 0 && (!best || t < best.t)) best = { t, p }; };
    pieces.forEach(p => {
      const z0 = p.z + .25, z1 = z0 + p.h;
      if (Math.abs(d[2]) > 1e-9) [z0, z1].forEach(z => { const t = (z - o[2]) / d[2], q = [o[0] + d[0] * t, o[1] + d[1] * t]; if (p.ps.reduce((c, r) => CROSS(q, r) ? !c : c, false)) hit(t, p); });
      p.ps.forEach(r => r.forEach((a, i) => {
        const b = r[(i + 1) % r.length], e = [b[0] - a[0], b[1] - a[1]], k = d[0] * e[1] - d[1] * e[0]; if (Math.abs(k) < 1e-12) return;
        const w = [a[0] - o[0], a[1] - o[1]], t = (w[0] * e[1] - w[1] * e[0]) / k, s = (w[0] * d[1] - w[1] * d[0]) / k, z = o[2] + d[2] * t; if (s >= 0 && s <= 1 && z >= z0 && z <= z1) hit(t, p);
      }));
    });
    return best && best.p;
  }
  const api = { make, rows, pick };
  if (typeof module !== 'undefined') module.exports = api; else root.BinuiInspect = api;
})(typeof window !== 'undefined' ? window : globalThis);
