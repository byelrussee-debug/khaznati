'use strict';
/* ربط Google: تقويم Google (موعد يتحدّث وينحذف تلقائي) + مزامنة مشفّرة عبر Google Drive.
   - الدخول بحسابك أنت ومن متصفحك مباشرة (Google Identity Services). ما فيه سيرفر وسيط.
   - Drive: مجلد مخفي خاص بالتطبيق (appDataFolder)، ما يطلع في ملفاتك وما يقدر يشوفه غير هذا التطبيق.
     اللي ينرفع هناك مشفّر بالكامل بنفس مفتاح خزنتك. Google نفسه يشوف بيانات مشفّرة بس.
   - التقويم: بس عنوان المنشور ووقت التنبيه. */

const G = {
  SCOPES: 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/calendar.events',
  tok: null, exp: 0, cfg: {}, _gis: null,
  async load() { this.cfg = (await getMeta('gcfg')) || {}; if (this.cfg.clientId) this.loadGis().catch(() => {}); },
  async save(patch) { Object.assign(this.cfg, patch); await setMeta('gcfg', this.cfg); },
  ready() { return !!this.cfg.clientId; },
  linked() { return !!(this.cfg.clientId && this.cfg.linked); },
  valid() { return !!this.tok && Date.now() < this.exp - 60000; },
  loadGis() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    return this._gis ||= new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => { this._gis = null; rej(new Error('ما قدرت أوصل لـ Google. تأكد من النت')); };
      document.head.append(s);
    });
  },
  // لازم تنادى مباشرة من ضغطة زر (قبل أي انتظار) عشان نافذة Google ما تنحجب
  token() {
    if (this.valid()) return Promise.resolve(this.tok);
    if (!this.ready()) return Promise.reject(new Error('اربط حساب Google من الإعدادات أول'));
    return new Promise((res, rej) => {
      const ask = () => {
        const c = google.accounts.oauth2.initTokenClient({
          client_id: this.cfg.clientId, scope: this.SCOPES,
          callback: r => {
            if (r.error) return rej(new Error(r.error === 'access_denied' ? 'ما سمحت للتطبيق' : r.error));
            if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...this.SCOPES.split(' '))) return rej(new Error('لازم توافق على التقويم و Drive كلهم'));
            this.tok = r.access_token; this.exp = Date.now() + (r.expires_in || 3600) * 1000;
            if (!this.cfg.linked) this.save({ linked: true });
            res(this.tok);
          },
          error_callback: e => rej(new Error(e?.type === 'popup_closed' ? 'سكّرت نافذة Google' : 'نافذة Google انحجبت، اضغط مرة ثانية')),
        });
        c.requestAccessToken({ prompt: this.cfg.linked ? '' : 'consent' });
      };
      window.google?.accounts?.oauth2 ? ask() : this.loadGis().then(ask, rej);
    });
  },
  async api(url, { method = 'GET', json, body, headers = {}, ok = [] } = {}) {
    if (!this.valid()) throw new Error('AUTH');
    const h = { Authorization: 'Bearer ' + this.tok, ...headers };
    if (json !== undefined) { h['Content-Type'] = 'application/json; charset=UTF-8'; body = JSON.stringify(json); }
    const r = await fetch(url, { method, headers: h, body });
    if (r.status === 401) { this.tok = null; throw new Error('AUTH'); }
    if (!r.ok && r.status !== 308 && !ok.includes(r.status)) {
      let m = ''; try { m = (await r.json()).error?.message || ''; } catch { /* */ }
      throw new Error(`Google ${r.status}${m ? ': ' + m : ''}`);
    }
    return r;
  },
  unlink() { try { if (this.tok) google.accounts.oauth2.revoke(this.tok); } catch { /* */ } this.tok = null; return this.save({ linked: false }); },
};

