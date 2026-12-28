// A plan loaded in tasrit -> the same PLAN_DATA that tools/export_plan.py builds. No DOM. Uses Engine for polygon work.
// Input ("pack", written by tasrit_viewer.html): { v:1, key, plan, name, t5:{plot:[rows]}, pct, plots:[{n,name,g}], arcs:[{c,g}], metro:[g] }, coordinates in ITM metres.
// Everything that is not read from table 5 or the drawing comes from RULES below and is shown on the page as an assumption.
(function (root) {
  const E = root.Engine || require('./engine.js');
  // no instructions were read: ask for nothing the plan did not say, and keep to common values where a number is needed
  const RULES = { unread: true, garden: 0, fabricMax: 10, gapFF: 8, gapFT: 10, gapTT: 15, gapTTextraFrom: 99, front: 0, frontPub: 0, roof: 1, roofSetback: 0, podium: 1, podiumMust: false, aslMax: 1e9, aslCond: 1e9, balconyAll: false, balconyOut: false, green: 99, mamak: 0, shared: 0, small: 0 };
  const LINE = [21010, 21015], ACTIVE = [56054, 21100], SMALL_EMP = .1, MIN_RIGHTS = 200;
  const safe = s => String(s == null ? '' : s).replace(/[<>&]/g, ' ').replace(/\s+/g, ' ').trim(); // the page writes these with innerHTML

  // ---------- table 5
  const bare = s => String(s || '').replace(/\(\s*[\d,\s]+\)/g, ' ').replace(/(\d),(?=\d{3})/g, '$1').trim(); // footnote marks may come before or after the number
  const num = s => { const m = bare(s).match(/^-?\d+(?:\.\d+)?/); return m ? +m[0] : 0; };
  function floorsOf(s) { // "9", "8+2", "ק+7", "6-8"
    const t = bare(s); if (!t) return { n: 0 };
    if (/^\d+(\.0+)?$/.test(t)) return { n: Math.round(+t) };
    const d = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number); if (!d.length) return { n: 0 };
    return { n: Math.round(/\+/.test(t) ? d.reduce((a, b) => a + b, 0) + (/(^|[\s+])ק/.test(t) ? 1 : 0) : Math.max(...d)), odd: safe(t) };
  }
  function useOf(shimush, yiud) {
    const s = String(shimush || '').trim() || String(yiud || '');
    if (/מגורים|דיור/.test(s)) return 'res';
    if (/מסחר/.test(s)) return 'com';
    if (/תעסוק|משרד|תעשי|מלונא|תיירות|אחסנה/.test(s)) return 'emp';
    return 'pub';
  }
  const isSum = r => /סך|סה"כ|סה״כ/.test(String(r.shimush) + ' ' + String(r.yiud));
  function rightsOf(rows, area, pct) {
    const d = { landuse: safe((rows.find(r => r.yiud) || {}).yiud), uses: {}, units: 0, floors: 0, below: 0, belowFloors: 0, balc: 0 }, notes = [];
    const k = pct ? area / 100 : 1, two = (r, a, b, c) => k * (num(r[a]) || num(r[b]) + num(r[c]));
    const up = r => two(r, 'kollMal', 'ikariMal', 'sherutMal'), down = r => two(r, 'kollMitahat', 'ikariMitahat', 'sherutMitahat');
    const isTotal = r => { // a summary line repeats what the other lines already say
      if (rows.length < 2) return false; if (isSum(r)) return true;
      const rest = rows.filter(q => q !== r && !isSum(q)).reduce((s, q) => s + up(q), 0); return !String(r.shimush || '').trim() && rest > 0 && Math.abs(up(r) - rest) < 1;
    };
    const lines = rows.filter(r => !isTotal(r)), use = lines.length ? lines : rows, extra = rows.filter(r => !use.includes(r));
    let odd = '';
    // homes are recognised by the rights, not by the land use: a public plot whose row has a number of homes (e.g. affordable housing) is residential,
    // unless a residential row, or the total row, shows that the number belongs elsewhere
    const count = r => num(r.yihud) || num(r.tsfifut), hidden = !use.some(r => useOf(r.shimush, r.yiud) === 'res') && !use.some(r => /מלונ|תייר|אכסון/.test(String(r.shimush) + r.yiud));
    const homes = !hidden ? [] : use.some(count) ? use.filter(r => count(r) && up(r)) : use.length === 1 && extra.some(count) ? use : [];
    if (homes.length) notes.push('בטבלה 5 יש במגרש יחידות דיור בלי שורה של מגורים, ולכן כל השטח שבשורת היחידות נחשב מגורים');
    use.forEach(r => { const u = homes.includes(r) ? 'res' : useOf(r.shimush, r.yiud), a = up(r); if (a) d.uses[u] = (d.uses[u] || 0) + a; d.below += down(r); d.units += Math.round(num(r.yihud) || num(r.tsfifut) * area / 1000); d.balc += num(r.mirpasot); });
    if (!Object.keys(d.uses).length && extra.some(up)) extra.slice(0, 1).forEach(r => { d.uses[useOf('', r.yiud)] = up(r); });
    if (!d.below) d.below = Math.max(0, ...extra.map(down)); if (!d.units) d.units = Math.max(0, ...extra.map(r => Math.round(num(r.yihud)))); if (!d.balc) d.balc = Math.max(0, ...extra.map(r => num(r.mirpasot)));
    rows.forEach(r => { const f = floorsOf(r.komMal); if (f.n > d.floors) { d.floors = f.n; odd = f.odd || ''; } d.belowFloors = Math.max(d.belowFloors, floorsOf(r.komMitahat).n); });
    if (odd) notes.push(`מספר הקומות בטבלה 5 כתוב "${odd}", ונקרא כ־${d.floors}`);
    const H = Math.max(0, ...rows.map(r => num(r.gova)));
    if (H && !d.floors && H >= 4 && H <= 250) { d.floors = 1 + Math.max(0, Math.floor((H - 4.5) / 3.3 + .01)); d.maxH = H; notes.push(`בטבלה 5 אין מספר קומות. לפי הגובה המותר, ${H} מ', חושבו ${d.floors} קומות`); }
    else if (H && H >= 2.7 * d.floors && H <= 6 * d.floors + 10) d.maxH = H;
    else if (H) notes.push(`הגובה בטבלה 5 (${H}) לא מתאים למספר הקומות, אולי כי הוא נמדד מפני הים, ולכן לא נבדק`);
    // a few offices next to many homes are the active ground floor, not a wing of their own
    if (d.uses.emp && d.uses.res && d.uses.emp <= SMALL_EMP * d.uses.res) { d.uses.com = (d.uses.com || 0) + d.uses.emp; delete d.uses.emp; notes.push('התעסוקה קטנה ביחס למגורים, ולכן מוקמה בקומת הקרקע יחד עם המסחר'); }
    ['below', 'balc'].forEach(q => { d[q] = Math.round(d[q]); }); Object.keys(d.uses).forEach(u => { d.uses[u] = Math.round(d.uses[u]); });
    if (d.below && !d.belowFloors) { d.below = 0; notes.push('בטבלה 5 אין מספר קומות מרתף, ולכן המרתפים לא נבדקו'); }
    return { d, notes, total: Object.values(d.uses).reduce((a, b) => a + b, 0) };
  }

  // ---------- drawing
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const polysOf = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const linesOf = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
  const open = r => { const q = r.filter((p, i) => !i || D(p, r[i - 1]) > .005); while (q.length > 1 && D(q[0], q[q.length - 1]) < .005) q.pop(); return q; };
  const orient = (r, ccw) => (E.ringArea(r) > 0) === ccw ? r : r.slice().reverse();
  const norm = poly => poly.map(open).filter(r => r.length > 2).map((r, i) => orient(r, !i)); // outer ring CCW, holes CW
  const big = ps => E.parts(ps).sort((a, b) => E.area(b) - E.area(a))[0] || [];
  function segD(p, a, b) { const x = b[0] - a[0], y = b[1] - a[1], L = x * x + y * y, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / L)) : 0; return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); }
  function thin(r, tol) { // Douglas-Peucker on a closed ring that keeps its first point
    const q = r.concat([r[0]]), keep = new Set([0, q.length - 1]), st = [[0, q.length - 1]];
    while (st.length) { const [i, j] = st.pop(); let m = 0, k = -1; for (let t = i + 1; t < j; t++) { const d = segD(q[t], q[i], q[j]); if (d > m) { m = d; k = t; } } if (m > tol) { keep.add(k); st.push([i, k], [k, j]); } }
    const o = q.filter((_, i) => keep.has(i)).slice(0, -1); return o.length > 2 ? o : r;
  }
  const inPoly = (p, poly) => E.inside(p, poly[0]) && !poly.slice(1).some(h => E.inside(p, h));

  // same rules as sides() in tools/export_plan.py: a side ends at a turn over 25 deg, or at a rounded corner (40 deg within 15 m)
  function sidesOf(ring) {
    let pts = orient(thin(ring, .15), true); const n = pts.length, at = i => pts[((i % n) + n) % n], R = Math.PI / 180;
    const dir = pts.map((p, i) => Math.atan2(at(i + 1)[1] - p[1], at(i + 1)[0] - p[0])), turn = dir.map((a, i) => Math.abs((((a - dir[(i + n - 1) % n] + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI));
    const st = []; turn.forEach((t, i) => { if (t > 25 * R) st.push(i); });
    const seg = pts.map((p, i) => D(at(i - 1), p)), far = (i, j) => { let s = 0; for (let k = i + 1; k <= j; k++) s += seg[k % n]; return s; }, has = i => st.includes(i % n), first = st.slice();
    let i = first.length ? first[0] : seg.indexOf(Math.max(...seg)); const end = i + n; if (first.length) i++;
    while (i < end) {
      let j = i; const g = !has(i) && turn[i % n] > .01 ? [i] : [];
      while (g.length && j + 1 < end && !has(j + 1) && far(i, j + 1) <= 15) { j++; g.push(j); }
      const tot = g.reduce((s, k) => s + turn[k % n], 0);
      if (tot > 40 * R) { let c = 0; for (const k of g) { c += turn[k % n]; if (c >= tot / 2) { st.push(k % n); break; } } i = j + 1; } else i++;
    }
    if (!st.length) st.push(0); st.sort((a, b) => a - b);
    return { pts, sides: st.map((a, k) => { const b = k + 1 < st.length ? st[k + 1] : st[0] + n, o = []; for (let t = a; t <= b; t++) o.push(at(t)); return o; }) };
  }
  // building lines that are drawn in pieces: join pieces that share an end point
  function chain(lines) {
    const left = lines.filter(l => l.length > 1).map(l => l.slice()), out = [];
    while (left.length) {
      let c = left.pop(), go = true;
      while (go && D(c[0], c[c.length - 1]) > .05) {
        go = false;
        for (let i = 0; i < left.length && !go; i++) {
          const l = left[i], a = c[0], z = c[c.length - 1], n = l.length - 1;
          const j = D(z, l[0]) < .05 ? c.concat(l.slice(1)) : D(z, l[n]) < .05 ? c.concat(l.slice().reverse().slice(1)) : D(a, l[n]) < .05 ? l.concat(c.slice(1)) : D(a, l[0]) < .05 ? l.slice().reverse().concat(c.slice(1)) : null;
          if (j) { c = j; left.splice(i, 1); go = true; }
        }
      }
      out.push(c);
    }
    return { closed: out.filter(c => c.length > 3 && D(c[0], c[c.length - 1]) <= .05), open: out.filter(c => !(c.length > 3 && D(c[0], c[c.length - 1]) <= .05)) };
  }
  const box = ps => { const b = [1e12, 1e12, -1e12, -1e12]; ps.forEach(p => { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); return b; };
  const meet = (a, b, d) => a[0] - d <= b[2] && b[0] - d <= a[2] && a[1] - d <= b[3] && b[1] - d <= a[3];

  function kind(n) { return /דרך|שביל/.test(n) ? 'road' : /פתוח|פארק|נוף/.test(n) ? 'open' : /ציבור/.test(n) ? 'pub' : 'lot'; }

  function envelopes(plot, B, closed, opened) {
    const envs = [], notes = [], A0 = E.area(plot);
    for (const r of closed) {
      if (!meet(B, r.b, 0)) continue;
      const q = [r.ring], i = E.inter(q, plot), a = E.area(i), qa = E.area(q);
      if (a < 50 || envs.some(e => E.area(E.inter(i, [e])) > .9 * a)) continue; // the same line may be drawn twice
      if (a < .98 * qa) { notes.push('קו הבניין בתשריט משותף עם תא שטח סמוך, ולכן נחתך בגבול תא השטח'); envs.push(big(E.offset(E.offset(i, -.3), .3))[0]); }
      else envs.push(r.ring);
    }
    if (!envs.length) { // lines that do not close: cut the plot along them and keep the largest piece
      const cuts = []; opened.forEach(l => { if (meet(B, l.b, 0)) l.pts.slice(1).forEach((b, i) => { const a = l.pts[i], L = D(a, b); if (L < .01) return; const u = [(b[0] - a[0]) / L * .3, (b[1] - a[1]) / L * .3], v = [-u[1] / 10, u[0] / 10]; cuts.push([[a[0] - u[0] - v[0], a[1] - u[1] - v[1]], [b[0] + u[0] - v[0], b[1] + u[1] - v[1]], [b[0] + u[0] + v[0], b[1] + u[1] + v[1]], [a[0] - u[0] + v[0], a[1] - u[1] + v[1]]]); }); });
      const p = cuts.length ? big(E.minus(plot, E.union(cuts))) : [], a = p.length ? E.area(p) : 0;
      if (a > 50 && a < .985 * A0) { envs.push(big(E.offset(E.offset([p[0]], -.3), .3))[0]); notes.push('קו הבניין בתשריט אינו קו סגור. תחום הבנייה הוא השטח הגדול שהקווים תוחמים, וכדאי להשוות אותו לתשריט'); }
      else { envs.push(plot[0]); notes.push('לא נמצא בתשריט קו בניין לתא השטח. ההדמיה מניחה בנייה עד גבול המגרש, וזו הנחה מקלה מאוד'); }
    }
    if (envs.length > 1) notes.push(`בתא השטח ${envs.length} תחומי בנייה נפרדים`);
    return { envs, notes: [...new Set(notes)] };
  }

  // the whole plan for the map panel: x right, y down, metres from the top-left corner; lu = the land uses, with the colours the tasrit viewer gave them
  const KINDCOL = { road: '#CCB266', open: '#BFFF00', pub: '#CC9966', lot: '#FF9F40' }, col = c => /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : undefined;
  const whole = n => n.replace(/ומתקני$/, 'ומתקנים הנדסיים').replace(/הנדסי$/, 'הנדסיים').replace(/ומוסדו$/, 'ומוסדות ציבור'); // names cut by the shapefile's field length
  function mapOf(pack) {
    const P = pack.plots.map(f => ({ n: safe(f.n), k: kind(String(f.name || '')), st: f.st || {}, name: whole(safe(f.st && f.st.name || f.name)) || 'ללא ייעוד', ps: polysOf(f.g).map(norm).filter(p => p.length) })).filter(f => f.ps.length);
    if (!P.length) return { w: 1, h: 1, x0: 0, y1: 0, map: [], lu: [] };
    const b = box(P.flatMap(f => f.ps.flatMap(p => p[0]))), r1 = v => Math.round(v * 10) / 10, lu = [], at = {};
    const map = P.map(f => {
      if (!(f.name in at)) {
        const l = { name: f.name, count: 0 }, s = f.st, h = s.hatch, bands = (s.stripes || []).map(col).filter(Boolean);
        if (bands.length > 1) l.stripes = bands; else if (h && col(h.c)) l.hatch = { a: +h.a || 0, grid: !!h.grid, p: Math.max(2, +h.p || 4), o: (h.o || [0]).map(Number), c: h.c }; else l.f = col(s.f) || (s.f === 'none' ? '#fff' : KINDCOL[f.k]);
        at[f.name] = lu.push(l) - 1;
      }
      lu[at[f.name]].count++;
      return { n: f.n, k: f.k, l: at[f.name], r: f.ps.flatMap(p => p.map(q => thin(q, .3).map(v => [r1(v[0] - b[0]), r1(b[3] - v[1])]))) };
    });
    const order = lu.map((l, i) => i).sort((i, j) => lu[j].count - lu[i].count), pos = []; order.forEach((i, j) => { pos[i] = j; }); map.forEach(m => { m.l = pos[m.l]; });
    return { w: r1(b[2] - b[0]), h: r1(b[3] - b[1]), x0: Math.round(b[0] * 100) / 100, y1: Math.round(b[3] * 100) / 100, map, lu: order.map(i => lu[i]) };
  }

  function convert(pack) {
    if (!pack || pack.v !== 1) throw Error('pack version');
    const plan = pack.plots.map(f => { const ps = polysOf(f.g).map(norm).filter(p => p.length); return { n: String(f.n == null ? '' : f.n).trim(), name: String(f.name || ''), k: kind(String(f.name || '')), ps, b: box(ps.flatMap(p => p[0])) }; }).filter(f => f.ps.length);
    const lines = c => pack.arcs.filter(a => c.includes(+a.c)).flatMap(a => linesOf(a.g)), BL = chain(lines(LINE));
    const closed = BL.closed.map(r => ({ ring: orient(open(r), true), b: box(r) })).filter(r => r.ring.length > 2), opened = BL.open.map(l => ({ pts: l, b: box(l) }));
    const seen = {}, fresh = (q, li) => { // the same front may be drawn twice: count each metre once
      const x = Math.round(q[0]), y = Math.round(q[1]); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if ((seen[(x + i) + ',' + (y + j)] || []).some(o => o[3] !== li && D(o, q) < .6)) return false;
      (seen[x + ',' + y] = seen[x + ',' + y] || []).push([q[0], q[1], 0, li]); return true;
    };
    const active = lines(ACTIVE).flatMap((l, li) => l.slice(1).flatMap((b, i) => { const a = l[i], L = D(a, b), n = Math.max(1, Math.round(L)); return Array.from({ length: n }, (_, t) => [a[0] + (b[0] - a[0]) * (t + .5) / n, a[1] + (b[1] - a[1]) * (t + .5) / n, L / n]).filter(q => fresh(q, li)); }));
    const metro = (pack.metro || []).flatMap(polysOf).map(norm).filter(p => p.length), roads = plan.filter(f => f.k === 'road').flatMap(f => f.ps.map(p => ({ p, b: box(p[0]) })));
    const plots = {}, skipped = [], skip = (n, why) => skipped.push({ n: safe(n), why });
    const ids = Object.keys(pack.t5).sort((a, b) => a - b || (a < b ? -1 : 1));
    for (const id of ids) {
      const mine = plan.filter(f => f.n === id), all = mine.flatMap(f => f.ps).sort((a, b) => Math.abs(E.ringArea(b[0])) - Math.abs(E.ringArea(a[0]))), rows = pack.t5[id];
      const r0 = rightsOf(rows, all.length ? E.ringArea(all[0][0]) : 0, pack.pct);
      if (r0.total < MIN_RIGHTS || mine.length && mine[0].k === 'road') continue; // roads, open space and kiosks: nothing to place
      if (!all.length) { skip(id, 'לא נמצא בתשריט'); continue; }
      if (!r0.d.floors) { skip(id, 'אין בטבלה 5 מספר קומות או גובה'); continue; }
      const raw = all[0]; let a2 = 0, cx = 0, cy = 0; const p0 = raw[0][0];
      raw[0].forEach((p, i) => { const q = raw[0][(i + 1) % raw[0].length], x = p[0] - p0[0], y = p[1] - p0[1], u = q[0] - p0[0], v = q[1] - p0[1], c = x * v - u * y; a2 += c; cx += (x + u) * c; cy += (y + v) * c; });
      const O = [Math.round(p0[0] + cx / 3 / a2), Math.round(p0[1] + cy / 3 / a2)], mv = r => r.map(p => [p[0] - O[0], p[1] - O[1]]), rd = r => r.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]);
      const plot = raw.map(mv), B = box(plot[0]), sh = b => [b[0] - O[0], b[1] - O[1], b[2] - O[0], b[3] - O[1]];
      const ev = envelopes(plot, B, closed.filter(r => meet(B, sh(r.b), 0)).map(r => ({ ring: mv(r.ring), b: sh(r.b) })), opened.filter(l => meet(B, sh(l.b), 0)).map(l => ({ pts: mv(l.pts), b: sh(l.b) })));
      const nearRoad = roads.filter(q => meet(B, sh(q.b), 15)).map(q => q.p.map(mv)), act = active.map(q => [q[0] - O[0], q[1] - O[1], q[2]]).filter(q => meet(B, [q[0], q[1], q[0], q[1]], 30));
      const rings = ev.envs.map(sidesOf), S = [];
      rings.forEach((R, ring) => R.sides.forEach(s => {
        const cum = [0]; s.slice(1).forEach((p, i) => cum.push(cum[i] + D(s[i], p))); const len = cum[cum.length - 1], n = Math.max(3, Math.floor(len / 4)); let hit = 0;
        for (let i = 0; i < n; i++) {
          const t = (i + .5) / n * len; let j = 1; while (j < cum.length - 1 && cum[j] < t) j++;
          const a = s[j - 1], b = s[j], L = D(a, b) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], p = [a[0] + u[0] * (t - cum[j - 1]), a[1] + u[1] * (t - cum[j - 1])];
          if ([4, 7, 10].some(k => { const q = [p[0] + u[1] * k, p[1] - u[0] * k]; return nearRoad.some(r => inPoly(q, r)); })) hit++;
        }
        const on = act.reduce((m, q) => m + (s.slice(1).some((b, i) => segD(q, s[i], b) <= 8) ? q[2] : 0), 0) > .3 * len;
        S.push({ ring, pts: rd(s), len: Math.round(len * 10) / 10, street: hit / n > .5 || on, active: on });
      }));
      const disc = [Array.from({ length: 64 }, (_, i) => [150 * Math.cos(i * Math.PI / 32), 150 * Math.sin(i * Math.PI / 32)])], ctx = [];
      plan.forEach(f => { if (f.n === id && mine.includes(f) || !meet([-150, -150, 150, 150], sh(f.b), 0)) return; f.ps.forEach(p => E.parts(E.inter(p.map(mv), disc)).forEach(q => { if (E.area(q) > 5) ctx.push({ k: f.k, n: safe(f.n), p: rd(thin(q[0], .3)) }); })); });
      const notes = r0.notes.concat(ev.notes); if (all.length > 1) notes.push(`תא השטח מופיע בתשריט ב־${all.length} חלקים, וההדמיה מתייחסת לגדול שבהם`);
      if (r0.d.uses.res && !r0.d.balc) notes.push('בטבלה 5 אין שטח מרפסות, ולכן הן לא מצוירות');
      const key = safe(id);
      plots[key] = { metro: metro.flatMap(m => E.parts(E.inter(m.map(mv), plot))).filter(q => E.area(q) > 20).map(q => rd(q[0])), id: key, ...r0.d, area: Math.round(E.area(plot)), env_area: Math.round(E.area(ev.envs)), notes: notes.map(safe), origin: O, plot: rd(plot[0]), envs: rings.map(R => rd(R.pts)), sides: S, ctx };
    }
    return { plan: safe(pack.plan || pack.name), rules: { ...RULES }, plots, skipped, map: mapOf(pack) };
  }

  // a line is a string, or parts tied to a subject of src/takanon.js: a part disappears once a value for it was approved from the instructions
  const NOTES = [
    'שטחים, יח"ד, קומות ומרתפים: מטבלה 5 שנטענה. מגרשים וקווי בניין: מהתשריט.',
    { pre: 'בנייה מרקמית: ', parts: [['fabricMax', 'עד 10 קומות']] },
    'במגרש שמותרות בו יותר קומות מאשר בבנייה מרקמית מוצגות גם חלופות עם מגדלים.',
    { pre: 'מרחקים בין בניינים: ', parts: [['gapFF', '8 מ\' בין מרקמיים'], ['gapFT', '10 מ\' בין מרקמי למגדל'], ['gapTT', '15 מ\' בין מגדלים']] },
    { pre: '', parts: [['front', 'אין דרישה לבנות לאורך הרחוב'], ['podiumMust', 'אין חובת מסד'], ['podium', 'מסד הוא קומה אחת']] },
    { pre: 'קומת הגג: ', parts: [['roof', 'יכולה להיות מלאה'], ['roofSetback', 'בלי נסיגה']] },
    { pre: 'מרפסות: ', parts: [[null, 'רק אם יש להן שטח בטבלה 5'], ['balcony', 'בתוך קווי הבניין']] },
    { pre: 'מרתפים: ', parts: [['green', 'עד גבול המגרש'], [null, 'ברצועת מטרו חושבה קומה אחת בלבד']] },
    'גובה קומה: 3.3 מ\' מגורים, 4 מ\' תעסוקה, 4.5 מ\' קרקע. עומק מבנה ציבור: 24 מ\'.',
    'תעסוקה של עד 10% מהמגורים מוקמה בקומת הקרקע.',
    'כל קומה נצבעת לפי השימוש העיקרי בה, ולכן חלוקת השימושים מקורבת.',
    'קומה טיפוסית: סכמטית בלבד, 20% דירות קטנות ו־6 מ\' חזית לדירה.'];
  const MISSING = ['מספר המגדלים המותר ומיקומם.',
    { pre: '', parts: [['fabricMax', 'מספר הקומות המותר בבנייה מרקמית'], ['gapFF', 'מרחקים בין בניינים מרקמיים'], ['gapTT', 'מרחקים בין מגדלים'], ['front', 'דופן רחוב'], ['podiumMust', 'מסד'], ['roofSetback', 'נסיגות']] },
    'איסור מגורים או דירות גן בקומת הקרקע.', 'הערות לטבלה 5 ותכסית מרבית.', { pre: '', parts: [['aslMax', 'מגבלת גובה מעל פני הים']] }, { pre: '', parts: [['garden', 'שטחי גינון'], [null, 'חלחול, חניה ורמפות']] }];
  const api = { convert, mapOf, RULES, NOTES, MISSING };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BinuiImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
