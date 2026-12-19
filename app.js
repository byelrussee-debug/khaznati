'use strict';
/* خزنتي — تطبيق شخصي، كل البيانات تتخزن داخل جهازك (IndexedDB) وما تطلع منه. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const app = $('#app');
const S = { unlocked: false, started: false, dirty: false, editorHash: null, restoring: false, hiddenAt: 0, lockMs: 120000, ed: null, view: null };

const COLORS = ['#1f5c3a', '#8f3a18', '#4c1538', '#2b2f8f', '#174f8a', '#0f5f5a', '#5e3a12', '#7a2f4f', '#6b5300', '#353c47'];
const TEXT_COLORS = ['#ff4d4d', '#ff9f1a', '#ffd400', '#2ecc71', '#1de9b6', '#3d8bff', '#a66bff', '#ff66b3', '#ffffff', '#9e9e9e', '#000000'];
const HL_COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00bfa5', '#1e5eff', '#8e24aa', '#ec407a', 'transparent'];
const SIZES = [{ v: '<h2>', l: 'عنوان كبير' }, { v: '<h3>', l: 'عنوان' }, { v: '<p>', l: 'نص عادي' }, { v: '2', l: 'صغير' }, { v: '5', l: 'كبير' }, { v: '6', l: 'كبير جداً' }];

function fmtSize(b) { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(4, Math.floor(Math.log(b) / Math.log(1024))); return (b / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + u[i]; }
const fmtDate = t => new Date(t).toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric', numberingSystem: 'latn', calendar: 'gregory' });
const fmtShort = t => new Date(t).toLocaleDateString('ar', { month: 'short', day: 'numeric', numberingSystem: 'latn', calendar: 'gregory' });
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

/* ---------- أيقونات ---------- */
const ICONS = {
  sync: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><polyline points="21 3 21 8 16 8"/><polyline points="3 21 3 16 8 16"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  back: '<polyline points="9 18 15 12 9 6"/>',
  fwd: '<polyline points="15 18 9 12 15 6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  file: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  pin: '<path d="M12 17v5"/><path d="M5 17h14l-2-4V5h1V3H6v2h1v8z"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  check: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  list: '<line x1="9" y1="6" x2="21" y2="6"/><line x1="9" y1="12" x2="21" y2="12"/><line x1="9" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7L21 13"/>',
  marker: '<path d="M9 11l-6 6v3h9l3-3"/><path d="M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  aright: '<line x1="21" y1="10" x2="7" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="7" y2="18"/>',
  acenter: '<line x1="18" y1="10" x2="6" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="18" y1="18" x2="6" y2="18"/>',
  aleft: '<line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  folderPlus: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  grid: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  rows: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/>',
  table: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  maximize: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
  eraser: '<path d="M20 20H7L3 16l10-10 7 7-6 6"/><line x1="6" y1="11" x2="13" y2="18"/>',
};
const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

/* ---------- قاعدة البيانات (داخل الجهاز) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('khaznati', 2);
      r.onupgradeneeded = e => {
        const d = r.result;
        if (e.oldVersion < 1) {
          d.createObjectStore('topics', { keyPath: 'id' });
          d.createObjectStore('posts', { keyPath: 'id' }).createIndex('topicId', 'topicId');
          d.createObjectStore('blobs', { keyPath: 'id' });
          d.createObjectStore('meta', { keyPath: 'key' });
        }
        if (e.oldVersion < 2) d.createObjectStore('chunks', { keyPath: 'k' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode);
      let out; const r = fn(t.objectStore(store));
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  },
  get(s, k) { return this.tx(s, 'readonly', st => st.get(k)); },
  all(s) { return this.tx(s, 'readonly', st => st.getAll()); },
  put(s, v) { return this.tx(s, 'readwrite', st => st.put(v)); },
  del(s, k) { return this.tx(s, 'readwrite', st => st.delete(k)); },
  byIndex(s, i, v) { return this.tx(s, 'readonly', st => st.index(i).getAll(v)); },
};
const getMeta = async k => (await DB.get('meta', k))?.value;
const setMeta = (k, value) => DB.put('meta', { key: k, value });

const urls = new Map();
async function blobUrl(id) {
  if (!id) return '';
  if (urls.has(id)) return urls.get(id);
  const b = await Store.getBlob(id).catch(() => null);
  if (!b) return '';
  const u = URL.createObjectURL(b); urls.set(id, u); return u;
}
function releaseUrls() { for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); }
function hydrate(root = document) {
  $$('[data-blob]', root).forEach(async el => {
    if (el.dataset.done) return; el.dataset.done = '1';
    const u = (await blobUrl(el.dataset.blob)) || (el.dataset.fb ? await blobUrl(el.dataset.fb) : ''); if (!u) return;
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO') el.src = u; else el.style.backgroundImage = `url("${u}")`;
  });
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name || 'file';
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}

/* ---------- واجهة عامة ---------- */
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
function busy(m) {
  let o = $('#busy');
  if (m === false) { o && o.remove(); return; }
  if (!o) { o = document.createElement('div'); o.id = 'busy'; document.body.append(o); }
  o.innerHTML = `<div class="busy-box"><div class="spin"></div><div>${esc(m)}</div></div>`;
}

async function compressImage(file, max = 1600, q = 0.86) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('compress'))), 'image/jpeg', q));
}

