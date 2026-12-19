'use strict';
/* التشفير الكامل.
   - مفتاح رئيسي عشوائي AES-256-GCM يشفّر كل البيانات.
   - المفتاح الرئيسي نفسه مشفّر بمفتاح مشتق من كلمة السر (PBKDF2-SHA256، 600 ألف دورة).
   - الملفات الكبيرة تنشفّر على قطع 4MB، وكل قطعة مربوطة برقمها ومعرّف ملفها (AAD) عشان ما تنبدّل.
   كلمة السر ما تنحفظ في أي مكان. بدونها البيانات ما تنقرا. */

const CHUNK = 4 * 1024 * 1024;
const TE = new TextEncoder(), TD = new TextDecoder();
const ckey = (id, i) => id + ':' + String(i).padStart(7, '0');

const Vault = {
  key: null,
  ITER: 600000,
  async kek(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', TE.encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64u.dec(salt), iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  },
  async wrap(mk, pw, vid) {
    const salt = b64u.enc(crypto.getRandomValues(new Uint8Array(16))), iv = crypto.getRandomValues(new Uint8Array(12));
    const w = new Uint8Array(await crypto.subtle.wrapKey('raw', mk, await this.kek(pw, salt, this.ITER), { name: 'AES-GCM', iv }));
    return { v: 1, vid, salt, iter: this.ITER, iv: b64u.enc(iv), wrapped: b64u.enc(w) };
  },
  async unwrapWith(v, pw, extractable = false) {
    return crypto.subtle.unwrapKey('raw', b64u.dec(v.wrapped), await this.kek(pw, v.salt, v.iter), { name: 'AES-GCM', iv: b64u.dec(v.iv) },
      { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
  },
  async create(pw) {
    const mk = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const v = await this.wrap(mk, pw, uid());
    await setMeta('vault', v);
    this.key = await this.unwrapWith(v, pw);
  },
  async unlock(pw) {
    try { this.key = await this.unwrapWith(await getMeta('vault'), pw); return true; } catch { return false; }
  },
  async changePassword(oldPw, newPw) {
    const v = await getMeta('vault'); let mk;
    try { mk = await this.unwrapWith(v, oldPw, true); } catch { return false; }
    await setMeta('vault', await this.wrap(mk, newPw, v.vid));
    return true;
  },
  lock() { this.key = null; },
  async enc(u8, aad, key = this.key) {
    if (!key) throw new Error('الخزنة مقفلة');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode(aad) }, key, u8));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  },
  async dec(buf, aad, key = this.key) {
    if (!key) throw new Error('الخزنة مقفلة');
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12), additionalData: TE.encode(aad) }, key, u8.subarray(12)));
  },
  async encJSON(o, aad, key) { return this.enc(TE.encode(JSON.stringify(o)), aad, key); },
  async decJSON(b, aad, key) { return JSON.parse(TD.decode(await this.dec(b, aad, key))); },
};

/* ---- طبقة البيانات: كل قراءة وكتابة تمر من هنا ---- */
const Store = {
  async _all(s) { return Promise.all((await DB.all(s)).filter(r => r.d).map(r => Vault.decJSON(r.d, s + ':' + r.id))); },
  async _get(s, id) { const r = id && await DB.get(s, id); return r?.d ? Vault.decJSON(r.d, s + ':' + id) : undefined; },
  async _put(s, o) { await DB.put(s, { id: o.id, d: await Vault.encJSON(o, s + ':' + o.id) }); },
  topics() { return this._all('topics'); },
  topic(id) { return this._get('topics', id); },
  putTopic(t) { return this._put('topics', t); },
  delTopic(id) { return DB.del('topics', id); },
  posts() { return this._all('posts'); },
  post(id) { return this._get('posts', id); },
  async postsOf(tid) { return (await this.posts()).filter(p => p.topicId === tid); },
  async putPost(p) { await this._put('posts', p); await syncRem(p.id, p.reminder); },
  async delPost(id) { await DB.del('posts', id); await syncRem(id, null); },
  async putBlob(id, blob, onProg) {
    const n = Math.max(1, Math.ceil(blob.size / CHUNK));
    await DB.tx('chunks', 'readwrite', st => st.delete(IDBKeyRange.bound(id + ':', id + ':\uffff')));
    for (let i = 0; i < n; i++) {
      const part = new Uint8Array(await blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer());
      await DB.put('chunks', { k: ckey(id, i), d: await Vault.enc(part, ckey(id, i)) });
      onProg?.((i + 1) / n);
    }
    await DB.put('blobs', { id, n, m: await Vault.encJSON({ type: blob.type || '', size: blob.size }, 'blob:' + id) });
  },
  async getBlob(id, onProg) {
    const r = id && await DB.get('blobs', id);
    if (!r) return null;
    if (!r.m) return r.blob || null; // بيانات قديمة قبل التشفير
    const meta = await Vault.decJSON(r.m, 'blob:' + id);
    let acc = new Blob([], { type: meta.type }), batch = [];
    for (let i = 0; i < r.n; i++) {
      const c = await DB.get('chunks', ckey(id, i));
      if (!c) throw new Error('ملف ناقص');
      batch.push(await Vault.dec(c.d, ckey(id, i)));
      if (batch.length >= 16) { acc = new Blob([acc, ...batch], { type: meta.type }); batch = []; }
      onProg?.((i + 1) / r.n);
    }
    return new Blob([acc, ...batch], { type: meta.type });
  },
  async blobInfo(id) { const r = await DB.get('blobs', id); return r?.m ? Vault.decJSON(r.m, 'blob:' + id) : r?.blob ? { type: r.blob.type, size: r.blob.size } : null; },
  async delBlob(id) {
    if (!id) return;
    await DB.tx('chunks', 'readwrite', st => st.delete(IDBKeyRange.bound(id + ':', id + ':\uffff')));
    await DB.del('blobs', id);
  },
};

