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
  const stop = (lead, facts) => { $('#lead').textContent = lead; $('#facts').textContent = facts; ['.bar', '#cards', '#typ', '.low', '#first'].forEach(s => { $(s).hidden = true; }); };
  const load = q.get('load');
  if (load) {
    const api = { plan: load, plot: q.get('plot'), onPlot(id) { try { history.replaceState(null, '', '?load=' + encodeURIComponent(load) + '&plot=' + encodeURIComponent(id)); } catch (e) { /* embedded */ } } };
    const at = +q.get('at') || 0, until = Date.now() + 15000; if (at) $('#lead').textContent = 'טוען את התוכנית…';
    const gone = () => stop('התוכנית לא שמורה בדפדפן הזה', 'פותחים אותה בתצוגת התשריטים, עם טבלה 5, ולוחצים על "הדמיית בינוי".');
    const start = pack => run(['lib/clipper.js', 'lib/three.js', 'engine.js', 'import.js'], () => {
      let d; try { d = BinuiImport.convert(pack); } catch (e) { console.error(e); return stop('לא הצלחנו לקרוא את התוכנית', 'אפשר לנסות לטעון אותה מחדש בתצוגת התשריטים.'); }
      const li = x => x.map(t => '<li>' + t + '</li>').join(''), by = {}; d.skipped.forEach(s => { (by[s.why] = by[s.why] || []).push(s.n); });
      const out = Object.keys(by).map(w => 'לא מוצגים: ' + by[w].join(', ') + '. הסיבה: ' + w + '.');
      const name = String(pack.name || '').replace(/[<>&]/g, ' ');
      document.title = 'הדמיית בינוי · ' + d.plan; $('#ttl').innerHTML = 'הדמיית בינוי · ' + d.plan + ' <small>' + name + ' · גרסה ' + BINUI_VERSION + '</small>';
      if (!Object.keys(d.plots).length) return stop('אין בתוכנית תאי שטח שאפשר להציג', out.join(' ') || 'לא נמצאו בטבלה 5 זכויות בנייה מעל הקרקע שמתאימות לתשריט.');
      $('#unread').hidden = false; $('#first').open = true; $('#src').textContent = 'טבלה 5 והתשריט נקראו מהתוכנית שנטענה. כל השאר הוא הנחה, כי התקנון לא נקרא:';
      $('#notes').innerHTML = li(BinuiImport.NOTES); $('#missing').innerHTML = li(BinuiImport.MISSING.concat(out));
      window.PLAN_DATA = d; window.GROUND_LEVEL = {}; window.ANNEX = {}; run(['app.js']);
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
  keys.forEach(k => {
    const a = document.createElement('a'); a.href = '?plan=' + k; a.textContent = BINUI_PLANS[k].plan + ' · ' + BINUI_PLANS[k].place;
    if (k === key) a.setAttribute('aria-current', 'page'); $('#plans').append(a);
  });
  const api = {
    plan: key, plot: q.get('plot'),
    onPlot(id) { try { history.replaceState(null, '', '?plan=' + key + '&plot=' + encodeURIComponent(id)); } catch (e) { /* embedded or opened from disk */ } }
  };
  if (!key) {
    stop('אין עדיין הדמיה מוכנה לתוכנית הזאת', 'אפשר לטעון אותה בתצוגת התשריטים, עם טבלה 5, וללחוץ שם על "הדמיית בינוי".');
    return api;
  }
  const c = BINUI_PLANS[key];
  document.title = 'הדמיית בינוי · ' + c.plan; $('#ttl').innerHTML = 'הדמיית בינוי · ' + c.plan + ' <small>' + c.place + ' · גרסה ' + BINUI_VERSION + '</small>';
  $('#notes').innerHTML = c.notes;
  $('#missing').innerHTML = (c.missing.length ? c.missing : ['הרשימה המלאה של ההנחות ומה שלא נבדק מופיעה בתחתית העמוד.']).map(t => '<li>' + t + '</li>').join('');
  run(['lib/clipper.js', 'lib/three.js', 'engine.js', 'data/' + key + '.js', 'app.js']);
  return api;
})();