/* ---------- القفل ---------- */
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function hashPin(pin, saltB64) {
  const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, k, 256));
}
async function showLock() {
  Vault.lock();
  if (!S.dirty) { releaseUrls(); app.innerHTML = ''; $$('.viewer, dialog, .preview, .sheet-ov').forEach(x => x.remove()); }
  const vault = await getMeta('vault'), legacy = !vault && await getMeta('pin'), first = !vault && !legacy;
  S.unlocked = false; document.body.classList.add('locked');
  const L = $('#lock'); L.hidden = false;
  L.innerHTML = `<div class="lock-box"><div class="logo">${ic('lock')}</div><h1>خزنتي</h1>
    <p>${first ? 'اختر كلمة سر قوية. هي مفتاح تشفير كل بياناتك، وما فيه أي طريقة لاسترجاعها لو نسيتها.'
      : legacy ? 'تحديث جديد: بنشفّر بياناتك الحين. أدخل رمزك الحالي.' : 'أدخل كلمة السر'}</p>
    <form id="lockForm">
      <input id="pin1" type="password" autocomplete="${first ? 'new-password' : 'current-password'}" placeholder="كلمة السر" required minlength="${first ? 6 : 4}">
      ${first ? '<input id="pin2" type="password" autocomplete="new-password" placeholder="أعد كتابة كلمة السر" required minlength="6"><div class="muted small">6 خانات أو أكثر. الأفضل حروف وأرقام.</div>' : ''}
      <button class="btn primary wide">${first ? 'إنشاء الخزنة المشفّرة' : 'دخول'}</button>
      <div class="err" id="lockErr"></div>
    </form>${first ? `<button type="button" class="btn ghost wide" id="adoptBtn">${ic('sync')} عندي خزنة على جهاز ثاني</button>` : ''}<div class="lock-note">${ic('shield', 'sm')} مشفّرة بالكامل على جهازك</div></div>`;
  setTimeout(() => $('#pin1')?.focus(), 60);
  $('#adoptBtn')?.addEventListener('click', adoptScreen);
  $('#lockForm').onsubmit = async e => {
    e.preventDefault();
    const p1 = $('#pin1').value, err = m => { busy(false); $('#lockErr').textContent = m; $('#pin1').value = ''; $('#pin1').focus(); };
    if (first) {
      if (p1 !== $('#pin2').value) return err('كلمتين السر مو متطابقة');
      busy('جاري إنشاء الخزنة المشفّرة…'); await Vault.create(p1);
    } else if (legacy) {
      busy('جاري التحقق…');
      if (await hashPin(p1, legacy.salt) !== legacy.hash) return err('الرمز غلط');
      await Vault.create(p1);
    } else {
      busy('جاري فتح الخزنة…');
      if (!(await Vault.unlock(p1))) return err('كلمة السر غلط');
    }
    try { await migrateLegacy(); } catch (x) { console.error(x); toast('صار خطأ أثناء التشفير، بيكمل المرة الجاية'); }
    busy(false);
    unlock();
  };
}
/* جهاز جديد (مثلاً الكمبيوتر): يفتح نفس الخزنة بدل ما ينشئ وحدة جديدة */
function adoptScreen() {
  const L = $('#lock');
  L.innerHTML = `<div class="lock-box"><div class="logo">${ic('sync')}</div><h1>نفس خزنتك</h1>
    <p>افتح خزنتك اللي على جوالك بنفس كلمة السر.</p>
    <div class="seg"><button type="button" class="on" data-src="drive">من Google Drive</button><button type="button" data-src="file">من ملف</button></div>
    <form id="adForm">
      <div id="adDrive"><input id="adCid" dir="ltr" placeholder="Client ID (نفس اللي في الجوال)" value="${esc(G.cfg.clientId || '')}" autocomplete="off">
        <div class="muted small">تلقاه في جوالك: الإعدادات ← المزامنة ← إعدادات متقدمة</div></div>
      <div id="adFile" hidden><input type="file" id="adKhz" accept=".khz"><div class="muted small">نسخة احتياطية أو ملف مزامنة من جوالك</div></div>
      <input id="adPw" type="password" autocomplete="current-password" placeholder="كلمة سر الخزنة" required>
      <button class="btn primary wide">فتح الخزنة</button>
      <div class="err" id="adErr"></div></form>
    <button type="button" class="btn ghost wide" id="adBack">رجوع</button></div>`;
  let src = 'drive';
  G.loadGis().catch(() => {});
  $$('.seg button', L).forEach(b => b.onclick = () => {
    src = b.dataset.src; $$('.seg button', L).forEach(x => x.classList.toggle('on', x === b));
    $('#adDrive').hidden = src !== 'drive'; $('#adFile').hidden = src !== 'file';
  });
  $('#adBack').onclick = () => showLock();
  $('#adCid').onchange = () => { const v = $('#adCid').value.trim(); if (CID_RE.test(v)) G.save({ clientId: v }).then(() => G.loadGis()).catch(() => {}); };
  $('#adForm').onsubmit = async e => {
    e.preventDefault();
    const pw = $('#adPw').value, err = m => { busy(false); Vault.lock(); $('#adErr').textContent = m; };
    try {
      if (src === 'drive') {
        const cid = $('#adCid').value.trim();
        if (!CID_RE.test(cid)) return err('الـ Client ID لازم ينتهي بـ apps.googleusercontent.com');
        G.cfg.clientId = cid; // بدون انتظار: نافذة Google لازم تفتح من الضغطة نفسها
        await adoptFromDrive(pw);
        await G.save({ clientId: cid });
        busy(false); unlock();
        try { await driveSync(); toast('وصلت خزنتك ✓'); route(); } catch (x) { toast(syncMsg(x)); }
      } else {
        const f = $('#adKhz').files[0]; if (!f) return err('اختر الملف');
        busy('جاري فتح الخزنة…');
        await adoptFromFile(f, pw);
        busy(false); unlock();
        await importBackup(f, false);
      }
    } catch (x) { console.warn(x); err(x.message === 'AUTH' ? 'انتهت جلسة Google، حاول مرة ثانية' : x.message); }
  };
}
async function withProgress(label, fn) {
  let shown = false;
  const t = setTimeout(() => { shown = true; busy(label + '…'); }, 400);
  try { return await fn(f => { if (shown) busy(`${label}… ${Math.floor(f * 100)}%`); }); }
  catch (e) { toast(e.message); return null; }
  finally { clearTimeout(t); busy(false); }
}
function unlock() {
  S.unlocked = true; document.body.classList.remove('locked');
  const L = $('#lock'); L.hidden = true; L.innerHTML = '';
  if (!S.started) navigator.storage?.persist?.();
  S.started = true;
  if (!S.dirty || location.hash.startsWith('#/share/')) route(); // بعد القفل نعيد العرض، إلا لو كنت تكتب
  else hydrate();
  setTimeout(() => typeof checkReminders === 'function' && checkReminders(), 1000);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) S.hiddenAt = Date.now();
  else if (S.unlocked && S.lockMs > 0 && Date.now() - S.hiddenAt > S.lockMs) showLock();
});

/* ---------- التنقل ---------- */
const go = (h, replace) => (replace ? location.replace(h) : (location.hash = h));
async function route() {
  if (S.restoring) { S.restoring = false; return; }
  const share = location.hash.startsWith('#/share/');
  if (!S.unlocked && !share) { if ($('#lock').hidden) { app.innerHTML = ''; showLock(); } return; }
  if (S.dirty && location.hash !== S.editorHash) {
    if (!confirm('عندك تعديلات ما حفظتها. تبي تتركها؟')) { S.restoring = true; location.hash = S.editorHash; return; }
    S.dirty = false;
  }
  cleanupEditor(); releaseUrls();
  $$('.viewer, dialog, .preview, .sheet-ov').forEach(x => x.remove()); S.fb = null;
  window.scrollTo(0, 0);
  const [, a, b, c] = location.hash.slice(1).split('/');
  try {
    if (share) return await renderShare(location.hash.slice(8));
    if (a === 't') await renderTopic(b);
    else if (a === 'p') await renderPost(b);
    else if (a === 'e') await renderEditor(b, c);
    else if (a === 's') await renderSettings();
    else await renderHome();
    if (!S.unlocked) { app.innerHTML = ''; return; } // انقفلت أثناء التحميل
    hydrate();
  } catch (err) {
    console.error(err);
    if (!S.unlocked) { app.innerHTML = ''; return; }
    app.innerHTML =`<div class="empty">صار خطأ: ${esc(err.message)}<br><a class="btn" href="#/">الرئيسية</a></div>`;
  }
}

