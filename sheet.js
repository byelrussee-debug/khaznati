'use strict';
/* الجداول: محرك معادلات + محرر شبيه بالإكسل + استيراد/تصدير */

const colName = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const colIndex = s => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const ref = (r, c) => colName(c) + (r + 1);
const parseRef = s => { const m = /^([A-Za-z]{1,3})(\d+)$/.exec(s); return m ? [parseInt(m[2], 10) - 1, colIndex(m[1])] : null; };
const AR_DIGITS = /[٠-٩۰-۹]/g;
function toNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return null;
  let s = v.trim().replace(AR_DIGITS, d => { const i = '٠١٢٣٤٥٦٧٨٩'.indexOf(d); return String(i >= 0 ? i : '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); }).replace(/٫/g, '.').replace(/[,،٬](?=\d{3}\b)/g, '');
  let pct = false; if (s.endsWith('%')) { pct = true; s = s.slice(0, -1); }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  return pct ? parseFloat(s) / 100 : parseFloat(s);
}

/* ---- محلل المعادلات ---- */
function tokenize(src) {
  const out = []; let i = 0;
  const re = { ws: /^\s+/, num: /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i, str: /^"((?:[^"]|"")*)"/, ref: /^\$?[A-Za-z]{1,3}\$?\d+(?![\w(])/, id: /^[\p{L}_][\p{L}\p{N}_.]*/u, op: /^(<=|>=|<>|[-+*/^&=<>(),;:%،؛])/ };
  while (i < src.length) {
    const rest = src.slice(i); let m;
    if ((m = re.ws.exec(rest))) { i += m[0].length; continue; }
    if ((m = re.num.exec(rest))) out.push({ t: 'num', v: parseFloat(m[0]) });
    else if ((m = re.str.exec(rest))) out.push({ t: 'str', v: m[1].replace(/""/g, '"') });
    else if ((m = re.ref.exec(rest))) out.push({ t: 'ref', v: m[0].replace(/\$/g, '').toUpperCase() });
    else if ((m = re.id.exec(rest))) out.push({ t: 'id', v: m[0].toUpperCase() });
    else if ((m = re.op.exec(rest))) out.push({ t: 'op', v: ({ ';': ',', '،': ',', '؛': ',' })[m[0]] || m[0] });
    else throw new Error('رمز غير معروف');
    i += m[0].length;
  }
  return out;
}
const FN_ALIAS = { 'مجموع': 'SUM', 'متوسط': 'AVERAGE', 'اكبر': 'MAX', 'أكبر': 'MAX', 'اصغر': 'MIN', 'أصغر': 'MIN', 'عدد': 'COUNT', 'اذا': 'IF', 'إذا': 'IF', 'تقريب': 'ROUND', AVG: 'AVERAGE', SUMME: 'SUM' };
const flat = args => args.flatMap(a => (a && a.range ? a.range : [a]));
const N = v => (typeof v === 'number' ? v : v === '' || v == null ? 0 : v === true ? 1 : v === false ? 0 : (toNum(v) ?? NaN));
const nums = args => flat(args).filter(v => typeof v === 'number' || (v !== '' && toNum(v) !== null)).map(N);
const FNS = {
  SUM: a => nums(a).reduce((x, y) => x + y, 0),
  AVERAGE: a => { const n = nums(a); return n.length ? n.reduce((x, y) => x + y, 0) / n.length : 0; },
  MIN: a => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
  MAX: a => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  COUNT: a => nums(a).length,
  COUNTA: a => flat(a).filter(v => v !== '' && v != null).length,
  PRODUCT: a => nums(a).reduce((x, y) => x * y, 1),
  ROUND: a => { const p = 10 ** N(a[1] ?? 0); return Math.round(N(a[0]) * p) / p; },
  ABS: a => Math.abs(N(a[0])), SQRT: a => Math.sqrt(N(a[0])), INT: a => Math.floor(N(a[0])), MOD: a => N(a[0]) % N(a[1]),
  IF: a => (truthy(a[0]) ? (a[1] ?? true) : (a[2] ?? false)),
  AND: a => flat(a).every(truthy), OR: a => flat(a).some(truthy), NOT: a => !truthy(a[0]),
  CONCAT: a => flat(a).map(show).join(''), CONCATENATE: a => flat(a).map(show).join(''),
  LEN: a => show(a[0]).length, UPPER: a => show(a[0]).toUpperCase(), LOWER: a => show(a[0]).toLowerCase(),
  TODAY: () => new Date().toISOString().slice(0, 10),
  COUNTIF: a => { const c = a[1]; return flat([a[0]]).filter(v => matchCrit(v, c)).length; },
  SUMIF: a => { const r = flat([a[0]]), s = a[2] ? flat([a[2]]) : r; return r.reduce((t, v, i) => t + (matchCrit(v, a[1]) ? N(s[i]) || 0 : 0), 0); },
};
function truthy(v) { return typeof v === 'string' ? v !== '' && v.toUpperCase() !== 'FALSE' : !!v; }
function matchCrit(v, c) {
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(String(c)); const op = m[1] || '=', rhs = m[2];
  const a = toNum(String(v)), b = toNum(rhs);
  const [x, y] = a !== null && b !== null ? [a, b] : [String(v).toLowerCase(), rhs.toLowerCase()];
  return { '=': x == y, '<>': x != y, '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y }[op];
}
function evalFormula(src, get) {
  const tk = tokenize(src); let p = 0;
  const peek = () => tk[p], isOp = v => tk[p]?.t === 'op' && tk[p].v === v;
  const eat = v => { if (!isOp(v)) throw new Error('صيغة غير صحيحة'); p++; };
  function cmp() {
    let l = cat();
    while (tk[p]?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(tk[p].v)) {
      const o = tk[p++].v, r = cat();
      const [a, b] = typeof l === 'number' || typeof r === 'number' ? [N(l), N(r)] : [show(l), show(r)];
      l = { '=': a == b, '<>': a != b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[o];
    }
    return l;
  }
  function cat() { let l = add(); while (isOp('&')) { p++; l = show(l) + show(add()); } return l; }
  function add() { let l = mul(); while (isOp('+') || isOp('-')) { const o = tk[p++].v, r = mul(); l = o === '+' ? N(l) + N(r) : N(l) - N(r); } return l; }
  function mul() { let l = pow(); while (isOp('*') || isOp('/')) { const o = tk[p++].v, r = pow(); if (o === '/' && N(r) === 0) throw new Error('#DIV/0'); l = o === '*' ? N(l) * N(r) : N(l) / N(r); } return l; }
  function pow() { let l = una(); while (isOp('^')) { p++; l = N(l) ** N(una()); } return l; }
  function una() { if (isOp('-')) { p++; return -N(una()); } if (isOp('+')) { p++; return N(una()); } let v = prim(); if (isOp('%')) { p++; v = N(v) / 100; } return v; }
  function prim() {
    const t = peek(); if (!t) throw new Error('صيغة ناقصة');
    if (t.t === 'num' || t.t === 'str') { p++; return t.v; }
    if (t.t === 'ref') {
      p++;
      if (isOp(':')) {
        p++; const t2 = tk[p++]; if (!t2 || t2.t !== 'ref') throw new Error('نطاق غير صحيح');
        const [r1, c1] = parseRef(t.v), [r2, c2] = parseRef(t2.v), range = [];
        if ((Math.abs(r2 - r1) + 1) * (Math.abs(c2 - c1) + 1) > 200000) throw new Error('#نطاق كبير');
        for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) range.push(get(ref(r, c)));
        return { range };
      }
      return get(t.v);
    }
    if (t.t === 'id') {
      p++;
      if (t.v === 'TRUE') return true; if (t.v === 'FALSE') return false;
      const fn = FNS[FN_ALIAS[t.v] || t.v]; if (!fn) throw new Error('دالة غير معروفة: ' + t.v);
      eat('('); const args = [];
      if (!isOp(')')) { args.push(cmp()); while (isOp(',')) { p++; args.push(cmp()); } }
      eat(')'); return fn(args);
    }
    if (isOp('(')) { p++; const v = cmp(); eat(')'); return v; }
    throw new Error('صيغة غير صحيحة');
  }
  const v = cmp(); if (p < tk.length) throw new Error('صيغة غير صحيحة');
  if (v && v.range) return v.range[0] ?? '';
  if (typeof v === 'number' && !isFinite(v)) throw new Error('#NUM');
  return v;
}
function show(v) {
  if (v === true) return 'TRUE'; if (v === false) return 'FALSE';
  if (typeof v === 'number') return String(+v.toFixed(10));
  return v == null ? '' : String(v);
}
function makeEval(t) {
  const cache = {}, visiting = new Set();
  const get = k => {
    if (k in cache) return cache[k];
    if (visiting.has(k)) return '#REF!';
    visiting.add(k);
    const raw = t.cells[k]; let v;
    if (raw == null || raw === '') v = '';
    else if (typeof raw === 'string' && raw[0] === '=') { try { v = evalFormula(raw.slice(1), get); } catch (e) { v = e.message.startsWith('#') ? e.message : '#خطأ'; } }
    else { const n = toNum(String(raw)); v = n !== null ? n : String(raw); }
    visiting.delete(k);
    return (cache[k] = v);
  };
  return get;
}
const newTable = (name = 'جدول') => ({ id: uid(), name, rows: 10, cols: 5, header: true, cells: {}, styles: {} });

/* ---- عرض الجدول (قراءة فقط) ---- */
function sheetHTML(t, { maxRows = Infinity } = {}) {
  const get = makeEval(t), rows = Math.min(t.rows, maxRows);
  let h = `<table class="sheet ro${t.header ? ' hdr' : ''}"><thead><tr><th></th>${Array.from({ length: t.cols }, (_, c) => `<th>${colName(c)}</th>`).join('')}</tr></thead><tbody>`;
  for (let r = 0; r < rows; r++) {
    h += `<tr><th>${r + 1}</th>`;
    for (let c = 0; c < t.cols; c++) {
      const k = ref(r, c), v = get(k), st = t.styles?.[k] || {};
      h += `<td class="${typeof v === 'number' ? 'n' : ''}${st.b ? ' b' : ''}" style="${st.bg ? `background:${st.bg};color:#111` : ''}">${esc(show(v))}</td>`;
    }
    h += '</tr>';
  }
  return h + '</tbody></table>';
}
const aoaHTML = aoa => {
  const cols = Math.max(1, ...aoa.map(r => r.length));
  return `<table class="sheet ro"><thead><tr><th></th>${Array.from({ length: cols }, (_, c) => `<th>${colName(c)}</th>`).join('')}</tr></thead><tbody>${aoa.map((row, r) => `<tr><th>${r + 1}</th>${Array.from({ length: cols }, (_, c) => `<td>${esc(row[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
};

/* ---- محرر الجدول ---- */
const FILLS = ['', '#fff3b0', '#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff', '#ffadad'];
function openSheetEditor(table, onDone) {
  const t = structuredClone(table); t.styles = t.styles || {};
  let cur = [0, 0], dirty = false;
  const ov = document.createElement('div'); ov.className = 'sheet-ov';
  ov.innerHTML = `<header class="bar"><button class="icon" data-s="close" aria-label="إغلاق">${ic('x')}</button>
      <input class="sh-name" id="shName" value="${esc(t.name)}" aria-label="اسم الجدول"><button class="btn primary" data-s="done">تم</button></header>
    <div class="sh-tools">
      <button data-s="addRow">${ic('plus')} صف</button><button data-s="addCol">${ic('plus')} عمود</button>
      <button data-s="delRow">${ic('trash')} صف</button><button data-s="delCol">${ic('trash')} عمود</button><span class="sep"></span>
      <button data-s="bold"><b>B</b></button><button data-s="fill">${ic('marker')} تعبئة</button><button data-s="header">صف عناوين</button><span class="sep"></span>
      <button data-s="sortA">ترتيب ↑</button><button data-s="sortD">ترتيب ↓</button><span class="sep"></span>
      <button data-s="xlsx">${ic('download')} Excel</button><button data-s="csv">CSV</button></div>
    <div class="sh-fills" id="shFills" hidden>${FILLS.map(c => `<button class="sw ${c ? '' : 'none'}" style="background:${c}" data-fill="${c}"></button>`).join('')}</div>
    <div class="sh-fbar"><span id="shRef">A1</span><input id="shFx" dir="auto" placeholder="قيمة أو معادلة مثل ‎=SUM(A1:A5)" autocomplete="off"></div>
    <div class="sh-wrap" id="shWrap"></div>
    <div class="sh-help">المعادلات تبدأ بـ = مثل <code>=A1+B1</code> أو <code>=SUM(B2:B10)</code> أو <code>=AVERAGE(...)</code> و MIN و MAX و COUNT و IF و ROUND و SUMIF و COUNTIF</div>`;
  document.body.append(ov);
  const wrap = $('#shWrap', ov), fx = $('#shFx', ov);
  const inp = (r, c) => wrap.querySelector(`input[data-r="${r}"][data-c="${c}"]`);
  function build() {
    let h = `<table class="sheet ed${t.header ? ' hdr' : ''}"><thead><tr><th></th>${Array.from({ length: t.cols }, (_, c) => `<th>${colName(c)}</th>`).join('')}</tr></thead><tbody>`;
    for (let r = 0; r < t.rows; r++) {
      h += `<tr><th>${r + 1}</th>`;
      for (let c = 0; c < t.cols; c++) h += `<td><input data-r="${r}" data-c="${c}" dir="auto" autocomplete="off"></td>`;
      h += '</tr>';
    }
    wrap.innerHTML = h + '</tbody></table>';
    refresh();
  }
  function refresh() {
    const get = makeEval(t);
    wrap.querySelectorAll('input').forEach(el => {
      const k = ref(+el.dataset.r, +el.dataset.c), st = t.styles[k] || {};
      if (el !== document.activeElement) { const v = get(k); el.value = show(v); el.classList.toggle('n', typeof v === 'number'); }
      el.classList.toggle('b', !!st.b); el.style.background = st.bg || ''; el.style.color = st.bg ? '#111' : '';
      el.closest('td').classList.toggle('cur', +el.dataset.r === cur[0] && +el.dataset.c === cur[1]);
    });
  }
  const setRaw = (k, v) => { if (v === '') delete t.cells[k]; else t.cells[k] = v; dirty = true; };
  wrap.addEventListener('focusin', e => {
    const el = e.target; if (el.tagName !== 'INPUT') return;
    cur = [+el.dataset.r, +el.dataset.c]; const k = ref(...cur);
    el.value = t.cells[k] ?? ''; $('#shRef', ov).textContent = k; fx.value = el.value; refresh();
  });
  wrap.addEventListener('input', e => { const el = e.target; setRaw(ref(+el.dataset.r, +el.dataset.c), el.value); fx.value = el.value; });
  wrap.addEventListener('focusout', () => setTimeout(refresh, 0));
  wrap.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    let [r, c] = cur; r++;
    if (r >= t.rows) { t.rows++; build(); }
    inp(r, c)?.focus();
  });
  fx.addEventListener('input', () => { const k = ref(...cur); setRaw(k, fx.value); const el = inp(...cur); if (el) el.value = fx.value; });
  fx.addEventListener('change', refresh);
  fx.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); refresh(); } });

  function remap(fn) {
    const cells = {}, styles = {};
    for (const [k, v] of Object.entries(t.cells)) { const n = fn(...parseRef(k)); if (n) cells[ref(...n)] = v; }
    for (const [k, v] of Object.entries(t.styles)) { const n = fn(...parseRef(k)); if (n) styles[ref(...n)] = v; }
    t.cells = cells; t.styles = styles; dirty = true;
  }
  const close = () => { ov.remove(); };
  ov.addEventListener('mousedown', e => { if (e.target.closest('.sh-tools,.sh-fills')) e.preventDefault(); });
  ov.addEventListener('click', async e => {
    const fill = e.target.closest('[data-fill]');
    if (fill) { const k = ref(...cur); t.styles[k] = { ...t.styles[k], bg: fill.dataset.fill || undefined }; dirty = true; $('#shFills', ov).hidden = true; refresh(); return; }
    const b = e.target.closest('[data-s]'); if (!b) return;
    const [r0, c0] = cur;
    switch (b.dataset.s) {
      case 'close': if (!dirty || confirm('تطلع بدون ما تحفظ تعديلات الجدول؟')) close(); break;
      case 'done': t.name = $('#shName', ov).value.trim() || 'جدول'; onDone(t); close(); break;
      case 'addRow': t.rows++; dirty = true; build(); break;
      case 'addCol': t.cols++; dirty = true; build(); break;
      case 'delRow': if (t.rows > 1) { remap((r, c) => (r === r0 ? null : [r > r0 ? r - 1 : r, c])); t.rows--; cur = [Math.min(r0, t.rows - 1), c0]; build(); } break;
      case 'delCol': if (t.cols > 1) { remap((r, c) => (c === c0 ? null : [r, c > c0 ? c - 1 : c])); t.cols--; cur = [r0, Math.min(c0, t.cols - 1)]; build(); } break;
      case 'bold': { const k = ref(r0, c0); t.styles[k] = { ...t.styles[k], b: !t.styles[k]?.b }; dirty = true; refresh(); break; }
      case 'fill': $('#shFills', ov).hidden = !$('#shFills', ov).hidden; break;
      case 'header': t.header = !t.header; dirty = true; build(); break;
      case 'sortA': case 'sortD': {
        const get = makeEval(t), start = t.header ? 1 : 0, dir = b.dataset.s === 'sortA' ? 1 : -1;
        const order = []; for (let r = start; r < t.rows; r++) order.push(r);
        order.sort((a, bb) => {
          const x = get(ref(a, c0)), y = get(ref(bb, c0));
          if (x === '' && y !== '') return 1; if (y === '' && x !== '') return -1;
          return (typeof x === 'number' && typeof y === 'number' ? x - y : show(x).localeCompare(show(y), 'ar')) * dir;
        });
        const map = {}; order.forEach((old, i) => { map[old] = start + i; });
        remap((r, c) => [r < start ? r : map[r], c]); build(); break;
      }
      case 'xlsx': exportXLSX([t], t.name); break;
      case 'csv': download(new Blob(['\ufeff' + toCSV(t)], { type: 'text/csv' }), (t.name || 'table') + '.csv'); break;
    }
  });
  build();
  setTimeout(() => inp(0, 0)?.focus(), 50);
}

/* ---- استيراد / تصدير ---- */
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js';
    s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('ما قدرت أحمّل مكتبة Excel'));
    document.head.append(s);
  });
}
function toCSV(t) {
  const get = makeEval(t), q = v => { const s = show(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [];
  for (let r = 0; r < t.rows; r++) { const row = []; for (let c = 0; c < t.cols; c++) row.push(q(get(ref(r, c)))); lines.push(row.join(',')); }
  return lines.join('\n');
}
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : (text.includes('\t') && !text.includes(',') ? '\t' : ',');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
function tableFromAOA(aoa, name) {
  const t = newTable(name);
  t.rows = Math.max(1, aoa.length); t.cols = Math.max(1, ...aoa.map(r => r.length));
  aoa.forEach((row, r) => row.forEach((v, c) => { if (v !== '' && v != null) t.cells[ref(r, c)] = String(v); }));
  return t;
}
async function importTables(file) {
  const ext = file.name.split('.').pop().toLowerCase(), base = file.name.replace(/\.[^.]+$/, '');
  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') return [tableFromAOA(parseCSV((await file.text()).replace(/^\ufeff/, '')), base)];
  const X = await loadXLSX();
  const wb = X.read(await file.arrayBuffer(), { cellFormula: true });
  return wb.SheetNames.map(sn => {
    const ws = wb.Sheets[sn], t = newTable(wb.SheetNames.length > 1 ? `${base} - ${sn}` : base);
    if (!ws['!ref']) return t;
    const rg = X.utils.decode_range(ws['!ref']);
    t.rows = Math.max(1, rg.e.r + 1); t.cols = Math.max(1, rg.e.c + 1); t.header = false;
    for (const [k, cell] of Object.entries(ws)) {
      if (k[0] === '!') continue;
      const v = cell.f ? '=' + cell.f : (cell.w ?? cell.v);
      if (v !== '' && v != null) t.cells[k] = String(v);
    }
    return t;
  });
}
async function exportXLSX(tables, name) {
  try {
    const X = await loadXLSX(), wb = X.utils.book_new(), used = new Set();
    for (const t of tables) {
      const get = makeEval(t), ws = {};
      for (let r = 0; r < t.rows; r++) for (let c = 0; c < t.cols; c++) {
        const k = ref(r, c), raw = t.cells[k]; if (raw == null || raw === '') continue;
        const v = get(k), cell = typeof v === 'number' ? { t: 'n', v } : typeof v === 'boolean' ? { t: 'b', v } : { t: 's', v: show(v) };
        if (String(raw)[0] === '=') cell.f = String(raw).slice(1);
        ws[k] = cell;
      }
      ws['!ref'] = `A1:${ref(t.rows - 1, t.cols - 1)}`;
      let sn = (t.name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet', i = 2;
      while (used.has(sn)) sn = sn.slice(0, 28) + ' ' + i++;
      used.add(sn); X.utils.book_append_sheet(wb, ws, sn);
    }
    const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
    download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), (name || 'tables') + '.xlsx');
  } catch (e) { toast(e.message); }
}
