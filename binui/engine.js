// Massing engine: plot + rights + rules -> building alternatives. No DOM, no 3D.
// Units: metres, m2. "floors" counts include ground floor and roof floor (as in the plan's table 5 note).
(function (root) {
  const C = root.ClipperLib || require('../vendor/clipper.js');
  const S = 100;

  // Defaults the user may change. Everything the plan itself says is in RULES.
  const DEFAULTS = { depth: 17, depthPub: 24, plateRes: 700, plateEmp: 1500, coreFabric: 45, coreTower: 110, coreFloors: 10, hRes: 3.3, hEmp: 4, hGround: 4.5, hBase: 3.2, mamak: false };
  // תמל/ 3006, section 6.1 and table 5 notes
  const RULES = { garden: .1, fabricMax: 10, gapFF: 8, gapFT: 10, gapTT: 15, gapTTextraFrom: 25, front: 0.6, roof: 0.7, roofSetback: 3, podium: 2, aslMax: 190, aslCond: 120, frontPub: 0.6, podiumMust: true, balconyAll: false, balconyOut: true, balcony: 2, green: 99, mamak: 4, shared: 200, sharedPlots: [], small: 0.2, unitAvg: 82, storage: 8 };
  // another plan: start again from the values above, then apply that plan's own values (nothing carries over between plans)
  const BASE = { ...RULES }, BASE_A = { ...DEFAULTS };
  function useRules(r, a) { Object.assign(DEFAULTS, BASE_A, a || {}); Object.keys(RULES).forEach(k => delete RULES[k]); Object.assign(RULES, BASE, r || {}); }

  // ---------- polygons (arrays of rings [[x,y]..]; holes are clockwise rings)
  const up = ps => ps.map(r => r.map(p => ({ X: Math.round(p[0] * S), Y: Math.round(p[1] * S) })));
  // rings under 0.5 m2 are leftovers of clipping (they flicker in 3D), not shapes
  const dn = ps => ps.map(r => r.map(p => [p.X / S, p.Y / S])).filter(r => Math.abs(ringArea(r)) > .5);
  function bool(type, a, b) {
    const c = new C.Clipper(), out = new C.Paths();
    if (a.length) c.AddPaths(up(a), C.PolyType.ptSubject, true);
    if (b.length) c.AddPaths(up(b), C.PolyType.ptClip, true);
    c.Execute(type, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return dn(out);
  }
  const union = (a, b) => bool(C.ClipType.ctUnion, a, b || []);
  const inter = (a, b) => bool(C.ClipType.ctIntersection, a, b);
  const minus = (a, b) => bool(C.ClipType.ctDifference, a, b);
  function offset(a, d) {
    const o = new C.ClipperOffset(4, 5), out = new C.Paths();
    o.AddPaths(up(a), C.JoinType.jtMiter, C.EndType.etClosedPolygon);
    o.Execute(out, d * S); return dn(out);
  }
  function strip(line, d) {
    const o = new C.ClipperOffset(4, 5), out = new C.Paths();
    o.AddPath(up([line])[0], C.JoinType.jtMiter, C.EndType.etOpenButt);
    o.Execute(out, d * S); return dn(out);
  }
  const ringArea = r => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const area = ps => ps.reduce((s, r) => s + ringArea(r), 0);
  // separate buildings: each outer ring with its holes
  function parts(ps) {
    const outs = ps.filter(r => ringArea(r) > 0).map(r => [r]);
    ps.filter(r => ringArea(r) < 0).forEach(h => { const o = outs.find(o => h.filter(p => inside(p, o[0])).length > h.length / 2) || outs.find(o => h.some(p => inside(p, o[0]))); if (o) o.push(h); }); // a hole may touch the outline
    return outs;
  }
  function inside(p, r) {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    return c;
  }
  // drop slivers narrower than w and pieces that are too small to be a building
  const clean = (ps, w, min) => parts(inter(offset(offset(ps, -w / 2), w / 2 + .05), ps)).filter(p => area(p) >= min).flat();
  function ptSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function dist(a, b) { // rings
    if (area(inter([a], [b])) > .5) return 0;
    let m = 1e9;
    for (const [p, q] of [[a, b], [b, a]]) for (const v of p) for (let i = 0; i < q.length; i++) m = Math.min(m, ptSeg(v, q[i], q[(i + 1) % q.length]));
    return m;
  }
  // width of the widest circle that fits in a polygon
  function width(ps) { let lo = 0, hi = 80; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; area(offset(ps, -m)) > .5 ? lo = m : hi = m; } return 2 * lo; }

  // ---------- building blocks
  const RESERVE = .93; // a layout fuller than this has almost no reserve
  const sideStrip = (pl, sides, d) => sides.reduce((u, i) => union(u, inter([pl.envs[pl.sides[i].ring]], strip(pl.sides[i].pts, d))), []);

  function roofOf(pl, base, back) { // at most 70% of the floor below, 3 m back from street fronts
    const st = pl.sides.map((s, i) => i).filter(i => pl.sides[i].street);
    let r = minus(base, sideStrip(pl, st, RULES.roofSetback)); if (back) r = minus(r, sideStrip(pl, back, RULES.roofSetback + RULES.balcony));
    const max = RULES.roof * area(base);
    if (area(r) > max) { let lo = 0, hi = 8; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; area(offset(r, -m)) > max ? lo = m : hi = m; } r = offset(r, -hi); }
    return r;
  }
  // smallest number of floors (roof floor included) that holds R
  function floorsFor(R, a, roof) { if (R <= 0) return 0; if (R <= a) return 1; return Math.max(2, Math.ceil((R - roof) / a - 1e-6) + 1); }
  const capOf = (n, a, roof) => n <= 0 ? 0 : n === 1 ? a : a * (n - 1) + roof;

  function towerRect(side, t, w, d) { // flush with a side, starting t metres along it
    const a = side.pts[0], b = side.pts[side.pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]]; // env is counter-clockwise -> v points inside
    const o = [a[0] + u[0] * t, a[1] + u[1] * t];
    return [o, [o[0] + u[0] * w, o[1] + u[1] * w], [o[0] + u[0] * w + v[0] * d, o[1] + u[1] * w + v[1] * d], [o[0] + v[0] * d, o[1] + v[1] * d]];
  }
  function contact(pl, ps, streetOnly) { // metres of building front standing on the building line
    let on = 0, tot = 0;
    const near = offset(ps, 0.6);
    pl.sides.forEach(s => {
      if (streetOnly && !s.street) return;
      for (let i = 0; i + 1 < s.pts.length; i++) {
        const a = s.pts[i], b = s.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L));
        for (let k = 0; k < n; k++) {
          const p = [a[0] + (b[0] - a[0]) * (k + .5) / n, a[1] + (b[1] - a[1]) * (k + .5) / n];
          tot += L / n; if (parts(near).some(q => inside(p, q[0]) && !q.slice(1).some(h => inside(p, h)))) on += L / n;
        }
      }
    });
    return { on, tot, share: tot ? on / tot : 1 };
  }
  function towerSpots(pl, plate) {
    const long = Math.sqrt(plate * 1.25), short = plate / long, out = [];
    pl.sides.forEach(s => {
      for (const [w, d] of [[long, short], [short, long]]) {
        const a = s.pts[0], b = s.pts[s.pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), step = Math.max(3, L / 25);
        for (let t = 0; t < L - w + step; t += step) {
          const r = towerRect(s, Math.min(t, Math.max(0, L - w)), w, d);
          if (area(minus([r], [pl.envs[s.ring]])) > 1) continue;
          const mid = pl.sides.reduce((m, q) => { // prefer street corners, then the active front
            const near = Math.min(...r.map(p => ptSeg(p, q.pts[0], q.pts[q.pts.length - 1])));
            return m + (q.street && near < 1.5 ? (q.active ? 3 : 2) : 0);
          }, 0);
          out.push({ r, score: mid });
        }
      }
    });
    return out;
  }
  // place towers with different plates; returns null when they do not all fit at the required gap
  function placeTowers(pl, list) {
    const need = (a, b) => RULES.gapTT + Math.max(0, Math.max(a.floors, b.floors) - RULES.gapTTextraFrom);
    const spots = list.map(t => towerSpots(pl, t.plate));
    if (spots.some(s => !s.length)) return null;
    let best = null;
    for (const first of spots[0]) {
      const ch = [first]; let score = first.score, ok = true;
      for (let i = 1; i < list.length && ok; i++) {
        let b = null;
        for (const s of spots[i]) {
          let g = 1e9, bad = false;
          for (let j = 0; j < ch.length; j++) { const d = quick(s.r, ch[j].r); if (d < need(list[i], list[j])) { bad = true; break; } g = Math.min(g, d); }
          if (bad) continue;
          const v = s.score + Math.min(g, 60) / 20; if (!b || v > b.v) b = { s, v };
        }
        if (!b) ok = false; else { ch.push(b.s); score += b.v; }
      }
      if (ok && (!best || score > best.score)) best = { score, rects: ch.map(c => c.r) };
    }
    return best && best.rects;
  }
  function quick(a, b) { let m = 1e9; for (const [p, q] of [[a, b], [b, a]]) for (const v of p) { if (inside(v, q)) return 0; for (let i = 0; i < 4; i++) m = Math.min(m, ptSeg(v, q[i], q[(i + 1) % 4])); } return m; }

  // ---------- fabric (מרקמי) footprints, from the lightest to the fullest
  const depthOf = (pl, A) => pl.main === 'pub' ? A.depthPub : A.depth;
  // a gap or courtyard narrower than 8 m is not a layout anyone would build
  const closed = ps => { const c = offset(offset(ps, 3.9), -3.9); return minus(c, ps); };
  function narrow(ps) { return clean(closed(ps), 1, 1).length ? area(clean(closed(ps), 1, 1)) > 40 : false; }
  function tidy(ps) { // shafts under 3 m are filled, anything else narrow -> rejected (null)
    const f = ps.filter(r => ringArea(r) > 0 || width([r.slice().reverse()]) >= 3); return narrow(f) ? null : f;
  }
  function fabricOptions(pl, A) {
    const key = i => (pl.sides[i].street ? 1000 : 0) + (pl.sides[i].active ? 500 : 0) + pl.sides[i].len, sets = { bar: [], L: [], U: [], ring: [] };
    pl.envs.forEach((_, k) => { // every building-line ring gets the same kind of building
      const mine = pl.sides.map((s, i) => i).filter(i => pl.sides[i].ring === k), m = mine.length; if (!m) return;
      const lead = mine.slice().sort((a, b) => key(b) - key(a))[0], next = mine[(mine.indexOf(lead) + 1) % m], prev = mine[(mine.indexOf(lead) + m - 1) % m];
      sets.bar.push(lead); sets.L.push(lead, key(next) >= key(prev) ? next : prev); sets.U.push(...(m > 3 ? [prev, lead, next] : mine)); sets.ring.push(...mine);
    });
    if (sets.U.length === sets.ring.length) delete sets.U;
    const all = Object.entries(sets).map(([name, q]) => ({ name, fp: tidy(clean(sideStrip(pl, q, depthOf(pl, A)), 6, 150)) }));
    const ok = all.filter(o => o.fp && o.fp.length); return ok.length ? ok : [{ name: 'bar', fp: clean(sideStrip(pl, sets.bar, depthOf(pl, A)), 6, 150) }];
  }
  function podium(pl, A) { // a low base may be deep, so narrow courts are simply built over
    const fp = clean(sideStrip(pl, pl.sides.map((q, i) => i), depthOf(pl, A)), 6, 150).filter(q => ringArea(q) > 0 || width([q.slice().reverse()]) >= RULES.gapFF);
    return narrow(fp) ? clean(inter(union(fp, closed(fp)), pl.envs), 1, 100) : fp;
  }
  function splitBars(pl, A) { // separate buildings, short side to the street: the fewest that hold the rights
    const lead = pl.sides.reduce((a, b) => (b.street - a.street || b.len - a.len) > 0 ? b : a), D = depthOf(pl, A);
    const p0 = lead.pts[0], p1 = lead.pts[lead.pts.length - 1], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const kMax = Math.floor((L + RULES.gapFF) / (D + RULES.gapFF)), cap = Math.min(pl.floors, RULES.fabricMax); let last = null;
    for (let k = 2; k <= kMax; k++) {
      const step = (L - D) / (k - 1), rs = [];
      for (let i = 0; i < k; i++) rs.push(...inter([towerRect(lead, i * step, D, 300)], [pl.envs[lead.ring]]));
      const fp = clean(rs, 6, 150); if (parts(fp).length < 2) continue;
      last = { name: 'split', fp }; if (capOf(cap, area(fp), area(roofOf(pl, fp))) >= sum(pl.uses)) break;
    }
    return last;
  }

  // ---------- assemble floors
  function stack(pl, fp, n, R, cap, type) { // one building -> list of floors, the last one is the (partial) roof floor
    const roof = roofOf(pl, fp), out = [];
    for (let i = 0; i < n; i++) out.push({ level: i, ps: n > 1 && i === n - 1 ? roof : fp, roof: n > 1 && i === n - 1, type, over: i >= cap });
    return out;
  }
  // cut a compact piece with measure(piece) = target off one building, leaving the rest whole
  function slice(pl, bld, measure, target, street, only) { // only = the rest is dropped, so just the piece itself must look like a building
    let best = null; const st = pl.sides.filter(s => s.street);
    pl.sides.forEach(s => {
      const a = s.pts[0], z = s.pts[s.pts.length - 1], L = Math.hypot(z[0] - a[0], z[1] - a[1]), d = [(z[0] - a[0]) / L, (z[1] - a[1]) / L];
      for (const u of [d, [-d[1], d[0]], [-d[0], -d[1]], [d[1], -d[0]]]) {
        const v = [-u[1], u[0]], half = t => [[u[0] * -500 - v[0] * 500, u[1] * -500 - v[1] * 500], [u[0] * t - v[0] * 500, u[1] * t - v[1] * 500], [u[0] * t + v[0] * 500, u[1] * t + v[1] * 500], [u[0] * -500 + v[0] * 500, u[1] * -500 + v[1] * 500]];
        const ds = bld.flat().map(q => q[0] * u[0] + q[1] * u[1]); let lo = Math.min(...ds), hi = Math.max(...ds);
        for (let i = 0; i < (only ? 18 : 11); i++) { const m = (lo + hi) / 2; measure(inter(bld, [half(m)])) < target ? lo = m : hi = m; }
        const w = inter(bld, [half(hi)]), rest = only ? [] : minus(bld, w), n = parts(w).length + parts(rest).length, per = w.reduce((q, r) => q + r.reduce((k, p, i) => k + Math.hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]), 0), 0);
        const thin = x => area(x) - area(clean(x, 10, 1)); // no leftovers too thin to be a building
        const far = street && !w.some(r => r.some(p => st.some(q => q.pts.slice(1).some((b, i) => ptSeg(p, q.pts[i], b) < 4))));
        const v2 = n * 1000 + per + (thin(w) + thin(rest) > 25 ? 3000 : 0) + (far ? 2000 : 0);
        if (w.length && (!best || v2 < best.v2)) best = { v2, w };
      }
    });
    return best ? best.w : bld;
  }

  // ---------- the drawn area equals the rights (user, 2026-12-28): whole floors hold a little more than the rights, so the top is drawn partially
  const TOP = .25; // a top floor smaller than this share of the floor below is not drawn: area moves up to it from that floor
  function cutTo(pl, ps, target, tower) { // the same floor with a smaller area: a tower gets a stepped top, a long building ends earlier
    const a = area(ps); if (target >= a - .5) return ps; if (target < .5) return [];
    if (tower) { let lo = 0, hi = 60; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; area(offset(ps, -m)) > target ? lo = m : hi = m; } const q = offset(ps, -lo); if (parts(q).length === 1) return q; }
    return slice(pl, ps, area, target, false, true);
  }
  function fitTop(pl, floors0, uses) {
    let floors = floors0.slice(); const has = u => floors.reduce((x, f) => x + (f.use === u ? area(f.ps) : 0), 0), total = () => floors.reduce((x, f) => x + area(f.ps), 0);
    let extra = total() - sum(uses);
    // one part of a floor becomes a floor record of its own, so it can change without its neighbours
    const own = (f, q) => { const all = parts(f.ps); if (all.length === 1) { const g = { ...f }; floors[floors.indexOf(f)] = g; return g; } const g = { ...f, ps: q }; floors[floors.indexOf(f)] = { ...f, ps: all.filter(x => x[0][0] + '' !== q[0][0] + '').flat() }; floors.push(g); return g; };
    const columns = u => { // the top floor of every building (or wing) of this use, with the floor that carries it
      const out = [];
      floors.filter(f => f.use === u && f.level > 0 && f.type !== 'podium').forEach(f => {
        const above = floors.filter(g => g.level === f.level + 1), below = floors.filter(g => g.level === f.level - 1 && g.level > 0 && g.type === f.type && g.use === u), left = [];
        parts(f.ps).forEach(q => { if (above.length && area(inter(above.flatMap(g => g.ps), q)) > 1) return; left.push(q); });
        below.forEach(g => parts(g.ps).forEach(q => {
          const mine = left.filter(t => area(inter(t, q)) > .5 * area(t)); if (!mine.length) return; mine.forEach(t => left.splice(left.indexOf(t), 1));
          const others = floors.filter(x => x.level === f.level).flatMap(x => x === f ? parts(x.ps).filter(t => !mine.some(m => m[0][0] + '' === t[0][0] + '')).flat() : x.ps);
          out.push({ f, tops: mine, g, q, alone: area(inter(others, q)) < 1, L: f.level, a: area(q), t: mine.reduce((x, m) => x + area(m), 0) });
        }));
        left.forEach(t => out.push({ f, tops: [t], g: null, L: f.level, a: 1e9, t: area(t) }));
      });
      return out;
    };
    const lift = c => c.tops.map(t => own(floors.find(f => f.level === c.L && f.type === c.f.type && f.use === c.f.use && parts(f.ps).some(x => x[0][0] + '' === t[0][0] + '')), t));
    const under = c => own(floors.find(f => f.level === c.L - 1 && f.type === c.f.type && f.use === c.f.use && parts(f.ps).some(x => x[0][0] + '' === c.q[0][0] + '')), c.q);
    // first the use that has too much; what is still left (a floor of two uses counts as its main one) comes off whatever is on top
    const drawn = [...new Set(floors.map(f => f.use))], list = drawn.map(u => [u, has(u) - (uses[u] || 0)]).filter(x => x[1] > 1).sort((x, y) => y[1] - x[1]).concat(['res', 'emp', 'pub', 'com'].filter(u => drawn.includes(u)).map(u => [u, 1e9]));
    list.forEach(([u, more]) => {
      let e = Math.min(extra, more); const tower = c => c.f.type === 'tower';
      for (let guard = 0; e > .5 && guard < 40; guard++) {
        const cols = columns(u).sort((x, y) => y.L - x.L || y.a - x.a); if (!cols.length) break;
        const drop = cols.find(c => c.g && c.alone && c.a <= e); // several towers or buildings: some of them are one floor lower
        if (drop) { const T = lift(drop), g = under(drop); floors = floors.filter(f => f !== g); T.forEach(t => { t.level--; t.over = g.over; }); e -= drop.a; extra -= drop.a; continue; }
        const c = cols.find(c => c.t - e >= TOP * (c.g ? c.a : c.t)) || cols.find(c => c.g && c.alone) || cols[0], T = lift(c), keep = c.t - e; let now;
        const setTop = (ps, want) => { T.slice(1).forEach(t => { t.ps = []; }); T[0].ps = cutTo(pl, ps, want, tower(c)); return area(T[0].ps); };
        if (!c.g || !c.alone || keep >= TOP * c.a) now = setTop(T.flatMap(t => t.ps), Math.max(0, keep));
        else { // almost nothing is left for the top floor: the floor below gives it some of its own area
          const g = under(c), whole = T.flatMap(t => t.ps), both = c.a + keep; let want = both - TOP * c.a, low, room;
          for (let i = 0; i < 6; i++) { low = cutTo(pl, c.q, want, tower(c)); room = inter(whole, low); const miss = both - area(low) - area(room); if (miss <= .5) break; want += miss + .5; }
          g.ps = low; now = area(low) - c.a + setTop(room, both - area(low));
        }
        floors = floors.filter(f => area(f.ps) > .5); const cut = c.t - now; e -= cut; extra -= cut; break;
      }
    });
    return floors;
  }
  // a few metres more than whole floors hold: the building is made up to 1 m deeper, where there is room, instead of getting another floor
  function widen(pl, fp, R, n, cap) {
    if (n < 3 || n > cap) return null; const holds = q => capOf(n - 1, area(q), area(roofOf(pl, q))) >= R, a = area(fp); if (R - capOf(n - 1, a, area(roofOf(pl, fp))) > TOP * a) return null;
    const at = d => inter(offset(fp, d), pl.envs); if (!holds(at(1))) return null;
    let lo = 0, hi = 1; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; holds(at(m)) ? hi = m : lo = m; } const q = at(hi), b = parts(q), g0 = gardenOf(pl, fp), g1 = gardenOf(pl, q), court = x => Math.min(1e9, ...x.filter(r => ringArea(r) < 0).map(r => width([r.slice().reverse()])));
    return b.length !== parts(fp).length || q.length !== fp.length || narrow(q) || b.length > 1 && minGap(b.map(x => x[0])) < RULES.gapFF - .05 || court(q) < Math.min(RULES.gapFF, court(fp)) || g1.free < g1.need && g0.free >= g0.need ? null : q;
  }

  // homes and offices do not share a stairwell: the smaller of the two gets its own building or wing, not the top of every tower
  function separateUses(pl, floors) {
    const res = pl.uses.res || 0, emp = pl.uses.emp || 0; if (!res || !emp) return { floors };
    const use = res <= emp ? 'res' : 'emp', upper = floors.filter(f => f.level > 0), fab = upper.filter(f => f.type === 'fabric'); let rem = Math.min(res, emp);
    const cap = w => fab.reduce((s, f) => s + area(inter(f.ps, w)), 0), wings = [];
    const base = floors.find(f => f.type === 'fabric' && f.level === 0);
    let blds = base ? parts(base.ps).map(p => ({ p, c: cap(p) })).sort((a, b) => a.c - b.c) : [];
    while (rem > 1 && blds.length) {
      const b = blds.find(x => x.c >= rem);
      if (!b) { const x = blds.pop(); wings.push(x.p); rem -= x.c; continue; }
      if (b.c < 1.1 * rem) wings.push(b.p);
      else wings.push(slice(pl, b.p, cap, rem));
      rem = 0;
    }
    const W = wings.flat(), out = [];
    floors.forEach(f => {
      if (f.type !== 'fabric' || f.level === 0 || !W.length) return out.push(f);
      const a = inter(f.ps, W), b = minus(f.ps, W); if (area(a) > 1) out.push({ ...f, ps: a, use }); if (area(b) > 1) out.push({ ...f, ps: b });
    });
    const inTower = rem > 1; // more than the fabric can hold: the rest goes to the top of as few towers as possible
    if (inTower) {
      const tw = out.filter(f => f.type === 'tower' && f.level > 0), key = f => tw.filter(g => g.level === 1).findIndex(g => area(inter(g.ps, f.ps)) > 1);
      tw.sort((a, b) => key(a) - key(b) || b.level - a.level).forEach(f => { if (rem > 1) { f.use = use; rem -= area(f.ps); } });
    }
    return { floors: out, note: `${use === 'res' ? 'המגורים' : 'המשרדים'} (${fmt(pl.uses[use])} מ"ר) ` + (inTower ? 'בבניינים המרקמיים, והיתרה בקומות העליונות של מגדל' : 'בבניין או באגף נפרד בבנייה המרקמית') };
  }
  // street fronts whose building line lies on the plot line: a balcony there has nowhere to go
  function flushSides(pl) {
    return pl.sides.map((s, i) => i).filter(i => {
      const s = pl.sides[i], a = s.pts[0], b = s.pts[s.pts.length - 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = s.pts.length > 2 ? s.pts[s.pts.length >> 1] : m;
      return s.street && Math.min(...pl.plot.map((p, j) => ptSeg(q, p, pl.plot[(j + 1) % pl.plot.length]))) < .5;
    });
  }
  // there, floors with homes above the ground floor (or the podium) step 2 m back and keep their depth; the street wall below stays (user, 2026-12-27)
  function frontSetback(pl, A, o, floors0, R) {
    if (!pl.balc || !(pl.uses.res > 0)) return null;
    const emp = pl.uses.emp > 0, base = emp ? RULES.podium : 1, B = RULES.balcony, D = depthOf(pl, A), is = f => f.level >= base && (emp ? f.use === 'res' : true);
    const typ = fs => fs.filter(f => f.level === base), key = f => f.type + Math.round(area(f.ps) * 10) + '|' + (f.ps[0] ? f.ps[0][0] : '');
    let fl = floors0.map(f => ({ ...f })); const sides = [];
    const move = (f, i) => { // one floor stepped back from side i, or null when it cannot
      const s = pl.sides[i], a = s.pts[0], b = s.pts[s.pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), v = [-(b[1] - a[1]) / L * B, (b[0] - a[0]) / L * B], T = strip(s.pts, B), go = ps => ps.map(r => r.map(p => [p[0] + v[0], p[1] + v[1]]));
      if (area(inter(f.ps, T)) < 1) return f.ps;
      if (f.type === 'tower') { const q = go(f.ps), done = [...sides, i].flatMap(j => strip(pl.sides[j].pts, B - .1)); return area(minus(q, pl.envs)) > 1 || area(inter(q, done)) > 3 ? null : q; }
      return clean(minus(inter(union(minus(f.ps, T), go(inter(f.ps, strip(s.pts, D)))), pl.envs), [...T, ...sides.flatMap(j => strip(pl.sides[j].pts, B))]), 6, 60); // sides already done stay clear
    };
    const gaps = fs => { const p = parts(offset(fs.flatMap(f => f.ps), .03)).map(q => q[0]), t = fs.filter(f => f.type === 'tower').map(f => f.ps[0]); return [minGap(p), minGap(t)]; };
    for (const i of flushSides(pl)) {
      const memo = {}, next = fl.map(f => { if (!is(f) || f.roof) return { ...f }; const k = key(f); if (!(k in memo)) memo[k] = move(f, i); return memo[k] && { ...f, ps: memo[k] }; });
      if (next.some(f => !f) || !typ(next).some((f, j) => f.ps !== typ(fl)[j].ps)) continue;
      const lv = {}, cache = {}; next.forEach(f => { (lv[f.level] = lv[f.level] || []).push(f); });
      Object.values(lv).forEach(fs => { // a widened floor never takes over a neighbour: towers and offices keep their place
        const k = fs.map(key).join(); if (!(k in cache)) cache[k] = fs.map((f, j) => { const still = fs.filter((g, h) => h !== j && (g.type === 'tower' || !is(g)) && !(f.type === 'tower' && is(g))); return is(f) && !f.roof && f.type !== 'tower' && still.length ? clean(minus(f.ps, still.flatMap(g => g.ps)), 4, 40) : f.ps; });
        fs.forEach((f, j) => { f.ps = cache[k][j]; });
      });
      // a tower that came closer than 10 m to a separate fabric building: the fabric gives way, on every floor
      const tw = typ(next).filter(f => f.type === 'tower'), tw0 = typ(fl).filter(f => f.type === 'tower'), cut = {};
      if (tw.length) next.filter(f => f.type === 'fabric').forEach(f => {
        const k = key(f); if (!(k in cut)) { let ps = f.ps; tw.forEach((t, j) => { if (!ps.length || !tw0[j]) return; const d = parts(ps).map(q => dist(q[0], t.ps[0])), was = Math.min(...typ(fl).filter(x => x.type === 'fabric').flatMap(x => parts(x.ps)).map(q => dist(q[0], tw0[j].ps[0]))); if (was > 1 && Math.min(...d) < RULES.gapFT - .05) ps = clean(minus(ps, offset(t.ps, RULES.gapFT)), 6, 60); }); cut[k] = ps; }
        f.ps = cut[k];
      });
      const tall = Math.max(0, ...(o.towerFloors || [])) + 1, needT = RULES.gapTT + Math.max(0, Math.min(tall, pl.floors) - RULES.gapTTextraFrom);
      const [g0, t0] = gaps(typ(fl)), [g1, t1] = gaps(typ(next)); if (next.some(f => !f.ps.length) || g1 < Math.min(g0, RULES.gapFF) - .1 || t1 < Math.min(t0, needT) - .02 && t0 > 1 || narrow(union(typ(next).flatMap(f => f.ps)))) continue;
      fl = next; sides.push(i);
    }
    if (!sides.length) return null;
    // the floors below also widen to the back, so nothing hangs over the yard
    const upper = typ(fl).filter(is); let cap = o.capacity;
    fl.filter(f => f.level < base).forEach((f, j, low) => {
      const mine = upper.filter(u => u.type === f.type || f.type === 'podium').flatMap(u => u.ps), rest = low.filter(g => g !== f && g.level === f.level).flatMap(g => g.ps), a0 = area(f.ps);
      const near = f.type === 'tower' ? parts(mine).filter(q => area(inter(q, f.ps)) > .5 * area(q)).flat() : mine; if (!near.length) return;
      f.ps = minus(union(f.ps, near), rest); cap += area(f.ps) - a0;
    });
    if (narrow(union(fl.filter(f => f.level === 0).flatMap(f => f.ps)))) return null;
    fl.filter(f => f.roof && is(f)).forEach(f => { const under = fl.filter(g => g.level === f.level - 1 && g.type === f.type && (!emp || g.use === f.use) && area(inter(g.ps, f.ps)) > .4 * area(f.ps)).flatMap(g => g.ps); if (under.length && f.level > base) { const a0 = area(f.ps); f.ps = roofOf(pl, under, sides); cap += area(f.ps) - a0; } });
    typ(floors0).filter(f => is(f) && !f.roof).forEach(f => { const n = (f.type === 'tower' ? pl.floors : Math.min(pl.floors, RULES.fabricMax)) - 1 - base; cap -= area(f.ps) * n; });
    upper.filter(f => !f.roof).forEach(f => { const n = (f.type === 'tower' ? pl.floors : Math.min(pl.floors, RULES.fabricMax)) - 1 - base; cap += area(f.ps) * n; });
    let fabricFloors = o.fabricFloors, towerFloors = o.towerFloors; const built = () => fl.reduce((s, f) => s + area(f.ps), 0);
    if (built() < R - 1) { // a little short: one more floor, where the plan allows it
      const tw = towerFloors && towerFloors.length && Math.max(...towerFloors) + 1 <= (towerFloors.length > 1 ? Math.min(pl.floors, RULES.gapTTextraFrom) : pl.floors), t = tw ? 'tower' : fabricFloors && fabricFloors + 1 <= Math.min(pl.floors, RULES.fabricMax) ? 'fabric' : null;
      if (emp || !t) return null;
      const add = []; fl.filter(f => f.type === t && f.roof).forEach(r => { fl.filter(g => g.type === t && !g.roof && g.level === r.level - 1 && area(inter(g.ps, r.ps)) > 1).forEach(g => { if (!add.some(x => x.ps === g.ps)) add.push({ ...g, level: r.level }); }); r.level++; });
      fl.push(...add); if (t === 'tower') towerFloors = towerFloors.map(n => n + 1); else fabricFloors++;
      if (built() < R - 1) return null;
    }
    return cap < R - 1 ? null : { floors: fl, sides, base, o: { capacity: cap, fabricFloors, towerFloors } };
  }
  // 6.11(3): at least 10% of the plot is planted. Counted: open ground, without the kindergarten yard, without the
  // setback along an active front (paved as part of the pavement) and without strips narrower than 2 m
  function gardenOf(pl, ground, yard) {
    const plot = [ringArea(pl.plot) < 0 ? pl.plot.slice().reverse() : pl.plot]; let free = minus(plot, union(ground, yard || []));
    pl.sides.filter(s => s.active).forEach(s => {
      const m = s.pts.slice(1).map((b, i) => [(s.pts[i][0] + b[0]) / 2, (s.pts[i][1] + b[1]) / 2]);
      const back = Math.max(...m.map(q => Math.min(...plot[0].map((p, i) => ptSeg(q, p, plot[0][(i + 1) % plot[0].length])))));
      if (back > .3 && back < 30) free = minus(free, minus(strip(s.pts, back + .3), pl.envs));
    });
    return { need: Math.round(RULES.garden * pl.area), free: Math.round(area(offset(offset(free, -1), 1))) };
  }
  function assignUses(pl, floors, uses) {
    const left = { com: uses.com || 0, pub: uses.pub || 0, emp: uses.emp || 0, res: uses.res || 0 }, order = ['com', 'pub', 'emp', 'res'];
    const out = [];
    const own = f => f.use === 'res' && f.level > 0 || f.use && f.type === 'fabric';
    floors.filter(own).forEach(f => { if (left[f.use] > 1 || f.type === 'fabric') { left[f.use] = Math.max(0, left[f.use] - area(f.ps)); f.done = true; out.push({ ...f }); } });
    const rest = floors.filter(f => !f.done).map(f => ({ ...f })).sort((a, b) => a.level - b.level);
    rest.filter(f => f.level === 0).forEach(f => { // shops: a strip along the street
      const a = area(f.ps); if (left.com < 1 || a < 1) return;
      if (left.com >= .8 * a) { out.push({ ...f, use: 'com' }); left.com = Math.max(0, left.com - a); f.ps = []; return; }
      let st = pl.sides.map((s, i) => i).filter(i => pl.sides[i].active); if (!st.length) st = pl.sides.map((s, i) => i).filter(i => pl.sides[i].street);
      let lo = 0, hi = 60; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; area(inter(f.ps, sideStrip(pl, st, m))) < left.com ? lo = m : hi = m; }
      const shop = inter(f.ps, sideStrip(pl, st, hi)), sa = area(shop);
      if (sa > 1) { out.push({ ...f, ps: shop, use: 'com' }); left.com -= Math.min(left.com, sa); f.ps = minus(f.ps, shop); }
    });
    if (pl.main !== 'pub') for (const lvl of [0, 1, 2, 3, 4, 5]) while (left.pub > 20) { // 6.2(7): public areas on the ground floor where possible, own entrance from the street
      const c = rest.filter(f => f.level === lvl).flatMap(f => parts(f.ps).map(b => ({ f, b, a: area(b) }))).filter(c => c.a > 60).sort((x, y) => (y.f.type === 'fabric') - (x.f.type === 'fabric') || y.a - x.a);
      if (!c.length) break;
      const big = c.find(x => x.a > 1.15 * left.pub), x = big || c[0], w = big ? slice(pl, x.b, area, left.pub, true) : x.b;
      out.push({ ...x.f, ps: w, use: 'pub', built: true }); left.pub = Math.max(0, left.pub - area(w)); x.f.ps = minus(x.f.ps, w);
    }
    rest.forEach(f => {
      let a = area(f.ps); if (a < 1) return; const ps = f.ps;
      const prefer = f.use && left[f.use] > 1 ? f.use : null;
      let u = prefer, take = a;
      if (!u) { const got = {}; let q = a; for (const k of order) { const t = Math.min(q, left[k]); if (t > 0) got[k] = t; q -= t; } u = Object.keys(got).sort((x, y) => got[y] - got[x])[0] || (left.res ? 'res' : pl.main); for (const k in got) left[k] -= got[k]; }
      else { const t = Math.min(take, left[u]); left[u] -= t; take -= t; for (const k of order) { const m = Math.min(take, left[k]); left[k] -= m; take -= m; } }
      out.push({ ...f, ps, use: u });
    });
    return out;
  }

  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const NAMES = {  bar: 'בניין לאורך הרחוב', L: 'בניין פינתי (ר)', U: 'בניין בצורת ח', ring: 'בניין היקפי סביב חצר', split: 'בניינים מקבילים, הצד הצר לרחוב' };

  function finish(pl, A, o) {
    const R = sum(pl.uses), front = contact(pl, union(o.floors.filter(f => f.level === 0).flatMap(f => f.ps)), true), notes = [];
    let ground = union(o.floors.filter(f => f.level === 0).flatMap(f => f.ps));
    const split = o.key === 'tower' ? { floors: o.floors } : separateUses(pl, o.floors.map(f => ({ ...f })));
    const sb = o.capacity >= R - 1 ? frontSetback(pl, A, o, split.floors, R) : null;
    if (sb) { split.floors = sb.floors; o = { ...o, ...sb.o }; ground = union(split.floors.filter(f => f.level === 0).flatMap(f => f.ps)); }
    const over = Math.max(0, R - o.capacity);
    const util = R / o.capacity;
    if (over > 1) {
      const n = Math.max(o.fabricFloors || 0, ...(o.towerFloors || []));
      notes.push(['bad', `${o.towerFloors ? 'במגדל' : 'בבנייה מרקמית'} מותר כאן עד ${o.towerFloors ? pl.floors : o.capFloors} קומות. כדי להכניס את כל הזכויות צריך ${n}, ולכן כ־${fmt(over / 100) === '0' ? fmt(over) : fmt(Math.round(over / 100) * 100)} מ"ר נשארים בחוץ (באדום)`]);
    }
    const wall = pl.main === 'pub' ? RULES.frontPub : RULES.front;
    if (front.share < wall - .005) notes.push(['warn', `דופן רחוב בנויה רק ב־${Math.round(front.share * 100)}% מקו הבניין הקדמי (נדרש ${Math.round(wall * 100)}%)`]);
    const holes = ground.filter(r => ringArea(r) < 0).map(r => [r.slice().reverse()]);
    const court = holes.length ? Math.min(...holes.map(width)) : null;
    if (court !== null && court < RULES.gapFF) notes.push(['warn', `החצר הפנימית צרה מדי: כ־${court.toFixed(0)} מ' (פחות מ־${RULES.gapFF} מ')`]);
    else if (court !== null) notes.push(['info', `חצר פנימית ברוחב של כ־${court.toFixed(0)} מ'`]);
    if (over <= 1 && util > RESERVE) notes.push(['warn', `כמעט בלי רזרבה: ${Math.round(util * 100)}% מהקיבולת המרבית`]);
    (o.notes || []).forEach(n => notes.push(n));
    if (sb) notes.push(['info', `הקומות שמעל ${sb.base === 1 ? 'הקרקע' : 'המסד'} נסוגות ${RULES.balcony} מ' מהרחוב שבו קו הבניין יושב על קו המגרש, כדי שיהיה מקום למרפסות`]);
    if (split.note) notes.push(['info', split.note]);
    const floors = fitTop(pl, assignUses(pl, split.floors, pl.uses), pl.uses);
    { // the number of floors as drawn: some of the towers may have become lower
      const top = t => Math.max(0, ...floors.filter(f => f.type === t).map(f => f.level + 1)), tw = floors.filter(f => f.type === 'tower'), low = Math.min(...tw.map(f => f.level));
      const each = tw.filter(f => f.level === low).flatMap(f => parts(f.ps)).map(q => Math.max(...tw.filter(f => area(inter(f.ps, q)) > 1).map(f => f.level + 1))).sort((x, y) => y - x);
      if (o.fabricFloors) o = { ...o, fabricFloors: top('fabric') }; if (o.towerFloors && each.length === o.towerFloors.length) o = { ...o, towerFloors: each };
    }
    const pubF = floors.filter(f => f.built), pub0 = pubF.filter(f => f.level === 0).flatMap(f => f.ps); let yard = null;
    if (pubF.length) {
      let t = `שטחי הציבור (${fmt(pl.uses.pub)} מ"ר) בקומת הקרקע${pubF.some(f => f.level) ? (pubF.some(f => f.level > 1) ? ' ובקומות שמעליה' : ' ובקומה שמעליה') : ''}`;
      if (pl.uses.pub <= 700 && pl.uses.res && pub0.length) { // 310 or 540 m2 next to homes: a kindergarten, with a yard of about the same size (assumption)
        const free = minus(pl.envs, ground), want = pl.uses.pub, at = r => { const q = parts(inter(offset(pub0, r), free)).sort((x, y) => area(y) - area(x))[0]; return q || []; };
        let lo = 0, hi = 45; if (area(at(hi)) >= .95 * want) { for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; area(at(m)) < want ? lo = m : hi = m; } yard = at(hi); }
        t = `גן ילדים (${fmt(want)} מ"ר) בקומת הקרקע` + (yard ? ` עם חצר צמודה של כ־${fmt(area(yard))} מ"ר` : ', בלי מקום לחצר צמודה בתוך קווי הבניין' + (RULES.unread ? '' : '. התקנון מתיר חצר גם על גג'));
      }
      notes.push(['info', t]);
    }
    const garden = gardenOf(pl, ground, yard);
    if (garden.free < garden.need) notes.push(['warn', `אין מספיק מקום לגינון: פנויים כ־${fmt(garden.free)} מ"ר, ונדרשים לפחות ${fmt(garden.need)} מ"ר (${Math.round(RULES.garden * 100)}% מהמגרש)`]);
    const shared = /מגורים/.test(pl.landuse) || RULES.sharedPlots.includes(pl.id) ? RULES.shared * o.buildings : 0; // table 5 note 4
    const emp = (pl.uses.emp || 0) > 0, hf = f => f.level === 0 ? A.hGround : emp && f.level < RULES.podium ? A.hEmp : f.use === 'emp' ? A.hEmp : A.hRes;
    // height per level is common to the whole plot so floors of adjacent parts line up
    const H = []; floors.forEach(f => { H[f.level] = Math.max(H[f.level] || 0, hf(f)); });
    const Z = [0]; H.forEach((h, i) => Z[i + 1] = Z[i] + h);
    floors.forEach(f => { f.z = Z[f.level]; f.h = H[f.level]; });
    let limitH = 0; for (let i = 0; i < o.capFloors; i++) limitH += H[i] || (pl.main === 'emp' ? A.hEmp : A.hRes);
    // height above sea level (section 6.5); the 120 m line does not change the verdict, it is a permit condition
    const height = Math.max(...floors.map(f => f.z + f.h)), known = typeof pl.ground === 'number', asl = known ? pl.ground + height : null, least = known ? asl : height;
    if (least > RULES.aslMax) notes.push(['bad', `עובר את הגובה המרבי: ${known ? 'כ־' + Math.round(asl) : 'יותר מ־' + Math.round(height)} מ' מעל פני הים (מותר ${RULES.aslMax} מ')`]);
    const tooHigh = pl.maxH && height > pl.maxH + .05; // some plans limit the height above the entrance instead
    if (tooHigh) notes.push(['bad', `עובר את הגובה המרבי: כ־${height.toFixed(1)} מ' מעל הכניסה (מותר ${pl.maxH} מ')`]);
    if (least > RULES.aslCond && least <= RULES.aslMax) notes.push(['cond', `${known ? 'כ־' + Math.round(asl) + " מ' מעל פני הים. " : ''}${RULES.unread ? `מעל ${RULES.aslCond} מ' מעל פני הים היתר הבנייה מותנה בתנאי שבתקנון` : `מעל 120 מ' מעל פני הים ההיתר מותנה בהפסקת הפעילות בשדה התעופה בהרצליה`}`]);
    if (known) for (const line of [RULES.aslCond, RULES.aslMax]) if (Math.abs(asl - line) <= 5) notes.push(['cond', `קרוב לסף של ${line} מ': גובה הקרקע ידוע בדיוק של כמה מטרים, כדאי לבדוק מול המדידה`]);
    return {
      setback: sb ? { sides: sb.sides, base: sb.base } : null, yard, garden, shared, asl, key: o.key, title: o.title, sub: o.sub, limitH, capFloors: o.capFloors, floors, notes, over: Math.round(over), util, front: front.share,
      status: over > 1 || least > RULES.aslMax || tooHigh ? 'bad' : notes.some(n => n[0] === 'warn') ? 'warn' : 'ok',
      buildings: o.buildings, fabricFloors: o.fabricFloors || 0, towerFloors: o.towerFloors || [], coverage: area(ground) / pl.area,
      open: pl.area - area(ground), height, built: floors.reduce((s, f) => s + area(f.ps), 0)
    };
  }
  const fmt = n => Math.round(n).toLocaleString('en-US');

  function fabricAlt(pl, A, opt, key, title) {
    const cap = Math.min(pl.floors, RULES.fabricMax), R = sum(pl.uses), a = area(opt.fp), ra = area(roofOf(pl, opt.fp));
    const wide = widen(pl, opt.fp, R, floorsFor(R, a, ra), cap), n = floorsFor(R, a, ra) - (wide ? 1 : 0);
    const fp = wide || (n === 1 && R < a ? parts(opt.fp).flatMap(q => cutTo(pl, q, area(q) * R / a)) : opt.fp); // one floor is enough: the building itself is smaller
    return finish(pl, A, { key, title, sub: opt.sub || NAMES[opt.name], capFloors: cap, capacity: capOf(cap, a, ra), floors: stack(pl, fp, n, R, cap, 'fabric'), buildings: parts(fp).length, fabricFloors: n });
  }

  function towersAlt(pl, A) {
    const R = sum(pl.uses), emp = pl.uses.emp || 0, res = pl.uses.res || 0, N = pl.floors;
    const pod = emp ? podium(pl, A) : [];
    const nonres = R - res; let best = null;
    const TA = p => [p, RULES.roof * p];
    for (let kE = emp ? 1 : 0; kE <= (emp ? 5 : 0); kE++) for (let kR = res ? 1 : 0; kR <= (res ? 5 : 0); kR++) {
      if (kE + kR === 0) continue;
      // podium holds shops, public uses and part of the offices
      const podA = area(pod) * RULES.podium, base = emp ? RULES.podium : 0;
      const needE = Math.max(0, nonres - podA) / (kE || 1), needR = (emp ? res : R) / (kR || 1);
      const fE = kE ? base + floorsFor(needE, ...TA(A.plateEmp)) : 0, fR = kR ? base + floorsFor(needR, ...TA(A.plateRes)) : 0;
      const list = [...Array(kE).fill({ plate: A.plateEmp, floors: Math.min(fE, N), want: fE, use: 'emp' }), ...Array(kR).fill({ plate: A.plateRes, floors: Math.min(fR, N), want: fR, use: 'res' })];
      const rects = placeTowers(pl, list); if (!rects) continue;
      const exc = kE * Math.max(0, fE - N) * A.plateEmp + kR * Math.max(0, fR - N) * A.plateRes;
      if (!best || exc < best.exc) best = { list, rects, exc, podA, base };
      if (exc === 0) { kE = 99; break; }
    }
    if (!best) return { key: 'tower', title: 'מגדלי', impossible: 'אין בין קווי הבניין מקום לקומת מגדל בגודל הזה' };
    const floors = [], podFp = pod.length ? union(pod, best.rects) : [];
    if (podFp.length) for (let i = 0; i < RULES.podium; i++) floors.push({ level: i, ps: podFp, type: 'podium', over: false });
    let cap = area(podFp) * RULES.podium;
    best.list.forEach((t, i) => {
      stack(pl, [best.rects[i]], t.want - best.base, 0, N - best.base, 'tower').forEach(f => floors.push({ ...f, level: f.level + best.base, use: t.use }));
      cap += capOf(N - best.base, area([best.rects[i]]), area(roofOf(pl, [best.rects[i]])));
    });
    const k = best.list.length;
    // capacity is only meaningful when every use fits in its own towers
    const o = finish(pl, A, { key: 'tower', title: 'מגדלי', sub: (k === 1 ? 'מגדל אחד' : `${k} מגדלים`) + (pod.length ? ` מעל מסד של ${RULES.podium === 1 ? 'קומה אחת' : RULES.podium + ' קומות'}` : ''), capFloors: N, capacity: best.exc ? R - best.exc : cap, floors, buildings: k, towerFloors: best.list.map(t => t.want) });
    return o;
  }

  const minor = pl => Math.min(pl.uses.res || 0, pl.uses.emp || 0); // the use that needs a fabric building of its own
  function mixedAlt(pl, A) {
    const R = sum(pl.uses), N = pl.floors, plate = (pl.uses.emp || 0) > R / 2 ? A.plateEmp : A.plateRes, opts = fabricOptions(pl, A).filter(o => o.name !== 'bar'), raw = clean(sideStrip(pl, pl.sides.map((q, i) => i), depthOf(pl, A)), 6, 150);
    if (!opts.some(o => o.name === 'ring')) opts.push({ name: 'ring', fp: raw }); // the tower may close the narrow court
    let best = null;
    for (const k of [1, 2]) for (const h of [8, 9, 10, 7, 6, 5, 4].filter(x => x <= RULES.fabricMax)) for (const op of opts) {
      const rects = memo(k); if (!rects) continue;
      let fab = clean(minus(op.fp, rects), 8, 250); if (area(fab) < 250) continue;
      const both = union(fab, rects), whole = tidy(both); if (!whole) continue; // the court is judged together with the tower
      const filled = area(whole) - area(both) > 1; if (filled) fab = clean(minus(whole, rects), 8, 250);
      const fa = area(fab);
      const fr = area(roofOf(pl, fab)), ta = rects.reduce((s, r) => s + area([r]), 0), tr = rects.reduce((s, r) => s + area(roofOf(pl, [r])), 0);
      const n = floorsFor(R - capOf(h, fa, fr), ta, tr);
      // a tower should read as a tower; the ideal is about 20 floors with a fabric of 8
      if (n < h + 4 && best) continue;
      const pen = Math.max(0, n - N) * 100 + (n < h + 4 ? 60 : 0) + Math.abs(h - 8) * 2 + (k - 1) * 12 + (n > .9 * N ? 6 : 0) + (op.name === 'ring' ? 3 : 0) + (capOf(h, fa, fr) - fa < minor(pl) ? 50 : 0) + ((fa + ta) * 2 - minor(pl) / h < (pl.uses.com || 0) + (pl.uses.pub || 0) ? 40 : 0); // shops and public areas need a wide base
      if (!best || pen < best.pen) best = { filled, pen, k, h, op, rects, fab, fa, fr, ta, tr, n };
    }
    function memo(k) { memo.c = memo.c || {}; return k in memo.c ? memo.c[k] : memo.c[k] = placeTowers(pl, Array(k).fill({ plate, floors: N })); }
    if (!best) return { key: 'mixed', title: 'מעורב', impossible: 'אין בין קווי הבניין מקום למגדל ולבניין מרקמי צמוד בלי חצר צרה מ־' + RULES.gapFF + ' מ\'' };
    const floors = stack(pl, best.fab, best.h, 0, RULES.fabricMax, 'fabric');
    best.rects.forEach(r => floors.push(...stack(pl, [r], best.n, 0, N, 'tower')));
    return finish(pl, A, {
      notes: best.filled ? [['warn', 'בניין עמוק במיוחד: לחלק מהשטח בקומה אין חזית לאור']] : [],
      key: 'mixed', title: 'מעורב', sub: `${best.k === 1 ? 'מגדל אחד' : 'שני מגדלים'} צמוד${best.k === 1 ? '' : 'ים'} לבנייה מרקמית`,
      capFloors: N, capacity: capOf(RULES.fabricMax, best.fa, best.fr) + capOf(N, best.ta, best.tr), floors, buildings: best.k + parts(best.fab).length, fabricFloors: best.h, towerFloors: Array(best.k).fill(best.n)
    });
  }

  // cuts that split a long street wall into separate buildings of up to about 60 m
  function cuts(pl, fp, D, lead) {
    const out = [];
    pl.sides.forEach((s, j) => {
      const seg = s.pts.slice(1).map((q, i) => [s.pts[i], q, Math.hypot(q[0] - s.pts[i][0], q[1] - s.pts[i][1])]), L = seg.reduce((m, q) => m + q[2], 0);
      const k = Math.max(Math.ceil(L / 60) - 1, j === lead ? 1 : 0), gap = RULES.gapFF + 2;
      for (let i = 1; i <= k; i++) { // perpendicular to the wall at that point, just as deep as the building
        let t = L * i / (k + 1), n = 0; while (n < seg.length - 1 && t > seg[n][2]) t -= seg[n++][2];
        out.push(...inter([towerRect({ pts: [seg[n][0], seg[n][1]] }, t - gap / 2, gap, D + 1.5)], [pl.envs[s.ring]]));
      }
    });
    return out;
  }
  function cornersOption(pl, A) { // no towers: the street wall is cut into separate, mostly L-shaped buildings
    const cap = Math.min(pl.floors, RULES.fabricMax), R = sum(pl.uses), D = depthOf(pl, A);
    const lead = pl.sides.reduce((m, s, i) => { const q = pl.sides[m]; return (s.street - q.street || s.len - q.len) > 0 ? i : m; }, 0); let last = null;
    for (const op of fabricOptions(pl, A)) {
      if (op.name === 'L' || op.name === 'bar') continue;
      const fp = clean(minus(op.fp, cuts(pl, op.fp, D, lead)), 8, 300), b = parts(fp);
      if (b.length < 2 || minGap(b.map(q => q[0])) < RULES.gapFF - .05 || narrow(fp)) continue;
      last = { name: 'corners', fp, sub: `${b.length} בניינים סביב חצר פתוחה` }; if (capOf(cap, area(fp), area(roofOf(pl, fp))) >= R) break;
    }
    return last;
  }
  // Parallel buildings inside the building lines, whatever the plot's shape (2050/315: a deep L-shaped school plot with a short street side).
  // Tried when no other layout without towers holds the rights with some reserve, or when none of several buildings holds them: buildings of up to 60 m if they do, then the fewest; otherwise the ones that hold most.
  function rowsOption(pl, A) {
    const cap = Math.min(pl.floors, RULES.fabricMax), R = sum(pl.uses), D = depthOf(pl, A), g = RULES.gapFF, seen = new Set(); let best = null;
    pl.sides.forEach(s => {
      const a = s.pts[0], b = s.pts[s.pts.length - 1], t0 = Math.atan2(b[1] - a[1], b[0] - a[0]);
      [t0, t0 + Math.PI / 2].forEach(t => {
        const key = Math.round((t * 180 / Math.PI + 360) % 180) % 180; if (seen.has(key)) return; seen.add(key);
        const u = [Math.cos(t), Math.sin(t)], P = pl.envs.flat().map(p => p[0] * u[0] + p[1] * u[1]), Q = pl.envs.flat().map(p => p[1] * u[0] - p[0] * u[1]), lo = Math.min(...P), hi = Math.max(...P), q0 = Math.min(...Q) - 5, q1 = Math.max(...Q) + 5;
        const at = (x, y) => [x * u[0] - y * u[1], x * u[1] + y * u[0]], L = hi - lo, kMax = Math.floor((L + g) / (D + g) + 1e-6);
        for (let k = 2; k <= kMax; k++) for (const [from, step] of [[lo, (L - D) / (k - 1)], [lo, D + g], [hi - k * D - (k - 1) * g, D + g]]) {
          const bars = []; for (let i = 0; i < k; i++) { const x = from + i * step; bars.push([at(x, q0), at(x + D, q0), at(x + D, q1), at(x, q1)]); }
          const whole = clean(inter(bars, pl.envs), 12, 300), slots = []; // the same rows, cut into buildings of up to about 60 m
          parts(whole).forEach(q => {
            const m = q[0].map(p => p[1] * u[0] - p[0] * u[1]), w = q[0].map(p => p[0] * u[0] + p[1] * u[1]), v0 = Math.min(...m), len = Math.max(...m) - v0, c = Math.ceil((len + g) / (60 + g) - .02), one = (len - (c - 1) * g) / c, x0 = Math.min(...w) - .5, x1 = Math.max(...w) + .5;
            for (let i = 1; i < c; i++) { const y = v0 + i * one + (i - 1) * g; slots.push([at(x0, y), at(x1, y), at(x1, y + g), at(x0, y + g)]); }
          });
          for (const fp of slots.length ? [clean(minus(whole, slots), 12, 300), whole] : [whole]) {
            const n = parts(fp), long = slots.length && fp === whole ? 1 : 0; if (n.length < 2 || minGap(n.map(q => q[0])) < g - .05) continue;
            const c = capOf(cap, area(fp), area(roofOf(pl, fp))), ok = c * RESERVE >= R, now = { ok, long, c, n: n.length, a: area(fp), fp };
            if (!best || (ok !== best.ok ? ok : !ok ? c > best.c : (long - best.long || n.length - best.n || now.a - best.a) < 0)) best = now;
          }
        }
      });
    });
    return best && { name: 'rows', fp: best.fp, sub: `${best.n} בניינים ב${best.long ? 'שורות ארוכות' : 'שורות מקבילות'}` };
  }
  function separateAlt(pl, A) { // free-standing towers and fabric buildings, like most planners draw large plots
    const R = sum(pl.uses), N = pl.floors, plate = (pl.uses.emp || 0) > R / 2 ? A.plateEmp : A.plateRes, D = depthOf(pl, A), all = fabricOptions(pl, A), opts = all.length > 1 ? all.filter(o => o.name !== 'bar') : all;
    let best = null;
    for (const k of [1, 2, 3]) {
      const rects = placeTowers(pl, Array(k).fill({ plate, floors: Math.min(N, 25) })); if (!rects) break;
      const keep = rects.flatMap(r => offset([r], RULES.gapFT + .1));
      for (const op of opts) {
        // a cut is not needed where a tower already breaks the wall
        const cut = cuts(pl, op.fp, D).filter(c => area(inter([c], keep)) < .2 * Math.abs(ringArea(c)));
        const fab = clean(minus(minus(op.fp, keep), cut), 8, 300), bl = parts(fab), fa = area(fab); if (!bl.length) continue;
        if (minGap(bl.map(b => b[0])) < RULES.gapFF - .05 || narrow(union(fab, rects))) continue;
        const fr = area(roofOf(pl, fab)), ta = rects.reduce((s, r) => s + area([r]), 0), tr = rects.reduce((s, r) => s + area(roofOf(pl, [r])), 0);
        for (const h of [8, 9, 10, 7, 6, 5].filter(x => x <= RULES.fabricMax)) {
          const n = floorsFor(R - capOf(h, fa, fr), ta, tr);
          const need = k > 1 ? RULES.gapTT + Math.max(0, Math.min(n, N) - RULES.gapTTextraFrom) : 0;
          if (k > 1 && minGap(rects) < need - .05) continue;
          const pen = Math.max(0, n - N) * 100 + (n < h + 4 ? 60 : 0) + Math.abs(h - 8) * 2 + Math.max(0, n - 22) * 2 + k * 3 + (contact(pl, fab.concat(rects), true).share < RULES.front ? 25 : 0) + (capOf(h, fa, fr) - fa < minor(pl) ? 50 : 0);
          if (!best || pen < best.pen) best = { pen, k, h, rects, fab, fa, fr, ta, tr, n, m: bl.length };
        }
      }
    }
    if (!best) return { key: 'sep', title: 'בניינים נפרדים', impossible: 'אין בין קווי הבניין מקום למגדל ולבניין מרקמי במרחק ' + RULES.gapFT + ' מ\' זה מזה' };
    const floors = stack(pl, best.fab, best.h, 0, RULES.fabricMax, 'fabric');
    best.rects.forEach(r => floors.push(...stack(pl, [r], best.n, 0, N, 'tower')));
    return finish(pl, A, {
      key: 'sep', title: 'בניינים נפרדים', sub: `${best.k === 1 ? 'מגדל אחד' : best.k + ' מגדלים'} ו${best.m === 1 ? 'בניין מרקמי אחד' : '־' + best.m + ' בניינים מרקמיים'}`,
      notes: pl.uses.emp && RULES.podiumMust ? [['warn', `בתא שטח עם תעסוקה התקנון דורש מסד רציף של ${RULES.podium === 1 ? 'קומה אחת' : RULES.podium + ' קומות'} לפחות, וכאן אין מסד`]] : [],
      capFloors: N, capacity: capOf(RULES.fabricMax, best.fa, best.fr) + capOf(N, best.ta, best.tr), floors, buildings: best.k + best.m, fabricFloors: best.h, towerFloors: Array(best.k).fill(best.n)
    });
  }
  function minGap(rings) { let m = 1e9; for (let i = 0; i < rings.length; i++) for (let j = i + 1; j < rings.length; j++) m = Math.min(m, dist(rings[i], rings[j])); return m; }

  // when the default tower floor is too small for the rights, try a larger one before calling it "does not fit"
  function grow(make, pl, A) {
    const first = make(pl, A); if (!first.impossible && first.over <= 1) return first;
    for (const k of [1.25, 1.5, 1.75, 2]) {
      const B = { ...A, plateRes: Math.round(A.plateRes * k / 50) * 50, plateEmp: Math.round(A.plateEmp * k / 50) * 50 }, r = make(pl, B);
      if (r.impossible || r.over > 1) continue;
      const res = r.floors.some(f => f.type === 'tower' && Math.abs(area(f.ps) - B.plateRes) < 5);
      r.notes.push(['warn', `נכנס רק עם קומת מגדל גדולה: כ־${fmt(res ? B.plateRes : B.plateEmp)} מ"ר במקום ${fmt(res ? A.plateRes : A.plateEmp)}`]);
      if (r.status === 'ok') r.status = 'warn';
      return r;
    }
    return first;
  }

  // balconies (section 6.1): up to 2 m past the front building line, never past the plot line; elsewhere inside the building lines
  function addBalconies(pl, a) {
    if (a.impossible || !pl.balc) return a;
    const st = pl.sides.map((s, i) => i).filter(i => RULES.balconyOut && (RULES.balconyAll || pl.sides[i].street)), D = RULES.balcony, ccw = r => ringArea(r) < 0 ? r.slice().reverse() : r, plot = [ccw(pl.plot)];
    const zone = st.reduce((u, i) => union(u, inter(plot, strip(pl.sides[i].pts, D))), inter(plot, pl.envs.map(ccw)));
    const lv = {}; a.floors.forEach(f => (lv[f.level] = lv[f.level] || []).push(f));
    const res = a.floors.filter(f => f.use === 'res' && f.level > 0 && !f.roof), cache = []; // the set-back roof floor has its own terrace
    const slots = (f, q) => { // q = share of the facade that carries balconies, one every 8 m
      const all = lv[f.level], hit = cache.find(c => c.q === q && c.ps === f.ps && c.n === all.length && all.every((x, i) => x.ps === c.all[i])); if (hit) return hit.out;
      const solid = union(all.flatMap(x => x.ps)), rects = [], court = solid.filter(r => ringArea(r) < 0).map(ccw); // none inside a closed courtyard
      parts(f.ps).forEach(b => {
        const far = all.flatMap(x => parts(x.ps)).filter(o => o[0] !== b[0] && dist(o[0], b[0]) > 1).flatMap(o => offset([o[0]], RULES.gapFF - .05)), mine = [];
        b.forEach(r => r.forEach((p, i) => {
          const n = r[(i + 1) % r.length], L = Math.hypot(n[0] - p[0], n[1] - p[1]); if (L < 3) return;
          const k = Math.max(1, Math.round(L / 8)), w = L / k * q, u = [(n[0] - p[0]) / L, (n[1] - p[1]) / L];
          for (let j = 0; j < k; j++) { const t = L / k * (j + .5) - w / 2, A0 = [p[0] + u[0] * t, p[1] + u[1] * t], B0 = [A0[0] + u[0] * w, A0[1] + u[1] * w], v = [u[1] * D, -u[0] * D]; mine.push(ccw([A0, B0, [B0[0] + v[0], B0[1] + v[1]], [A0[0] + v[0], A0[1] + v[1]]])); }
        }));
        rects.push(...minus(inter(union(mine), zone), far));
      });
      const out = minus(union(rects), solid.concat(court)); cache.push({ q, ps: f.ps, n: all.length, all: all.map(x => x.ps), out }); return out;
    };
    const avail = res.reduce((s, f) => s + area(slots(f, 1)), 0); if (avail < 1) { a.notes.push(['cond', 'אין מקום למרפסות: אין לקומות המגורים חזית מתאימה מחוץ לחצר הפנימית']); return a; }
    const q = Math.min(1, pl.balc / avail);
    a.balconies = res.map(f => ({ level: f.level, z: f.z, ps: slots(f, q) })).filter(b => b.ps.length);
    a.balc = { need: pl.balc, avail: Math.round(avail), share: pl.balc / avail, drawn: Math.round(a.balconies.reduce((s, b) => s + area(b.ps), 0)) };
    a.notes.push(a.balc.share > 1 ? ['cond', `המרפסות לא נכנסות במלואן בעומק ${RULES.balcony} מ', בלי החצר הפנימית וקומת הגג: יש מקום לכ־${fmt(avail)} מ"ר מתוך ${fmt(pl.balc)}`] : ['info', `המרפסות תופסות כ־${Math.round(a.balc.share * 100)}% מאורך החזיתות שמותר להצמיד אליהן מרפסת`]);
    return a;
  }

  // ---------- schematic typical floor: cores of a fixed size, homes around them. No rooms.
  // Affects the drawing only, never whether the rights fit. Sizes were measured on building annexes: knowledge/צורת הגרעין - ממצאים.md
  const FLAT = { facade: 6, front: 3, mostLarge: 8, reach: 8, miss: 1.5, apart: 3, wide: 9, compact: 35, perSmall: 4, perLarge: 6, most: 6, door: .9, hall: 1.5, longHall: 10, deep: 11, share: 1 / 3 };
  // the size goes by the height of the building, not by its type; the slider changes the area, the proportions stay
  function coreSize(floors, A) {
    const big = floors > A.coreFloors, k = Math.sqrt(big ? A.coreTower / (11.5 * 9.5) : A.coreFabric / (7 * 6.5));
    return { big, L: (big ? 11.5 : 7) * k, W: (big ? 9.5 : 6.5) * k };
  }
  // one core per 4 homes (per 6 above the height limit); a compact floor of up to 6 homes keeps one
  const coresOf = (n, len, big) => !big && n <= FLAT.most && len <= FLAT.compact ? 1 : Math.max(1, Math.round(n / (big ? FLAT.perLarge : FLAT.perSmall)));
  function longSide(ring) { // of the smallest rectangle around the building
    let best = [1e9, 0]; ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1) return; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], s = ring.map(p => p[0] * u[0] + p[1] * u[1]), t = ring.map(p => p[1] * u[0] - p[0] * u[1]);
      const x = Math.max(...s) - Math.min(...s), y = Math.max(...t) - Math.min(...t); if (x * y < best[0]) best = [x * y, Math.max(x, y)];
    }); return best[1];
  }
  const boxAt = (c, u, a, b) => [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => [c[0] + u[0] * x - u[1] * y, c[1] + u[1] * x + u[0] * y]); // counter-clockwise
  const inBox = (p, k, m) => Math.abs((p[0] - k.c[0]) * k.u[0] + (p[1] - k.c[1]) * k.u[1]) <= k.a + m && Math.abs((p[1] - k.c[1]) * k.u[0] - (p[0] - k.c[0]) * k.u[1]) <= k.b + m;
  const within = (p, b) => inside(p, b[0]) && !b.slice(1).some(h => inside(p, h));

  // The facade as points about a metre apart. Every spot of the floor belongs to its nearest facade point, so party walls stand
  // square to the facade and meet in the middle of the building. A home = a run of neighbouring points.
  function facadeOf(b, neigh) {
    const S = [], turn = [];
    b.forEach((r0, ring) => {
      const r = []; r0.forEach(p => { if (!r.length || Math.hypot(p[0] - r[r.length - 1][0], p[1] - r[r.length - 1][1]) > .05) r.push(p); }); while (r.length > 3 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) <= .05) r.pop();
      const n = r.length, from = S.length;
      r.forEach((p, e) => {
        const q = r[(e + 1) % n], z = r[(e + n - 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], w = Math.atan2(p[1] - z[1], p[0] - z[0]), k = Math.max(1, Math.round(L)), len = L / k;
        let bend = Math.atan2(u[1], u[0]) - w; bend = Math.atan2(Math.sin(bend), Math.cos(bend));
        for (let i = 0; i < k; i++) {
          const m = [p[0] + u[0] * (i + .5) * len, p[1] + u[1] * (i + .5) * len], o = [m[0] + u[1] * .4, m[1] - u[0] * .4];
          S.push({ p: m, u, v: [-u[1], u[0]], len, ring, edge: ring + '/' + e, bend: i ? 0 : Math.abs(bend), lit: !neigh.some(x => within(o, x)), deep: 0 });
        }
      });
      turn.push([from, S.length]);
    });
    return { S, rings: turn };
  }
  function gridOf(b, S) { // sample spots of the floor, each with its nearest facade point and the nearest one on a facing wall
    const xs = b[0].map(p => p[0]), ys = b[0].map(p => p[1]), g = Math.max(.8, Math.sqrt(area(b) / 1200)), x0 = Math.min(...xs), y0 = Math.min(...ys), P = [];
    for (let x = x0 + g / 2; x < Math.max(...xs); x += g) for (let y = y0 + g / 2; y < Math.max(...ys); y += g) {
      if (!within([x, y], b)) continue; let i0 = 0, d0 = 1e9;
      for (let i = 0; i < S.length; i++) { const d = (S[i].p[0] - x) ** 2 + (S[i].p[1] - y) ** 2; if (d < d0) { d0 = d; i0 = i; } }
      P.push({ 0: x, 1: y, own: i0, d: Math.sqrt(d0), far: -1 }); S[i0].deep = Math.max(S[i0].deep, Math.sqrt(d0));
    }
    const top = {}; S.forEach(s => { top[s.edge] = Math.max(top[s.edge] || 0, s.deep); }); S.forEach(s => { s.skew = top[s.edge] ? 1 - s.deep / top[s.edge] : 1; });
    return { P, one: area(b) / Math.max(1, P.length) };
  }
  const facing = (a, b) => a.v[0] * b.v[0] + a.v[1] * b.v[1] < -.3;
  function farOf(p, S, own, blocked) { let i0 = -1, d0 = 1e9; for (let i = 0; i < S.length; i++) if (!blocked[i] && facing(S[own], S[i])) { const d = (S[i].p[0] - p[0]) ** 2 + (S[i].p[1] - p[1]) ** 2; if (d < d0) { d0 = d; i0 = i; } } return i0; }

  // k homes along the facade: cuts[] between points. Minimises uneven sizes, short facades, homes away from every core and slanted walls
  function cutHomes(F, G, K, n, small, starts, quick) {
    const { S } = F, N = S.length, blocked = S.map(s => K.some(k => inBox([s.p[0] + s.v[0] * .5, s.p[1] + s.v[1] * .5], k, 0))), w = new Float64Array(N), near = new Uint8Array(N);
    G.P.forEach(p => { if (K.some(k => inBox(p, k, 0))) return; let i = p.own; if (blocked[i]) { if (p.far < 0 || blocked[p.far]) p.far = farOf(p, S, i, blocked); i = p.far; if (i < 0) return; } w[i] += G.one; if (K.some(k => inBox(p, k, .6 + Math.sqrt(G.one) / 2))) near[i] = 1; });
    const seq = [], wall = [0]; // wall[j]: cost of a party wall before seq[j]; -1 = must be cut (a core or another ring lies between)
    F.rings.forEach(([a, z], r) => {
      const m = z - a; let s = -1; for (let i = 0; i < m && s < 0; i++) if (blocked[a + i] && !blocked[a + (i + 1) % m]) s = i + 1; const open = s < 0; if (open) s = starts[r] || 0;
      let gap = true; for (let i = 0; i < m; i++) { const x = a + (s + i) % m, y = a + (s + i + m - 1) % m; if (blocked[x]) { gap = true; continue; } wall[seq.length] = gap ? -1 : S[x].bend > .5 ? 1e9 : Math.min(S[x].skew, S[y].skew) * 1.6 + (S[x].bend > .15 ? .2 : 0); seq.push(x); gap = false; }
    });
    const M = seq.length, cum = new Float64Array(M + 1); for (let i = 0; i < M; i++) cum[i + 1] = cum[i] + w[seq[i]];
    if (quick) { // only the cost, for comparing places of cores: the number of homes is left free and a wrong number is charged
      const one = cum[M] / n, c = new Float64Array(M + 1).fill(1e12), k = new Int16Array(M + 1); c[0] = 0;
      for (let b = 1; b <= M; b++) {
        if (b < M && wall[b] > 1e8) continue; let lit = 0, tch = 0; const end = b < M && wall[b] > 0 ? wall[b] : 0;
        for (let a = b - 1; a >= 0; a--) {
          const q = seq[a]; if (S[q].lit) lit += S[q].len; tch |= near[q]; const ar = cum[b] - cum[a]; if (ar > 2.2 * one) break;
          if (!(wall[a] > 1e8) && ar > .3 * one) { const v = c[a] + end + (lit < FLAT.facade ? 4 + (FLAT.facade - lit) : 0) + (tch || !K.length ? 0 : FLAT.miss) + 8 * (ar / one - 1) ** 2; if (v < c[b]) { c[b] = v; k[b] = k[a] + 1; } }
          if (wall[a] === -1) { if ((b === M || wall[b] === -1) && ar < .6 * one && c[a] + 2 < c[b]) { c[b] = c[a] + 2; k[b] = k[a]; } break; } // a bit of facade too short for a home joins its neighbour
        }
      }
      return c[M] < 1e11 ? { cost: c[M] + 1.5 * Math.abs(k[M] - n) } : null;
    }
    const one = cum[M] / (n - .2 * small), W = small + 1, C = new Float64Array((n + 1) * W * (M + 1)).fill(1e12), from = new Int32Array(C.length).fill(-1), at = (h, s, i) => (h * W + s) * (M + 1) + i; C[0] = 0;
    for (let b = 1; b <= M; b++) {
      if (b < M && wall[b] > 1e8) continue; let lit = 0, tch = 0; const end = b < M && wall[b] > 0 ? wall[b] : 0;
      const mid = cum[b] / one, slack = 2 + n * .12;
      for (let a = b - 1; a >= 0; a--) {
        lit += S[seq[a]].lit ? S[seq[a]].len : 0; tch |= near[seq[a]]; const ar = cum[b] - cum[a]; if (ar > 2.2 * one) break;
        if (!(wall[a] > 1e8) && ar > .3 * one) {
          const dark = lit < FLAT.facade ? 4 + (FLAT.facade - lit) : 0, base = end + dark + (tch || !K.length ? 0 : FLAT.miss), c0 = base + 8 * (ar / one - 1) ** 2, c1 = base + 8 * (ar / (.8 * one) - 1) ** 2;
          for (let h = Math.max(1, Math.floor(mid - slack)); h <= Math.min(n, Math.ceil(mid + slack)); h++) for (let s = 0; s <= small; s++) {
            const o = at(h, s, b), x = C[at(h - 1, s, a)] + c0; if (x < C[o]) { C[o] = x; from[o] = a * 2; }
            if (s) { const y = C[at(h - 1, s - 1, a)] + c1; if (y < C[o]) { C[o] = y; from[o] = a * 2 + 1; } }
          }
        }
        if (wall[a] === -1) {
          if ((b === M || wall[b] === -1) && ar < .6 * one) for (let h = 0; h <= n; h++) for (let s = 0; s <= small; s++) { const o = at(h, s, b), x = C[at(h, s, a)] + 2; if (x < C[o]) { C[o] = x; from[o] = -2 - a; } }
          break;
        }
      }
    }
    const best = C[at(n, small, M)]; if (best >= 1e11) return null;
    const homes = [], sizes = []; for (let h = n, s = small, b = M; b > 0;) { const f = from[at(h, s, b)]; if (f < -1) { b = -2 - f; continue; } const a = f >> 1; h--; homes.unshift(seq.slice(a, b)); sizes.unshift(f & 1 ? .8 * one : one); if (f & 1) s--; b = a; }
    return { cost: best, homes, sizes, blocked };
  }

  // Where cores may stand. Inside: on the middle line of the building, homes on all sides. In front of its long sides a home only
  // passes by, so FLAT.front is small (measured 2.9-6.6 m). Against a wall: only when nothing inside is possible
  const fitsIn = (b, k) => { const q = boxAt(k.c, k.u, k.a - .05, k.b - .05), t = q.concat(q.map((p, i) => [(p[0] + q[(i + 1) % 4][0]) / 2, (p[1] + q[(i + 1) % 4][1]) / 2])); return t.every(p => within(p, b)) && !b.some(r => r.some(p => inBox(p, k, -.06))); };
  const apart = (k, o) => Math.hypot(o.c[0] - k.c[0], o.c[1] - k.c[1]) >= k.a + o.a + FLAT.apart;
  function insideSpots(b, F, G, size) {
    const out = [], { S } = F;
    const gap = (k, v, w, h, side) => { let t = 40; for (const o of [-.9, 0, .9]) { let x = 0; while (x < t && within([k.c[0] + v[0] * (h + x + .25) + w[0] * o * side, k.c[1] + v[1] * (h + x + .25) + w[1] * o * side], b)) x += .25; t = Math.min(t, x); } return t; };
    const four = k => { const u = k.u, V = [-u[1], u[0]], n = v => [-v[0], -v[1]]; return [gap(k, u, V, k.a, k.b), gap(k, n(u), V, k.a, k.b), gap(k, V, u, k.b, k.a), gap(k, n(V), u, k.b, k.a)]; };
    const cand = G.P.filter(p => p.d >= FLAT.front + 1), step = Math.max(1, Math.floor(cand.length / 260));
    for (let i = 0; i < cand.length; i += step) {
      const p = cand[i], s = S[p.own];
      for (const u of [s.u, s.v]) {
        const k = { c: [p[0], p[1]], u, a: size.L / 2, b: size.W / 2, in: 1 }, V = [-u[1], u[0]];
        if (!within(k.c, b)) continue; const f = four(k), end = f[0] + f[1] + 2 * k.a < f[2] + f[3] + 2 * k.b, wide = Math.min(...f) >= FLAT.wide, x = end && !wide ? (f[0] - f[1]) / 2 : 0, y = end || wide ? 0 : (f[2] - f[3]) / 2; // onto the middle line, unless whole homes fit on both sides anyway
        k.c = [k.c[0] + u[0] * x + V[0] * y, k.c[1] + u[1] * x + V[1] * y];
        if (!within(k.c, b) || out.some(o => Math.abs(o.u[0] * u[0] + o.u[1] * u[1]) > .99 && Math.hypot(o.c[0] - k.c[0], o.c[1] - k.c[1]) < 1.2) || !fitsIn(b, k)) continue;
        const g = four(k), low = Math.min(...g); if (low < FLAT.front) continue;
        k.pay = Math.max(0, 6 - low) * .12 + (wide ? 0 : Math.abs(end ? g[0] - g[1] : g[2] - g[3]) * .06) + (end ? 0 : .02); out.push(k);
      }
    }
    return out;
  }
  function wallSpots(b, F, size, m, street) {
    const out = [], d2 = p => Math.hypot(p[0] - m[0], p[1] - m[1]);
    F.S.map(s => ({ s, d: d2(s.p) })).sort((x, y) => x.d - y.d).slice(0, 70).forEach(({ s }) => {
      if (out.length >= 16) return;
      for (const [a, h] of [[size.L / 2, size.W / 2], [size.W / 2, size.L / 2]]) { // the long side along the wall first
        const k = { c: [s.p[0] + s.v[0] * (h + .01), s.p[1] + s.v[1] * (h + .01)], u: s.u, a, b: h }; if (!fitsIn(b, k)) continue;
        k.pay = d2(k.c) * .03 + (s.lit && street(s.p) ? .25 : 0) + (a < h ? .1 : 0) - (s.lit ? 0 : .3); out.push(k);
      }
    });
    return out;
  }
  function placeCores(b, F, G, nc, size, n, street) {
    const P = G.P.filter((_, i) => i % Math.max(1, Math.floor(G.P.length / 500)) === 0), C = insideSpots(b, F, G, size), free = (k, L) => L.every(o => apart(k, o)), K = [];
    // each core in the middle of the part it serves: the least total distance (squared) from the floor to its core
    const far = L => { let t = 0; for (const p of P) { let m = 1e9; for (const k of L) { const d = (k.c[0] - p[0]) ** 2 + (k.c[1] - p[1]) ** 2; if (d < m) m = d; } t += m; } return t / P.length; };
    const pull = k => k.pay * 12; let fix = new Float64Array(P.length).fill(1e9);
    const dist = C.map(k => Float64Array.from(P, p => (k.c[0] - p[0]) ** 2 + (k.c[1] - p[1]) ** 2));
    const best1 = (rest, list) => { let v = 1e18, w = -1; for (const i of list) { if (!free(C[i], rest)) continue; let t = 0; const d = dist[i]; for (let q = 0; q < d.length; q++) t += d[q] < fix[q] ? d[q] : fix[q]; t = t / P.length + pull(C[i]); if (t < v) { v = t; w = i; } } return w; };
    const all = C.map((_, i) => i), refix = L => { fix = new Float64Array(P.length).fill(1e9); L.forEach(k => { const d = dist[C.indexOf(k)]; for (let q = 0; q < d.length; q++) if (d[q] < fix[q]) fix[q] = d[q]; }); };
    const settle = L => { for (let t = 0; t < 8 && L.length > 1; t++) { let moved = 0; for (let j = 0; j < L.length; j++) { const rest = L.filter((_, i) => i !== j); refix(rest); const i = best1(rest, all); if (i >= 0 && C[i] !== L[j]) { L[j] = C[i]; moved = 1; } } if (!moved) break; } return L; };
    const fill = L => { while (L.length < nc) { refix(L); const i = best1(L, all); if (i < 0) break; L.push(C[i]); } return L; };
    // a first core in the middle may leave no room for the next: also start from the ends of the floor
    const starts = [fill([])]; if (starts[0].length < nc && C.length) for (const q of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (const g of [1, -1]) { const e = C.reduce((x, k) => g * (k.c[0] * q[0] + k.c[1] * q[1]) > g * (x.c[0] * q[0] + x.c[1] * q[1]) ? k : x), L = [e]; while (L.length < nc) { let v = 1e18, w = null; C.forEach(k => { if (!free(k, L)) return; const d = Math.min(...L.map(o => Math.hypot(o.c[0] - k.c[0], o.c[1] - k.c[1]))) + k.pay * 5; if (d < v) { v = d; w = k; } }); if (!w) break; L.push(w); } starts.push(L); }
    starts.map(settle).sort((x, y) => y.length - x.length || far(x) - far(y))[0].forEach(k => K.push(k));
    if (K.length && n / K.length <= (size.big ? FLAT.mostLarge : FLAT.most)) nc = K.length; // one core less rather than a core on the wall
    while (K.length < nc) { // no room left inside
      let m = P[0], v = -1; if (K.length) P.forEach(p => { const d = Math.min(...K.map(k => (k.c[0] - p[0]) ** 2 + (k.c[1] - p[1]) ** 2)); if (d > v) { v = d; m = p; } }); else m = [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
      const o = wallSpots(b, F, size, m, street).filter(k => free(k, K)).sort((x, y) => x.pay - y.pay)[0]; if (!o) break; K.push({ ...o, m });
    }
    if (!K.length) return K;
    // then small moves along the middle line, for an even division into homes that all reach a core
    const cost = L => { const r = cutHomes(F, G, L, n, 0, [], 1); return (r ? r.cost : 1e6) + L.reduce((s, k) => s + k.pay, 0) + far(L) * .02; }; let best = cost(K);
    for (let t = 0; t < (nc > 1 ? 2 : 1); t++) for (let j = 0; j < K.length; j++) {
      const rest = K.filter((_, i) => i !== j), at = K[j], list = at.in ? C.filter(k => k !== at && Math.hypot(k.c[0] - at.c[0], k.c[1] - at.c[1]) < FLAT.reach).sort((x, y) => Math.hypot(x.c[0] - at.c[0], x.c[1] - at.c[1]) - Math.hypot(y.c[0] - at.c[0], y.c[1] - at.c[1])).filter((_, i, l) => i % Math.ceil(l.length / 16) === 0) : wallSpots(b, F, size, at.m, street).map(k => ({ ...k, m: at.m }));
      for (const o of list) { if (!free(o, rest)) continue; const old = K[j]; K[j] = o; const v = cost(K); if (v < best - 1e-6) best = v; else K[j] = old; }
    }
    return K;
  }

  // the part of the plane nearer to point i than to any other point of the list
  function cellOf(i, list, S) {
    const s = S[i].p; let c = [[s[0] - 60, s[1] - 60], [s[0] + 60, s[1] - 60], [s[0] + 60, s[1] + 60], [s[0] - 60, s[1] + 60]];
    const o = []; for (const j of list) if (j !== i) o.push([(S[j].p[0] - s[0]) ** 2 + (S[j].p[1] - s[1]) ** 2, j]); o.sort((x, y) => x[0] - y[0]);
    let far = 1e9; for (const [d2, j] of o) {
      if (d2 / 4 > far) break; const q = S[j].p, a = [q[0] - s[0], q[1] - s[1]], k = (q[0] ** 2 + q[1] ** 2 - s[0] ** 2 - s[1] ** 2) / 2, f = p => a[0] * p[0] + a[1] * p[1] - k, r = [];
      for (let t = 0; t < c.length; t++) { const A = c[t], B = c[(t + 1) % c.length], x = f(A), y = f(B); if (x <= 0) r.push(A); if (x * y < 0) r.push([A[0] + (B[0] - A[0]) * x / (x - y), A[1] + (B[1] - A[1]) * x / (x - y)]); }
      c = r; if (c.length < 3) return null; far = Math.max(...c.map(p => (p[0] - s[0]) ** 2 + (p[1] - s[1]) ** 2));
    } return c;
  }
  const close = ps => offset(offset(ps, .04), -.04); // hairlines between cells
  function drawHomes(b, F, K, r) {
    const { S } = F, all = S.map((_, i) => i), open = all.filter(i => !r.blocked[i]), core = K.map(k => boxAt(k.c, k.u, k.a, k.b)), free = minus(b, core), out = []; let used = [];
    const cells = l => close(union(l.map(i => cellOf(i, all, S)).filter(Boolean), []));
    const back = inter(cells(all.filter(i => r.blocked[i])), free); // floor behind a core that stands on the facade: goes to the homes across
    const homeOf = {}; r.homes.forEach((h, j) => h.forEach(i => { homeOf[i] = j; }));
    const extra = r.homes.map(() => []); if (area(back) > .5) {
      const groups = {}; all.forEach(i => { if (r.blocked[i]) (groups[S[i].edge] = groups[S[i].edge] || []).push(i); });
      Object.values(groups).forEach(g => {
        const mine = inter(cells(g), back), list = open.filter(i => facing(S[g[0]], S[i])), cand = list.length ? list : open;
        r.homes.forEach((h, j) => { const l = h.filter(i => cand.includes(i)).map(i => cellOf(i, cand, S)).filter(Boolean); if (l.length) extra[j] = union(extra[j], inter(close(union(l, [])), mine)); });
      });
    }
    r.homes.forEach((h, j) => {
      let ps = minus(inter(close(union(cells(h), extra[j])), free), used); const q = parts(ps).sort((x, y) => area(y) - area(x)); ps = q[0] || []; used = union(used, ps);
      out.push({ ps, facade: h.reduce((s, i) => s + (S[i].lit ? S[i].len : 0), 0), size: r.sizes[j] });
    });
    return { homes: out.filter(h => h.ps.length), core, free };
  }
  // two neighbours whose wall is slanted or stepped are divided again by one straight wall, square to the facade, when that is better
  const wallLen = ps => ps.reduce((s, r) => s + r.reduce((t, p, i) => t + Math.hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]), 0), 0);
  const flatDirs = F => { const o = []; F.S.forEach(q => { const a = ((Math.atan2(q.u[1], q.u[0]) * 180 / Math.PI) % 90 + 90) % 90; if (!o.some(x => Math.min(Math.abs(x - a), 90 - Math.abs(x - a)) < 3)) o.push(a); }); return o; };
  function straighten(F, core, homes) {
    const dirs0 = flatDirs(F), rim = core.map(k => k.flatMap((p, i) => { const q = k[(i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(L / .3), v = [(q[1] - p[1]) / L * .15, (p[0] - q[0]) / L * .15]; return Array.from({ length: n }, (_, t) => [p[0] + (q[0] - p[0]) * (t + .5) / n + v[0], p[1] + (q[1] - p[1]) * (t + .5) / n + v[1]]); })).flat();
    const box = h => { const x = h.ps.flat().map(p => p[0]), y = h.ps.flat().map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
    const inner = F.S.map(q => ({ p: [q.p[0] + q.v[0] * .3, q.p[1] + q.v[1] * .3], q }));
    const slant = ps => ps.reduce((s, r) => s + r.reduce((t, p, i) => { const q = r[(i + 1) % r.length], a = ((Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI) % 90 + 90) % 90; return t + (dirs0.some(x => Math.min(Math.abs(x - a), 90 - Math.abs(x - a)) < 8) ? 0 : Math.hypot(q[0] - p[0], q[1] - p[1])); }, 0), 0);
    const mark = (ps, size, near, doors) => {
      const corners = simple(ps[0]).length, f = near.reduce((t, x) => t + (x.q.lit && within(x.p, ps) ? x.q.len : 0), 0), sl = slant(ps), d = doors.reduce((t, p) => t + (within(p, ps) ? 1 : 0), 0) * .3 >= FLAT.door;
      return { ps, f, sl, corners, d, v: 16 * (area(ps) / size - 1) ** 2 + .08 * wallLen(ps) + .08 * corners + .25 * sl + (f < FLAT.facade ? 4 + FLAT.facade - f : 0) + (core.length && !d ? .7 : 0) };
    };
    const inb = (p, x) => p[0] > x[0] - .5 && p[0] < x[2] + .5 && p[1] > x[1] - .5 && p[1] < x[3] + .5, first = h => h.m || (h.m = mark(h.ps, h.size, inner.filter(x => inb(x.p, h.box)), rim.filter(p => inb(p, h.box))));
    homes.forEach(h => { h.box = box(h); h.m = null; });
    for (let t = 0; t < 2; t++) for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) {
      const A = homes[i], B = homes[j]; if (A.box[0] > B.box[2] + .3 || B.box[0] > A.box[2] + .3 || A.box[1] > B.box[3] + .3 || B.box[1] > A.box[3] + .3 || t && !A.moved && !B.moved) continue;
      first(A); first(B); if (A.m.sl + B.m.sl < .6 && A.m.corners + B.m.corners <= 12 && Math.abs(area(A.ps) / A.size - area(B.ps) / B.size) < .2) continue; // already straight and even
      const touchA = inter(offset(A.ps, .1), B.ps); if (area(touchA) < .1) continue;
      const both = close(union(A.ps, B.ps)); if (both.length !== 1) continue;
      const near = inner.filter(x => within(x.p, both)), doors = rim.filter(p => within(p, both)), dirs = []; near.forEach(({ q }) => [q.u, q.v].forEach(d => { if (!dirs.some(e => Math.abs(e[0] * d[1] - e[1] * d[0]) < .05)) dirs.push(d); }));
      const mid = touchA.flat().reduce((s, p, _, l) => [s[0] + p[0] / l.length, s[1] + p[1] / l.length], [0, 0]); let best = null, now = A.m.v + B.m.v - .1; const all = area(both), low = .6 * Math.min(A.size, B.size);
      dirs.slice(0, 6).forEach(d => { for (let o = -5; o <= 5; o += .5) {
        const c = [mid[0] - d[1] * (o + 60), mid[1] + d[0] * (o + 60)], X = inter(both, [boxAt(c, d, 60, 60)]), ax = area(X); if (X.length !== 1 || ax < low || all - ax < low) continue;
        const pay = (p, q) => 16 * ((p / A.size - 1) ** 2 + (q / B.size - 1) ** 2); if (Math.min(pay(ax, all - ax), pay(all - ax, ax)) + .08 * 70 > now) continue;
        const Y = minus(both, [boxAt(c, d, 60, 60)]); if (Y.length !== 1) continue;
        for (const [P, Q] of [[X, Y], [Y, X]]) { const a = mark(P, A.size, near, doors), b = mark(Q, B.size, near, doors); if (a.v + b.v < now) { now = a.v + b.v; best = [a, b]; } }
      } });
      if (A.m.sl + B.m.sl > 1.5) { // ends of the crooked wall, then a corner of 90 degrees between them
        const z = touchA.flat(); let e = [z[0], z[0]], far = 0; z.forEach(p => z.forEach(q => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > far) { far = d; e = [p, q]; } }));
        dirs.slice(0, 6).forEach(d => { const v = [-d[1], d[0]]; for (let i = -3; i <= 3; i += 1.5) for (let j = -3; j <= 3; j += 1.5) {
          const s = (e[1][0] - e[0][0]) * d[0] + (e[1][1] - e[0][1]) * d[1] + i, c = [e[0][0] + d[0] * s + v[0] * j, e[0][1] + d[1] * s + v[1] * j];
          for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const sq = [boxAt([c[0] + d[0] * 60 * x + v[0] * 60 * y, c[1] + d[1] * 60 * x + v[1] * 60 * y], d, 60, 60)], X = inter(both, sq), ax = area(X); if (X.length !== 1 || ax < low || all - ax < low) continue;
            const pay = (p, q) => 16 * ((p / A.size - 1) ** 2 + (q / B.size - 1) ** 2); if (Math.min(pay(ax, all - ax), pay(all - ax, ax)) + .08 * 70 > now) continue; const Y = minus(both, sq); if (Y.length !== 1) continue;
            for (const [P, Q] of [[X, Y], [Y, X]]) { const a = mark(P, A.size, near, doors), b = mark(Q, B.size, near, doors); if (a.v + b.v < now && [P, Q].every(z => area(minus(z, offset(offset(z, -1.6), 1.7))) < .04 * area(z))) { now = a.v + b.v; best = [a, b]; } }
          }
        } });
      }
      if (best) [A, B].forEach((h, k) => { h.ps = best[k].ps; h.facade = best[k].f; h.m = best[k]; h.box = box(h); h.moved = 1; });
    }
  }
  function simple(ring) { // without points that hardly turn
    const r = ring.filter((p, i) => Math.hypot(p[0] - ring[(i + 1) % ring.length][0], p[1] - ring[(i + 1) % ring.length][1]) > .15); return r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > .2 * Math.hypot(p[0] - a[0], p[1] - a[1]) * Math.hypot(b[0] - p[0], b[1] - p[1]); });
  }
  // strips and tips under 1.6 m wide go to the home beside them
  const trim = homes => homes.forEach(h => { const q = parts(inter(offset(offset(h.ps, -.8), .82), h.ps)).sort((x, y) => area(y) - area(x))[0]; if (q && area(q) > .85 * area(h.ps)) h.ps = q; });
  const door = (ps, h) => area(inter(offset(ps, .3), h.ps)) > .3 * FLAT.door;
  // a corridor only for a home that does not reach a core: the shortest straight strip along or across the core that gets there
  function corridor(b, K, homes, common, h, halls, last) { // last = nothing else helped: any line, and a home that is cut gives the smaller side to its neighbour
    let best = null; const w = FLAT.hall / 2;
    K.forEach((k, ki) => {
      const V = [-k.u[1], k.u[0]];
      [[k.u, V, k.a, k.b], [V, [-k.u[0], -k.u[1]], k.b, k.a]].forEach(([u, v, a, c]) => [c + w, -c - w, 0, c - w, w - c].concat(last ? Array.from({ length: Math.floor(2 * c) }, (_, i) => i + .5 - c) : []).forEach(t => [1, -1].forEach(dir => {
        const beside = Math.abs(t) > c, s0 = beside ? a - FLAT.hall : a, P = s => [k.c[0] + u[0] * dir * s + v[0] * t, k.c[1] + u[1] * dir * s + v[1] * t]; let ok = 0;
        for (let e = .5; e <= 40; e += .5) {
          const s = s0 + e, tip = P(s); if (best && e >= best.len) break; if (!within(P(s + .8), b) || K.some((o, i) => i !== ki && inBox(tip, o, w))) break;
          if (![w, -w].some(y => h.ps.length && within([P(s + .45)[0] + v[0] * y * .7, P(s + .45)[1] + v[1] * y * .7], h.ps)) && !(e >= 1 && [w + .35, -w - .35].some(y => within([P(s - .5)[0] + v[0] * y, P(s - .5)[1] + v[1] * y], h.ps)))) continue;
          const m = P((s0 + s) / 2), box = [boxAt(m, u, (s - s0) / 2, w)], strip0 = minus(box, common); if (area(minus(box, b)) > .05 || !door(union(common, box), h)) continue;
          if (area(minus(box, offset(b, -2.5))) > .1) break; // never along a facade
          const cut = homes.map(x => { if (area(inter(x.ps, box)) < .01) return null; const q = parts(minus(x.ps, box)).sort((y, z) => area(z) - area(y)); return { x, q, lost: parts(offset(q[0] || [], -.25)).map(area).sort((y, z) => z - y).slice(1).concat(q.slice(1).map(area)).reduce((y, z) => y + z, 0) }; }).filter(Boolean);
          if (cut.some(y => !y.q.length || y.lost > (last ? 40 : 8) || area(y.q[0]) < 35)) { if (++ok > (last ? 20 : 3)) break; continue; }
          best = { len: e, strip: strip0, cut }; break;
        }
      })));
    });
    if (!best) return false;
    best.cut.forEach(({ x, q }) => { x.ps = q[0]; }); halls.push({ ps: best.strip, len: best.len }); return true;
  }

  // a home shut off by a neighbour that fills the width of the building: the two are divided again so that both reach the core
  function share(b, F, G, homes, common, h) {
    const inner = F.S.map(q => ({ p: [q.p[0] + q.v[0] * .3, q.p[1] + q.v[1] * .3], q })), light = ps => inner.reduce((s, x) => s + (x.q.lit && within(x.p, ps) ? x.q.len : 0), 0), near = offset(common, .3); let best = null;
    homes.forEach(B => {
      if (B === h || area(inter(offset(h.ps, .1), B.ps)) < .1) return; const both = close(union(h.ps, B.ps)); if (both.length !== 1 || !door(common, B)) return;
      const all = area(both), sum = h.size + B.size, f0 = light(h.ps), f1 = light(B.ps), dirs = []; inner.filter(x => within(x.p, both)).forEach(({ q }) => [q.u, q.v].forEach(d => { if (!dirs.some(e => Math.abs(e[0] * d[1] - e[1] * d[0]) < .05)) dirs.push(d); }));
      const rim = common.flatMap(q => q.flatMap((p, i) => { const e = q[(i + 1) % q.length], L = Math.hypot(e[0] - p[0], e[1] - p[1]), k = Math.floor(L / .3), v = [(e[1] - p[1]) / L * .15, (p[0] - e[0]) / L * .15]; return Array.from({ length: k }, (_, t) => [p[0] + (e[0] - p[0]) * (t + .5) / k + v[0], p[1] + (e[1] - p[1]) * (t + .5) / k + v[1]]); })).filter(p => within(p, both)), spots = G.P.filter(p => within(p, both));
      const test = (c, d) => { // cheap checks on sample points first
        const box = { c, u: d, a: 60, b: 60 }, m = spots.filter(p => inBox(p, box, 0)).length / spots.length; if (m < .28 || m > .72) return; const e = rim.filter(p => inBox(p, box, 0)).length; if (e < 2 || rim.length - e < 2) return; const cut = [boxAt(c, d, 60, 60)];
        const X = inter(both, cut), ax = area(X); if (X.length !== 1 || ax < .33 * all || ax > .67 * all) return; if (area(inter(near, X)) < .3 * FLAT.door) return;
        const Y = minus(both, cut); if (Y.length !== 1 || area(inter(near, Y)) < .3 * FLAT.door) return; const fx = light(X), fy = light(Y); if (Math.min(fx, fy) < Math.min(FLAT.facade, f0, f1)) return;
        const thin = [X, Y].reduce((s, z) => s + area(minus(z, offset(offset(z, -1.3), 1.4))), 0), v = 16 * ((2 * ax / all - 1) ** 2) * 2 + .08 * (wallLen(X) + wallLen(Y)) + .08 * (simple(X[0]).length + simple(Y[0]).length) + .25 * thin;
        if (!best || v < best.v) best = { v, B, X, Y, fx, fy, sum };
      };
      dirs.slice(0, 8).forEach(d => {
        const n = [-d[1], d[0]], s = both[0].map(p => p[0] * n[0] + p[1] * n[1]), z = both[0].map(p => p[0] * d[0] + p[1] * d[1]), o0 = Math.min(...s), o1 = Math.max(...s), z0 = Math.min(...z), z1 = Math.max(...z), at = (a, c) => [d[0] * a + n[0] * c, d[1] * a + n[1] * c];
        for (let o = o0 + 2; o < o1 - 2; o += .5) test(at((z0 + z1) / 2, o - 60), d);
        for (let o = o0 + 2; o < o1 - 2; o += 1) for (let q = z0 + 2; q < z1 - 2; q += 1) for (const x of [60, -60]) for (const y of [60, -60]) test(at(q + x, o + y), d);
      });
    });
    if (!best) return false; const { B, X, Y, fx, fy, sum } = best; h.ps = X; h.facade = fx; h.size = sum / 2; B.ps = Y; B.facade = fy; B.size = sum / 2; return true;
  }

  function typicalFloor(pl, a, A, smallShare) {
    const res = a.floors.filter(f => f.use === 'res' && f.level > 0), units = pl.units; if (!res.length || !units) return null;
    const per = units / res.reduce((s, f) => s + area(f.ps), 0), by = {};
    (res.some(f => !f.roof) ? res.filter(f => !f.roof) : res).forEach(f => { by[f.level] = (by[f.level] || 0) + area(f.ps); });
    const top = Math.max(0, ...Object.values(by)), level = +Object.keys(by).find(l => l >= Math.min(3, Math.max(...Object.keys(by))) && by[l] > .97 * top) || +Object.keys(by).find(l => by[l] === top); if (!level) return null;
    const here = a.floors.filter(f => f.level === level), blds = here.flatMap(f => parts(f.ps).map(b => ({ b, use: f.use, type: f.type }))), out = { level, homes: [], cores: [], halls: [], other: [], per: [] };
    const fronts = pl.sides.filter(s => s.street), street = p => fronts.some(s => s.pts.some((q, i) => i && ptSeg(p, s.pts[i - 1], q) < 3));
    blds.forEach(({ b: b0, use, type }) => {
      let b = b0; if (use === 'res') { // a slit under 2 m between two volumes is no court: nobody gets light from it
        const slit = parts(minus(offset(offset(b0, 1), -1), b0)).filter(q => area(q) > 1 && area(offset(q, -.25)) > 0);
        if (slit.length && slit.reduce((s, q) => s + area(q), 0) < 4) { const u = parts(union(b0, slit.reduce((s, q) => union(s, offset(q, .05)), []))); if (u.length === 1) b = u[0]; }
      }
      if (use !== 'res') return out.other.push({ ps: b, use }); if (area(b) < 35) return out.cores.push(b);
      const neigh = blds.filter(o => o.b !== b0).map(o => o.b), n = Math.max(1, Math.round(area(b0) * per)), high = Math.max(...a.floors.filter(f => f.level >= level && area(inter(f.ps, b)) > 5).map(f => f.level)) + 1;
      const size = coreSize(high, A), nc = coresOf(n, longSide(b[0]), size.big), one = size.L * size.W, F = facadeOf(b, neigh), G = gridOf(b, F.S);
      const K0 = one * nc <= FLAT.share * area(b) ? placeCores(b, F, G, nc, size, n, street) : [];
      const build = (K, last) => { let m = n, r = null;
      const small = () => m > 2 ? Math.ceil(m * smallShare) : 0;
      for (; m > 0 && !r; m--) { // a core near the middle leaves the ring of homes whole: try where the first party wall stands
        let st = [], q = cutHomes(F, G, K, m, 0, st, 1);
        F.rings.forEach(([x, z], i) => { const span = Math.min(z - x, Math.ceil((z - x) / Math.max(1, m) * 1.6)), step = Math.max(1, Math.round(span / 24)); for (let s = step; s < span; s += step) { const t = st.slice(); t[i] = s; const v = cutHomes(F, G, K, m, 0, t, 1); if (v && (!q || v.cost < q.cost - 1e-6)) { q = v; st = t; } } });
        r = cutHomes(F, G, K, m, small(), st);
      }
      if (!r) return null;
      const D = drawHomes(b, F, K, r), mine = D.homes, touch = (q, list) => list.map(h => ({ h, t: area(inter(offset(q, .3), h.ps)) })).sort((x, y) => y.t - x.t);
      const halls = [], taken = () => union(D.core, halls.flatMap(h => h.ps));
      const fill = () => { // each home keeps its largest piece; what is left over joins the home it has most wall with
        mine.forEach(h => { const q = parts(h.ps); if (q.length > 1) h.ps = q.sort((x, y) => area(y) - area(x))[0]; });
        for (let t = 0; t < 3; t++) { const rest = parts(minus(minus(b, taken()), mine.reduce((s, h) => union(s, h.ps), []))).filter(q => area(q) > .5); if (!rest.length) break; rest.forEach(q => { touch(q, mine).some(c => { if (c.t < .15) return true; const u = close(union(c.h.ps, q)); if (parts(u).length !== 1) return false; c.h.ps = u; return true; }); }); }
      };
      fill(); trim(mine); fill(); straighten(F, D.core, mine); fill();
      for (let i = mine.length; i--;) { const h = mine[i]; if (area(h.ps) < 35 && mine.length > 1) { mine.splice(i, 1); const c = touch(h.ps, mine)[0].h; c.ps = close(union(c.ps, h.ps)); c.facade += h.facade; } } // too small to be a home: joins its neighbour
      if (K.length) for (let t = 0; t < 4; t++) { let made = 0; mine.forEach(h => { const c = taken(); if (!door(c, h) && corridor(b, K, mine, c, h, halls)) made++; }); fill(); if (!made) break; if (t < 2) { trim(mine); fill(); } }
      if (K.length) for (let t = 0; t < 3; t++) { let made = 0; mine.forEach(h => { const c = taken(); if (!door(c, h) && (share(b, F, G, mine, c, h) || corridor(b, K, mine, c, h, halls) || last && corridor(b, K, mine, c, h, halls, 1))) made++; }); if (!made) break; fill(); }
      const common = taken(), away = K.length ? mine.filter(h => !door(common, h)) : [], light = h => F.S.reduce((s, q) => s + (q.lit && within([q.p[0] + q.v[0] * .3, q.p[1] + q.v[1] * .3], h.ps) ? q.len : 0), 0);
      return { K, D, mine, halls, common, touch, away, bad: 20 * away.length + 3 * mine.filter(h => light(h) < FLAT.facade - .05).length + 2 * halls.filter(x => x.len > FLAT.longHall).length + Math.max(...mine.map(h => area(h.ps))) / Math.min(...mine.map(h => area(h.ps))) + 10 * Math.abs(n - mine.length) };
      };
      let B = build(K0); if (!B) return out.per.push({ type, want: n, n: 0, area: area(b0), core: area(b), size: one, cores: 0, floors: high, far: 0, deep: 0, fit: false });
      if (B.away.length) { // some home still has no way to a core: first a longer corridor, then a core moves to a wall beside it (there is no room inside near it: a strip about 12 m deep)
        { const v = build(K0, 1); if (v && v.bad < B.bad) B = v; }
        const mid = h => h.ps[0].reduce((s, p, _, l) => [s[0] + p[0] / l.length, s[1] + p[1] / l.length], [0, 0]), to = (k, p) => Math.hypot(k.c[0] - p[0], k.c[1] - p[1]);
        for (let t = 0; t < 2 && B.away.length; t++) {
          const p = mid(B.away[0]), from = B, near = from.K.map((_, i) => i).sort((x, y) => to(from.K[x], p) - to(from.K[y], p)).slice(0, 2);
          const list = near.flatMap(i => { const rest = from.K.filter((_, j) => j !== i); return wallSpots(b, F, size, p, street).filter(k => rest.every(o => apart(k, o))).slice(0, 12).map(k => { const L = from.K.slice(); L[i] = { ...k, m: p }; const q = cutHomes(F, G, L, n, 0, [], 1); return { L, v: q ? q.cost : 1e6 }; }); });
          list.sort((x, y) => x.v - y.v).slice(0, 5).forEach(({ L }) => { if (B !== from && !B.away.length) return; const v = build(L, 1); if (v && v.bad < B.bad) B = v; });
          if (B === from) break;
        }
      }
      const { K, D, mine, halls, common, touch } = B, far = B.away.length; let used = common;
      mine.forEach(h => {
        h.ps = parts(offset(offset(minus(inter(h.ps, b), used), -.03), .03)).sort((x, y) => area(y) - area(x))[0] || []; used = union(used, h.ps); h.area = area(h.ps);
        h.facade = F.S.reduce((t, q) => t + (q.lit && h.ps.length && within([q.p[0] + q.v[0] * .3, q.p[1] + q.v[1] * .3], h.ps) ? q.len : 0), 0); h.small = h.area <= 88; delete h.m; delete h.box; delete h.moved; delete h.size;
      });
      for (let t = 0; t < 2; t++) parts(minus(b, used)).forEach(q => { // floor left over joins the home it has most wall with
        if (area(q) < .5) return; for (const c of touch(q, mine)) { if (c.t < .1) break; const u = parts(close(union(c.h.ps, offset(q, .05)))); if (u.length !== 1) continue; const v = parts(minus(inter(u[0], b), minus(used, c.h.ps))).sort((x, y) => area(y) - area(x))[0]; if (!v || area(v) < c.h.area + .5 * area(q)) continue; c.h.ps = v; c.h.area = area(v); c.h.small = c.h.area <= 88; used = union(used, v); return; }
      });
      parts(minus(b, used)).forEach(q => { if (area(q) > .5) halls.push({ ps: q, len: 0 }); }); // a nook no home can use
      if (b !== b0) { mine.forEach(h => { h.ps = parts(inter(h.ps, b0)).sort((x, y) => area(y) - area(x))[0]; h.area = area(h.ps); h.small = h.area <= 88; }); halls.forEach(h => { h.ps = inter(h.ps, b0); }); } // the closed slit itself is not floor
      out.homes.push(...mine); D.core.forEach(k => out.cores.push([k])); halls.forEach(h => { if (h.ps.length) out.halls.push({ ps: h.ps, len: h.len, long: h.len > FLAT.longHall }); });
      out.per.push({ type, want: n, n: mine.length, area: area(b0), core: area(b0) - mine.reduce((s, h) => s + h.area, 0), size: one, cores: K.length, floors: high, far, deep: G.P.filter(p => p.d > FLAT.deep).length / G.P.length, fit: K.length > 0 });
    });
    const H = out.homes; if (!H.length) return null;
    out.avg = H.reduce((s, h) => s + h.area, 0) / H.length; out.dark = H.filter(h => h.facade < FLAT.facade - .05).length; out.smallShare = H.filter(h => h.small).length / H.length;
    out.deep = out.per.reduce((s, p) => s + p.deep * p.area, 0) / out.per.reduce((s, p) => s + p.area, 0);
    out.coreShare = out.per.reduce((s, p) => s + p.core, 0) / out.per.reduce((s, p) => s + p.area, 0);
    return out;
  }

  // basements: up to the plot line, except the metro strip (table 5 note 14). RULES.green = width of a street strip that MUST stay free
  // of basement, on plots without an active front. A strip the instructions only prefer ("as far as possible", 3006 6.11) never shrinks it
  function basement(pl, A) {
    if (!pl.below || !pl.belowFloors) return null;
    const plot = [ringArea(pl.plot) < 0 ? pl.plot.slice().reverse() : pl.plot]; let green = [];
    pl.sides.forEach(s => {
      if (!s.street || pl.sides.some(q => q.active)) return;
      const a = s.pts[0], b = s.pts[s.pts.length - 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let back = 1e9;
      plot[0].forEach((p, i) => { back = Math.min(back, ptSeg(m, p, plot[0][(i + 1) % plot[0].length])); });
      if (back < RULES.green || back > 30) return;
      green = union(green, minus(inter(plot, strip(s.pts, back + .3)), strip(s.pts, back - Math.max(RULES.green, back / 2))));
    });
    green = minus(green, pl.envs);
    const fp = minus(plot, green), metro = (pl.metro || []).map(r => ringArea(r) < 0 ? r.slice().reverse() : r), deep = metro.length ? minus(fp, metro) : fp;
    const a1 = area(fp), a2 = area(deep), n = pl.below <= a1 * 1.01 ? 1 : a2 < 1 ? 1e3 : 1 + Math.ceil((pl.below - a1) / a2 - .01) /* the plot area in table 5 and in the drawing differ slightly */, cap = a1 + a2 * (pl.belowFloors - 1);
    const levels = []; for (let i = 0; i < Math.min(n, pl.belowFloors); i++) levels.push({ z: -(i + 1) * A.hBase, h: A.hBase, ps: i ? deep : fp });
    return { need: pl.below, floors: n, max: pl.belowFloors, cap: Math.round(cap), ok: n <= pl.belowFloors, levels, green, metro, metroArea: Math.round(area(inter(fp, metro))), minShare: pl.below / pl.belowFloors / area(plot) };
  }

  function alternatives(plot, assumptions) {
    const A = { ...DEFAULTS, ...assumptions }, main = Object.entries(plot.uses).sort((a, b) => b[1] - a[1])[0][0], uses = { ...plot.uses }, pl = { ...plot, main, uses };
    if (A.mamak && plot.units) uses.res = (uses.res || 0) + RULES.mamak * plot.units; // table 5 note 9: extra rights for floor shelters
    const done = (towers, list) => { // layouts that cannot be built sensibly are named, not shown
      const ok = list.filter(a => !a.impossible).map(a => addBalconies(pl, a)); const small = RULES.small; ok.forEach(a => { // drawn only when somebody looks at it (lazy): it takes longer than the rest
        let v, made = false; Object.defineProperty(a, 'plan', { enumerable: true, configurable: true, get() { if (!made) { v = typicalFloor(pl, a, A, small); made = true; } return v; }, set(x) { v = x; made = true; } });
      });
      return { towers, list: ok, skipped: list.filter(a => a.impossible).map(a => ({ title: a.title, why: a.impossible })), base: basement(pl, A), uses };
    };
    const opts = fabricOptions(pl, A), cap = Math.min(pl.floors, RULES.fabricMax), R = sum(pl.uses);
    if (pl.floors <= RULES.fabricMax) { // no towers allowed: three fabric layouts
      const sp = splitBars(pl, A), T = { bar: 'לאורך הרחוב', L: 'פינתי', U: 'בצורת ח', ring: 'היקפי', split: 'מפוצל לשורות', corners: 'בניינים נפרדים' }, co = cornersOption(pl, A);
      const holds = o => capOf(cap, area(o.fp), area(roofOf(pl, o.fp))) >= R, want = sp ? 2 : 3;
      let i = opts.findIndex(holds); if (i < 0) i = opts.length; // the lightest shapes that hold the rights
      const from = Math.max(0, Math.min(i, opts.length - want));
      let pick = opts.slice(from, from + want).concat(sp ? [sp] : [], co ? [co] : []); T.rows = 'מבנים מקבילים';
      const holding = o => capOf(cap, area(o.fp), area(roofOf(pl, o.fp)));
      if (!pick.some(o => holding(o) * RESERVE >= R)) { // these shapes hug one side of the plot: also try rows across all of it, and keep the four that hold most
        const more = [rowsOption(pl, A)].filter(o => o && !pick.some(q => area(minus(o.fp, q.fp)) + area(minus(q.fp, o.fp)) < .05 * area(o.fp))); pick = pick.concat(more);
        while (pick.length > 4) pick.splice(pick.indexOf(pick.reduce((m, o) => holding(o) < holding(m) ? o : m)), 1);
      }
      // several buildings are always tried: if no such layout holds the rights, rows in any direction are added when they do, and otherwise the page says why there are none
      const many = o => parts(o.fp).length > 1, none = [];
      if (!pick.some(o => many(o) && holding(o) >= R)) {
        const o = pick.some(q => q.name === 'rows') ? null : rowsOption(pl, A);
        if (o && holding(o) >= R) { if (pick.length > 3) pick.splice(pick.findIndex(many), 1); pick.push(o); }
        else if (!pick.some(many)) none.push({ title: 'כמה מבנים', impossible: o ? `הזכויות לא נכנסות כשמחלקים אותן לכמה מבנים במרחק ${RULES.gapFF} מ' זה מזה` : `אין בין קווי הבניין מקום לשני מבנים בעומק ${depthOf(pl, A)} מ' ובמרחק ${RULES.gapFF} מ' זה מזה` });
      }
      const tiny = o => many(o) && R / parts(o.fp).length < 100; // a few hundred m2 are not divided into several huts
      if (pick.some(o => !tiny(o)) && pick.some(tiny)) { pick = pick.filter(o => !tiny(o)); none.push({ title: 'כמה מבנים', impossible: `הזכויות (${fmt(R)} מ"ר) קטנות מדי לחלוקה לכמה מבנים` }); }
      const list = pick.map(o => fabricAlt(pl, A, o, o.name, T[o.name]));
      return done(false, list.concat(none));
    }
    const fit = opts.find(o => capOf(cap, area(o.fp), area(roofOf(pl, o.fp))) >= R) || opts[opts.length - 1];
    return done(true, [fabricAlt(pl, A, fit, 'fabric', 'מרקמי'), grow(towersAlt, pl, A), grow(mixedAlt, pl, A), grow(separateAlt, pl, A)]);
  }

  const api = { useRules, flushSides, narrow, union, strip, alternatives, DEFAULTS, RULES, area, parts, ringArea, inter, minus, offset, dist, inside };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