/* ---------- الرئيسية ---------- */
function topicCard(t, posts = []) {
  const n = posts.length, last = posts[0];
  const chips = `<div class="chips"><span class="chip2">${ic('file')} ${n} منشور</span>${last ? `<span class="chip2">${ic('clock')} ${fmtShort(last.updatedAt)}</span>` : ''}</div>`;
  if (t.coverId) return `<a class="tcard cover" href="#/t/${t.id}" style="--c:${t.color}">
      <img class="tc-img" data-blob="${t.coverId}" alt="">
      <div class="tc-body"><div class="tc-name">${esc(t.name)}</div>${t.desc ? `<div class="tc-desc">${esc(t.desc)}</div>` : ''}${chips}</div></a>`;
  return `<a class="tcard widget" href="#/t/${t.id}" style="--c:${t.color}">
      <div class="w-head">${ic('folder', 'sm')}<span>${n ? `${n} منشور` : 'موضوع جديد'}</span></div>
      <div class="w-name">${esc(t.name)}</div>${t.desc ? `<div class="w-desc">${esc(t.desc)}</div>` : ''}
      ${n ? `<ul class="w-list">${posts.slice(0, 3).map(p => `<li>${esc(p.title || 'بدون عنوان')}</li>`).join('')}</ul>` : `<div class="w-empty">${ic('plus', 'sm')} ابدأ أول منشور</div>`}
      ${last ? `<div class="w-foot">${ic('clock', 'sm')} آخر تحديث ${fmtShort(last.updatedAt)}</div>` : ''}</a>`;
}

function postCard(p, tname) {
  const img = p.images?.[0];
  const snip = (p.text || '').slice(0, 260);
  const badges = [[p.images?.length, 'image'], [p.videos?.length, 'video'], [p.tables?.length, 'table'], [p.links?.length, 'link'], [p.files?.length, 'file']]
    .filter(x => x[0]).map(([n, i]) => `<span class="chip2">${ic(i)}${n}</span>`).join('');
  return `<a class="pcard" href="#/p/${p.id}">${img ? `<img class="pc-img" data-blob="${img.id}_t" data-fb="${img.id}" alt="">` : ''}
    <div class="pc-body"><div class="ptitle">${p.pinned ? ic('pin', 'sm') : ''}<span>${esc(p.title || 'بدون عنوان')}</span></div>
    ${snip ? `<div class="psnip">${esc(snip)}</div>` : ''}
    <div class="chips">${remChip(p.reminder)}${badges}<span class="pdate">${tname ? esc(tname) + ' · ' : ''}${fmtShort(p.updatedAt)}</span></div></div></a>`;
}
const byTopic = posts => { const m = {}; for (const p of [...posts].sort((a, b) => b.updatedAt - a.updatedAt)) (m[p.topicId] = m[p.topicId] || []).push(p); return m; };

async function renderHome() {
  const topics = (await Store.topics()).sort((x, y) => y.createdAt - x.createdAt);
  const posts = await Store.posts();
  const bt = byTopic(posts);
  app.innerHTML = `<header class="bar"><h1 class="brand">خزنتي</h1><div class="bar-actions">
      <button class="icon" data-act="lockNow" aria-label="قفل">${ic('lock')}</button>
      ${G.ready() ? `<button class="icon sync-btn${G.pend ? ' pending' : ''}" data-act="syncNow" aria-label="مزامنة">${ic('sync')}</button>` : ''}
      <button class="icon" data-go="#/s" aria-label="الإعدادات">${ic('settings')}</button></div></header>
    <div class="searchbox">${ic('search')}<input id="q" type="search" placeholder="ابحث في مواضيعك ومنشوراتك"></div>
    ${remBox(posts)}
    <div id="results" hidden></div>
    <main id="grid" class="masonry">${topics.length ? topics.map(t => topicCard(t, bt[t.id])).join('')
      : `<div class="empty big">${ic('image', 'xl')}<p>ما عندك مواضيع للحين.<br>ابدأ بأول موضوع وحط له صورة غلاف.</p></div>`}</main>
    <button class="fab" data-act="newTopic">${ic('plus')}<span>موضوع جديد</span></button>`;
  const q = $('#q'); let t;
  q.oninput = () => { clearTimeout(t); t = setTimeout(() => doSearch(q.value, topics, posts), 150); };
}
function doSearch(q, topics, posts) {
  q = q.trim().toLowerCase();
  const R = $('#results'), G = $('#grid');
  if (!q) { R.hidden = true; G.hidden = false; return; }
  const tn = Object.fromEntries(topics.map(t => [t.id, t.name])), bt = byTopic(posts);
  const tm = topics.filter(t => (t.name + ' ' + (t.desc || '')).toLowerCase().includes(q));
  const pm = posts.filter(p => [p.title, p.text, ...(p.links || []).flatMap(l => [l.title, l.url]), ...(p.files || []).map(f => f.name), ...(p.tables || []).map(x => x.name)]
    .join(' ').toLowerCase().includes(q));
  R.innerHTML = ((tm.length ? `<h3 class="sec">المواضيع</h3><div class="masonry">${tm.map(t => topicCard(t, bt[t.id])).join('')}</div>` : '')
    + (pm.length ? `<h3 class="sec">المنشورات</h3><div class="masonry">${pm.map(p => postCard(p, tn[p.topicId])).join('')}</div>` : ''))
    || `<div class="empty">ما لقيت شي لـ «${esc(q)}»</div>`;
  R.hidden = false; G.hidden = true; hydrate(R);
}

/* ---------- صفحة الموضوع ---------- */
async function renderTopic(id) {
  const t = await Store.topic(id);
  if (!t) return go('#/', true);
  const posts = (await Store.postsOf(id)).sort((a, b) => b.updatedAt - a.updatedAt);
  const pinned = posts.filter(p => p.pinned), rest = posts.filter(p => !p.pinned);
  const list = S.postView === 'list';
  app.innerHTML = `<div class="thero" style="--c:${t.color}">
      ${t.coverId ? `<div class="hero-img" data-blob="${t.coverId}"></div><div class="hero-shade"></div>` : ''}
      <header class="bar over"><button class="icon" data-go="#/" aria-label="رجوع">${ic('back')}</button>
        <div class="bar-actions"><button class="icon" data-act="toggleView" aria-label="طريقة العرض">${ic(list ? 'grid' : 'rows')}</button>
        <button class="icon" data-act="editTopic" data-id="${t.id}" aria-label="تعديل">${ic('edit')}</button></div></header>
      <h1 class="hero-title">${esc(t.name)}</h1>${t.desc ? `<div class="hero-desc">${esc(t.desc)}</div>` : ''}<div class="hero-meta">${posts.length} منشور</div></div>
    ${!posts.length ? `<div class="empty">ما فيه منشورات هنا للحين.</div>` : ''}
    ${pinned.length ? `<h3 class="sec pad">${ic('pin', 'sm')} مثبّتة</h3><div class="masonry${list ? ' list' : ''}">${pinned.map(p => postCard(p)).join('')}</div>` : ''}
    ${pinned.length && rest.length ? `<h3 class="sec pad">الباقي</h3>` : ''}
    ${rest.length ? `<div class="masonry${list ? ' list' : ''}">${rest.map(p => postCard(p)).join('')}</div>` : ''}
    <a class="fab" href="#/e/new/${t.id}">${ic('plus')}<span>منشور جديد</span></a>`;
}

