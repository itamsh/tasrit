// Web worker: finds the plan on the annex pages, so the page itself stays responsive. No DOM. Uses annex_match.js.
// Map metres = PLAN_MAP: x to the right from x0, y down from y1. Page = mm of the sheet as seen, y down. A = [a,b,c,d,e,f]: u = a*x+b*y+c, v = d*x+e*y+f.
/* global importScripts, AnnexMatch */
if (typeof importScripts === 'function' && typeof AnnexMatch === 'undefined') importScripts('annex_match.js');
var AnnexWork = (function () {
  const M = AnnexMatch, H = Math.hypot; let tg = null, org = null, byPlot = null; const pages = new Map();
  const start = m => { tg = M.target(m.geo); org = [m.x0, m.y1]; byPlot = tg.names.map(() => []); tg.samples.forEach(s => { if (s.plot >= 0) byPlot[s.plot].push(s); }); pages.clear(); return {}; };
  const affine = (T, h) => { const f = (x, y) => { const p = M.tf(T, org[0] + x - tg.c[0], org[1] - y - tg.c[1]); return [p[0], h - p[1]]; }, o = f(0, 0), a = f(1, 0), b = f(0, 1); return [a[0] - o[0], b[0] - o[0], o[0], a[1] - o[1], b[1] - o[1], o[1]]; };
  // plots that are not on this drawing: their outline leaves the sheet, or almost none of it is drawn (a legend, another part of the plan)
  const absent = (T, pg) => { const no = new Set(), yes = new Set(); byPlot.forEach((S, i) => { if (!S.length) return; S = M.every(S, 160); const c = M.cover(T, S, pg, .5); (c.n < .9 * S.length || c.hit < .2 * c.n ? no : yes).add(tg.names[i]); }); return [...no].filter(n => !yes.has(n)); };
  const drawing = (T, pg) => ({ A: affine(T, pg.h), scale: 1000 / H(T.a, T.b), no: absent(T, pg) });
  function find(m) {
    pages.set(m.key, { seg: m.seg, w: m.w, h: m.h }); if (m.seg.length < 5 * 30) return { list: [] }; // a scan or an empty sheet
    const pg = M.page(m.seg, m.w, m.h); return { list: M.decide(M.locate(tg, pg), tg).filter(o => o.accept).map(o => drawing(o.T, pg)) };
  }
  // two corners marked by the visitor: a = map metres, b = page mm, px = mm of paper per screen pixel. The lines then tighten the place, or the marks stay as they are.
  function two(m) {
    const P = pages.get(m.key), [p, q] = m.a.map(v => [org[0] + v[0] - tg.c[0], org[1] - v[1] - tg.c[1]]), [s, t] = m.b.map(v => [v[0], P.h - v[1]]);
    const dx = q[0] - p[0], dy = q[1] - p[1], L = dx * dx + dy * dy, X = t[0] - s[0], Y = t[1] - s[1], R = { a: (X * dx + Y * dy) / L, b: (Y * dx - X * dy) / L }; R.tx = s[0] - R.a * p[0] + R.b * p[1]; R.ty = s[1] - R.b * p[0] - R.a * p[1];
    const k = H(R.a, R.b), scale = 1000 / k; if (!(scale > 40 && scale < 12000)) return { bad: true };
    const pg = M.page(P.seg, P.w, P.h), U = tg.uniq.filter(o => { const c = M.tf(R, o.x, o.y); return c[0] > 0 && c[1] > 0 && c[0] < P.w && c[1] < P.h; }), some = M.every(U, 1500), tol = Math.min(4, Math.max(1.5, 9 * m.px / k));
    const Z = U.length > 25 ? M.refine(R, some, pg, [tol, tol * .7, tol * .5, 1, .6, .5, .5]) : null;
    if (Z) { const c = M.cover(Z, some, pg, .5), O = [[4, 0], [-4, 3], [0, -6], [7, 5], [-9, -2], [3, 9]].map(o => { const z = M.cover(Z, some, pg, .5, ...o); return z.hit / Math.max(1, z.n); }); if (c.hit / Math.max(1, c.n) - Math.max(...O) > .15) return { tight: true, ...drawing(Z, pg) }; }
    return { tight: false, A: affine(R, P.h), scale, no: [] };
  }
  return { start, find, two };
})();
if (typeof importScripts === 'function') self.onmessage = e => { const m = e.data; let r; try { r = AnnexWork[m.do](m); } catch (x) { r = { error: String(x && x.message || x) }; } self.postMessage({ id: m.id, ...r }); };
if (typeof module !== 'undefined') module.exports = AnnexWork;
