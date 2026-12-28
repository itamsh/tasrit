// The visitor's AI answer about the instructions (knowledge/takanon_questions.md, format takanon-2) -> values to approve one by one. No DOM.
// Only existing keys of Engine RULES are touched; everything else in the answer becomes a plain warning line.
// The pasted text is untrusted: every value is checked for type and range here, and every text must go through esc() before it is shown.
(function (root) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clip = (s, n) => { const t = (typeof s === 'string' || typeof s === 'number' ? String(s) : '').replace(/[\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; };
  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o), arr = x => Array.isArray(x) ? x : [];
  const Q = ['ground_homes', 'height', 'distances', 'street_wall', 'podium', 'active_front', 'roof', 'balconies', 'basement_open', 'homes_public'];
  const M = " מ'", pct = v => v + '%', met = v => v + M;

  // What an approved value does. rules(v, item) = the RULES keys it sets; was(R) = what the tool assumes until then.
  const TYPES = {
    fabricMax: { t: 'קומות בבנייה מרקמית', u: 'קומות', min: 1, max: 40, int: 1, show: v => `עד ${v} קומות`, rules: v => ({ fabricMax: v }), was: R => `עד ${R.fabricMax} קומות` },
    gapFF: { t: 'מרחק בין בניינים מרקמיים', u: "מ'", min: 1, max: 60, show: met, rules: v => ({ gapFF: v }), was: R => R.gapFF + M },
    gapFT: { t: 'מרחק בין מרקמי למגדל', u: "מ'", min: 1, max: 60, show: met, rules: v => ({ gapFT: v }), was: R => R.gapFT + M },
    gapTT: { t: 'מרחק בין מגדלים', u: "מ'", min: 1, max: 80, show: met, rules: v => ({ gapTT: v }), was: R => R.gapTT + M },
    gapTTextraFrom: { t: 'תוספת מרחק בין מגדלים, מטר לכל קומה', u: 'קומות', min: 1, max: 98, int: 1, show: v => `מעל ${v} קומות`, rules: v => ({ gapTTextraFrom: v }), was: R => R.gapTTextraFrom >= 99 ? 'אין תוספת' : `מעל ${R.gapTTextraFrom} קומות` },
    front: { t: 'בנייה לאורך הרחוב', u: '%', min: 0, max: 100, show: pct, rules: v => ({ front: v / 100, frontPub: v / 100 }), was: R => R.front ? pct(Math.round(R.front * 100)) : 'אין דרישה' },
    podium: { t: 'קומות במסד', u: 'קומות', min: 1, max: 6, int: 1, show: v => v === 1 ? 'קומה אחת' : v + ' קומות', rules: v => ({ podium: v }), was: R => R.podium === 1 ? 'קומה אחת' : R.podium + ' קומות', hint: 'משפיע רק על מגרשים שיש בהם תעסוקה.' },
    podiumMust: { t: 'חובה לבנות מסד', bool: 1, show: v => v ? 'כן' : 'לא', rules: v => ({ podiumMust: v }), was: R => R.podiumMust ? 'חובה' : 'אין חובה', hint: 'משפיע רק על מגרשים שיש בהם תעסוקה.' },
    roof: { t: 'קומת הגג, מתוך הקומה שמתחתיה', u: '%', min: 10, max: 100, show: v => 'עד ' + pct(v), rules: v => ({ roof: v / 100 }), was: R => `עד ${Math.round(R.roof * 100)}%` },
    roofSetback: { t: 'נסיגת קומת הגג מהרחוב', u: "מ'", min: 0, max: 20, show: met, rules: v => ({ roofSetback: v }), was: R => R.roofSetback ? R.roofSetback + M : 'אין נסיגה' },
    balcony: { t: 'מרפסות מעבר לקו הבניין', u: "מ'", min: 0, max: 5, show: v => v ? 'עד ' + v + M : 'אסור', rules: (v, i) => v ? { balconyOut: true, balcony: v, balconyAll: !!i.all } : { balconyOut: false }, was: R => R.balconyOut ? 'עד ' + R.balcony + M : 'בתוך הקו בלבד' },
    aslMax: { t: 'גובה מרבי מעל פני הים', u: "מ'", min: 5, max: 1500, show: met, rules: v => ({ aslMax: v }), was: R => R.aslMax >= 1e6 ? 'לא נבדק' : R.aslMax + M, hint: 'גובה הקרקע במגרש לא ידוע לכלי, ולכן הוא יזהיר רק אם הבניין לבדו גבוה מהמגבלה.' },
    aslCond: { t: 'גובה מעל פני הים שמעליו ההיתר מותנה', u: "מ'", min: 5, max: 1500, show: met, rules: v => ({ aslCond: v }), was: R => R.aslCond >= 1e6 ? 'לא נבדק' : R.aslCond + M, hint: 'גובה הקרקע במגרש לא ידוע לכלי, ולכן הוא יזהיר רק אם הבניין לבדו גבוה מהסף.' },
    green: { t: 'רצועה לרחוב שחייבת להישאר בלי מרתף', u: "מ' (0 = אין)", min: 0, max: 30, show: v => v ? v + M : 'אין, מרתף עד גבול המגרש', rules: v => ({ green: v || 99 }), was: R => R.green >= 99 ? 'אין' : R.green + M, hint: 'רצועה כזאת מקטינה מרתפים רק במגרשים בלי חזית פעילה.' },
    garden: { t: 'שטח מגונן במגרש', u: '%', min: 0, max: 90, show: v => 'לפחות ' + pct(v), rules: v => ({ garden: v / 100 }), was: R => R.garden ? `לפחות ${Math.round(R.garden * 100)}%` : 'אין דרישה' },
    small: { t: 'דירות קטנות', u: '%', min: 0, max: 100, show: v => 'לפחות ' + pct(v), rules: v => ({ small: v / 100 }), was: R => R.small ? `לפחות ${Math.round(R.small * 100)}%` : 'אין דרישה', hint: 'מופיע רק בהסבר לקומה הטיפוסית, ולא משנה את השאלה אם הזכויות נכנסות.' }
  };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // a value the engine may use, or null
  function valid(type, v) {
    const T = has(TYPES, type) && TYPES[type]; if (!T) return null; if (T.bool) return typeof v === 'boolean' ? v : null;
    if (typeof v !== 'number' || !isFinite(v)) return null; const x = T.int ? v : Math.round(v * 100) / 100;
    return x >= T.min && x <= T.max && (!T.int || x === Math.round(x)) && !(type === 'balcony' && x > 0 && x < .5) && !(type === 'green' && x > 0 && x < .5) ? x : null;
  }

  // ---------- reading the pasted text
  function balanced(s, i) { // index of the bracket that closes s[i], or -1
    let d = 0, q = false; for (let j = i; j < s.length; j++) { const c = s[j]; if (q) { if (c === '\\') j++; else if (c === '"') q = false; } else if (c === '"') q = true; else if (c === '{' || c === '[') d++; else if ((c === '}' || c === ']') && !--d) return j; } return -1;
  }
  const tryJson = s => { try { return JSON.parse(s); } catch (e) { return undefined; } };
  function lenient(s) { return tryJson(s) || tryJson(s.replace(/,(\s*[}\]])/g, '$1').replace(/([:\[,]\s*)None\b/g, '$1null').replace(/([:\[,]\s*)True\b/g, '$1true').replace(/([:\[,]\s*)False\b/g, '$1false')); }
  const answersOf = o => !isObj(o) ? null : isObj(o.answers) ? o.answers : Q.some(k => has(o, k)) ? o : null;
  // -> { data } or { error: 'none' | 'long' | 'cut' | 'broken' }
  function parse(text) {
    let s = String(text == null ? '' : text); if (s.length > 400000) return { error: 'long' };
    s = s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/([א-ת])"(?=[א-ת])/g, '$1״'); // מ"ר inside a text would end it
    if (/[“”„]\s*(answers|format|height)\s*[“”]/.test(s)) s = s.replace(/[“”„]/g, '"'); // a word processor changed the quotation marks
    if (!s.includes('{')) return { error: s.trim() ? 'none' : 'empty' };
    let best = null, cut = false, bad = false;
    for (let i = s.indexOf('{'), n = 0; i >= 0 && n < 300; n++) {
      const j = balanced(s, i), head = /^\{\s*"(format|plan|answers|ground_homes)"/.test(s.slice(i, i + 60));
      if (j < 0) { if (head) cut = true; i = s.indexOf('{', i + 1); continue; }
      const o = lenient(s.slice(i, j + 1)), a = answersOf(o); if (a && !((cut || bad) && !/^\{\s*"(format|plan)"/.test(s.slice(i, i + 60)))) best = filled(o) || !best ? o : best; else if (head && !o) bad = true; // the last answer wins, never the empty template or an inner part of a cut answer
      i = s.indexOf('{', o ? j + 1 : i + 1);
    }
    return best ? { data: best } : { error: cut ? 'cut' : bad ? 'broken' : 'none' };
  }
  const recs = (o, k) => { const v = (answersOf(o) || {})[k]; return (Array.isArray(v) ? v : isObj(v) ? [v] : []).filter(isObj).slice(0, 40); };
  const META = ['plots', 'landuses', 'condition', 'strength', 'section', 'quote', 'levels'], filled = o => arr(o && o.notes).some(n => isObj(n) && clip(n.text, 9)) || Q.some(k => recs(o, k).some(r => Object.keys(r).some(f => !META.includes(f) && r[f] !== null && r[f] !== '')));

  // ---------- plan number and plots
  const groups = s => (String(s || '').match(/\d+/g) || []).map(x => x.replace(/^0+(?=\d)/, '')).sort().join('-');
  // 'same' | 'other' | 'unknown' (one of the two has no number)
  function samePlan(answer, page) { const a = groups(clip(answer, 80)), b = groups(page); return !a || !b ? 'unknown' : a === b ? 'same' : 'other'; }
  const bare = s => String(s || '').replace(/["'׳״`’.]/g, '').replace(/[-־\s]+/g, ' ').trim();
  function idsIn(x, ids) { // 101, "101", "201-204", "103, 104"
    const out = new Set(), t = clip(typeof x === 'number' ? String(x) : x, 2000); if (ids.includes(t)) out.add(t);
    t.replace(/(\d+)\s*[-–־]\s*(\d+)/g, (m, a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); ids.forEach(i => { if (/^\d+$/.test(i) && +i >= lo && +i <= hi) out.add(i); }); return ' '; }).replace(/\d+/g, m => { if (ids.includes(m)) out.add(m); return ' '; });
    return ids.filter(i => out.has(i));
  }
  // plots = { id: landuse }. -> { ids: null (the whole plan) | [..] } ; an instruction for plots that are not here gives ids: []
  function scope(r, plots) {
    const ids = Object.keys(plots), P = arr(r.plots).slice(0, 400), L = arr(r.landuses).slice(0, 60).map(x => bare(clip(x, 80))).filter(Boolean); let on = ids;
    if (P.length) on = ids.filter(i => P.some(p => idsIn(p, ids).includes(i)));
    else if (L.length) on = ids.filter(i => { const n = bare(plots[i]); return L.some(l => n === l || n.startsWith(l + ' ') && n.length === l.length + 2); }); // "מגורים" also covers "מגורים ד'"
    const ex = clip(r.condition, 600).match(/(?:למעט|פרט ל|חוץ מ|לא (?:יחול|תחול|חלה?|נדרשת?))[^.;]*/g); // "does not apply to plots 201-204"
    const out = ex ? idsIn(ex.join(' '), ids) : []; if (out.length < on.length) on = on.filter(i => !out.includes(i));
    return on.length === ids.length ? null : on;
  }
  const where = (ids, n = 12) => !ids ? 'כל המגרשים' : ids.length === 1 ? 'מגרש ' + ids[0] : `${ids.length} מגרשים: ${ids.slice(0, n).join(', ')}${ids.length > n ? ` ועוד ${ids.length - n}` : ''}`;

  // ---------- answer -> items to approve + warning lines
  function read(data, plots, D) {
    const items = [], warns = [], seen = new Set();
    const num = v => { if (typeof v === 'number') return isFinite(v) ? v : null; const m = typeof v === 'string' && v.trim().match(/^(\d+(?:\.\d+)?)\s*(%|אחוזים?|מ['׳]?|מטרים?|קומות|מ["״]ר)?$/); return m ? +m[1] : null; };
    const bool = v => typeof v === 'boolean' ? v : /^(true|כן)$/i.test(v) ? true : /^(false|לא)$/i.test(v) ? false : null;
    const base = r => ({ sec: clip(r.section, 60), quote: clip(r.quote, 320), cond: clip(r.condition, 320) });
    const warn = (r, t, cond = true) => {
      const ids = scope(r, plots), c = clip(r.condition, 200), x = { t: clip(t, 300), on: ids && ids.length ? where(ids, 8) : '', sec: clip(r.section, 60), cond: cond ? c : '' }, k = x.t + x.on + x.sec; if (warns.length < 60 && !seen.has(k)) { seen.add(k); warns.push(x); } };
    const add = (r, type, v, more = {}) => {
      const T = TYPES[type], x = valid(type, v), ids = scope(r, plots), said = v === null ? '' : T.bool ? T.show(v) : `${v} ${T.u}`;
      if (r.strength === 'preferred') return warn(r, `המלצה בלבד, לא חובה. ${T.t}${said ? ': ' + (x === null ? said : T.show(x)) : ''}`);
      if (ids && !ids.length) return warn({ ...r, plots: [], landuses: [] }, `${T.t}: ${x === null ? said : T.show(x)}. לא נמצא כאן מגרש שההוראה חלה עליו`);
      if (x === null && !more.ask) return warn(r, `${T.t}: בתשובה כתוב ${said || 'ערך לא ברור'}, וזה מחוץ לתחום שהכלי מקבל`);
      const it = { type, ids, ai: x, v: x, st: null, ...base(r), notes: (more.notes || []).concat(/ככל הניתן|ככל האפשר|מומלץ/.test(clip(r.quote, 400)) ? ['בציטוט כתוב "ככל הניתן" או "מומלץ", ולכן ייתכן שזו לא חובה.'] : []) }; if (more.all !== undefined) it.all = more.all;
      it.id = idOf(it); if (items.length < 120 && !items.some(q => q.id === it.id)) items.push(it);
    };
    // a field that is filled but unreadable is reported, never dropped silently
    const field = (r, k, f, name) => { const raw = r[k]; if (raw === null || raw === undefined || raw === '' || raw === 'not_stated' || raw === 'not_found') return null; const v = f(raw); if (v === null) warn(r, `${name}: הערך שבתשובה לא ברור (${clip(isObj(raw) || Array.isArray(raw) ? 'רשימה' : String(raw), 40)})`); return v; };

    recs(data, 'height').forEach(r => {
      const fl = field(r, 'fabric_max_floors', num, 'קומות בבנייה מרקמית'), m = field(r, 'fabric_max_m', num, 'גובה בנייה מרקמית'), incl = bool(r.floors_include_ground_and_roof);
      if (fl !== null) add(r, 'fabricMax', fl, { notes: incl === false ? ['לפי התשובה המספר לא כולל את קומת הקרקע או את קומת הגג. הכלי סופר גם אותן, ולכן ייתכן שצריך להוסיף.'] : [] });
      else if (m !== null) { const top = r.fabric_max_m_to === 'top_floor_entry', n = (top ? 2 : 1) + Math.floor((m - D.hGround) / D.hRes + .01); add(r, 'fabricMax', n, { notes: [`בתקנון כתוב ${m} מ' ${top ? 'עד הכניסה לקומה העליונה' : 'עד ראש הבניין'}. מספר הקומות חושב לפי גובה הקומות בכלי (קרקע ${D.hGround} מ', קומה ${D.hRes} מ').`] }); }
      const mx = field(r, 'max_height_m', num, 'גובה מרבי'), co = field(r, 'conditional_height_m', num, 'גובה מותנה');
      if (mx !== null) r.max_height_from === 'sea' ? add(r, 'aslMax', mx) : warn(r, `גובה מרבי ${mx} מ'${r.max_height_from === 'ground' ? ' מהקרקע' : ', לא ברור ממה הוא נמדד'}. הכלי בודק גובה כזה רק אם הוא מופיע בטבלה 5`);
      if (co !== null) r.conditional_height_from === 'sea' ? add(r, 'aslCond', co) : warn(r, `מעל ${co} מ'${r.conditional_height_from === 'ground' ? ' מהקרקע' : ''} היתר הבנייה מותנה`);
    });
    recs(data, 'distances').forEach(r => {
      [['fabric_fabric_m', 'gapFF'], ['fabric_tower_m', 'gapFT'], ['tower_tower_m', 'gapTT']].forEach(([k, t]) => { const v = field(r, k, num, TYPES[t].t); if (v !== null) add(r, t, v); });
      const e = field(r, 'extra_m_per_floor', num, 'תוספת מרחק לקומה'), f = field(r, 'extra_above_floors', num, 'תוספת מרחק לקומה');
      if (e) e === 1 && f !== null ? add(r, 'gapTTextraFrom', f) : warn(r, `תוספת של ${e} מ' למרחק בין מגדלים לכל קומה${f === null ? '' : ` מעל ${f} קומות`}`);
      if (bool(r.attached_allowed) === false) warn(r, 'אסור להצמיד בניינים בקיר משותף');
    });
    recs(data, 'street_wall').forEach(r => { const v = field(r, 'min_share_percent', num, TYPES.front.t); if (v !== null) add(r, 'front', v); else if (bool(r.attach_to_front_line)) warn(r, 'חובה להצמיד את הבניין לקו הבניין הקדמי, בלי אחוז מוגדר'); });
    recs(data, 'podium').forEach(r => {
      const a = field(r, 'min_floors', num, TYPES.podium.t), b = field(r, 'max_floors', num, TYPES.podium.t), q = field(r, 'required', bool, TYPES.podiumMust.t);
      if (a !== null || b !== null) add(r, 'podium', a === null || a < 1 ? b === null ? a : b : a, { notes: a !== null && b !== null && a !== b ? [`בתקנון מותרות ${a} עד ${b} קומות. הכלי בונה מסד במספר אחד.`] : [] }); if (q !== null) add(r, 'podiumMust', q);
    });
    recs(data, 'roof').forEach(r => {
      const p = field(r, 'roof_max_percent', num, TYPES.roof.t), s = field(r, 'roof_setback_m', num, TYPES.roofSetback.t), f = field(r, 'upper_setback_from_floor', num, 'נסיגה בקומות עליונות'), u = field(r, 'upper_setback_m', num, 'נסיגה בקומות עליונות');
      if (p !== null) add(r, 'roof', p); if (s !== null) add(r, 'roofSetback', s, { notes: r.roof_setback_sides === 'all' ? ['בתקנון הנסיגה נדרשת מכל הצדדים. הכלי מחשב אותה רק בצד הרחוב.'] : [] });
      if (u) warn(r, `נסיגה של ${u} מ' בקומות העליונות${f === null ? '' : `, מקומה ${f}`}`);
    });
    recs(data, 'balconies').forEach(r => {
      const v = field(r, 'beyond_line_m', num, TYPES.balcony.t), all = r.sides === 'all'; if (v !== null) add(r, 'balcony', v, { all, notes: v ? [all ? 'לכל הכיוונים.' : r.sides === 'front' ? 'לחזית הקדמית בלבד.' : 'לא כתוב לאיזה כיוון, ולכן הכלי מתיר אותן רק לרחוב.'] : [] });
      else if (clip(r.condition, 5) || bool(r.may_cross_plot_line) !== null || r.sides) warn(r, 'יש בתקנון הוראה על מרפסות בלי מידה ברורה מעבר לקו הבניין');
      if (bool(r.may_cross_plot_line)) warn(r, 'מותר למרפסות לחרוג מגבול המגרש. הכלי משאיר אותן בתוך המגרש', false);
    });
    recs(data, 'basement_open').forEach(r => {
      const b = field(r, 'basement_to_plot_line', bool, 'מרתף עד גבול המגרש'), m = clip(r.condition + ' ' + r.quote, 900).match(/(\d+(?:\.\d+)?)\s*(?:מ['׳]|מטר)/);
      if (b === true) add({ ...r, strength: 'must' }, 'green', 0); else if (b === false) { const w = m ? valid('green', +m[1]) : null; add(r, 'green', w || null, { ask: true, notes: [w ? 'הרוחב נלקח מתוך התנאי או הציטוט. כדאי לוודא שזה המספר הנכון.' : 'לא מצאנו בתשובה את רוחב הרצועה. לוחצים על "תיקון" וכותבים אותו.'] }); }
      const g = field(r, 'garden_min_percent', num, TYPES.garden.t), p = field(r, 'permeable_min_percent', num, 'שטח חלחול'), x = field(r, 'basement_max_percent', num, 'שטח מרתף מרבי');
      if (g !== null) add(r, 'garden', g); if (p) warn(r, `לפחות ${p}% מהמגרש פנויים לחלחול`); if (x !== null && x < 100) warn(r, `מרתף על ${x}% מהמגרש לכל היותר`);
    });
    // one record per kind of small home: the shares add up
    const sm = {}; recs(data, 'homes_public').forEach(r => {
      const s = field(r, 'small_homes_min_percent', num, TYPES.small.t), a = field(r, 'avg_home_max_m2', num, 'שטח דירה ממוצע');
      if (s !== null) { const k = JSON.stringify([scope(r, plots), r.strength === 'preferred']); (sm[k] = sm[k] || []).push([r, s]); } if (a !== null) warn(r, `שטח דירה ממוצע: עד ${a} מ"ר`, false);
      if (r.public_floor === 'any') warn(r, 'שטחי ציבור מותרים בכל קומה. הכלי ממקם אותם בקומת הקרקע', false); if (bool(r.public_yard_required)) warn(r, 'נדרשת חצר לשטחי הציבור', false);
    });
    Object.values(sm).forEach(L => { const t = L.reduce((s, x) => s + x[1], 0); add(L.length > 1 ? { ...L[0][0], quote: [...new Set(L.map(x => clip(x[0].quote, 150)))].join(' | '), section: [...new Set(L.map(x => clip(x[0].section, 30)))].join(', ') } : L[0][0], 'small', t, { notes: L.length > 1 ? [`סכום של ${L.map(x => x[1] + '%').join(' ועוד ')}, לפי סוגי הדירות בתשובה.`] : [] }); });
    recs(data, 'ground_homes').forEach(r => { const a = field(r, 'allowed', bool, 'דירות בקרקע'); if (a === false) warn(r, 'אסור לבנות דירות בקומת הקרקע'); else { if (bool(r.gardens_allowed) === false) warn(r, 'אסור להצמיד גינות פרטיות לדירות הקרקע'); if (bool(r.gardens_to_street) === false) warn(r, 'גינות של דירות קרקע לא יפנו לרחוב'); } });
    recs(data, 'active_front').forEach(r => { const s = field(r, 'min_share_percent', num, 'חזית פעילה'), w = field(r, 'setback_min_m', num, 'נסיגה בחזית פעילה'); if (s) warn(r, `חזית פעילה לאורך ${s}% מהחזית לפחות`); if (bool(r.setback_required) || w) warn(r, `קולונדה או נסיגה בקומת הקרקע${w ? ` ברוחב ${w} מ' לפחות` : ''}`, !s); });
    arr(isObj(data) && data.notes).slice(0, 20).forEach(n => { const o = isObj(n) ? n : { text: n }; if (clip(o.text, 300)) warn(o, clip(o.text, 300).replace(/\.$/, '')); });
    const order = Object.keys(TYPES); items.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    return { items, warns };
  }

  // ---------- state = { v: 1, plan, items, warns }: st 'ok' = approved, 'no' = not used, null = waiting
  const spot = i => i.type + '|' + (i.ids ? i.ids.join(',') : '*'), idOf = i => spot(i) + '|' + i.ai;
  // a new answer keeps every decision already made; only values nobody decided on are replaced
  function merge(old, now) {
    const done = old ? old.items.filter(i => i.st) : [], items = now.items.map(i => { const k = done.find(o => o.id === i.id); return k ? { ...i, st: k.st, v: k.v, all: k.all === undefined ? i.all : k.all } : i; });
    return { v: 1, plan: now.plan, items: items.concat(done.filter(o => o.st === 'ok' && !items.some(i => i.id === o.id))), warns: now.warns };
  }
  // one approved value per subject and plots: approving another one replaces it
  function decide(S, id, st, v) {
    const me = S.items.find(i => i.id === id); if (!me) return false; const x = v === undefined ? me.v : valid(me.type, v); if (st === 'ok' && x === null) return false;
    if (st === 'ok') S.items.forEach(i => { if (i !== me && i.st === 'ok' && spot(i) === spot(me)) i.st = 'no'; }); me.st = st; me.v = st === 'ok' ? x : me.ai; return true;
  }
  const rival = (S, me) => S.items.find(i => i !== me && i.st === 'ok' && spot(i) === spot(me));
  // RULES keys set for one plot; an instruction for fewer plots overrides a wider one
  function patch(S, plot) { return !S ? {} : Object.assign({}, ...S.items.filter(i => i.st === 'ok' && (!i.ids || i.ids.includes(plot))).sort((a, b) => (b.ids ? b.ids.length : 1e9) - (a.ids ? a.ids.length : 1e9)).map(i => TYPES[i.type].rules(i.v, i))); }
  // 'all' / 'some' / '' = is this subject approved for every plot, for some, or for none
  function covered(S, type, ids) { const L = S ? S.items.filter(i => i.st === 'ok' && i.type === type) : []; return !L.length ? '' : ids.every(p => L.some(i => !i.ids || i.ids.includes(p))) ? 'all' : 'some'; }

  // ---------- storage in this browser, one record per plan. Checked again on reading; an empty state is never written
  const KEY = 'binui_takanon:';
  function restore(raw, key, plots) {
    const o = typeof raw === 'string' ? tryJson(raw) : raw; if (!isObj(o) || o.v !== 1 || o.key !== key) return null; const ids = Object.keys(plots), strs = (a, n) => arr(a).filter(x => typeof x === 'string').map(x => clip(x, n));
    const items = arr(o.items).filter(isObj).slice(0, 200).map(i => {
      if (!has(TYPES, i.type) || i.ids !== null && !Array.isArray(i.ids)) return null; const on = i.ids && i.ids.filter(x => ids.includes(x)); if (on && !on.length) return null;
      const ai = valid(i.type, i.ai), v = valid(i.type, i.v), it = { type: i.type, ids: on, ai, v, st: i.st === 'ok' && v !== null ? 'ok' : i.st === 'no' ? 'no' : null, sec: clip(i.sec, 60), quote: clip(i.quote, 320), cond: clip(i.cond, 320), notes: strs(i.notes, 300).slice(0, 5) }; if (i.type === 'balcony') it.all = i.all === true; it.id = idOf(it); return it;
    }).filter(Boolean);
    const warns = arr(o.warns).filter(isObj).slice(0, 60).map(w => ({ t: clip(w.t, 300), on: clip(w.on, 200), sec: clip(w.sec, 60), cond: clip(w.cond, 200) })).filter(w => w.t);
    return items.length || warns.length ? { v: 1, plan: clip(o.plan, 80), items, warns } : null;
  }
  function load(store, key, plots) { try { return key ? restore(store.getItem(KEY + key), key, plots) : null; } catch (e) { return null; } }
  function save(store, key, S) { if (!key || !S || !S.items.length && !S.warns.length) return false; try { store.setItem(KEY + key, JSON.stringify({ ...S, key })); return true; } catch (e) { return false; } }

  // assumption lines: a string, or { pre, parts: [[subject or null, text]] } whose approved parts are left out
  function assume(list, S, ids) {
    return list.map(n => {
      if (typeof n === 'string') return n; const typed = n.parts.filter(p => p[0]), left = n.parts.map(([k, t]) => { const c = k ? covered(S, k, ids) : ''; return c === 'all' ? '' : t + (c ? ' (במגרשים שלא אושר להם ערך אחר)' : ''); }).filter(Boolean);
      return !left.length || typed.length && n.drop && !typed.some(p => covered(S, p[0], ids) !== 'all') ? '' : n.pre + left.join(', ') + '.';
    }).filter(Boolean);
  }
  const api = { balanced, lenient, TYPES, esc, clip, valid, parse, filled, samePlan, scope, where, read, merge, decide, rival, patch, covered, restore, load, save, assume, KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BinuiTakanon = api;
})(typeof window !== 'undefined' ? window : globalThis);