function topicDialog(t) {
  const isNew = !t;
  t = t ? { ...t } : { id: uid(), name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)], coverId: null, createdAt: Date.now() };
  let newCover = null, removeCover = false;
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = `<form><h2>${isNew ? 'موضوع جديد' : 'تعديل الموضوع'}</h2>
    <div class="cover-pick" id="cp" style="--c:${t.color}">${t.coverId ? `<div class="cp-img" data-blob="${t.coverId}"></div>` : ''}
      <span class="cp-label">${ic('image')} صورة الغلاف</span></div>
    <button type="button" class="btn sm ghost" id="cpRemove" ${t.coverId ? '' : 'hidden'}>إزالة الغلاف</button>
    <label>اسم الموضوع<input id="tName" required maxlength="80" value="${esc(t.name)}" placeholder="مثلاً: ذكريات الطفولة"></label>
    <label>وصف قصير (اختياري)<textarea id="tDesc" rows="2" maxlength="200" placeholder="يظهر تحت الاسم في البطاقة">${esc(t.desc || '')}</textarea></label>
    <div class="lbl">اللون</div>
    <div class="swatches" id="tColors">${COLORS.map(c => `<button type="button" class="sw ${c === t.color ? 'on' : ''}" style="background:${c}" data-c="${c}" aria-label="لون"></button>`).join('')}</div>
    <div class="dlg-actions">${!isNew ? `<button type="button" class="btn danger ghost" id="tDel">${ic('trash')} حذف</button>` : ''}
      <span class="grow"></span><button type="button" class="btn ghost" id="tCancel">إلغاء</button><button class="btn primary">حفظ</button></div>
    <input type="file" accept="image/*" id="cpFile" hidden></form>`;
  document.body.append(d); hydrate(d); d.showModal();
  const cp = $('#cp', d);
  cp.onclick = () => $('#cpFile', d).click();
  $('#cpFile', d).onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    newCover = f; removeCover = false;
    let img = $('.cp-img', cp);
    if (!img) { img = document.createElement('div'); img.className = 'cp-img'; cp.prepend(img); }
    img.style.backgroundImage = `url("${URL.createObjectURL(f)}")`;
    $('#cpRemove', d).hidden = false;
  };
  $('#cpRemove', d).onclick = () => { newCover = null; removeCover = true; $('.cp-img', cp)?.remove(); $('#cpRemove', d).hidden = true; };
  $('#tColors', d).onclick = e => {
    const b = e.target.closest('.sw'); if (!b) return;
    t.color = b.dataset.c; $$('.sw', d).forEach(x => x.classList.toggle('on', x === b)); cp.style.setProperty('--c', t.color);
  };
  $('#tCancel', d).onclick = () => d.close();
  d.onclose = () => d.remove();
  $('#tDel', d)?.addEventListener('click', async () => { if (await deleteTopic(t.id)) d.close(); });
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    t.name = $('#tName', d).value.trim(); if (!t.name) return;
    t.desc = $('#tDesc', d).value.trim();
    busy('جاري الحفظ…');
    try {
      if ((newCover || removeCover) && t.coverId) { await Store.delBlob(t.coverId); t.coverId = null; }
      if (newCover) {
        const blob = await compressImage(newCover).catch(() => newCover);
        t.coverId = uid(); await Store.putBlob(t.coverId, blob);
      }
      t.updatedAt = Date.now();
      await Store.putTopic(t);
      d.close();
      if (isNew) go('#/t/' + t.id); else route();
    } catch (err) { toast('ما قدرت أحفظ: ' + err.message); }
    finally { busy(false); }
  };
}
async function deletePost(p) {
  for (const it of [...(p.images || []), ...(p.videos || []), ...(p.files || [])]) await Store.delBlob(it.id);
  for (const im of p.images || []) await Store.delBlob(im.id + '_t');
  await Store.delPost(p.id);
  if (p.reminder?.gcal) { await GCal.forget(p.id); GCal.kick(); }
}
async function deleteTopic(id) {
  const posts = await Store.postsOf(id);
  if (!confirm(`تحذف الموضوع${posts.length ? ` و${posts.length} منشور داخله` : ''}؟ ما تقدر ترجعها.`)) return false;
  busy('جاري الحذف…');
  for (const p of posts) await deletePost(p);
  const t = await Store.topic(id);
  if (t?.coverId) await Store.delBlob(t.coverId);
  await Store.delTopic(id);
  busy(false); toast('انحذف الموضوع'); go('#/', true);
  return true;
}

