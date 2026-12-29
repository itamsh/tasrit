// Reads the annex PDF in the browser with pdf.js (lib/pdf.min.mjs, loaded only when a file is chosen). Nothing is sent anywhere.
// open(file) -> { n, size(i), lines(i) -> {seg,w,h}, paint(i, m, W, H) -> canvas, close() }; page numbers start at 1, units = mm of the sheet as seen.
var AnnexRead = (function () {
  const MM = 25.4 / 72; let lib = null;
  // lets the page breathe between steps. Not setTimeout or animation frames: those slow down or stop when the visitor looks at another tab
  let ch = null; const next = [], soon = f => { if (!ch) { ch = new MessageChannel(); ch.port1.onmessage = () => next.shift()(); } next.push(f); ch.port2.postMessage(0); }, pause = () => new Promise(soon);
  const env = { // replaced in tools/check_annex.js
    lib: () => import('./lib/pdf.min.mjs').then(P => { P.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.mjs', document.baseURI).href; return P; }),
    canvas: (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  };
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const view = (pg, s) => pg.getViewport({ scale: MM * (pg.userUnit || 1) * s });
  // every straight line of the page: [x1,y1,x2,y2,filled]* in mm, y up
  async function walk(O, L, vp, live) {
    const F = L.fnArray, R = L.argsArray, H = vp.height, st = []; let m = vp.transform.slice(), out = new Float32Array(1 << 16), n = 0;
    for (let k = 0; k < F.length; k++) {
      if (!(k & 32767) && k) { await pause(); if (!live()) return null; }
      const f = F[k], a = R[k];
      if (f === O.save) st.push(m); else if (f === O.restore) m = st.pop() || vp.transform.slice(); else if (f === O.transform) m = mul(m, a);
      else if (f === O.paintFormXObjectBegin) { st.push(m); if (a && a[0]) m = mul(m, a[0]); } else if (f === O.paintFormXObjectEnd) m = st.pop() || m;
      else if (f === O.constructPath) {
        const d = a[1] && a[1][0]; if (!d || a[0] === O.endPath) continue; const fill = a[0] === O.stroke || a[0] === O.closeStroke ? 0 : 1; let x = 0, y = 0, sx = 0, sy = 0;
        const put = (X, Y) => { if (n + 5 > out.length) { const b = new Float32Array(out.length * 2); b.set(out); out = b; } out[n++] = m[0] * x + m[2] * y + m[4]; out[n++] = H - (m[1] * x + m[3] * y + m[5]); out[n++] = m[0] * X + m[2] * Y + m[4]; out[n++] = H - (m[1] * X + m[3] * Y + m[5]); out[n++] = fill; };
        for (let q = 0; q < d.length;) { const c = d[q++]; if (c === 0) { x = sx = d[q++]; y = sy = d[q++]; } else if (c === 1) { const X = d[q++], Y = d[q++]; put(X, Y); x = X; y = Y; } else if (c === 2) { q += 4; x = d[q++]; y = d[q++]; } else if (c === 3) { q += 2; x = d[q++]; y = d[q++]; } else if (c === 4) { if (x !== sx || y !== sy) put(sx, sy); x = sx; y = sy; } else break; }
      }
    }
    return out.slice(0, n);
  }
  async function open(file) {
    lib = lib || await env.lib(); const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 }), doc = await task.promise, pages = {}; let closed = false, layers = null;
    // the layers as they are on screen, although the drawing runs in 'print' mode
    const onScreen = async () => { const [a, b] = await Promise.all(['display', 'print'].map(intent => doc.getOptionalContentConfig({ intent }))); for (const [id, g] of a) b.setVisibility(id, g.visible, false); return b; };
    const page = async i => pages[i] || (pages[i] = await doc.getPage(i));
    return {
      n: doc.numPages,
      async size(i) { const v = view(await page(i), 1); return { w: v.width, h: v.height }; },
      async lines(i) { const pg = await page(i), L = await pg.getOperatorList(), v = view(pg, 1), seg = await walk(lib.OPS, L, v, () => !closed); return { seg, w: v.width, h: v.height }; },
      // m = [a,b,c,d,e,f] as in canvas: page mm -> pixels of a W x H picture. onTask gets the running task, so that it can be cancelled
      async paint(i, m, W, H, onTask) {
        const pg = await page(i), s = Math.hypot(m[0], m[1]), c = env.canvas(W, H), t = pg.render({ canvas: c, canvasContext: c.getContext('2d', { alpha: false }), viewport: view(pg, s), transform: [m[0] / s, m[1] / s, m[2] / s, m[3] / s, m[4], m[5]], annotationMode: 0,
          intent: 'print', optionalContentConfigPromise: layers = layers || onScreen() }); // 'print' = pdf.js does not wait for animation frames
        t.onContinue = soon;
        if (onTask) onTask(t); await t.promise; return c;
      },
      free(i) { if (pages[i]) { pages[i].cleanup(); delete pages[i]; } },
      close() { closed = true; return task.destroy(); }
    };
  }
  // picture of one drawing, north up as the plan map: the part of the plan (with k metres round it) that this sheet covers.
  // A = map metres -> page mm (annex_work.js), w,h = the plan in metres, P = the sheet in mm. x,y = map metres of the picture's corner, px per metre
  function shot(A, w, h, P, k, max) {
    const D = A[0] * A[4] - A[1] * A[3], i = [A[4] / D, -A[3] / D, -A[1] / D, A[0] / D], at = (u, v) => [i[0] * (u - A[2]) + i[2] * (v - A[5]), i[1] * (u - A[2]) + i[3] * (v - A[5])], q = [at(0, 0), at(P.w, 0), at(0, P.h), at(P.w, P.h)];
    const lo = j => Math.max(-k, Math.min(...q.map(p => p[j]))), hi = (j, m) => Math.min(m + k, Math.max(...q.map(p => p[j]))), x = lo(0), y = lo(1), W0 = Math.max(1, hi(0, w) - x), H0 = Math.max(1, hi(1, h) - y), px = Math.min(8, Math.sqrt(max / (W0 * H0)), 8000 / Math.max(W0, H0));
    return { x, y, px, W: Math.round(W0 * px), H: Math.round(H0 * px), m: [i[0] * px, i[1] * px, i[2] * px, i[3] * px, (at(0, 0)[0] - x) * px, (at(0, 0)[1] - y) * px] };
  }
  return { open, shot, env };
})();
if (typeof module !== 'undefined') module.exports = AnnexRead;
