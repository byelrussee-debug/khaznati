'use strict';
/* التحويل لرابط أو ملف. محتوى الرابط داخل الرابط نفسه (بعد #) وما ينرفع لأي سيرفر. */

const b64u = {
  enc(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(str) { const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(bin, c => c.charCodeAt(0)); },
};
const pipeBytes = async (u8, t) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(t)).arrayBuffer());
const toDataURL = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(b); });
async function aesKey(pass, salt, usage) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, [usage]);
}
async function packShare(obj, pass) {
  const data = await pipeBytes(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('deflate-raw'));
  if (!pass) { const out = new Uint8Array(1 + data.length); out[0] = 1; out.set(data, 1); return b64u.enc(out); }
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(pass, salt, 'encrypt'), data));
  const out = new Uint8Array(29 + ct.length); out[0] = 2; out.set(salt, 1); out.set(iv, 17); out.set(ct, 29);
  return b64u.enc(out);
}
async function unpackShare(str, pass) {
  const u = b64u.dec(str); let data;
  if (u[0] === 2) {
    if (pass == null) throw Object.assign(new Error('pass'), { needPass: true });
    data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(17, 29) }, await aesKey(pass, u.slice(1, 17), 'decrypt'), u.slice(29)));
  } else if (u[0] === 1) data = u.slice(1);
  else throw new Error('bad');
  return JSON.parse(new TextDecoder().decode(await pipeBytes(data, new DecompressionStream('deflate-raw'))));
}