/* ---------- عرض المنشور ---------- */
async function renderPost(id) {
  const p = await Store.post(id);
  if (!p) return go('#/', true);
  const t = await Store.topic(p.topicId);
  S.view = p;
  const vids = p.videos || [], links = p.links || [], files = p.files || [], imgs = p.images || [], tables = p.tables || [];
  app.innerHTML = `<header class="bar"><button class="icon" data-go="#/t/${p.topicId}" aria-label="رجوع">${ic('back')}</button><div class="bar-actions">
      <button class="icon ${p.pinned ? 'on' : ''}" data-act="pinPost" data-id="${p.id}" aria-label="تثبيت">${ic('pin')}</button>
      <button class="icon ${p.reminder && !p.reminder.done ? 'on' : ''}" data-act="remind" data-id="${p.id}" aria-label="تنبيه">${ic('bell')}</button>
      <button class="icon" data-act="share" data-id="${p.id}" aria-label="مشاركة">${ic('share')}</button>
      <button class="icon" data-go="#/e/${p.id}" aria-label="تعديل">${ic('edit')}</button>
      <button class="icon danger" data-act="delPost" data-id="${p.id}" aria-label="حذف">${ic('trash')}</button></div></header>
    <article class="post">
      <h1 class="post-title">${esc(p.title || 'بدون عنوان')}</h1>
      <div class="pmeta"><a href="#/t/${p.topicId}" class="chip" style="--c:${t?.color || '#444'}">${esc(t?.name || '')}</a>
        ${remChip(p.reminder)}<span>${fmtDate(p.createdAt)}</span>${p.updatedAt - p.createdAt > 60000 ? `<span>· عُدّل ${fmtDate(p.updatedAt)}</span>` : ''}</div>
      ${imgs.length ? `<div class="gallery g${Math.min(imgs.length, 4)}">${imgs.map((im, i) => `<img data-blob="${imgs.length > 1 ? im.id + '_t' : im.id}" data-fb="${im.id}" data-act="viewImg" data-i="${i}" alt="">`).join('')}</div>` : ''}
      ${p.html ? `<div class="rich" id="viewRich">${p.html}</div>` : ''}
      ${vids.length ? `<h3 class="sec">${ic('video')} الفيديوهات</h3>${vids.map(v => `<div class="vid">
          <video controls playsinline hidden></video><button class="vid-play" data-act="playVid" data-id="${v.id}">${ic('play')}<span>تشغيل</span><small>${fmtSize(v.size)}</small></button>
          <div class="vid-bar"><span class="fname">${esc(v.name)} · ${fmtSize(v.size)}</span>
          <button class="btn sm" data-act="openBlob" data-id="${v.id}">${ic('external')} فتح كرابط</button>
          <button class="btn sm" data-act="dlBlob" data-id="${v.id}" data-name="${esc(v.name)}">${ic('download')} تحميل</button></div></div>`).join('')}` : ''}
      ${links.length ? `<h3 class="sec">${ic('link')} الروابط</h3><div class="links">${links.map(l => `<a class="linkrow" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${ic('link')}
          <div><div class="lt">${esc(l.title || hostOf(l.url))}</div><div class="lu" dir="ltr">${esc(l.url)}</div></div>${ic('external')}</a>`).join('')}</div>` : ''}
      ${tables.length ? `<h3 class="sec">${ic('table')} الجداول</h3>${tables.map((tb, i) => `<div class="tblock">
          <div class="tb-head"><span class="lt">${esc(tb.name)}</span><span class="lu">${tb.rows}×${tb.cols}</span><span class="grow"></span>
          <button class="icon sm" data-act="viewTable" data-i="${i}" aria-label="تكبير">${ic('maximize')}</button>
          <button class="icon sm" data-act="xlsTable" data-i="${i}" aria-label="تصدير Excel">${ic('download')}</button></div>
          <div class="tb-scroll">${sheetHTML(tb)}</div></div>`).join('')}
        ${tables.length > 1 ? `<button class="btn sm" data-act="xlsAll">${ic('download')} كل الجداول في ملف Excel واحد</button>` : ''}` : ''}
      ${files.length || (p.folders || []).length ? `<h3 class="sec">${ic('folder')} الملفات</h3><div id="fb"></div>` : ''}
    </article>`;
  if ($('#fb')) mountFB($('#fb'), p, false);
}

function openViewer(list, i) {
  const v = document.createElement('div'); v.className = 'viewer'; document.body.append(v);
  const show = async () => {
    v.innerHTML = `<img src="${list[i].src || await blobUrl(list[i].id)}" alt="">
      <button class="icon vx" data-v="x" aria-label="إغلاق">${ic('x')}</button>
      <button class="icon vdl" data-v="d" aria-label="تحميل">${ic('download')}</button>
      ${list.length > 1 ? `<button class="icon vprev" data-v="p">${ic('back')}</button><button class="icon vnext" data-v="n">${ic('fwd')}</button><div class="vcount">${i + 1} / ${list.length}</div>` : ''}`;
  };
  const step = d => { i = (i + d + list.length) % list.length; show(); };
  v.onclick = async e => {
    const k = e.target.closest('[data-v]')?.dataset.v;
    if (!k) { if (e.target === v) v.remove(); return; }
    if (k === 'x') v.remove(); else if (k === 'p') step(-1); else if (k === 'n') step(1);
    else if (k === 'd') { const b = list[i].src ? await (await fetch(list[i].src)).blob() : await Store.getBlob(list[i].id); if (b) download(b, list[i].name || 'image.jpg'); }
  };
  let sx = 0;
  v.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  v.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50 && list.length > 1) step(dx > 0 ? 1 : -1); });
  show();
}

/* ---------- المحرر ---------- */
const TOOLBAR = `
  <button data-cmd="undo" aria-label="تراجع">${ic('undo')}</button><button data-cmd="redo" aria-label="إعادة">${ic('redo')}</button><span class="sep"></span>
  <button data-cmd="bold"><b>B</b></button><button data-cmd="italic"><i style="font-family:serif">I</i></button>
  <button data-cmd="underline"><u>U</u></button><button data-cmd="strikeThrough"><s>S</s></button><span class="sep"></span>
  <button data-pop="color" aria-label="لون الخط"><span class="tcolor">A</span></button>
  <button data-pop="hl" aria-label="تظليل">${ic('marker')}</button>
  <button data-pop="size" aria-label="الحجم"><span style="font-weight:700">Aa</span></button><span class="sep"></span>
  <button data-cmd="checklist" aria-label="قائمة مهام">${ic('check')}</button>
  <button data-cmd="insertUnorderedList" aria-label="قائمة">${ic('list')}</button>
  <button data-cmd="insertOrderedList" aria-label="قائمة مرقمة"><b>1.</b></button><span class="sep"></span>
  <button data-cmd="justifyRight" aria-label="يمين">${ic('aright')}</button><button data-cmd="justifyCenter" aria-label="وسط">${ic('acenter')}</button>
  <button data-cmd="justifyLeft" aria-label="يسار">${ic('aleft')}</button><button data-cmd="removeFormat" aria-label="مسح التنسيق">${ic('eraser')}</button>`;

const attSection = (kind, icon, label, accept) => `<section class="att"><div class="att-head"><span>${ic(icon)} ${label}</span>
  <button class="btn sm" data-act="pick" data-kind="${kind}" data-accept="${accept}">${ic('plus')} إضافة</button></div>
  <div id="att-${kind}" class="${kind === 'images' ? 'att-imgs' : 'att-rows'}"></div></section>`;

