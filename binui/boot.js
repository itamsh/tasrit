// Web version only: reads the plan and plot from the address and loads that plan's data alone.
// Switching plan is a full page load, so nothing can carry over from one plan to another.
var BINUI = (function () {
  const q = new URLSearchParams(location.search), $ = s => document.querySelector(s), keys = Object.keys(BINUI_PLANS);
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
    $('#lead').textContent = 'אין עדיין הדמיה לתוכנית הזאת'; $('#facts').textContent = 'אפשר לבחור אחת מהתוכניות שלמעלה.';
    ['.bar', '#cards', '#typ', '.low', '#first'].forEach(s => { $(s).hidden = true; });
    return api;
  }
  const c = BINUI_PLANS[key];
  document.title = 'הדמיית בינוי · ' + c.plan; $('#ttl').innerHTML = 'הדמיית בינוי · ' + c.plan + ' <small>' + c.place + ' · גרסה ' + BINUI_VERSION + '</small>';
  $('#notes').innerHTML = c.notes;
  $('#missing').innerHTML = (c.missing.length ? c.missing : ['הרשימה המלאה של ההנחות ומה שלא נבדק מופיעה בתחתית העמוד.']).map(t => '<li>' + t + '</li>').join('');
  ['lib/clipper.js', 'lib/three.js', 'engine.js', 'data/' + key + '.js', 'app.js'].forEach(src => {
    const s = document.createElement('script'); s.src = src; s.async = false;
    s.onerror = () => { $('#lead').textContent = 'העמוד לא נטען במלואו. כדאי לרענן.'; };
    document.body.append(s);
  });
  return api;
})();