/* فهرس التنبيهات: أوقات بس بدون عناوين، عشان التنبيه يشتغل حتى والخزنة مقفلة */
async function syncRem(id, r) {
  const idx = (await getMeta('rem')) || {};
  if (!r || r.done) delete idx[id];
  else idx[id] = { at: r.at, repeat: r.repeat, notified: idx[id]?.at === r.at ? idx[id].notified || 0 : 0 };
  await setMeta('rem', idx);
}

/* ---- تشفير البيانات القديمة (قبل هذا التحديث) ---- */
async function migrateLegacy() {
  const ts = (await DB.all('topics')).filter(r => !r.d), ps = (await DB.all('posts')).filter(r => !r.d);
  const bs = (await DB.all('blobs')).filter(r => r.blob && !r.m);
  if (ts.length || ps.length || bs.length) {
    const total = bs.reduce((s, b) => s + b.blob.size, 0) || 1; let done = 0;
    busy('جاري تشفير بياناتك… لا تسكّر التطبيق');
    for (const t of ts) await Store.putTopic(t);
    for (const b of bs) {
      const size = b.blob.size;
      await Store.putBlob(b.id, b.blob, f => busy(`جاري تشفير ملفاتك… ${Math.floor((done + f * size) / total * 100)}% لا تسكّر التطبيق`));
      done += size;
    }
    for (const p of ps) {
      if (p.reminder) delete p.reminder.notified;
      await Store.putPost(p);
      for (const im of p.images || []) await makeThumb(im.id);
    }
    busy(false);
    toast('تشفّرت كل بياناتك ✓');
  }
  await DB.del('meta', 'pin');
}
async function makeThumb(id, src) {
  if (await DB.get('blobs', id + '_t')) return;
  const full = src || await Store.getBlob(id); if (!full) return;
  const th = await compressImage(full, 640, 0.78).catch(() => null);
  if (th) await Store.putBlob(id + '_t', th);
}

/* ---- كلمة سر بنافذة (بدل prompt المكشوف) ---- */
function askPassword(title, hint = '') {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'dlg';
    d.innerHTML = `<form><h2>${ic('lock')} ${esc(title)}</h2>${hint ? `<p class="muted">${esc(hint)}</p>` : ''}
      <input type="password" id="apw" required autocomplete="current-password" placeholder="كلمة السر">
      <div class="dlg-actions"><span class="grow"></span><button type="button" class="btn ghost" id="apc">إلغاء</button><button class="btn primary">تم</button></div></form>`;
    document.body.append(d); d.showModal();
    let val = null;
    $('#apc', d).onclick = () => d.close();
    $('form', d).onsubmit = e => { e.preventDefault(); val = $('#apw', d).value; d.close(); };
    d.onclose = () => { d.remove(); res(val); };
  });
}

/* ---- النسخ الاحتياطي (مشفّر) ----
   "KHZNATI2" + طول الفهرس (16 خانة) + فهرس JSON + القطع المشفّرة متتالية.
   النسخة تبقى مشفّرة وتحتاج كلمة السر عشان تنفتح. */