/* ---- تنظيف المحتوى اللي جاي من رابط (ممكن يكون من شخص ثاني) ---- */
const OK_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SPAN', 'FONT', 'DIV', 'H2', 'H3', 'UL', 'OL', 'LI']);
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'SVG', 'MATH', 'NOSCRIPT', 'LINK', 'META', 'BASE', 'FORM']);
const OK_CSS = ['color', 'background-color', 'font-size', 'text-align', 'text-decoration', 'font-weight', 'font-style'];
function sanitizeHTML(html) {
  const root = new DOMParser().parseFromString('<div></div>', 'text/html').body.firstChild;
  root.innerHTML = String(html || '');
  const walk = el => {
    for (const ch of [...el.childNodes]) {
      if (ch.nodeType === 3) continue;
      if (ch.nodeType !== 1) { ch.remove(); continue; }
      const tag = ch.tagName.toUpperCase();
      if (DROP_TAGS.has(tag)) { ch.remove(); continue; }
      if (!OK_TAGS.has(tag)) { walk(ch); ch.replaceWith(...ch.childNodes); continue; }
      const css = OK_CSS.map(p => [p, ch.style.getPropertyValue(p)]).filter(([, v]) => v && !/url\(|expression|javascript|[<>"]/i.test(v)).map(([p, v]) => `${p}:${v}`);
      const cls = [...ch.classList].filter(c => c === 'checklist' || c === 'done');
      const size = tag === 'FONT' ? ch.getAttribute('size') : null, color = tag === 'FONT' ? ch.getAttribute('color') : null;
      for (const a of [...ch.attributes]) ch.removeAttribute(a.name);
      if (css.length) ch.setAttribute('style', css.join(';'));
      if (cls.length) ch.className = cls.join(' ');
      if (size && /^[1-7]$/.test(size)) ch.setAttribute('size', size);
      if (color && /^#?[a-z0-9]{3,20}$/i.test(color)) ch.setAttribute('color', color);
      walk(ch);
    }
  };
  walk(root);
  return root.innerHTML;
}
const REF_RE = /^[A-Z]{1,3}\d{1,5}$/;
function sanitizeTables(ts) {
  if (!Array.isArray(ts)) return [];
  return ts.slice(0, 30).map(t => {
    const cells = {}, styles = {};
    for (const [k, v] of Object.entries(t?.cells || {})) if (REF_RE.test(k)) cells[k] = String(v).slice(0, 5000);
    for (const [k, s] of Object.entries(t?.styles || {})) if (REF_RE.test(k) && s) styles[k] = { b: !!s.b, bg: /^#[0-9a-f]{3,8}$/i.test(s.bg || '') ? s.bg : undefined };
    return { id: uid(), name: String(t?.name || 'جدول').slice(0, 100), rows: Math.min(Math.max(1, t?.rows | 0), 2000), cols: Math.min(Math.max(1, t?.cols | 0), 100), header: !!t?.header, cells, styles };
  });
}
const safeUrl = u => (/^https?:\/\//i.test(String(u)) ? String(u) : null);
const IMG_RE = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;

/* ---- عرض منشور وصل برابط ---- */
async function renderShare(str) {
  document.body.classList.remove('locked'); $('#lock').hidden = true;
  let o;
  try { o = await unpackShare(str); }
  catch (e) {
    if (!e.needPass) { app.innerHTML = `${shareBar()}<div class="empty">${ic('link', 'xl')}<p>الرابط تالف أو ناقص. تأكد إنك نسخته كامل.</p></div>`; return; }
    app.innerHTML = `${shareBar()}<div class="lock-box share-pass"><div class="logo">${ic('lock')}</div><h2>منشور محمي بكلمة سر</h2>
      <form id="spForm"><input id="spPass" type="password" placeholder="كلمة السر" required><button class="btn primary wide">فتح</button><div class="err" id="spErr"></div></form></div>`;
    $('#spPass').focus();
    $('#spForm').onsubmit = async ev => {
      ev.preventDefault();
      try { showShared(await unpackShare(str, $('#spPass').value)); }
      catch { $('#spErr').textContent = 'كلمة السر غلط'; }
    };
    return;
  }
  showShared(o);
}
const shareBar = () => `<header class="bar"><div class="bar-title">${ic('link', 'sm')} منشور مُشارك</div><button class="btn sm" data-act="leaveShare">${ic('lock')} خزنتي</button></header>`;
function showShared(o) {
  const imgs = (Array.isArray(o.images) ? o.images : []).filter(s => typeof s === 'string' && IMG_RE.test(s));
  const links = (Array.isArray(o.links) ? o.links : []).map(l => ({ url: safeUrl(l?.url), title: String(l?.title || '') })).filter(l => l.url);
  const tables = sanitizeTables(o.tables), html = sanitizeHTML(o.html);
  S.view = { images: imgs.map((src, i) => ({ src, name: `صورة-${i + 1}.jpg` })), tables };
  app.innerHTML = `${shareBar()}<article class="post">
    <h1 class="post-title">${esc(String(o.title || 'بدون عنوان'))}</h1>
    ${o.created ? `<div class="pmeta"><span>${fmtDate(+o.created || Date.now())}</span></div>` : ''}
    ${imgs.length ? `<div class="gallery g${Math.min(imgs.length, 4)}">${imgs.map((s, i) => `<img src="${s}" data-act="viewImg" data-i="${i}" alt="">`).join('')}</div>` : ''}
    ${html ? `<div class="rich">${html}</div>` : ''}
    ${tables.length ? `<h3 class="sec">${ic('table')} الجداول</h3>${tables.map((tb, i) => `<div class="tblock"><div class="tb-head"><span class="lt">${esc(tb.name)}</span><span class="grow"></span>
        <button class="icon sm" data-act="xlsTable" data-i="${i}" aria-label="تصدير Excel">${ic('download')}</button></div><div class="tb-scroll">${sheetHTML(tb)}</div></div>`).join('')}` : ''}
    ${links.length ? `<h3 class="sec">${ic('link')} الروابط</h3><div class="links">${links.map(l => `<a class="linkrow" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${ic('link')}
        <div><div class="lt">${esc(l.title || hostOf(l.url))}</div><div class="lu" dir="ltr">${esc(l.url)}</div></div>${ic('external')}</a>`).join('')}</div>` : ''}
    <p class="share-foot">وصلك هذا المنشور برابط من «خزنتي». المحتوى موجود داخل الرابط نفسه، وما ينحفظ على جهازك.</p></article>`;
}

/* ---- نافذة المشاركة ---- */
async function shareDialog(p) {
  const nImg = (p.images || []).length, nVid = (p.videos || []).length, nFile = (p.files || []).length;
  const mediaSize = [...(p.videos || []), ...(p.files || [])].reduce((s, x) => s + (x.size || 0), 0);
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = `<form><h2>${ic('share')} مشاركة وتحويل</h2>
    <div class="share-sec"><div class="lbl">${ic('link', 'sm')} تحويل لرابط</div>
      ${nImg ? `<label class="chk"><input type="checkbox" id="shImg" checked> مع الصور (${nImg}) مضغوطة</label>` : ''}
      <label class="chk"><input type="checkbox" id="shPassOn"> احمِ الرابط بكلمة سر</label>
      <input type="password" id="shPass" placeholder="كلمة السر للي بتعطيه الرابط" hidden>
      <button type="button" class="btn primary wide" id="shMake">${ic('link')} إنشاء الرابط</button>
      <div id="shOut" hidden><textarea id="shUrl" rows="3" readonly dir="ltr"></textarea><div class="muted small" id="shInfo"></div>
        <div class="row"><button type="button" class="btn" id="shCopy">${ic('copy')} نسخ</button>${navigator.share ? `<button type="button" class="btn" id="shShare">${ic('share')} مشاركة</button>` : ''}</div></div>
      <p class="muted small">المحتوى ينحط داخل الرابط نفسه وما ينرفع لأي سيرفر. أي أحد معه الرابط يقدر يفتحه، فلو المنشور خاص حط كلمة سر.${nVid || nFile ? ' الفيديوهات والملفات ما تدخل في الرابط، استخدم الملف تحت.' : ''}</p></div>
    <div class="share-sec"><div class="lbl">${ic('file', 'sm')} تحويل لملف</div>
      ${nVid || nFile ? `<label class="chk"><input type="checkbox" id="shMedia"> مع الفيديوهات والملفات (${fmtSize(mediaSize)})</label>` : ''}
      <div class="row"><button type="button" class="btn" id="shHtml">${ic('download')} ملف صفحة (HTML)</button>
      <button type="button" class="btn" id="shPdf">${ic('printer')} PDF</button></div>
      <p class="muted small">ملف الصفحة يفتح على أي جوال أو كمبيوتر بدون نت وبدون التطبيق.</p></div>
    <div class="share-sec"><div class="lbl">${ic('copy', 'sm')} رابط داخلي</div>
      <button type="button" class="btn" id="shInt">نسخ رابط المنشور</button>
      <p class="muted small">يفتح المنشور عندك أنت بس. تقدر تحطه داخل منشور ثاني عشان تربطهم ببعض.</p></div>
    <div class="dlg-actions"><span class="grow"></span><button type="button" class="btn ghost" id="shClose">إغلاق</button></div></form>`;
  document.body.append(d); d.showModal();
  d.onclose = () => d.remove();
  $('#shClose', d).onclick = () => d.close();
  $('#shPassOn', d).onchange = e => { $('#shPass', d).hidden = !e.target.checked; if (e.target.checked) $('#shPass', d).focus(); };
  const copy = async text => { try { await navigator.clipboard.writeText(text); toast('انتسخ ✓'); } catch { toast('ما قدرت أنسخ، انسخه يدوي'); } };
  $('#shMake', d).onclick = async () => {
    const pass = $('#shPassOn', d).checked ? $('#shPass', d).value : '';
    if ($('#shPassOn', d).checked && pass.length < 4) return toast('كلمة السر لازم 4 خانات أو أكثر');
    busy('جاري إنشاء الرابط…');
    try {
      const o = { v: 1, title: p.title, html: p.html || '', links: p.links || [], tables: p.tables || [], created: p.createdAt, images: [] };
      if ($('#shImg', d)?.checked) for (const im of p.images || []) {
        const r = await DB.get('blobs', im.id);
        if (r) o.images.push(await toDataURL(await compressImage(r.blob, 900, 0.6).catch(() => r.blob)));
      }
      const url = location.origin + location.pathname + '#/share/' + await packShare(o, pass);
      $('#shUrl', d).value = url; $('#shOut', d).hidden = false;
      const kb = url.length / 1024;
      $('#shInfo', d).textContent = `طول الرابط ${kb < 1 ? url.length + ' حرف' : kb.toFixed(0) + ' KB'}` + (kb > 60 ? '. الرابط طويل، وبعض التطبيقات ممكن تقصّه. جرّب بدون صور أو استخدم ملف الصفحة.' : '');
    } catch (e) { toast('ما قدرت أنشئ الرابط: ' + e.message); }
    finally { busy(false); }
  };
  $('#shCopy', d).onclick = () => copy($('#shUrl', d).value);
  $('#shShare', d)?.addEventListener('click', () => navigator.share({ title: p.title, url: $('#shUrl', d).value }).catch(() => {}));
  $('#shInt', d).onclick = () => copy(location.origin + location.pathname + '#/p/' + p.id);
  $('#shPdf', d).onclick = () => { d.close(); setTimeout(() => window.print(), 300); };
  $('#shHtml', d).onclick = async () => {
    const media = $('#shMedia', d)?.checked;
    if (media && mediaSize > 300 * 1048576 && !confirm(`الملف بيكون كبير (${fmtSize(mediaSize)}) وممكن يثقّل الجوال. تكمل؟`)) return;
    await exportHTML(p, media);
  };
}

const EXPORT_CSS = `body{margin:0;background:#121212;color:#f2f2f2;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;line-height:1.8}
article{max-width:760px;margin:0 auto;padding:24px 18px 60px}h1{font-size:28px;margin:0 0 4px}.meta{color:#9e9e9e;font-size:14px;margin-bottom:18px}
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px;margin-bottom:18px}.gallery img{width:100%;border-radius:12px;display:block}
.rich{font-size:17px}.rich h2{font-size:24px}.rich h3{font-size:20px}.rich p{margin:0 0 .35em}
ul.checklist{list-style:none;padding-inline-start:0}ul.checklist>li{position:relative;padding-inline-start:32px}
ul.checklist>li::before{content:"";position:absolute;inset-inline-start:2px;top:.4em;width:18px;height:18px;border:2px solid #ff6b6b;border-radius:5px}
ul.checklist>li.done{color:#8a8a8a;text-decoration:line-through}ul.checklist>li.done::before{background:#8a8a8a;border-color:#8a8a8a}
font[size="2"]{font-size:14px}font[size="5"]{font-size:23px}font[size="6"]{font-size:29px}
h3.sec{color:#9e9e9e;font-size:16px;margin:26px 0 10px}video{width:100%;border-radius:14px;background:#000;margin-bottom:10px}
a{color:#7aa7ff}.row{display:block;background:#212121;border-radius:12px;padding:10px 14px;margin-bottom:8px;text-decoration:none;color:#f2f2f2}
.row small{display:block;color:#9e9e9e;direction:ltr;text-align:right}.tw{overflow:auto;margin-bottom:14px}
table{border-collapse:collapse;font-size:14px}th{background:#2b2b2b;color:#9e9e9e;font-weight:600;padding:4px 8px;border:1px solid #3a3a3a}
td{border:1px solid #3a3a3a;padding:6px 10px;white-space:nowrap}td.n{direction:ltr;text-align:left}td.b{font-weight:800}
.hdr tbody tr:first-child td{background:#2f3a52;font-weight:800}footer{color:#777;font-size:13px;margin-top:40px;text-align:center}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
async function exportHTML(p, withMedia) {
  busy('جاري تجهيز الملف…');
  try {
    const parts = [`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><style>${EXPORT_CSS}</style></head><body><article>`,
      `<h1>${esc(p.title)}</h1><div class="meta">${fmtDate(p.createdAt)}</div>`];
    const blobOf = async id => (await DB.get('blobs', id))?.blob;
    if (p.images?.length) {
      parts.push('<div class="gallery">');
      for (const im of p.images) { const b = await blobOf(im.id); if (b) parts.push('<img alt="" src="', await toDataURL(b), '">'); }
      parts.push('</div>');
    }
    if (p.html) parts.push(`<div class="rich">${p.html}</div>`);
    if (p.tables?.length) { parts.push('<h3 class="sec">الجداول</h3>'); for (const t of p.tables) parts.push(`<p><b>${esc(t.name)}</b></p><div class="tw">${sheetHTML(t)}</div>`); }
    if (p.videos?.length) {
      parts.push('<h3 class="sec">الفيديوهات</h3>');
      for (const v of p.videos) {
        if (withMedia) { const b = await blobOf(v.id); if (b) { parts.push('<video controls playsinline src="', await toDataURL(b), '"></video>'); continue; } }
        parts.push(`<div class="row">${esc(v.name)} <small>${fmtSize(v.size)} (ما انضاف للملف)</small></div>`);
      }
    }
    if (p.links?.length) { parts.push('<h3 class="sec">الروابط</h3>'); for (const l of p.links) parts.push(`<a class="row" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || hostOf(l.url))}<small>${esc(l.url)}</small></a>`); }
    if (p.files?.length) {
      parts.push('<h3 class="sec">الملفات</h3>');
      for (const f of p.files) {
        const label = esc(joinPath(f.path, f.name));
        if (withMedia) { const b = await blobOf(f.id); if (b) { parts.push(`<a class="row" download="${esc(f.name)}" href="`, await toDataURL(b), `">${label}<small>${fmtSize(f.size)}</small></a>`); continue; } }
        parts.push(`<div class="row">${label} <small>${fmtSize(f.size)} (ما انضاف للملف)</small></div>`);
      }
    }
    parts.push(`<footer>صُدّر من خزنتي · ${fmtDate(Date.now())}</footer></article></body></html>`);
    const out = new Blob(parts, { type: 'text/html' });
    download(out, (p.title || 'منشور').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 80) + '.html');
    toast(`الملف جاهز (${fmtSize(out.size)})`);
  } catch (e) { toast('فشل التصدير: ' + e.message); }
  finally { busy(false); }
}

Object.assign(ACT, {
  share: async a => shareDialog(await DB.get('posts', a.dataset.id)),
  leaveShare: () => { if (S.unlocked) go('#/'); else { history.replaceState(null, '', location.pathname); app.innerHTML = ''; showLock(); } },
});
