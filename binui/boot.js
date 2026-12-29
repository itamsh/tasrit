// Web version only: reads the plan and plot from the address and loads that plan's data alone.
// ?plan=2070 = a plan whose instructions were read; ?load=<key> = a plan handed over by tasrit through this browser's IndexedDB.
// Switching plan is a full page load, so nothing can carry over from one plan to another.
var BINUI = (function () {
  const q = new URLSearchParams(location.search), $ = s => document.querySelector(s), keys = Object.keys(BINUI_PLANS);
  const run = (list, done) => { let left = list.length; list.forEach(src => {
    const s = document.createElement('script'); s.src = src; s.async = false;
    s.onload = () => { if (!--left && done) done(); };
    s.onerror = () => { $('#lead').textContent = 'העמוד לא נטען במלואו. כדאי לרענן.'; };
    document.body.append(s);
  }); };
  const stop = (lead, facts) => { $('#lead').textContent = lead; $('#facts').textContent = facts; $('#app').className = 'stop'; };
  const title = (plan, more) => { document.title = 'הדמיית בינוי · ' + plan; $('#ttl').innerHTML = plan + ' <span>' + more + '</span>'; $('#ttl').title = 'הדמיית בינוי, גרסה ' + BINUI_VERSION; };
  const ex = $('#ex'), add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; ex.append(o); };
  add('', 'תוכניות לדוגמה'); keys.forEach(k => add(k, BINUI_PLANS[k].plan + ' · ' + BINUI_PLANS[k].place));
  ex.onchange = () => { if (ex.value) location.href = '?plan=' + ex.value; };
  const load = q.get('load');
  if (load) {
    const api = { plan: load, plot: q.get('plot'), onPlot(id) { try { history.replaceState(null, '', '?load=' + encodeURIComponent(load) + '&plot=' + encodeURIComponent(id)); } catch (e) { /* embedded */ } } };
    const at = +q.get('at') || 0, until = Date.now() + 15000; if (at) $('#lead').textContent = 'טוען את התוכנית…';
    const gone = () => stop('התוכנית לא שמורה בדפדפן הזה', 'פותחים אותה בתצוגת התשריטים, עם טבלה 5, ולוחצים על "הדמיית בינוי".');
    const start = pack => run(['lib/clipper.js', 'lib/three.js', 'engine.js', 'inspect.js', 'import.js', 'takanon.js', 'checklist.js', 'questions.js', 'annex_read.js'], () => {
      let d; try { d = BinuiImport.convert(pack); } catch (e) { console.error(e); return stop('לא הצלחנו לקרוא את התוכנית', 'אפשר לנסות לטעון אותה מחדש בתצוגת התשריטים.'); }
      const by = {}; d.skipped.forEach(s => { (by[s.why] = by[s.why] || []).push(s.n); });
      const out = Object.keys(by).map(w => 'לא נבדקו: ' + by[w].join(', ') + ' (' + w + ').');
      const name = String(pack.name || '').replace(/[<>&]/g, ' ');
      title(d.plan, name);
      if (!Object.keys(d.plots).length) return stop('אין בתוכנית תאי שטח שאפשר להציג', out.join(' ') || 'לא נמצאו בטבלה 5 זכויות בנייה מעל הקרקע שמתאימות לתשריט.');
      // the instructions file itself, as tasrit fetched it (kept in this browser only), or the plan's page on mavat
      const docs = []; try { (pack.docs || []).forEach(f => docs.push({ name: String(f.name || ''), href: URL.createObjectURL(f) })); } catch (e) { console.error(e); }
      const url = /^https:\/\/mavat\.iplan\.gov\.il\/SV4\/\d+\/\d+\/\d+/.test(pack.url || '') ? pack.url : '';
      window.PLAN_INFO = { read: false, docs, url, plan: d.plan, notes: BinuiImport.NOTES, missing: BinuiImport.MISSING, skipped: out };
      window.PLAN_DATA = d; window.PLAN_MAP = d.map; window.PLAN_GEO = { plots: pack.plots.map(p => ({ n: p.n, g: p.g })), arcs: pack.arcs }; window.GROUND_LEVEL = {}; window.ANNEX = {}; run(['app.js']);
    });
    try {
      const o = indexedDB.open('binui_plans', 1); o.onupgradeneeded = () => o.result.createObjectStore('plans', { keyPath: 'key' }); o.onerror = gone;
      o.onsuccess = () => { const read = () => { const g = o.result.transaction('plans').objectStore('plans').get(load); g.onerror = gone; g.onsuccess = () => {
          const r = g.result; if (r && (!at || r.when >= at)) { o.result.close(); return start(r); }
          if (!at || Date.now() > until) { o.result.close(); return gone(); }
          setTimeout(read, 150); // tasrit is still writing it (an older copy of the same plan is not used)
        }; }; read(); };
    } catch (e) { gone(); }
    return api;
  }
  // accepts "2070" and also a full number such as "תמל/ 2070"; any other plan is reported, never replaced silently
  const asked = (q.get('plan') || '').trim(), norm = s => s.replace(/[\s"'״׳]/g, '');
  const key = asked ? keys.find(k => k === asked || norm(BINUI_PLANS[k].plan) === norm(asked)) : keys[0];
  const api = {
    plan: key, plot: q.get('plot'),
    onPlot(id) { try { history.replaceState(null, '', '?plan=' + key + '&plot=' + encodeURIComponent(id)); } catch (e) { /* embedded or opened from disk */ } }
  };
  if (!key) {
    stop('אין עדיין הדמיה מוכנה לתוכנית הזאת', 'אפשר לטעון אותה בתצוגת התשריטים, עם טבלה 5, וללחוץ שם על "הדמיית בינוי".');
    return api;
  }
  const c = BINUI_PLANS[key];
  title(c.plan, c.place);
  window.PLAN_INFO = { read: true, plan: c.plan, notes: c.notes, missing: c.missing, skipped: [] };
  run(['lib/clipper.js', 'lib/three.js', 'engine.js', 'inspect.js', 'data/' + key + '.js', 'app.js']);
  return api;
})();