/* ---------- تقويم Google ---------- */
const CAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const GCal = {
  // معرّف ثابت لكل منشور: نفس الموعد يتحدّث بدل ما يتكرر
  eid: id => 'khz' + [...TE.encode(id)].map(b => b.toString(16).padStart(2, '0')).join(''),
  sig: p => JSON.stringify([p.title, p.reminder?.at, p.reminder?.repeat, p.reminder?.before || 0]),
  body(p) {
    const r = p.reminder, tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const ov = [{ method: 'popup', minutes: 0 }];
    if (+r.before) ov.push({ method: 'popup', minutes: +r.before });
    return {
      summary: p.title, description: 'موعد مهم من خزنتي', status: 'confirmed', colorId: '11',
      start: { dateTime: new Date(r.at).toISOString(), timeZone: tz },
      end: { dateTime: new Date(r.at + 30 * 60000).toISOString(), timeZone: tz },
      recurrence: r.repeat && r.repeat !== 'none' ? ['RRULE:FREQ=' + RRULE[r.repeat]] : [],
      reminders: { useDefault: false, overrides: ov },
    };
  },
  async put(p) {
    const id = this.eid(p.id), b = this.body(p);
    const r = await G.api(`${CAL}/${id}`, { method: 'PUT', json: b, ok: [404] });
    if (r.status === 404) await G.api(CAL, { method: 'POST', json: { ...b, id } });
  },
  async del(postId) { await G.api(`${CAL}/${this.eid(postId)}`, { method: 'DELETE', ok: [404, 410] }); },
  async pending() {
    const dels = (await getMeta('gcalDel')) || [];
    const ups = (await Store.posts()).filter(p => p.reminder?.gcal && !p.reminder.done && p.reminder.gsig !== this.sig(p));
    return { dels, ups };
  },
  // يرسل كل التعديلات المعلقة للتقويم
  async flush() {
    const { dels, ups } = await this.pending();
    for (const p of ups) {
      await this.put(p);
      p.reminder.gsig = this.sig(p);
      await Store._put('posts', p);
    }
    const left = [...dels];
    for (const id of dels) { await this.del(id); left.splice(left.indexOf(id), 1); await setMeta('gcalDel', left); }
    return ups.length + dels.length;
  },
  async forget(postId) { const l = (await getMeta('gcalDel')) || []; if (!l.includes(postId)) l.push(postId); await setMeta('gcalDel', l); },
  // بعد أي حفظ: لو فيه تصريح نرسل على طول، وإلا نخليها للمزامنة الجاية
  _t: 0,
  kick() {
    clearTimeout(this._t);
    this._t = setTimeout(async () => {
      if (!G.linked()) return;
      const { dels, ups } = await this.pending(); if (!dels.length && !ups.length) return;
      if (!G.valid()) { syncBadge(true); return; }
      try { const n = await this.flush(); if (n) toast(`${ic('calendar', 'sm')} تحدّث التقويم ✓`); syncBadge(false); }
      catch (e) { console.warn(e); syncBadge(true); }
    }, 400);
  },
};

