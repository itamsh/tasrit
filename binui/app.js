(function () {
  const COL = { res: 0xe9c46a, com: 0xd1495b, emp: 0x8d7bc4, pub: 0xb8794a }, USE = { res: 'מגורים', com: 'מסחר', emp: 'תעסוקה', pub: 'ציבור' };
  const GROUND = { road: 0xb9bdc1, open: 0xc3d6a0, pub: 0xe0cba8, lot: 0xe6e3da }, RED = 0xe11d2e;
  const ST = { ok: 'נכנס', warn: 'גבולי', bad: 'לא נכנס' };
  const $ = s => document.querySelector(s), fmt = n => Math.round(n).toLocaleString('en-US');
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  Engine.useRules(PLAN_DATA.rules, PLAN_DATA.assume);
  const ASKED = typeof BINUI !== 'undefined' && BINUI.plot;
  let id = ASKED && Object.prototype.hasOwnProperty.call(PLAN_DATA.plots, ASKED) ? ASKED : PLAN_DATA.plots['104'] ? '104' : Object.keys(PLAN_DATA.plots)[0], A = { ...Engine.DEFAULTS }, views = [], queued = false, renderer = null;
  const LIMR = 125; let showLimits = true, showBase = false, showBalc = true, tallest = 0, base = null, planOf = 0, lastList = [];
  // a limit is drawn only when some alternative comes near it (60%); otherwise it would float far above the view
  const limits = plot => [[Engine.RULES.aslCond, 0xe07b00], [Engine.RULES.aslMax, 0xc1121f]].map(([v, color]) => ({ v, color, z: v - GROUND_LEVEL[plot.id] })).filter(l => tallest >= .6 * l.z);
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 3000), target = new THREE.Vector3();

  // ---------- 3D
  function shapes(ps) {
    return Engine.parts(ps).map(p => {
      const s = new THREE.Shape(p[0].map(q => new THREE.Vector2(q[0], q[1])));
      p.slice(1).forEach(h => s.holes.push(new THREE.Path(h.map(q => new THREE.Vector2(q[0], q[1])))));
      return s;
    });
  }
  const box = (ps, h) => new THREE.ExtrudeGeometry(shapes(ps), { depth: h, bevelEnabled: false });
  const ccw = r => Engine.ringArea(r) < 0 ? r.slice().reverse() : r;
  function flat(g, ring, color, z) {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shapes([ccw(ring)])), new THREE.MeshBasicMaterial({ color, transparent: true })); m.position.z = z; m.userData.ground = true; g.add(m);
  }
  function outline(g, ring, color, z) {
    const geo = new THREE.BufferGeometry().setFromPoints(ring.map(p => new THREE.Vector3(p[0], p[1], z)));
    g.add(new THREE.LineLoop(geo, new THREE.LineBasicMaterial({ color })));
  }
  function buildScene(plot, alt) {
    const sc = new THREE.Scene(), g = new THREE.Group(); g.rotation.x = -Math.PI / 2; sc.add(g);
    sc.add(new THREE.HemisphereLight(0xffffff, 0xa8a090, 2.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(-90, 160, 110); sc.add(sun);
    plot.ctx.forEach(c => flat(g, c.p, GROUND[c.k], -.3));
    flat(g, plot.plot, 0xf6f3ea, 0); outline(g, plot.plot, 0x2b5fb8, .15); plot.envs.forEach(r => outline(g, r, RED, .2));
    if (alt.impossible) return sc;
    if (alt.yard) Engine.parts(alt.yard).forEach(p => { const m = new THREE.Mesh(new THREE.ShapeGeometry(shapes(p)), new THREE.MeshBasicMaterial({ color: 0x8fc46a, transparent: true })); m.position.z = .2; m.userData.ground = true; g.add(m); });
    const edge = new THREE.LineBasicMaterial({ color: 0x3a352c, transparent: true, opacity: .45 });
    alt.floors.forEach(f => {
      if (Engine.area(f.ps) < 1) return;
      const geo = box(f.ps, f.h), m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: f.over ? RED : COL[f.use] })); m.position.z = f.z + .25;
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edge); l.position.z = f.z + .25; g.add(m, l);
    });
    (alt.balconies || []).forEach(b => { // a thin slab in the building's own tone and a faint glass railing
      const s = new THREE.Mesh(box(b.ps, .2), new THREE.MeshLambertMaterial({ color: 0xdcb862 })), r = new THREE.Mesh(box(b.ps, 1.05), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .1, depthWrite: false }));
      s.position.z = r.position.z = b.z + .25; s.userData.balc = r.userData.balc = true; g.add(s, r);
    });
    if (base) base.levels.forEach((l, i) => {
      if (!l.ps.length) return;
      const geo = box(l.ps, l.h), m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x9aa3ab })), e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edge);
      m.position.z = e.position.z = l.z - .5; m.userData.base = e.userData.base = true; g.add(m, e);
    });
    // sea-level limits that wrap the whole surroundings (section 6.5)
    limits(plot).forEach(l => {
      const ring = []; for (let i = 0; i < 72; i++) ring.push([LIMR * Math.cos(i / 36 * Math.PI), LIMR * Math.sin(i / 36 * Math.PI)]);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shapes([ring])), new THREE.MeshBasicMaterial({ color: l.color, transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide })); m.position.z = l.z;
      const e = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring.map(p => new THREE.Vector3(p[0], p[1], l.z))), new THREE.LineBasicMaterial({ color: l.color }));
      m.userData.limit = e.userData.limit = true; g.add(m, e);
    });
    // what the plan allows: building lines x height
    const geo = box(plot.envs.map(ccw), alt.limitH);
    const v = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x3f8fd6, transparent: true, opacity: .07, depthWrite: false, side: THREE.DoubleSide })); v.position.z = .25;
    const vl = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0x3f8fd6, transparent: true, opacity: .55 })); vl.position.z = .25; g.add(v, vl);
    return sc;
  }
  function dispose(sc) { sc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  function draw() {
    queued = false; if (!renderer) return;
    views.forEach(v => {
      const w = v.canvas.clientWidth, h = v.canvas.clientHeight, r = Math.min(window.devicePixelRatio || 1, 2); if (!w) return;
      if (v.canvas.width !== Math.round(w * r) || v.canvas.height !== Math.round(h * r)) { v.canvas.width = Math.round(w * r); v.canvas.height = Math.round(h * r); }
      renderer.setPixelRatio(1); renderer.setSize(v.canvas.width, v.canvas.height, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      v.scene.traverse(o => { if (o.userData.limit) o.visible = showLimits; if (o.userData.balc) o.visible = showBalc; if (o.userData.base) o.visible = showBase; if (o.userData.ground) { o.material.opacity = showBase ? .25 : 1; o.material.depthWrite = !showBase; } });
      renderer.render(v.scene, camera);
      v.labels.forEach(l => { // label sits on the rim, on the right of the current view
        const a = Math.atan2(camera.position.x - target.x, camera.position.z - target.z), p = new THREE.Vector3(LIMR * .55 * Math.cos(a), l.z, -LIMR * .55 * Math.sin(a)).project(camera);
        const x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h; l.el.hidden = !showLimits || p.z > 1 || y < 0 || y > h - 10; l.el.style.left = Math.max(70, Math.min(w - 70, x)) + 'px'; l.el.style.top = y + 'px';
      });
      const c = v.canvas.getContext('2d'); c.clearRect(0, 0, v.canvas.width, v.canvas.height); c.drawImage(renderer.domElement, 0, 0);
    });
  }
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  function look(top) {
    const plot = PLAN_DATA.plots[id], r = Math.max(...plot.plot.map(p => Math.hypot(p[0], p[1])));
    const hs = views.filter(v => !v.alt.impossible).map(v => v.alt.height), h = hs.length ? Math.max(...hs) : 20;
    if (top) { target.set(0, 0, 0); camera.position.set(0, r * 4.6 + h, .1); }
    else { target.set(0, h * .42, 0); const d = Math.max(r * 4.2, h * 2.3 + r * 1.6); camera.position.set(-d * .5, h * .42 + d * .5, d * .72); }
    camera.lookAt(target); views.forEach(v => v.controls && v.controls.update()); redraw();
  }

  // ---------- page
  function floorsText(a) {
    const t = [];
    if (a.towerFloors.length) t.push((a.towerFloors.length > 1 ? 'מגדלים: ' : 'מגדל: ') + a.towerFloors.join(' ו־') + ' קומות');
    if (a.fabricFloors) t.push('מרקמי: ' + a.fabricFloors + ' קומות');
    return t.join(' · ');
  }
  function card(plot, alt) {
    const c = el('article', 'card');
    const st = alt.impossible ? 'na' : alt.status;
    c.append(el('header', '', `<div><h3>${alt.title}</h3><p>${alt.impossible ? 'לא אפשרי כאן' : alt.sub}</p></div><span class="chip ${st}">${alt.impossible ? 'לא אפשרי' : ST[st]}</span>`));
    const cv = el('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'הדמיית תלת־ממד: ' + alt.title);
    const box3d = el('div', 'stage'); box3d.append(cv); c.append(box3d);
    const labels = alt.impossible ? [] : limits(plot).map(l => { const e = el('span', 'limit', l.v + " מ' מעל פני הים"); e.style.background = '#' + l.color.toString(16).padStart(6, '0'); box3d.append(e); return { el: e, z: l.z }; });
    if (alt.impossible) c.append(el('p', 'note info', alt.impossible));
    else {
      c.append(el('p', 'floors', floorsText(alt)));
      c.append(el('dl', '', `<div><dt>תכסית</dt><dd>${Math.round(alt.coverage * 100)}%</dd></div><div><dt>שטח פתוח</dt><dd>${fmt(alt.open)} מ"ר</dd></div>${Engine.RULES.garden ? `<div><dt>פנוי לגינון (נדרש ${fmt(alt.garden.need)})</dt><dd>${fmt(alt.garden.free)} מ"ר</dd></div>` : ''}${alt.shared ? `<div><dt>משותפים (מינימום)</dt><dd>${fmt(alt.shared)} מ"ר</dd></div>` : ''}<div><dt>גובה</dt><dd>כ־${Math.round(alt.height)} מ'</dd></div>${alt.asl === null ? '' : `<div><dt>מעל פני הים</dt><dd>כ־${Math.round(alt.asl)} מ'</dd></div>`}`));
      alt.notes.forEach(n => c.append(el('p', 'note ' + n[0], n[1])));
    }
    $('#cards').append(c);
    const v = { canvas: cv, alt, scene: buildScene(plot, alt), labels };
    v.controls = new THREE.OrbitControls(camera, cv); cv.style.touchAction = 'pan-y'; v.controls.target = target; v.controls.enablePan = false; v.controls.maxPolarAngle = Math.PI / 2 - .03;
    v.controls.minDistance = 40; v.controls.maxDistance = 1200; v.controls.addEventListener('change', redraw);
    views.push(v);
  }
  // schematic typical floor, drawn as a plan
  function drawPlan(plot) {
    $('#typ').hidden = !lastList.length; $('#napkin').innerHTML = ''; if (!lastList.length) return;
    $('#ptabs').innerHTML = ''; lastList.forEach((a, i) => { const b = el('button', '', a.title); b.setAttribute('aria-pressed', i === planOf); b.onclick = () => { planOf = i; drawPlan(plot); }; $('#ptabs').append(b); });
    const a = lastList[planOf], p = a.plan, pad = 6, xs = plot.plot.map(q => q[0]), ys = plot.plot.map(q => q[1]), x0 = Math.min(...xs) - pad, y1 = Math.max(...ys) + pad, w = Math.max(...xs) + pad - x0, h = y1 - Math.min(...ys) + pad;
    const d = ps => ps.map(r => 'M' + r.map(q => (q[0] - x0).toFixed(2) + ' ' + (y1 - q[1]).toFixed(2)).join('L') + 'Z').join('');
    const path = (ps, fill, st, sw) => `<path d="${d(ps)}" fill="${fill}" stroke="${st}" stroke-width="${sw}" fill-rule="evenodd"/>`, hex = c => '#' + c.toString(16).padStart(6, '0'), fs = Math.max(1.9, Math.min(3, w / 45));
    const mid = ps => { const r = ps.slice().sort((x, y) => Math.abs(Engine.ringArea(y)) - Math.abs(Engine.ringArea(x)))[0], A2 = Engine.ringArea(r); let x = 0, y = 0; r.forEach((q, i) => { const n = r[(i + 1) % r.length], k = q[0] * n[1] - n[0] * q[1]; x += (q[0] + n[0]) * k; y += (q[1] + n[1]) * k; }); return [x / 6 / A2, y / 6 / A2]; };
    const bal = (a.balconies || []).filter(b => b.level === p.level); // one entry per building
    $('#plan').innerHTML = `<svg viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="קומה טיפוסית">` + path([plot.plot], '#f6f3ea', '#2b5fb8', .3) + plot.envs.map(r => path([r], 'none', '#e11d2e', .2)).join('')
      + p.other.map(o => path(o.ps, hex(COL[o.use]), '#3a352c', .2)).join('') + bal.map(b => path(b.ps, '#fff', '#a08a55', .12).replace('<path', '<path class="balc"')).join('')
      + p.homes.map(q => path(q.ps, q.facade < 6 ? '#e8a79a' : q.small ? '#f7e3ae' : '#e9c46a', '#5b4a1e', .22)).join('') + p.cores.map(c => path(c, '#b9bdc1', '#5b4a1e', .2)).join('')
      + p.homes.map(q => { const c = mid(q.ps); return `<text x="${(c[0] - x0).toFixed(1)}" y="${(y1 - c[1] + fs * .35).toFixed(1)}" font-size="${fs.toFixed(1)}" text-anchor="middle">${Math.round(q.area)}</text>`; }).join('') + '</svg>';
    // homes / common area as drawn, per building type
    const split = Object.entries({ fabric: 'מרקמי', tower: 'מגדל' }).map(([k, name]) => { const q = p.per.filter(x => x.type === k), ar = q.reduce((s, x) => s + x.area, 0), co = q.reduce((s, x) => s + x.core, 0); return ar ? `${name}: ${fmt(ar - co)} מ"ר לדירות (${Math.round((1 - co / ar) * 100)}%) ו־${fmt(co)} מ"ר לגרעין ולמסדרון` : ''; }).filter(Boolean).join('. ');
    $('#napkin').innerHTML = `<b>קומה טיפוסית, חלופה "${a.title}".</b> ${split}.`;
    const miss = p.per.reduce((m, q) => m + q.want - q.n, 0), t = p.per.reduce((m, q) => { (m[q.type] = m[q.type] || []).push(q.n); return m; }, {}), say = [];
    if (t.tower) say.push(t.tower.length > 1 ? `${t.tower.join(' ו־')} דירות במגדלים` : `${t.tower[0]} דירות במגדל`);
    if (t.fabric) say.push(`${t.fabric.reduce((x, y) => x + y, 0)} דירות בבנייה המרקמית`);
    $('#plantext').innerHTML = `<b>קומה ${p.level + 1}: ${say.join(', ')}.</b> ${split}. דירה ממוצעת כ־${Math.round(p.avg)} מ"ר כולל קירות, ${Math.round(p.smallShare * 100)}% דירות קטנות${p.smallShare < Engine.RULES.small ? ' (התקנון דורש לפחות 20%)' : ''}.` + (miss > Math.max(1, .05 * p.homes.length) ? ` כדי להכניס את כל ${fmt(plot.units)} הדירות צריך בקומה הזו עוד ${miss}, ולכן הדירות יצטרכו להיות קטנות יותר.` : ` בקצב הזה נכנסות בערך כל ${fmt(plot.units)} הדירות.`)
      + (p.dark ? `<br><span class="bad">${p.dark} דירות עם פחות מ־6 מ' חזית לאור (באדום בהיר).</span>` : '<br>לכל הדירות לפחות 6 מ\' חזית לאור.') + (p.coreShare > .3 ? `<br><span class="bad">הקומה עמוקה: ${Math.round(p.coreShare * 100)}% מהשטח לא מנוצל לדירות.</span>` : '')
      + (a.balconies && !a.setback && !Engine.RULES.unread && Engine.flushSides(plot).length ? '<br>לרחוב שבו קו הבניין יושב על קו המגרש אין מרפסות בולטות: התקנון אוסר לחרוג מקו המגרש.' : '');
  }
  function show(keepCamera) {
    const plot = PLAN_DATA.plots[id], dorms = plot.units && plot.uses.res;
    views.forEach(v => { v.controls.dispose(); dispose(v.scene); }); views = []; $('#cards').innerHTML = '';
    document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
    const res = Engine.alternatives({ ...plot, ground: GROUND_LEVEL[id] }, A);
    const R = Object.values(res.uses).reduce((a, b) => a + b, 0);
    const good = res.list.filter(a => !a.impossible && a.status !== 'bad').length;
    $('#lead').innerHTML = good === res.list.length ? 'הזכויות נכנסות בכל החלופות' : good === 0 ? 'הזכויות לא נכנסות באף אחת מהחלופות' : `הזכויות נכנסות ב־${good} מתוך ${res.list.length} חלופות`;
    $('#facts').innerHTML = `תא שטח ${id} · ${plot.landuse} · ${fmt(plot.area)} מ"ר · ${plot.units} יח"ד · עד ${plot.floors} קומות` + (res.towers ? '' : ' (מרקמי בלבד, לכן כל החלופות מרקמיות)') + (typeof GROUND_LEVEL[id] === 'number' ? ` · קרקע קיימת בגובה כ־${GROUND_LEVEL[id]} מ' מעל פני הים` : '');
    $('#uses').innerHTML = `<b>${fmt(R)} מ"ר</b> מעל הקרקע: ` + Object.entries(res.uses).filter(u => u[1]).map(([k, v]) => `<span><i style="background:#${COL[k].toString(16).padStart(6, '0')}"></i>${USE[k]} ${fmt(v)}</span>`).join('');
    base = res.base; $('#vbase').hidden = !base; $('#vbalc').hidden = !res.list.some(a => a.balconies);
    $('#basetext').textContent = !base ? '' : (base.ok ? `מרתפים: ${fmt(base.need)} מ"ר נכנסים ב־${base.floors} קומות מתחת לקרקע (מותר עד ${base.max}).` : `מרתפים: ${fmt(base.need)} מ"ר לא נכנסים ב־${base.max} הקומות המותרות, יש מקום לכ־${fmt(base.cap)}.`)
      + ` כדי לנצל את כל השטח המרתף צריך לתפוס לפחות ${Math.round(base.minShare * 100)}% מהמגרש.` + (base.metroArea ? ` ברצועת המטרו (כ־${fmt(base.metroArea)} מ"ר מהמגרש) חושבה קומת מרתף אחת בלבד.` : '') + (dorms && !Engine.RULES.unread ? ` מחסנים: עד 8 מ"ר לדירה, כלומר עד ${fmt(8 * plot.units)} מ"ר, במרתף או בקומת הקרקע.` : '');
    $('#basetext').className = base && !base.ok ? 'bad' : '';
    tallest = Math.max(0, ...res.list.filter(a => !a.impossible).map(a => a.height));
    const near = Engine.RULES.aslMax < 1e6 ? limits(plot) : [], top = Math.round(tallest + GROUND_LEVEL[id]);
    $('#limtext').textContent = Engine.RULES.aslMax >= 1e6 ? (plot.maxH ? `גובה מרבי: ${plot.maxH} מ' מעל הכניסה. החלופה הגבוהה מגיעה לכ־${tallest.toFixed(1)} מ'.` : `החלופה הגבוהה מגיעה לכ־${tallest.toFixed(1)} מ' מעל הכניסה. ${Engine.RULES.unread ? 'בטבלה 5 אין הגבלת גובה במטרים, והתקנון לא נבדק.' : 'בתקנון אין הגבלת גובה במטרים.'}`) : near.length ? 'משטחים אופקיים: הגובה המרבי מעל פני הים. כתום: 120 מ\', מעליו ההיתר מותנה בהפסקת הפעילות בשדה התעופה.' + (near.length > 1 ? ' אדום: 190 מ\', הגובה המרבי בתוכנית.' : '') : `מגבלת הגובה לא מוצגת: החלופה הגבוהה מגיעה לכ־${top} מ' מעל פני הים, רחוק מהסף של 120 מ'.`;
    $('#vlim').hidden = !near.length;
    $('#plotnotes').innerHTML = plot.notes.map(n => 'שימו לב: ' + n + '.').concat(res.skipped.map(s => `לא מוצגת חלופה "${s.title}": ${s.why}.`)).join('<br>');
    $('#vmamak').hidden = !dorms || !Engine.RULES.mamak; $('#vmamak').textContent = `ממ"ק במקום ממ"ד (+${fmt(4 * plot.units)} מ"ר)`; $('#vmamak').setAttribute('aria-pressed', !!A.mamak);
    $('#cards').className = 'n' + res.list.length;
    res.list.forEach(a => card(plot, a));
    lastList = res.list.filter(a => a.plan); planOf = Math.min(planOf, Math.max(0, lastList.length - 1)); drawPlan(plot);
    const an = typeof ANNEX !== 'undefined' && ANNEX[id]; $('#annex').hidden = !an;
    if (an) { $('#annex img').src = an.img; $('#annex p').textContent = an.text; }
    if (typeof BINUI !== 'undefined') BINUI.onPlot(id);
    keepCamera ? redraw() : look(false);
  }
  Object.values(PLAN_DATA.plots).forEach(p => { const b = el('button', '', `<b>${p.id}</b> ${p.landuse}`); b.dataset.id = p.id; b.onclick = () => { id = p.id; show(); }; $('#tabs').append(b); });
  document.querySelectorAll('#assume input').forEach(i => {
    const out = i.parentElement.querySelector('output'), set = () => { out.textContent = i.value + ' ' + i.dataset.u; };
    i.value = A[i.name]; set(); i.oninput = set; i.onchange = () => { A[i.name] = +i.value; show(true); };
  });
  $('#reset').onclick = () => { A = { ...Engine.DEFAULTS }; document.querySelectorAll('#assume input').forEach(i => { i.value = A[i.name]; i.oninput(); }); show(true); };
  $('#vlim').onclick = () => { showLimits = !showLimits; $('#vlim').setAttribute('aria-pressed', showLimits); redraw(); };
  $('#vbalc').onclick = () => { showBalc = !showBalc; $('#vbalc').setAttribute('aria-pressed', showBalc); redraw(); };
  $('#vbase').onclick = () => { showBase = !showBase; $('#vbase').setAttribute('aria-pressed', showBase); redraw(); };
  $('#vmamak').onclick = () => { A.mamak = !A.mamak; show(true); };
  $('#v3d').onclick = () => look(false); $('#vtop').onclick = () => look(true);
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { $('#nogl').hidden = false; }
  window.addEventListener('resize', redraw);
  show();
  window.__app = { views: () => views, pick: k => { id = k; show(); } };
})();