async function exportBackup() {
  busy('جاري تجهيز النسخة…');
  try {
    const enc = r => ({ id: r.id, d: b64u.enc(new Uint8Array(r.d)) });
    const topics = (await DB.all('topics')).filter(r => r.d).map(enc), posts = (await DB.all('posts')).filter(r => r.d).map(enc);
    const blobs = (await DB.all('blobs')).filter(r => r.m), entries = [], data = [];
    for (let bi = 0; bi < blobs.length; bi++) {
      const b = blobs[bi], lens = [];
      busy(`جاري تجهيز النسخة… ${bi + 1} من ${blobs.length}`);
      for (let i = 0; i < b.n; i++) { const c = await DB.get('chunks', ckey(b.id, i)); lens.push(c.d.byteLength); data.push(new Blob([c.d])); }
      entries.push({ id: b.id, n: b.n, m: b64u.enc(new Uint8Array(b.m)), lens });
    }
    const man = TE.encode(JSON.stringify({ app: 'khaznati', version: 2, exportedAt: Date.now(), vault: await getMeta('vault'), rem: (await getMeta('rem')) || {}, topics, posts, blobs: entries }));
    const out = new Blob([TE.encode('KHZNATI2' + String(man.length).padStart(16, '0')), man, ...data], { type: 'application/octet-stream' });
    download(out, `khaznati-backup-${new Date().toISOString().slice(0, 10)}.khz`);
    toast(`النسخة جاهزة ومشفّرة (${fmtSize(out.size)})`);
  } catch (err) { toast('فشل التصدير: ' + err.message); }
  finally { busy(false); }
}
async function importBackup(file) {
  try {
    const head = await file.slice(0, 24).text();
    const len = parseInt(head.slice(8), 10), base = 24 + len;
    if (!/^KHZNATI[12]/.test(head)) return toast('هذا مو ملف نسخة من خزنتي');
    const man = JSON.parse(await file.slice(24, base).text());
    if (!confirm(`النسخة فيها ${man.topics.length} موضوع و${man.posts.length} منشور. تبي تسترجعها؟ (بتندمج مع الموجود)`)) return;

    if (head.startsWith('KHZNATI1')) { // نسخة قديمة غير مشفّرة: نشفّرها وحنا نسترجعها
      for (let i = 0; i < man.blobs.length; i++) {
        const e = man.blobs[i]; busy(`جاري الاسترجاع والتشفير ${i + 1} من ${man.blobs.length}`);
        await Store.putBlob(e.id, file.slice(base + e.offset, base + e.offset + e.size, e.type));
      }
      for (const t of man.topics) await Store.putTopic(t);
      for (const p of man.posts) { await Store.putPost(p); for (const im of p.images || []) await makeThumb(im.id); }
    } else {
      const cur = await getMeta('vault');
      let bk = null; // مفتاح النسخة لو كانت من خزنة ثانية
      if (man.vault.vid !== cur.vid) {
        const pw = await askPassword('كلمة سر النسخة', 'هذي النسخة من خزنة ثانية. اكتب كلمة السر اللي كانت عليها وقت التصدير.');
        if (pw == null) return;
        try { bk = await Vault.unwrapWith(man.vault, pw); } catch { return toast('كلمة السر غلط'); }
      }
      const move = async (u8, aad) => (bk ? Vault.enc(await Vault.dec(u8, aad, bk), aad) : u8);
      let off = base;
      for (let bi = 0; bi < man.blobs.length; bi++) {
        const e = man.blobs[bi]; busy(`جاري الاسترجاع ${bi + 1} من ${man.blobs.length}`);
        await DB.tx('chunks', 'readwrite', st => st.delete(IDBKeyRange.bound(e.id + ':', e.id + ':\uffff')));
        for (let i = 0; i < e.n; i++) {
          const u8 = new Uint8Array(await file.slice(off, off + e.lens[i]).arrayBuffer()); off += e.lens[i];
          await DB.put('chunks', { k: ckey(e.id, i), d: await move(u8, ckey(e.id, i)) });
        }
        await DB.put('blobs', { id: e.id, n: e.n, m: await move(b64u.dec(e.m), 'blob:' + e.id) });
      }
      for (const [s, list] of [['topics', man.topics], ['posts', man.posts]]) for (const r of list) await DB.put(s, { id: r.id, d: await move(b64u.dec(r.d), s + ':' + r.id) });
      for (const p of await Store.posts()) await syncRem(p.id, p.reminder);
    }
    toast('تم الاسترجاع ✓'); go('#/');
  } catch (err) { console.error(err); toast('فشل الاسترجاع: ' + err.message); }
  finally { busy(false); $('#bkFile') && ($('#bkFile').value = ''); }
}