/* ---------- Google Drive (مجلد التطبيق المخفي) ---------- */
const DRV = 'https://www.googleapis.com/drive/v3/files', UPL = 'https://www.googleapis.com/upload/drive/v3/files';
const PIECE = 8 * 1024 * 1024; // لازم يكون من مضاعفات 256KB
const Drive = {
  async list() {
    const out = []; let page = '';
    do {
      const u = new URL(DRV);
      u.searchParams.set('spaces', 'appDataFolder'); u.searchParams.set('pageSize', '1000');
      u.searchParams.set('fields', 'nextPageToken,files(id,name,size)');
      if (page) u.searchParams.set('pageToken', page);
      const j = await (await G.api(u.href)).json();
      out.push(...(j.files || [])); page = j.nextPageToken;
    } while (page);
    return out;
  },
  async getJSON(id) { return (await G.api(`${DRV}/${id}?alt=media`)).json(); },
  async putJSON(name, obj, id) {
    const data = JSON.stringify(obj);
    if (id) return G.api(`${UPL}/${id}?uploadType=media`, { method: 'PATCH', body: data, headers: { 'Content-Type': 'application/json' } });
    const bd = 'khz' + uid(), meta = JSON.stringify({ name, parents: ['appDataFolder'] });
    const body = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${data}\r\n--${bd}--`;
    return G.api(`${UPL}?uploadType=multipart`, { method: 'POST', body, headers: { 'Content-Type': 'multipart/related; boundary=' + bd } });
  },
  async range(id, a, b) {
    const r = await G.api(`${DRV}/${id}?alt=media`, { headers: { Range: `bytes=${a}-${b}` } });
    const u8 = new Uint8Array(await r.arrayBuffer());
    return r.status === 206 ? u8 : u8.subarray(a, b + 1);
  },
  del(id) { return G.api(`${DRV}/${id}`, { method: 'DELETE', ok: [404] }); },
  // رفع على دفعات (يتحمّل الفيديوهات الكبيرة بدون ما يعبّي الذاكرة). parts = دالة async تطلع القطع بالترتيب
  async upload(name, size, parts, onProg) {
    const init = await G.api(`${UPL}?uploadType=resumable`, {
      method: 'POST', json: { name, parents: ['appDataFolder'] },
      headers: { 'X-Upload-Content-Type': 'application/octet-stream', 'X-Upload-Content-Length': String(size) },
    });
    const loc = init.headers.get('Location'); if (!loc) throw new Error('Google ما رجّع رابط الرفع');
    let sent = 0, buf = [], bufLen = 0;
    const flush = async last => {
      while (bufLen >= PIECE || (last && bufLen > 0)) {
        const take = last && bufLen < PIECE ? bufLen : PIECE, piece = new Uint8Array(take); let o = 0;
        while (o < take) { const h = buf[0], n = Math.min(h.length, take - o); piece.set(h.subarray(0, n), o); o += n; if (n === h.length) buf.shift(); else buf[0] = h.subarray(n); }
        bufLen -= take;
        await G.api(loc, { method: 'PUT', body: piece, headers: { 'Content-Range': `bytes ${sent}-${sent + take - 1}/${size}` } });
        sent += take; onProg?.(sent / size);
      }
    };
    for await (const u8 of parts()) { buf.push(u8); bufLen += u8.length; await flush(false); }
    await flush(true);
  },
};

/* ملف كل مرفق على Drive: "KHB1" + طول الرأس (12 خانة) + رأس JSON + القطع المشفّرة كما هي */
async function uploadBlob(b, onProg) {
  const info = await Store.blobInfo(b.id);
  const lens = Array.from({ length: b.n }, (_, i) => (i < b.n - 1 ? CHUNK : info.size - CHUNK * (b.n - 1)) + 28);
  const hdr = TE.encode(JSON.stringify({ id: b.id, n: b.n, t: b.t || 0, m: b64u.enc(new Uint8Array(b.m)), lens }));
  const head = TE.encode('KHB1' + String(hdr.length).padStart(12, '0'));
  const size = head.length + hdr.length + lens.reduce((a, c) => a + c, 0);
  await Drive.upload('b_' + b.id, size, async function* () {
    yield head; yield hdr;
    for (let i = 0; i < b.n; i++) {
      const c = await DB.get('chunks', ckey(b.id, i));
      if (!c || c.d.byteLength !== lens[i]) throw new Error('ملف ناقص على الجهاز');
      yield new Uint8Array(c.d);
    }
  }, onProg);
}
async function downloadBlob(f, onProg) {
  const len = parseInt(TD.decode(await Drive.range(f.id, 0, 15)).slice(4), 10);
  const h = JSON.parse(TD.decode(await Drive.range(f.id, 16, 16 + len - 1)));
  let off = 16 + len;
  await DB.tx('chunks', 'readwrite', st => st.delete(IDBKeyRange.bound(h.id + ':', h.id + ':\uffff')));
  for (let i = 0; i < h.n; i++) {
    const u8 = await Drive.range(f.id, off, off + h.lens[i] - 1); off += h.lens[i];
    await Vault.dec(u8, ckey(h.id, i)); // نتأكد إنها سليمة ومن نفس الخزنة
    await DB.put('chunks', { k: ckey(h.id, i), d: u8.slice().buffer });
    onProg?.((i + 1) / h.n);
  }
  await DB.put('blobs', { id: h.id, n: h.n, t: h.t || 0, m: b64u.dec(h.m) });
}

/* ---------- المزامنة الكاملة ---------- */
let syncing = false;
async function driveSync(say = busy) {
  if (syncing) return;
  syncing = true;
  try {
    say('جاري المزامنة…');
    const files = await Drive.list(), byName = new Map(files.map(f => [f.name, f]));
    const vault = await getMeta('vault'), idxF = byName.get('index.json');
    let tombs, got = 0;
    if (idxF) {
      const rem = await Drive.getJSON(idxF.id);
      if (rem.vault?.vid !== vault.vid) throw new Error('VID');
      tombs = await Sync.applyTombs(rem.tomb || {});
      for (const s of ['topics', 'posts']) got += await Sync.mergeRecords(s, rem[s] || [], tombs);
    } else tombs = await Sync.applyTombs({});

    const remote = new Map(files.filter(f => f.name.startsWith('b_')).map(f => [f.name.slice(2), f]));
    const local = (await DB.all('blobs')).filter(r => r.m), localIds = new Set(local.map(r => r.id));
    for (const [id, f] of remote) if (tombs['blobs:' + id] != null && !localIds.has(id)) { await Drive.del(f.id); remote.delete(id); }

    const down = [...remote].filter(([id]) => !localIds.has(id));
    for (let i = 0; i < down.length; i++) await downloadBlob(down[i][1], p => say(`جاري تنزيل الملفات ${i + 1} من ${down.length} · ${Math.floor(p * 100)}%`));

    const max = (G.cfg.maxMB ?? 0) * 1048576, up = [];
    let skipped = 0;
    for (const b of local) {
      if (remote.has(b.id)) continue;
      if (max && b.n * CHUNK > max && (await Store.blobInfo(b.id)).size > max && !b.id.endsWith('_t')) { skipped++; continue; }
      up.push(b);
    }
    for (let i = 0; i < up.length; i++) await uploadBlob(up[i], p => say(`جاري رفع الملفات ${i + 1} من ${up.length} · ${Math.floor(p * 100)}%`));

    say('جاري تحديث التقويم…');
    const cal = await GCal.flush(); // قبل الفهرس عشان حالة التقويم تنتقل للجهاز الثاني
    say('جاري حفظ الفهرس…');
    await Drive.putJSON('index.json', { app: 'khaznati', v: 3, at: Date.now(), vault, tomb: await Sync.tombs(),
      topics: await Sync.records('topics'), posts: await Sync.records('posts') }, idxF?.id);
    await Sync.rebuildRem();
    await G.save({ last: Date.now() });
    syncBadge(false);
    return { got, down: down.length, up: up.length, skipped, cal };
  } finally { syncing = false; say(false); }
}
function syncMsg(e) {
  if (e.message === 'VID') return 'الخزنة اللي على Drive غير هذي الخزنة. لو هذا جهاز جديد، استخدم «عندي خزنة على جهاز ثاني» من شاشة الدخول';
  if (e.message === 'AUTH') return 'انتهت جلسة Google، اضغط مزامنة مرة ثانية';
  return 'فشلت المزامنة: ' + e.message;
}
// زر المزامنة: التصريح أول (من الضغطة نفسها) ثم كل شي
async function syncNow() {
  try {
    await G.token();
    const r = await driveSync();
    toast(r ? `تمت المزامنة ✓${r.got ? ` · ${r.got} تحديث` : ''}${r.down ? ` · ${r.down} ملف نزل` : ''}${r.up ? ` · ${r.up} ملف انرفع` : ''}${r.skipped ? ` · ${r.skipped} ملف كبير ما انرفع` : ''}` : 'المزامنة شغّالة…');
    if (r && !S.dirty) route();
  } catch (e) { console.warn(e); toast(syncMsg(e)); }
}
function syncBadge(on) { G.pend = !!on; $$('.sync-btn').forEach(b => b.classList.toggle('pending', G.pend)); }

/* جهاز جديد: يجيب الخزنة من Drive ويفتحها بنفس كلمة السر */
async function adoptFromDrive(pw) {
  await G.token();
  busy('جاري البحث عن خزنتك في Drive…');
  const f = (await Drive.list()).find(x => x.name === 'index.json');
  if (!f) throw new Error('ما لقيت خزنة في Drive لهذا الحساب. زامن من الجوال أول');
  const rem = await Drive.getJSON(f.id);
  try { Vault.key = await Vault.unwrapWith(rem.vault, pw); } catch { throw new Error('كلمة السر غلط'); }
  await setMeta('vault', rem.vault);
}
async function adoptFromFile(file, pw) {
  const h = await readBackupHead(file);
  if (!h || !h.man.vault?.vid) throw new Error('هذا مو ملف من خزنتي (المشفّرة)');
  try { Vault.key = await Vault.unwrapWith(h.man.vault, pw); } catch { throw new Error('كلمة السر غلط'); }
  await setMeta('vault', h.man.vault);
}

/* ---------- واجهة الإعدادات ---------- */
const ORIGIN = location.origin;
function googleCard() {
  const c = G.cfg, last = c.last ? new Date(c.last).toLocaleString('ar', { numberingSystem: 'latn', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short' }) : 'ما صارت';
  return `<section class="card" id="gCard"><h3>${ic('sync', 'sm')} المزامنة مع الكمبيوتر وتقويم Google</h3>
    ${!c.clientId ? `<p>اربط حساب Google عشان:</p>
      <ul class="small"><li><b>التقويم:</b> الموعد ينضاف لتقويمك مباشرة، ولو غيّرت الوقت أو العنوان <b>يتحدّث لحاله</b>، ولو حذفته ينحذف.</li>
      <li><b>المزامنة:</b> نفس الخزنة على الجوال والكمبيوتر، مشفّرة في مكان مخفي في Google Drive.</li></ul>
      <p class="muted small">مجاني. يحتاج إعداد مرة وحدة (حوالي 10 دقائق) لأن التطبيق خاص فيك وما له سيرفر.</p>
      <button class="btn" data-act="gGuide">${ic('list')} خطوات الإعداد</button>
      <label class="mt">Client ID<input id="gCid" dir="ltr" placeholder="xxxx.apps.googleusercontent.com" autocomplete="off"></label>
      <button class="btn primary" data-act="gSaveCid">حفظ وربط</button>`
    : `<p>${c.linked ? '✅ مربوط بحساب Google' : '⚠️ ما انربط للحين'}</p>
      <p class="muted small">آخر مزامنة: ${last}</p>
      <div class="row"><button class="btn primary sync-btn${G.pend ? ' pending' : ''}" data-act="syncNow">${ic('sync')} مزامنة الحين</button>
        ${c.linked ? '' : `<button class="btn" data-act="gLink">ربط</button>`}</div>
      <label class="mt">الملفات اللي تنرفع لـ Drive
        <select id="gMax">${[[0, 'كل الملفات (حتى الفيديوهات الكبيرة)'], [500, 'لين 500MB للملف'], [100, 'لين 100MB للملف'], [20, 'لين 20MB (الصور والملفات الصغيرة)']]
          .map(([v, l]) => `<option value="${v}" ${v === (c.maxMB ?? 0) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <p class="muted small">مساحة Google المجانية 15GB. الفيديوهات الأكبر تقدر تنقلها بـ«ملف المزامنة» تحت بدون حد.</p>
      <details class="small"><summary>إعدادات متقدمة</summary>
        <p dir="ltr" class="muted">${esc(c.clientId)}</p>
        <div class="row"><button class="btn ghost sm" data-act="gGuide">خطوات الإعداد</button>
        <button class="btn ghost sm danger" data-act="gReset">فك الربط</button></div></details>`}
  </section>
  <section class="card"><h3>${ic('upload', 'sm')} ملف المزامنة (بدون نت وبدون حد)</h3>
    <p class="small">ينقل <b>اللي تغيّر بس</b> من آخر مرة. أرسله لجهازك الثاني (كيبل، Quick Share، فلاش) وافتحه من نفس الزر هناك. الملف مشفّر.</p>
    <div class="row"><button class="btn" data-act="syncExport">${ic('download')} تصدير التغييرات</button>
      <button class="btn" data-act="syncImport">دمج ملف مزامنة</button></div>
    <input type="file" id="syFile" accept=".khz" hidden></section>`;
}
function googleGuide() {
  const d = document.createElement('dialog'); d.className = 'dlg wide';
  d.innerHTML = `<form method="dialog"><h2>${ic('list')} إعداد Google (مرة وحدة)</h2>
    <p class="muted small">الأفضل تسويها من الكمبيوتر. كل شي مجاني.</p>
    <ol class="steps">
      <li>افتح <b dir="ltr">console.cloud.google.com</b> وسجّل بحسابك، وأنشئ مشروع جديد (أي اسم، مثلاً khaznati).</li>
      <li>من <b>APIs &amp; Services ← Library</b> فعّل: <b dir="ltr">Google Calendar API</b> و <b dir="ltr">Google Drive API</b>.</li>
      <li>من <b dir="ltr">OAuth consent screen</b> (أو Google Auth Platform): اختر <b dir="ltr">External</b>، اكتب اسم التطبيق وإيميلك. وفي <b dir="ltr">Audience / Test users</b> أضف إيميلك أنت. ثم <b dir="ltr">Publish app</b> عشان الربط ما ينتهي كل أسبوع (بيطلع لك تحذير «غير موثّق» وقت الدخول، عادي لأنه تطبيقك أنت: اضغط Advanced ← Go to).</li>
      <li>من <b dir="ltr">Credentials ← Create credentials ← OAuth client ID</b>: النوع <b dir="ltr">Web application</b>، وفي <b dir="ltr">Authorized JavaScript origins</b> أضف:
        <div class="copyline"><code dir="ltr">${esc(ORIGIN)}</code><button type="button" class="btn sm" data-copy="${esc(ORIGIN)}">${ic('copy', 'sm')} نسخ</button></div></li>
      <li>انسخ الـ <b dir="ltr">Client ID</b> (ينتهي بـ apps.googleusercontent.com) والصقه هنا في الإعدادات، واضغط «حفظ وربط»، ووافق على التقويم و Drive.</li>
      <li>على الكمبيوتر: افتح نفس رابط التطبيق، واختر «عندي خزنة على جهاز ثاني» والصق نفس الـ Client ID.</li></ol>
    <p class="muted small">الـ Client ID مو سر، بس هو اللي يخلي Google يعرف إن هذا تطبيقك. ما فيه أي كلمة سر تنكتب هنا.</p>
    <div class="dlg-actions"><span class="grow"></span><button class="btn primary">تمام</button></div></form>`;
  document.body.append(d); d.showModal(); d.onclose = () => d.remove();
  d.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) { navigator.clipboard?.writeText(b.dataset.copy); toast('انتسخ ✓'); } });
}
const CID_RE = /^[\w-]+\.apps\.googleusercontent\.com$/;

Object.assign(ACT, {
  gGuide: () => googleGuide(),
  gSaveCid: async () => {
    const v = $('#gCid').value.trim();
    if (!CID_RE.test(v)) return toast('الـ Client ID لازم ينتهي بـ apps.googleusercontent.com');
    await G.save({ clientId: v, linked: false });
    G.loadGis().then(() => toast('تمام. اضغط «ربط» ووافق'), e => toast(e.message));
    route();
  },
  gLink: async () => { try { await G.token(); toast('انربط ✓'); route(); } catch (e) { toast(e.message); } },
  gReset: async () => {
    if (!confirm('تفك ربط Google؟ بياناتك على الجهاز ما تتأثر.')) return;
    await G.unlink(); await G.save({ clientId: null }); route();
  },
  syncNow: () => syncNow(),
  syncExport: async () => { const sy = (await getMeta('sync')) || {}; await exportBackup(sy.lastExport || 1); },
  syncImport: () => $('#syFile').click(),
});
document.addEventListener('change', e => {
  if (e.target.id === 'gMax') G.save({ maxMB: +e.target.value }).then(() => toast('تم'));
  if (e.target.id === 'syFile' && e.target.files[0]) importBackup(e.target.files[0]);
});
