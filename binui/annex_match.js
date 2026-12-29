// Finds where a plan is drawn on an annex page. No DOM, no plan-specific settings.
// Input: geo = {plots:[{n,g}], arcs:[{c,g}]} in ITM metres; seg = Float32Array [x1,y1,x2,y2,fill]* in mm of the page as seen, y up.
// Output of locate(): candidates {k (mm per m), a,b,tx,ty: plan point (relative to geo centre) -> page mm, scale, rot, cov, base, plots...}
(function (root) {
  const LINE = [21010, 21015], SCALES = [100, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000, 2500, 5000], D = Math.hypot;
  const rings = g => !g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
  function thin(r, tol) { // drop points that sit on a straight line (closed rings start at a real corner)
    r = r.filter((p, i) => !i || D(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) > .01); if (r.length < 4) return r;
    const keep = new Uint8Array(r.length), st = []; keep[0] = keep[r.length - 1] = 1;
    if (D(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < .02) { let m = 0, k = 1; r.forEach((p, i) => { const d = D(p[0] - r[0][0], p[1] - r[0][1]); if (d > m) { m = d; k = i; } }); keep[k] = 1; st.push([0, k], [k, r.length - 1]); } else st.push([0, r.length - 1]);
    while (st.length) { const [i, j] = st.pop(), a = r[i], b = r[j], L = D(b[0] - a[0], b[1] - a[1]) || 1e-9; let m = 0, k = -1; for (let t = i + 1; t < j; t++) { const d = Math.abs((r[t][0] - a[0]) * (b[1] - a[1]) - (r[t][1] - a[1]) * (b[0] - a[0])) / L; if (d > m) { m = d; k = t; } } if (m > tol) { keep[k] = 1; st.push([i, k], [k, j]); } }
    return r.filter((_, i) => keep[i]);
  }
  function target(geo) {
    const all = geo.plots.flatMap(p => rings(p.g).flat()), xs = all.map(p => p[0]), ys = all.map(p => p[1]), mm = v => v.reduce((o, x) => [Math.min(o[0], x), Math.max(o[1], x)], [1e12, -1e12]);
    const [x0, x1] = mm(xs), [y0, y1] = mm(ys), c = [(x0 + x1) / 2, (y0 + y1) / 2], seen = new Set(), edges = [], samples = [];
    const add = (g, plot) => rings(g).forEach(r => { r = thin(r.map(p => [p[0] - c[0], p[1] - c[1]]), .05); for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i], L = D(b[0] - a[0], b[1] - a[1]); if (L < .5) continue; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], key = [m[0], m[1], L].map(v => Math.round(v * 2)).join(), dup = seen.has(key);
      if (!dup) { seen.add(key); edges.push({ a, b, L, m, t: Math.atan2(b[1] - a[1], b[0] - a[0]) }); }
      const n = Math.max(1, Math.round(L)); for (let k = 0; k < n; k++) samples.push({ x: a[0] + (b[0] - a[0]) * (k + .5) / n, y: a[1] + (b[1] - a[1]) * (k + .5) / n, t: Math.atan2(b[1] - a[1], b[0] - a[0]), plot, dup, e: edges.length });
    } });
    geo.plots.forEach((p, i) => add(p.g, i)); geo.arcs.filter(a => LINE.includes(+a.c)).forEach(a => add(a.g, -1));
    return { c, w: x1 - x0, h: y1 - y0, edges, samples, uniq: samples.filter(s => !s.dup), n: geo.plots.length, names: geo.plots.map(p => p.n) };
  }
  // page lines: duplicates and specks removed, grid for "is there a parallel line here"
  function page(seg, w, h, cell = 2) {
    const S = [], seen = new Set(), N = seg.length / 5;
    for (let i = 0; i < N; i++) { let o = i * 5, x1 = seg[o], y1 = seg[o + 1], x2 = seg[o + 2], y2 = seg[o + 3]; const L = D(x2 - x1, y2 - y1); if (L < .8) continue; if (x1 > x2 || x1 === x2 && y1 > y2) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; }
      const k = Math.round(x1 * 25) * 4.1e14 + Math.round(y1 * 25) * 2.03e10 + Math.round(x2 * 25) * 1.301e5 + Math.round(y2 * 25); if (seen.has(k)) continue; seen.add(k); S.push(x1, y1, x2, y2, L, Math.atan2(y2 - y1, x2 - x1)); }
    const n = S.length / 6, A = Float32Array.from(S), nx = Math.ceil(w / cell) + 2, ny = Math.ceil(h / cell) + 2, cnt = new Uint32Array(nx * ny + 1), each = f => { for (let i = 0; i < n; i++) { const o = i * 6, m = Math.max(1, Math.ceil(A[o + 4] / cell * 2)); let last = -1; for (let j = 0; j <= m; j++) { const X = Math.floor((A[o] + (A[o + 2] - A[o]) * j / m) / cell) + 1, Y = Math.floor((A[o + 1] + (A[o + 3] - A[o + 1]) * j / m) / cell) + 1; if (X < 0 || Y < 0 || X >= nx || Y >= ny) continue; const c = Y * nx + X; if (c !== last) { f(c, i); last = c; } } } };
    each(c => cnt[c + 1]++); for (let i = 0; i < nx * ny; i++) cnt[i + 1] += cnt[i]; const pos = cnt.slice(), list = new Uint32Array(cnt[nx * ny]); each((c, i) => { list[pos[c]++] = i; });
    const near = (x, y, t, tol, dt) => { // signed distance along the normal to the closest parallel line, or null
      let best = tol, out = null; const X0 = Math.max(0, Math.floor((x - tol) / cell) + 1), X1 = Math.min(nx - 1, Math.floor((x + tol) / cell) + 1), Y0 = Math.max(0, Math.floor((y - tol) / cell) + 1), Y1 = Math.min(ny - 1, Math.floor((y + tol) / cell) + 1);
      for (let Y = Y0; Y <= Y1; Y++) for (let X = X0; X <= X1; X++) for (let q = cnt[Y * nx + X], e = cnt[Y * nx + X + 1]; q < e; q++) { const o = list[q] * 6; let d = Math.abs(A[o + 5] - t) % Math.PI; if (d > Math.PI / 2) d = Math.PI - d; if (d > dt) continue;
        const L = A[o + 4], ux = (A[o + 2] - A[o]) / L, uy = (A[o + 3] - A[o + 1]) / L, vx = x - A[o], vy = y - A[o + 1], s = vx * ux + vy * uy; if (s < -tol / 2 || s > L + tol / 2) continue; const r = -vx * uy + vy * ux; if (Math.abs(r) < best) { best = Math.abs(r); out = [r, -uy, ux]; } }
      return out; };
    return { A, n, w, h, near };
  }
  const tf = (T, x, y) => [T.a * x - T.b * y + T.tx, T.b * x + T.a * y + T.ty];
  function hypotheses(tg, pg, keep) {
    const order = Array.from({ length: pg.n }, (_, i) => i).sort((i, j) => pg.A[i * 6 + 4] - pg.A[j * 6 + 4]), Ls = Float32Array.from(order, i => pg.A[i * 6 + 4]), lo = v => { let a = 0, b = Ls.length; while (a < b) { const m = a + b >> 1; if (Ls[m] < v) a = m + 1; else b = m; } return a; };
    const E = tg.edges.filter(e => e.L >= 6).sort((a, b) => b.L - a.L).slice(0, 400), out = [];
    for (const sc of SCALES) {
      const k = 1000 / sc, bin = Math.max(3 * k, 1), votes = new Map(); // k = mm on paper per metre
      E.forEach((e, ei) => { const l = e.L * k; if (l < 3) return; const tol = Math.max(.03, .0015 * l, .04 * k), i0 = lo(l - tol), i1 = lo(l + tol), m = i1 - i0; if (!m || m > 6000) return; const wt = Math.min(1, 25 / m);
        for (let q = i0; q < i1; q++) { const o = order[q] * 6; for (let f = 0; f < 2; f++) { const th = pg.A[o + 5] + f * Math.PI - e.t, a = k * Math.cos(th), b = k * Math.sin(th), mx = (pg.A[o] + pg.A[o + 2]) / 2, my = (pg.A[o + 1] + pg.A[o + 3]) / 2, tx = mx - a * e.m[0] + b * e.m[1], ty = my - b * e.m[0] - a * e.m[1];
          let r = Math.round(th * 360 / Math.PI) % 720; if (r < 0) r += 720; const key = (r * 1e5 + Math.round(tx / bin) + 5e4) * 1e5 + Math.round(ty / bin) + 5e4; let v = votes.get(key); if (!v) votes.set(key, v = { w: 0, n: 0, last: -1, a, b, tx, ty }); if (v.last !== ei) { v.last = ei; v.w += wt; v.n++; if (wt === 1) { v.a = a; v.b = b; v.tx = tx; v.ty = ty; } } } } });
      const top = [...votes.values()].filter(v => v.n > 1).sort((p, q) => q.w - p.w).slice(0, keep); top.forEach(v => out.push({ sc, k, w: v.w, n: v.n, a: v.a, b: v.b, tx: v.tx, ty: v.ty }));
    }
    return out;
  }
  function solve(M, v) { for (let i = 0; i < 4; i++) { let p = i; for (let j = i + 1; j < 4; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; [M[i], M[p]] = [M[p], M[i]]; [v[i], v[p]] = [v[p], v[i]]; if (Math.abs(M[i][i]) < 1e-9) return null; for (let j = 0; j < 4; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let q = i; q < 4; q++) M[j][q] -= f * M[i][q]; v[j] -= f * v[i]; } } return v.map((x, i) => x / M[i][i]); }
  function refine(T, S, pg, tols) { // point to line, similarity transform
    const R = 100; T = { ...T };
    for (const tm of tols) { const k = D(T.a, T.b), M = [0, 0, 0, 0].map(() => [0, 0, 0, 0]), v = [0, 0, 0, 0], th = Math.atan2(T.b, T.a); let n = 0;
      for (const s of S) { const [X, Y] = tf(T, s.x, s.y), r = pg.near(X, Y, s.t + th, tm * k, .04); if (!r) continue; n++; const [d, nx, ny] = r, J = [(nx * s.x + ny * s.y) / R, (-nx * s.y + ny * s.x) / R, nx, ny]; for (let i = 0; i < 4; i++) { v[i] -= J[i] * d; for (let j = 0; j < 4; j++) M[i][j] += J[i] * J[j]; } }
      if (n < 12) return null; for (let i = 0; i < 4; i++) M[i][i] += 1e-6 * n; const z = solve(M, v); if (!z) return null; T.a += z[0] / R; T.b += z[1] / R; T.tx += z[2]; T.ty += z[3]; }
    return T;
  }
  const cover = (T, S, pg, tol, dx = 0, dy = 0) => { const k = D(T.a, T.b), th = Math.atan2(T.b, T.a); let n = 0, hit = 0; for (const s of S) { const [X, Y] = tf(T, s.x, s.y), x = X + dx * k, y = Y + dy * k; if (x < 0 || y < 0 || x > pg.w || y > pg.h) continue; n++; if (pg.near(x, y, s.t + th, tol * k, .035)) hit++; } return { n, hit }; };
  const every = (a, m) => { const s = Math.max(1, a.length / m), o = []; for (let i = 0; i < a.length; i += s) o.push(a[Math.floor(i)]); return o; };
  const OFF = Array.from({ length: 16 }, (_, i) => { const r = 3 + 2.3 * (i % 5), t = i * 2.399; return [r * Math.cos(t), r * Math.sin(t)]; });
  function judge(T, tg, pg, tol = .35) { // per plot: how much of its outline is drawn, against the same outline moved aside
    const by = tg.names.map(() => []); tg.samples.forEach(s => { if (s.plot >= 0) by[s.plot].push(s); }); const res = [];
    by.forEach((S, i) => { if (S.length < 30) return; S = every(S, 160); const c = cover(T, S, pg, tol); if (c.n < S.length * .98) return; const cov = c.hit / c.n; let m = 0, mx = 0; if (cov > .5) { OFF.forEach(o => { const q = cover(T, S, pg, tol, ...o), v = q.hit / Math.max(1, q.n); m += v / OFF.length; mx = Math.max(mx, v); }); } res.push({ i, n: tg.names[i], cov, base: m, max: mx, ok: cov >= .7 && cov - mx >= .25 }); });
    return res;
  }
  function locate(tg, pg, opt = {}) {
    const hy = hypotheses(tg, pg, opt.keep || 25), some = every(tg.uniq, 350), more = every(tg.uniq, 2500), c1 = [];
    for (const h of hy) { const T = refine(h, some, pg, [2.5, 1.5, 1]); if (!T) continue; const q = cover(T, some, pg, .5); if (q.n < 25) continue; let m = 0; for (let i = 0; i < 6; i++) { const z = cover(T, some, pg, .5, ...OFF[i]); m += z.hit / Math.max(1, z.n) / 6; } c1.push({ ...h, ...T, s1: (q.hit / q.n - m) * Math.sqrt(q.n) }); }
    c1.sort((a, b) => b.s1 - a.s1); const out = [];
    for (const h of c1.slice(0, 25)) {
      let T = refine(h, more, pg, [1.2, .8, .5, .35, .35]); if (!T) continue; const k = D(T.a, T.b); if (Math.abs(k / h.k - 1) > .03) continue;
      if (out.some(o => Math.abs(k / o.k - 1) < .02 && D(T.tx - o.T.tx, T.ty - o.T.ty) < 4 * k)) continue;
      const J = judge(T, tg, pg), c = cover(T, more, pg, .35); let m = 0; OFF.forEach(o => { const z = cover(T, more, pg, .35, ...o); m += z.hit / Math.max(1, z.n) / OFF.length; });
      out.push({ T, k, sc: h.sc, scale: 1000 / k, rot: Math.atan2(T.b, T.a) * 180 / Math.PI, votes: h.n, s1: h.s1, cov: c.hit / Math.max(1, c.n), base: m, n: c.n, J, ok: J.filter(j => j.ok).length, seen: J.length });
    }
    return out.sort((a, b) => b.ok - a.ok || (b.cov - b.base) - (a.cov - a.base));
  }
  // Accept rule. First version (cov .5, excess .3, n 150, rival .55) let 5 of 250 foreign plans in, all with few lines to compare.
  // Round 1: short outlines need a larger excess, and the scale must be a standard one.
  const RULE = { cov: .5, excess: .3, few: 1000, excessFew: .5, n: 150, rival: .55, scale: .002 };
  function decide(list, tg) {
    const ex = o => o.cov - o.base;
    const L = list.map(o => {
      const near = list.filter(q => q !== o && Math.abs(q.k / o.k - 1) < .05 && Math.hypot(q.T.tx - o.T.tx, q.T.ty - o.T.ty) < 60 * o.k), r = Math.max(0, ...near.map(ex));
      return { ...o, excess: ex(o), rival: r, accept: o.cov >= RULE.cov && ex(o) >= (o.n < RULE.few ? RULE.excessFew : RULE.excess) && Math.abs(o.scale / o.sc - 1) <= RULE.scale && o.n >= RULE.n && r <= RULE.rival * ex(o) };
    }).sort((a, b) => b.excess - a.excess);
    // Round 2: blocks that repeat. Real drawings on one page do not overlap each other; two good placements that do are a doubt, not an answer.
    const size = tg ? Math.min(tg.w, tg.h) : 0, clash = (p, q) => Math.hypot(p.T.tx - q.T.tx, p.T.ty - q.T.ty) < .8 * size * Math.max(p.k, q.k), best = Math.max(0, ...L.filter(o => o.accept).map(o => o.cov));
    const drop = new Set(); L.forEach((o, i) => { if (!o.accept) return; if (o.cov < .8 * best) drop.add(o); L.forEach((q, j) => { if (j > i && clash(o, q)) { if (ex(q) > .7 * ex(o)) drop.add(o); if (q.accept) drop.add(q); } }); });
    drop.forEach(o => { o.accept = false; o.doubt = true; });
    return L;
  }
  const api = { decide, target, page, locate, refine, cover, judge, tf, every }; if (typeof module !== 'undefined') module.exports = api; root.AnnexMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
