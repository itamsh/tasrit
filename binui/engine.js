// Massing engine: plot + rights + rules -> building alternatives. No DOM, no 3D.
// Units: metres, m2. "floors" counts include ground floor and roof floor (as in the plan's table 5 note).
(function (root) {
  const C = root.ClipperLib || require('../vendor/clipper.js');
  const S = 100;

  // Defaults the user may change. Everything the plan itself says is in RULES.
  const DEFAULTS = { depth: 17, depthPub: 24, plateRes: 700, plateEmp: 1500, coreFabric: 65, coreTower: 130, hRes: 3.3, hEmp: 4, hGround: 4.5, hBase: 3.2, mamak: false };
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

  // Common area of one home floor (stairs, lifts, lobby, corridor). Affects only the typical floor, never whether the rights fit.
  // Towers have one core; fabric buildings one per ~550 m2 of floor (assumption). Homes get whatever depth is left, 4 to 11 m.
  const FAB_PER_CORE = 550, coresOf = (type, ar) => type === 'fabric' ? Math.max(1, Math.round(ar / FAB_PER_CORE)) : 1;
  function homeDepth(b, common) {
    let lo = 4, hi = 11; for (let i = 0; i < 12; i++) { const d = (lo + hi) / 2; area(offset(b, -d)) > common ? lo = d : hi = d; } return (lo + hi) / 2;
  }
  // schematic typical floor: a corridor/core band inside, homes along the facade. No rooms.
  function typicalFloor(pl, a, A) {
    const res = a.floors.filter(f => f.use === 'res' && f.level > 0), units = pl.units; if (!res.length || !units) return null;
    const per = units / res.reduce((s, f) => s + area(f.ps), 0), by = {};
    (res.some(f => !f.roof) ? res.filter(f => !f.roof) : res).forEach(f => { by[f.level] = (by[f.level] || 0) + area(f.ps); });
    const top = Math.max(0, ...Object.values(by)), level = +Object.keys(by).find(l => l >= Math.min(3, Math.max(...Object.keys(by))) && by[l] > .97 * top) || +Object.keys(by).find(l => by[l] === top); if (!level) return null;
    const here = a.floors.filter(f => f.level === level), blds = here.flatMap(f => parts(f.ps).map(b => ({ b, use: f.use, type: f.type }))), out = { level, homes: [], cores: [], other: [], per: [] };
    let serial = 0;
    blds.forEach(({ b, use, type }) => {
      if (use !== 'res') return out.other.push({ ps: b, use }); if (area(b) < 35) return out.cores.push(b);
      const nc = coresOf(type, area(b)), common = nc * (type === 'fabric' ? A.coreFabric : A.coreTower), d = homeDepth(b, common), core = offset(b, -d), band = minus(b, core), neigh = blds.filter(o => o.b !== b).map(o => o.b);
      const n = Math.max(1, Math.round(area(b) * per)), loops = b.map(ring => walk(ring, d, neigh)), tot = loops.reduce((s, l) => s + l.sum, 0); let used = [], got = 0; const before = out.homes.length;
      loops.forEach((l, li) => {
        let k = li === loops.length - 1 ? n - got : Math.round(n * l.sum / tot); got += k; if (k < 1) return;
        let ends = null; for (; k > 0 && !ends; k--) ends = share(l, k, serial); serial += ends.length - 1;
        for (let i = 0; i + 1 < ends.length; i++) {
          const seg = l.st.slice(ends[i], ends[i + 1]); if (!seg.length) continue;
          const last = seg[seg.length - 1], poly = [...seg.map(q => q.p), last.p2, last.q2, ...seg.map(q => q.q).reverse()], ccw = ringArea(poly) < 0 ? poly.slice().reverse() : poly;
          const ps = minus(inter([ccw], band), used), ar = area(ps); if (ar < 5) continue; used = union(used, ps);
          out.homes.push({ ps, area: ar, small: ar <= 88, facade: seg.reduce((s, q) => s + (q.lit ? q.len : 0), 0) });
        }
      });
      const mine = out.homes.slice(before), touch = (q, list) => list.map(h => ({ h, t: area(inter(offset(q, .3), h.ps)) })).sort((x, y) => y.t - x.t)[0];
      parts(minus(band, used)).forEach(q => { const ar = area(q); if (ar < 1 || ar > 25) return; const c = touch(q, mine); if (c && c.t > .3) { c.h.ps = union(c.h.ps, q); c.h.area = area(c.h.ps); used = union(used, q); } });
      for (let x; mine.length > 1 && (x = mine.find(h => h.area < 35));) { // too small to be a home: joins its neighbour
        mine.splice(mine.indexOf(x), 1); const c = touch(x.ps, mine).h; c.ps = union(c.ps, x.ps); c.area = area(c.ps); c.facade += x.facade;
      }
      mine.forEach(h => { h.small = h.area <= 88; }); out.homes.splice(before, 1e9, ...mine);
      const all = clean(union(core, minus(band, used)), .3, 1); // corners no home can use join the corridor
      if (all.length) out.cores.push(all); out.per.push({ type, want: n, n: out.homes.length - before, area: area(b), core: area(b) - area(used), common, cores: nc });
    });
    const H = out.homes; if (!H.length) return null;
    out.avg = H.reduce((s, h) => s + h.area, 0) / H.length; out.dark = H.filter(h => h.facade < 6).length; out.smallShare = H.filter(h => h.small).length / H.length;
    out.coreShare = out.per.reduce((s, p) => s + p.core, 0) / out.per.reduce((s, p) => s + p.area, 0);
    return out;
  }
  // k homes along one facade: party walls only where allowed, sizes as close as possible to the mix, every home with light if it can be done
  function share(l, k, serial) {
    if (k === 1) return [0, l.st.length];
    const w = []; for (let i = 0; i < k; i++) w.push((serial + i) % 5 === 0 ? 68 : 85.5); // table 5 notes 2-3: 82 m2 on average, at least 20% small
    const W = w.reduce((x, y) => x + y, 0), N = l.st.length, lit = [0]; l.st.forEach((q, i) => lit.push(lit[i] + (q.lit ? q.len : 0)));
    const cum = i => i === N ? l.sum : l.st[i].cum, at = [0]; let last = 0; l.st.forEach((q, i) => { if (i && q.ok && i - last >= 2) { at.push(i); last = i; } }); at.push(N);
    let cost = at.map((_, i) => i ? 1e12 : 0); const from = [];
    for (let h = 0; h < k; h++) {
      const T = w[h] / W * l.sum, next = at.map(() => 1e12), f = at.map(() => -1);
      for (let b = 1; b < at.length; b++) for (let a = b - 1; a >= 0; a--) {
        const s = cum(at[b]) - cum(at[a]); if (s > 2 * T) break; if (s < .5 * T || cost[a] >= 1e12) continue;
        const c = cost[a] + (s / T - 1) ** 2 + (lit[at[b]] - lit[at[a]] < 6 ? 2 : 0); if (c < next[b]) { next[b] = c; f[b] = a; }
      }
      cost = next; from.push(f);
    }
    if (cost[at.length - 1] >= 1e12) return null;
    const out = [N]; let b = at.length - 1; for (let h = k - 1; h >= 0; h--) { b = from[h][b]; out.unshift(at[b]); } return out;
  }
  function simple(ring) { // drop wall jogs under 2 m
    let r = ring.slice(); for (let go = true; go && r.length > 4;) { go = false; for (let i = 0; i < r.length; i++) {
      const n = r.length, a = r[i], b = r[(i + 1) % n], z = r[(i + n - 1) % n], c = r[(i + 2) % n]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= 2) continue;
      const u = [a[0] - z[0], a[1] - z[1]], v = [c[0] - b[0], c[1] - b[1]], k = u[0] * v[1] - u[1] * v[0], t = k ? ((b[0] - z[0]) * v[1] - (b[1] - z[1]) * v[0]) / k : 0, x = [z[0] + u[0] * t, z[1] + u[1] * t], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const p = k && Math.hypot(x[0] - m[0], x[1] - m[1]) < 3 ? x : m; r[i] = p; r.splice((i + 1) % n, 1); go = true; break;
    } } return r;
  }
  function walk(ring0, d, neigh) { // half-metre steps along a facade, each with the point d metres inside; "ok" = a party wall may start here
    const ring = simple(ring0), R = ring.filter((p, i) => Math.hypot(p[0] - ring[(i + 1) % ring.length][0], p[1] - ring[(i + 1) % ring.length][1]) > .05), n = R.length, E = R.map((p, i) => { const q = R[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; return { p, L, u, v: [-u[1], u[0]] }; });
    const Q = R.map((p, i) => { const a = E[(i + n - 1) % n].v, b = E[i].v, k = Math.max(.35, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + d * (a[0] + b[0]) / k, p[1] + d * (a[1] + b[1]) / k]; });
    const first = E.reduce((m, e, i) => e.L > E[m].L ? i : m, 0), st = [];
    for (let j = 0; j <= n; j++) {
      const i = (first + j) % n, e = E[i], q0 = Q[i], q1 = Q[(i + 1) % n], c0 = Math.max(0, (q0[0] - e.p[0]) * e.u[0] + (q0[1] - e.p[1]) * e.u[1]), c1 = Math.min(e.L, (q1[0] - e.p[0]) * e.u[0] + (q1[1] - e.p[1]) * e.u[1]);
      const from = j === 0 ? e.L / 2 : 0, to = j === n ? e.L / 2 : e.L, k = Math.max(1, Math.round((to - from) / .5)), len = (to - from) / k; // start in the middle of the longest wall
      const P = t => [e.p[0] + e.u[0] * t, e.p[1] + e.u[1] * t], I = t => t <= c0 ? q0 : t >= c1 ? q1 : [P(t)[0] + e.v[0] * d, P(t)[1] + e.v[1] * d];
      for (let x = 0; x < k; x++) {
        const t = from + x * len, m = P(t + len / 2), o = [m[0] - e.v[0] * .4, m[1] - e.v[1] * .4], quad = [P(t), P(t + len), I(t + len), I(t)];
        st.push({ p: P(t), q: I(t), p2: P(t + len), q2: I(t + len), len, a: Math.max(0, ringArea(quad)), ok: t >= c0 - .01 && t <= c1 + .01, lit: !neigh.some(b => inside(o, b[0]) && !b.slice(1).some(h => inside(o, h))) });
      }
    }
    let c = 0; st.forEach(q => { q.cum = c; c += q.a; }); return { st, sum: c };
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
      const ok = list.filter(a => !a.impossible).map(a => addBalconies(pl, a)); ok.forEach(a => { a.plan = typicalFloor(pl, a, A); });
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