async function renderEditor(pid, topicId) {
  let p;
  if (pid === 'new') {
    if (!topicId || !(await Store.topic(topicId))) return go('#/', true);
    p = { id: uid(), topicId, title: '', html: '', text: '', images: [], videos: [], files: [], links: [], tables: [], folders: [], pinned: false, createdAt: Date.now(), updatedAt: Date.now() };
  } else {
    const rec = await Store.post(pid); if (!rec) return go('#/', true);
    p = structuredClone(rec);
    for (const k of ['images', 'videos', 'files', 'links', 'tables', 'folders']) p[k] = p[k] || [];
  }
  const topics = (await Store.topics()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  S.ed = { p, isNew: pid === 'new', removed: [], tmp: [], range: null };
  S.editorHash = location.hash; S.dirty = false;
  app.innerHTML = `<header class="bar"><button class="icon" data-act="edBack" aria-label="رجوع">${ic('back')}</button>
      <div class="bar-title">${S.ed.isNew ? 'منشور جديد' : 'تعديل المنشور'}</div>
      <button class="btn primary" data-act="edSave">حفظ</button></header>
    <div class="editor">
      <select id="edTopic" class="ed-topic" aria-label="الموضوع">${topics.map(t => `<option value="${t.id}" ${t.id === p.topicId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <input id="edTitle" class="ed-title" placeholder="العنوان" value="${esc(p.title)}" maxlength="200">
      <div class="toolbar" id="tb">${TOOLBAR}</div>
      <div class="pop" id="pop" hidden></div>
      <div id="edBody" class="rich ed-body" contenteditable="true" data-ph="اكتب هنا…">${p.html || ''}</div>
      ${attSection('images', 'image', 'الصور', 'image/*')}
      ${attSection('videos', 'video', 'الفيديوهات', 'video/*')}
      <section class="att"><div class="att-head"><span>${ic('link')} الروابط</span></div>
        <div class="link-add"><input id="lnUrl" type="url" inputmode="url" placeholder="الصق الرابط هنا" dir="ltr">
        <input id="lnTitle" placeholder="اسم الرابط (اختياري)"><button class="btn sm" data-act="addLink">${ic('plus')} إضافة</button></div>
        <div id="att-links" class="att-rows"></div></section>
      <section class="att"><div class="att-head"><span>${ic('table')} الجداول</span><div class="row0">
        <button class="btn sm" data-act="importTable">${ic('upload')} استيراد</button>
        <button class="btn sm" data-act="addTable">${ic('plus')} جدول</button></div></div>
        <div id="att-tables" class="att-rows"></div><input type="file" id="tblFile" accept=".xlsx,.xls,.ods,.csv,.tsv" hidden></section>
      <section class="att"><div class="att-head"><span>${ic('folder')} الملفات والمجلدات</span><div class="row0">
        <button class="icon sm" data-act="fbNewDir" aria-label="مجلد جديد">${ic('folderPlus')}</button>
        <button class="btn sm" data-act="fbAddDir">${ic('folder')} مجلد</button>
        <button class="btn sm" data-act="pick" data-kind="files" data-accept="">${ic('plus')} ملفات</button></div></div>
        <div id="fb"></div></section>
    </div>
    <input type="file" id="picker" hidden multiple><input type="file" id="dirPicker" hidden webkitdirectory multiple>`;
  mountFB($('#fb'), p, true);
  renderAtt();
  document.execCommand('defaultParagraphSeparator', false, 'p');
  const body = $('#edBody'), mark = () => { S.dirty = true; };
  body.addEventListener('input', mark);
  $('#edTitle').addEventListener('input', mark);
  $('#edTopic').onchange = mark;
  body.addEventListener('paste', e => {
    const t = e.clipboardData.getData('text/plain');
    if (t) { e.preventDefault(); document.execCommand('insertText', false, t); }
  });
  for (const el of [$('#tb'), $('#pop')]) el.addEventListener('mousedown', e => e.preventDefault());
  $('#tb').addEventListener('click', onToolbar);
  $('#pop').addEventListener('click', onPop);
  $('#picker').onchange = onPick;
  $('#dirPicker').onchange = e => {
    for (const f of e.target.files) {
      const rel = f.webkitRelativePath || f.name;
      p.files.push({ id: uid(), name: f.name, type: f.type, size: f.size, path: joinPath(S.fb.cwd, parentOf(rel)), file: f });
    }
    S.dirty = true; renderFB(); if (e.target.files.length) toast(`انضاف ${e.target.files.length} ملف`);
  };
  $('#tblFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { busy('جاري الاستيراد…'); const ts = await importTables(f); p.tables.push(...ts); S.dirty = true; renderAtt(); toast(`انضاف ${ts.length} جدول`); }
    catch (err) { toast('ما قدرت أقرأ الملف: ' + err.message); } finally { busy(false); e.target.value = ''; }
  };
  if (S.ed.isNew) $('#edTitle').focus();
}
function cleanupEditor() { if (S.ed) { S.ed.tmp.forEach(u => URL.revokeObjectURL(u)); S.ed = null; } }

document.addEventListener('selectionchange', () => {
  const b = $('#edBody'), s = getSelection();
  if (S.ed && b && s.rangeCount && b.contains(s.anchorNode)) S.ed.range = s.getRangeAt(0).cloneRange();
});
function restoreSel() {
  const b = $('#edBody'); b.focus({ preventScroll: true });
  const r = S.ed?.range;
  if (r && b.contains(r.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}
function cmd(c, v = null) {
  restoreSel();
  document.execCommand('styleWithCSS', false, c === 'foreColor' || c === 'hiliteColor');
  document.execCommand(c, false, v);
  S.dirty = true;
}
function toggleChecklist() {
  restoreSel();
  const li = () => { const n = getSelection().anchorNode; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest('#edBody li'); };
  let item = li(), ul = item?.parentElement;
  if (ul?.classList.contains('checklist')) { document.execCommand('insertUnorderedList'); S.dirty = true; return; }
  if (!ul || ul.tagName !== 'UL') { document.execCommand('insertUnorderedList'); item = li(); ul = item?.parentElement; }
  if (ul && ul.tagName === 'UL') ul.classList.add('checklist');
  S.dirty = true;
}
function onToolbar(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pop) return togglePop(b.dataset.pop);
  hidePop();
  if (b.dataset.cmd === 'checklist') toggleChecklist(); else cmd(b.dataset.cmd);
}
function hidePop() { const P = $('#pop'); if (P) P.hidden = true; }
function togglePop(kind) {
  const P = $('#pop');
  if (!P.hidden && P.dataset.kind === kind) return hidePop();
  P.dataset.kind = kind;
  if (kind === 'color') P.innerHTML = TEXT_COLORS.map(c => `<button class="sw" style="background:${c}" data-v="${c}" aria-label="${c}"></button>`).join('');
  else if (kind === 'hl') P.innerHTML = HL_COLORS.map(c => `<button class="sw ${c === 'transparent' ? 'none' : ''}" style="background:${c}" data-v="${c}" aria-label="${c === 'transparent' ? 'بدون تظليل' : c}"></button>`).join('');
  else P.innerHTML = SIZES.map(s => `<button class="szbtn" data-v="${s.v}">${s.l}</button>`).join('');
  P.hidden = false;
}
function onPop(e) {
  const b = e.target.closest('button'); if (!b) return;
  const k = $('#pop').dataset.kind, v = b.dataset.v;
  if (k === 'color') cmd('foreColor', v);
  else if (k === 'hl') cmd('hiliteColor', v);
  else if (v.startsWith('<')) cmd('formatBlock', v);
  else cmd('fontSize', v);
  hidePop();
}
function tmpUrl(it) { if (!it._url) { it._url = URL.createObjectURL(it.file); S.ed.tmp.push(it._url); } return it._url; }
function renderAtt() {
  const p = S.ed.p;
  $('#att-images').innerHTML = p.images.map((im, i) => `<div class="att-img"><img ${im.file ? `src="${tmpUrl(im)}"` : `data-blob="${im.id}"`} alt="">
    <button class="x" data-act="rmAtt" data-kind="images" data-i="${i}" aria-label="حذف">${ic('x')}</button></div>`).join('');
  for (const k of ['videos']) {
    $('#att-' + k).innerHTML = p[k].map((f, i) => `<div class="filerow">${ic(k === 'videos' ? 'video' : 'file')}
      <div class="fmeta"><div class="lt">${esc(f.name)}</div><div class="lu">${fmtSize(f.size)}${f.file ? ' · جديد' : ''}</div></div>
      <button class="icon sm" data-act="rmAtt" data-kind="${k}" data-i="${i}" aria-label="حذف">${ic('x')}</button></div>`).join('');
  }
  $('#att-links').innerHTML = p.links.map((l, i) => `<div class="filerow">${ic('link')}
    <div class="fmeta"><div class="lt">${esc(l.title || hostOf(l.url))}</div><div class="lu" dir="ltr">${esc(l.url)}</div></div>
    <button class="icon sm" data-act="rmAtt" data-kind="links" data-i="${i}" aria-label="حذف">${ic('x')}</button></div>`).join('');
  $('#att-tables').innerHTML = p.tables.map((t, i) => `<div class="filerow" data-act="editTable" data-i="${i}">${ic('table')}
    <div class="fmeta"><div class="lt">${esc(t.name)}</div><div class="lu">${t.rows} صف × ${t.cols} عمود · اضغط للتعديل</div></div>
    <button class="icon sm" data-act="rmAtt" data-kind="tables" data-i="${i}" aria-label="حذف">${ic('x')}</button></div>`).join('');
  renderFB();
  hydrate($('.editor'));
}
function onPick(e) {
  const kind = e.target.dataset.kind;
  for (const f of e.target.files) S.ed.p[kind].push({ id: uid(), name: f.name, type: f.type, size: f.size, file: f, ...(kind === 'files' ? { path: S.fb.cwd } : {}) });
  S.dirty = true; renderAtt();
}
async function edSave() {
  const e = S.ed, p = e.p, body = $('#edBody');
  p.title = $('#edTitle').value.trim();
  p.topicId = $('#edTopic').value || p.topicId;
  const text = body.innerText.replace(/\u00a0/g, ' ').trim();
  p.html = (text || body.querySelector('li,hr')) ? body.innerHTML : '';
  p.text = text;
  const n = p.images.length + p.videos.length + p.files.length + p.links.length + p.tables.length;
  if (!p.title && !text && !n) return toast('المنشور فاضي. اكتب شي أو أضف مرفق');
  if (!p.title) p.title = text.split('\n')[0].slice(0, 60) || 'بدون عنوان';
  const pending = [...p.images, ...p.videos, ...p.files].filter(x => x.file);
  try {
    for (let i = 0; i < pending.length; i++) {
      const it = pending[i];
      await Store.putBlob(it.id, it.file, f => busy(`جاري تشفير وحفظ المرفقات ${i + 1} من ${pending.length} (${fmtSize(it.size)}) ${Math.floor(f * 100)}%`));
      if (p.images.includes(it)) await makeThumb(it.id, it.file);
    }
    busy('جاري الحفظ…');
    for (const id of e.removed) { await Store.delBlob(id); await Store.delBlob(id + '_t'); }
    const clean = a => a.map(({ file, _url, ...r }) => r);
    const rec = { ...p, images: clean(p.images), videos: clean(p.videos), files: clean(p.files), updatedAt: Date.now() };
    await Store.putPost(rec);
    S.dirty = false; toast('انحفظ ✓'); go('#/p/' + rec.id, true);
  } catch (err) {
    console.error(err);
    toast(err?.name === 'QuotaExceededError' ? 'المساحة على الجهاز ما تكفي' : 'ما قدرت أحفظ: ' + err.message);
  } finally { busy(false); }
}

/* ---------- قوائم المهام: الضغط على المربع ---------- */
function onCheckClick(e) {
  const li = e.target.closest('ul.checklist > li'); if (!li) return false;
  const r = li.getBoundingClientRect(), rtl = getComputedStyle(li).direction === 'rtl';
  if (rtl ? e.clientX < r.right - 34 : e.clientX > r.left + 34) return false;
  li.classList.toggle('done');
  if (li.closest('#edBody')) S.dirty = true;
  else if (li.closest('#viewRich')) (async () => { const p = await Store.post(S.view.id); p.html = $('#viewRich').innerHTML; await Store.putPost(p); S.view = p; })();
  return true;
}

/* ---------- الإعدادات والنسخ الاحتياطي ---------- */
async function renderSettings() {
  const est = (await navigator.storage?.estimate?.()) || {};
  const persisted = await navigator.storage?.persisted?.();
  const nt = (await Store.topics()).length, np = (await Store.posts()).length;
  const lockMin = (await getMeta('lockMin')) ?? 2;
  app.innerHTML = `<header class="bar"><button class="icon" data-go="#/" aria-label="رجوع">${ic('back')}</button><div class="bar-title">الإعدادات</div><span class="icon"></span></header>
    <main class="settings">
      <section class="card"><h3>المساحة</h3>
        <div class="meter"><div style="width:${est.quota ? Math.max(1, Math.min(100, est.usage / est.quota * 100)) : 0}%"></div></div>
        <p>مستخدم <b>${fmtSize(est.usage || 0)}</b> من <b>${fmtSize(est.quota || 0)}</b> متاحة للتطبيق على هذا الجهاز.</p>
        <p class="muted">${nt} موضوع · ${np} منشور</p>
        <p>${persisted ? '✅ التخزين محمي من الحذف التلقائي' : '⚠️ التخزين غير محمي. ثبّت التطبيق على الشاشة الرئيسية ثم اضغط الزر'}</p>
        ${persisted ? '' : '<button class="btn" data-act="persist">احمِ التخزين</button>'}</section>
      <section class="card"><h3>النسخ الاحتياطي</h3>
        <p>كل بياناتك محفوظة على هذا الجهاز فقط. لو مسحت بيانات المتصفح أو ضاع الجوال تروح، فخذ نسخة احتياطية بشكل دوري واحفظها على هارد أو كمبيوتر.</p>
        <div class="row"><button class="btn primary" data-act="exportBk">${ic('download')} تصدير نسخة</button>
        <button class="btn" data-act="importBk">استرجاع نسخة</button></div>
        <input type="file" id="bkFile" accept=".khz" hidden></section>
      ${googleCard()}
      <section class="card"><h3>القفل</h3>
        <label>اقفل التطبيق إذا طلعت منه أكثر من
          <select id="lockMin">${[[0, 'لا تقفل (إلا عند إعادة الفتح)'], [1, 'دقيقة'], [2, 'دقيقتين'], [5, '5 دقائق'], [15, '15 دقيقة']]
            .map(([v, l]) => `<option value="${v}" ${v === lockMin ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <form id="pinForm" class="pinform"><div class="lbl">تغيير كلمة السر</div>
          <input type="password" id="pOld" placeholder="كلمة السر الحالية" required autocomplete="current-password">
          <input type="password" id="pNew" placeholder="كلمة السر الجديدة" required minlength="6" autocomplete="new-password">
          <input type="password" id="pNew2" placeholder="أعد كلمة السر الجديدة" required minlength="6" autocomplete="new-password">
          <button class="btn">تغيير كلمة السر</button></form></section>
      <section class="card"><h3>${ic('shield', 'sm')} التشفير</h3>
        <p class="ok">✅ كل بياناتك مشفّرة على الجهاز: المواضيع، والمنشورات، والصور، والفيديوهات، والملفات، والجداول.</p>
        <p class="muted small">AES-256-GCM بمفتاح عشوائي، والمفتاح نفسه مشفّر بكلمة سرك (PBKDF2-SHA256، 600 ألف دورة). كلمة السر ما تنحفظ في أي مكان، ولو نسيتها ما فيه أي طريقة ترجع البيانات. النسخ الاحتياطية بعد مشفّرة بنفس كلمة السر.</p>
        <p class="muted small">التطبيق ما يرسل ملفاتك لأي مكان: لا لسيرفر ولا لـ Claude ولا لأي أحد.</p></section>
    </main>`;
  $('#lockMin').onchange = async e => { const v = +e.target.value; await setMeta('lockMin', v); S.lockMs = v * 60000; toast('تم'); };
  $('#bkFile').onchange = e => e.target.files[0] && importBackup(e.target.files[0]);
  $('#pinForm').onsubmit = async e => {
    e.preventDefault();
    if ($('#pNew').value !== $('#pNew2').value) return toast('كلمة السر الجديدة مو متطابقة');
    busy('جاري تغيير كلمة السر…');
    const ok = await Vault.changePassword($('#pOld').value, $('#pNew').value);
    busy(false);
    if (!ok) return toast('كلمة السر الحالية غلط');
    e.target.reset(); toast('تغيّرت كلمة السر ✓');
  };
}

/* ---------- الأزرار ---------- */
const ACT = {
  lockNow: () => showLock(),
  newTopic: () => topicDialog(),
  editTopic: async a => topicDialog(await Store.topic(a.dataset.id)),
  pinPost: async a => {
    const p = await Store.post(a.dataset.id); p.pinned = !p.pinned; await Store.putPost(p);
    a.classList.toggle('on', p.pinned); toast(p.pinned ? 'تم التثبيت أعلى الموضوع' : 'أُلغي التثبيت');
  },
  print: () => window.print(),
  delPost: async a => {
    if (!confirm('تحذف المنشور وكل مرفقاته؟')) return;
    const p = await Store.post(a.dataset.id); await deletePost(p); toast('انحذف'); go('#/t/' + p.topicId, true);
  },
  openBlob: async a => { const b = await withProgress('جاري فك التشفير', f => Store.getBlob(a.dataset.id, f)); if (b) window.open(URL.createObjectURL(b), '_blank'); },
  playVid: async a => {
    const box = a.closest('.vid'), v = box.querySelector('video');
    const b = await withProgress('جاري فك تشفير الفيديو', f => Store.getBlob(a.dataset.id, f));
    if (!b) return toast('الفيديو مو موجود');
    const u = URL.createObjectURL(b); urls.set('v:' + a.dataset.id, u);
    v.src = u; a.remove(); v.hidden = false; v.play().catch(() => {});
  },
  dlBlob: async a => { const b = await withProgress('جاري فك التشفير', f => Store.getBlob(a.dataset.id, f)); if (b) download(b, a.dataset.name); },
  viewImg: a => openViewer(S.view.images, +a.dataset.i),
  pick: a => { const pk = $('#picker'); pk.accept = a.dataset.accept; pk.dataset.kind = a.dataset.kind; pk.value = ''; pk.click(); },
  rmAtt: a => {
    const { kind, i } = a.dataset; const [it] = S.ed.p[kind].splice(+i, 1);
    if (kind === 'tables' && !confirm(`تحذف الجدول «${it.name}»؟`)) { S.ed.p.tables.splice(+i, 0, it); return; }
    if (it && !it.file && kind !== 'links' && kind !== 'tables') S.ed.removed.push(it.id);
    S.dirty = true; renderAtt();
  },
  addLink: () => {
    let u = $('#lnUrl').value.trim();
    if (!u) return toast('الصق رابط أول');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    if (!/^https?:\/\//i.test(u)) return toast('الرابط لازم يبدأ بـ http أو https');
    S.ed.p.links.push({ url: u, title: $('#lnTitle').value.trim() });
    $('#lnUrl').value = $('#lnTitle').value = ''; S.dirty = true; renderAtt();
  },
  edBack: () => go(S.ed.isNew ? '#/t/' + S.ed.p.topicId : '#/p/' + S.ed.p.id),
  edSave: () => edSave(),
  persist: async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'تمت الحماية ✓' : 'المتصفح رفض. ثبّت التطبيق على الشاشة الرئيسية أول'); route(); },
  exportBk: () => exportBackup(),
  toggleView: async () => { S.postView = S.postView === 'list' ? 'grid' : 'list'; await setMeta('postView', S.postView); route(); },
  addTable: () => openSheetEditor(newTable('جدول ' + (S.ed.p.tables.length + 1)), t => { S.ed.p.tables.push(t); S.dirty = true; renderAtt(); }),
  editTable: a => { const i = +a.dataset.i; openSheetEditor(S.ed.p.tables[i], t => { S.ed.p.tables[i] = t; S.dirty = true; renderAtt(); }); },
  importTable: () => $('#tblFile').click(),
  viewTable: a => {
    const tb = S.view.tables[+a.dataset.i], ov = document.createElement('div'); ov.className = 'preview';
    ov.innerHTML = `<header class="bar"><button class="icon" data-pv="x">${ic('x')}</button><div class="pv-title"><div class="lt">${esc(tb.name)}</div></div><span class="icon"></span></header><div class="pv-body"><div class="pv-table">${sheetHTML(tb)}</div></div>`;
    ov.onclick = e => { if (e.target.closest('[data-pv="x"]')) ov.remove(); };
    document.body.append(ov);
  },
  xlsTable: a => { const tb = S.view.tables[+a.dataset.i]; exportXLSX([tb], tb.name); },
  xlsAll: () => exportXLSX(S.view.tables, S.view.title),
  importBk: () => $('#bkFile').click(),
};
document.addEventListener('click', e => {
  if (onCheckClick(e)) { e.preventDefault(); return; }
  const g = e.target.closest('[data-go]');
  if (g) { go(g.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (a && ACT[a.dataset.act]) { e.preventDefault(); ACT[a.dataset.act](a, e); }
});

/* ---------- التشغيل ---------- */
async function init() {
  try { await DB.open(); }
  catch { document.body.classList.remove('locked'); app.innerHTML = '<div class="empty">المتصفح هذا ما يدعم التخزين. جرّب Chrome.</div>'; return; }
  S.lockMs = ((await getMeta('lockMin')) ?? 2) * 60000;
  S.postView = (await getMeta('postView')) || 'grid';
  await G.load();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('hashchange', route);
  if (location.hash.startsWith('#/share/')) route(); else showLock();
}
window.addEventListener('DOMContentLoaded', init);
