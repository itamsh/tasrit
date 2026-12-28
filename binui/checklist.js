// The visitor's AI answer to the list question (knowledge/שאלה לתקנון - רשימה.txt, format takanon-list-3): instructions to go over plot by plot. No DOM.
// Reading and marking only: nothing here reaches the engine. The pasted text is untrusted: clipped and typed here, and shown only through TK.esc().
(function (root) {
  const TK = typeof module !== 'undefined' && module.exports ? require('./takanon.js') : root.BinuiTakanon, clip = TK.clip;
  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o), arr = x => Array.isArray(x) ? x : x === null || x === undefined || x === '' ? [] : [x];
  const WHERE = { 'קרקע': 'תוכנית קומת הקרקע', 'קומות': 'חתך ותוכניות הקומות', 'גג': 'תוכנית הגג', 'מרתף': 'תוכנית המרתף', 'מגרש': 'תוכנית קומת הקרקע', 'דירות': 'קומה טיפוסית' }, MARKS = ['מסתדר', 'לא מסתדר', 'לא רלוונטי'], MAX = 150;

  // User's rule (2026-12-28): an instruction with no bearing on realizing the built volume is not shown at all.
  // 'drop' = not shown, 'info' = a permission to move or convert areas (nothing to compare), 'check' = to go over. In doubt: check.
  const VOL = /מ"ר|מטר|\d\s*מ'|קומות|קומת|נסיג|דירוג|תכסית|מרתף|חניון|מרפס|מסחר|דירות גן|חלחול|מגוננ|זכויות|שטחים|גובה|פתוח|מעבר|נספח/;
  function kind(text) {
    const t = String(text || '').replace(/[״”“]/g, '"').replace(/[׳’]/g, "'");
    if (/^קווי הבניין/.test(t) && /תשריט/.test(t) && !/\d\s*מ'|חריג|מרפס|זיקת|בכפוף|קומת|קומות|עילי/.test(t)) return 'drop'; // the massing is already built inside the drawn lines
    if (/(להעביר|לנייד)[^.]*(יחידות הדיור|יחידות דיור|דירות)/.test(t) && !/זכויות|שטחי|קומה|קומות/.test(t)) return 'drop'; // homes move, volume does not
    if (/גגות (שימושיים|מועילים)|גג מועיל|גינות גג|כיסא גלגלים|עובי קיר/.test(t)) return 'drop';
    if (/גדר|רצועה ירוקה|כניסות.*(מופרדות|נפרדות)/.test(t) && !VOL.test(t)) return 'drop';
    return /^(אפשר|מותר|ניתן|יותר) (להעביר|לנייד|להמיר)/.test(t) ? 'info' : 'check';
  }

  // plots named in an instruction -> plots of this page: 101, "101", "103, 104", "329-511", "15A". null = the whole plan, [] = none of them is here
  function plotsOf(list, ids) {
    const L = arr(list).filter(x => typeof x === 'string' || typeof x === 'number').slice(0, 400).map(x => clip(x, 400)).filter(Boolean); if (!L.length || L.some(x => /^(כל|כולם|הכל|all)( ?ה?מגרשים| ?תאי השטח)?$/i.test(x))) return null;
    const on = new Set(), bare = s => s.replace(/^0+(?=\d)/, '').toUpperCase(), by = {}; ids.forEach(i => { (by[bare(i)] = by[bare(i)] || []).push(i); });
    L.forEach(x => { if (ids.includes(x)) return on.add(x);
      x.replace(/(^|[^\dA-Za-z.])(\d+)\s*(?:[-–—־]|עד)\s*(\d+)(?![\dA-Za-z.])/g, (m, p, a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); ids.forEach(i => { if (/^\d+$/.test(i) && +i >= lo && +i <= hi) on.add(i); }); return p + ' '; })
        .replace(/\d+[A-Za-z]*(?![\d.])/g, m => { (by[bare(m)] || []).forEach(i => on.add(i)); return ' '; }); });
    return on.size === ids.length ? null : ids.filter(i => on.has(i));
  }

  // -> { data } or { error: 'empty' | 'none' | 'long' | 'cut' | 'broken' | 'blank' }
  const TEMPLATE = r => clip(r.quote, 20) === 'ציטוט' || /^משפט קצר בעברית/.test(clip(r.text, 40));
  function parse(text) {
    let s = String(text == null ? '' : text); if (s.length > 400000) return { error: 'long' }; if (!s.trim()) return { error: 'empty' };
    s = s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/([א-ת])"(?=[א-ת])/g, '$1״');
    if (/[“”„]\s*(rules|format|quote)\s*[“”]/.test(s)) s = s.replace(/[“”„]/g, '"');
    let best = null, cut = false, bad = false, blank = false;
    for (let i = s.indexOf('{'), n = 0; i >= 0 && n < 300; n++) {
      const head = /^\{\s*"(format|plan|rules)"/.test(s.slice(i, i + 60)), j = TK.balanced(s, i);
      if (j < 0) { if (head) cut = true; i = s.indexOf('{', head ? s.length : i + 1); continue; }
      const o = TK.lenient(s.slice(i, j + 1));
      if (isObj(o) && Array.isArray(o.rules)) { const R = o.rules.filter(r => isObj(r) && clip(r.text, 9) && !TEMPLATE(r)); if (R.length) best = { plan: o.plan, rules: R }; else blank = true; } else if (head && !o) bad = true;
      i = s.indexOf('{', o ? j + 1 : i + 1);
    }
    return best ? { data: best } : { error: cut ? 'cut' : bad ? 'broken' : blank ? 'blank' : 'none' };
  }
  const isList = s => /takanon-list|["“”„]rules["“”„]/.test(String(s || '').slice(0, 400000));

  const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
  const clean = r => { const t = { text: clip(r.text, 500), plots: arr(r.plots).filter(x => typeof x === 'string' || typeof x === 'number').slice(0, 400).map(x => clip(x, 400)).filter(Boolean), where: Object.prototype.hasOwnProperty.call(WHERE, r.where) ? r.where : '', section: clip(r.section, 80), quote: clip(r.quote, 400) }; return t; };
  // the same quote for the same plots is the same instruction, also when the AI words it differently next time
  const keyOf = r => 'r' + hash((r.quote || r.text).replace(/[^א-תa-zA-Z0-9]/g, '') + '|' + r.plots.slice().sort().join());
  function build(rules, ids) {
    const seen = new Set();
    return rules.filter(isObj).slice(0, MAX).map(clean).filter(r => r.text).map(r => { let k = keyOf(r); while (seen.has(k)) k += 'x'; seen.add(k); return { ...r, id: k, on: plotsOf(r.plots, ids), kind: kind(r.text) }; });
  }
  // state = { v: 1, plan, rules, marks: { 'plot|rule id': 0 | 1 | 2 } }
  const make = (data, ids) => ({ v: 1, plan: clip(data.plan, 80), rules: build(data.rules, ids), marks: {} });
  const at = (r, p) => !r.on || r.on.includes(p);
  // what one plot shows. own = only some of the plots, all = the whole plan, info = permissions, and instructions for plots that are not on this page
  // ids = the plots an instruction must cover to count as 'all' (the page passes the plots with homes)
  function view(S, p, ids) {
    const chk = S.rules.filter(r => r.kind === 'check' && at(r, p)), wide = r => !r.on || ids.length > 1 && ids.every(i => r.on.includes(i));
    return { own: chk.filter(r => !wide(r)), all: chk.filter(wide), info: S.rules.filter(r => r.kind === 'info' && at(r, p) || r.kind !== 'drop' && r.on && !r.on.length) };
  }
  const mark = (S, p, r) => S.marks[p + '|' + r.id];
  function count(S, p, ids) { const v = view(S, p, ids), L = v.own.concat(v.all); return { n: L.length, left: L.filter(r => mark(S, p, r) === undefined).length, bad: L.filter(r => mark(S, p, r) === 1).length }; }
  function setMark(S, p, id, v) { const r = S.rules.find(r => r.id === id); if (!r || !at(r, p) || r.kind !== 'check' || ![0, 1, 2].includes(v)) return false; const k = p + '|' + id; if (S.marks[k] === v) delete S.marks[k]; else S.marks[k] = v; return true; }
  // a new answer replaces the list. Marks of instructions that are still in it stay; lost = how many marks would go
  function replace(old, now, ids) {
    const S = { ...now, marks: {} }, R = Object.fromEntries(S.rules.map(r => [r.id, r])); let lost = 0;
    Object.entries(old ? old.marks : {}).forEach(([k, v]) => { const i = k.lastIndexOf('|'), r = R[k.slice(i + 1)], p = k.slice(0, i); if (r && r.kind === 'check' && at(r, p) && ids.includes(p)) S.marks[k] = v; else lost++; });
    return { S, lost };
  }

  // ---------- storage in this browser, one record per plan. Checked again on reading; an empty list is never written
  const KEY = 'binui_list:';
  function restore(raw, key, ids) {
    let o; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return null; } if (!isObj(o) || o.v !== 1 || o.key !== key || !Array.isArray(o.rules)) return null;
    const S = make({ plan: o.plan, rules: o.rules }, ids); if (!S.rules.length) return null; const now = { ...S, marks: {} };
    Object.entries(isObj(o.marks) ? o.marks : {}).slice(0, 20000).forEach(([k, v]) => { const i = k.lastIndexOf('|'), p = k.slice(0, i); if (ids.includes(p) && [0, 1, 2].includes(v)) setMark(now, p, k.slice(i + 1), v); }); return now;
  }
  function load(store, key, ids) { try { return key ? restore(store.getItem(KEY + key), key, ids) : null; } catch (e) { return null; } }
  function save(store, key, S) { if (!key || !S || !S.rules.length) return false; try { store.setItem(KEY + key, JSON.stringify({ v: 1, key, plan: S.plan, rules: S.rules.map(clean), marks: S.marks })); return true; } catch (e) { return false; } }

  const api = { WHERE, MARKS, KEY, kind, plotsOf, parse, isList, make, view, mark, count, setMark, replace, restore, load, save };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BinuiChecklist = api;
})(typeof window !== 'undefined' ? window : globalThis);
