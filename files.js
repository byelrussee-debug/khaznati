'use strict';
/* مستعرض الملفات والمجلدات + معاينة الملفات داخل التطبيق */

const EXT_COLORS = {
  pdf: '#e5484d', doc: '#3e7bfa', docx: '#3e7bfa', xls: '#2f9e44', xlsx: '#2f9e44', csv: '#2f9e44', ods: '#2f9e44',
  ppt: '#e8590c', pptx: '#e8590c', zip: '#868e96', rar: '#868e96', '7z': '#868e96', txt: '#8d99a6', md: '#8d99a6',
  mp3: '#be4bdb', m4a: '#be4bdb', wav: '#be4bdb', ogg: '#be4bdb', mp4: '#7048e8', mov: '#7048e8', mkv: '#7048e8', webm: '#7048e8',
  jpg: '#1098ad', jpeg: '#1098ad', png: '#1098ad', gif: '#1098ad', webp: '#1098ad', heic: '#1098ad', apk: '#37b24d',
};
const TEXT_EXT = ['txt', 'md', 'json', 'js', 'ts', 'css', 'html', 'htm', 'xml', 'log', 'py', 'java', 'c', 'cpp', 'h', 'cs', 'php', 'rb', 'go', 'rs', 'sh', 'yml', 'yaml', 'ini', 'sql', 'srt', 'vtt', 'kt', 'swift'];
const extOf = n => (n.includes('.') ? n.split('.').pop().toLowerCase() : '');
const extBadge = n => { const e = extOf(n); return `<span class="ext" style="--e:${EXT_COLORS[e] || '#5c6670'}">${esc((e || '?').slice(0, 4).toUpperCase())}</span>`; };
const joinPath = (...a) => a.filter(Boolean).join('/');
const parentOf = p => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = p => p.split('/').pop();

function mountFB(el, post, editable) {
  post.files = post.files || []; post.folders = post.folders || [];
  S.fb = { post, cwd: '', editable, el };
  renderFB();
}
function renderFB() {
  const st = S.fb; if (!st || !st.el.isConnected) return;
  const { post, cwd } = st, pre = cwd ? cwd + '/' : '';
  const subs = new Map();
  const addSub = full => { const sp = pre + full.slice(pre.length).split('/')[0]; if (!subs.has(sp)) subs.set(sp, 0); return sp; };
  for (const d of post.folders) if (d.startsWith(pre) && d.length > pre.length && d !== cwd) addSub(d);
  for (const f of post.files) {
    const p = f.path || '';
    if (p !== cwd && p !== '' && p.startsWith(pre)) { const sp = addSub(p); subs.set(sp, subs.get(sp) + 1); }
  }
  const here = post.files.map((f, i) => ({ f, i })).filter(x => (x.f.path || '') === cwd).sort((a, b) => a.f.name.localeCompare(b.f.name, 'ar'));
  const parts = cwd ? cwd.split('/') : [];
  const crumbs = [`<button class="crumb" data-act="fbCd" data-path="">${ic('folder', 'sm')} الكل</button>`,
    ...parts.map((c, i) => `<button class="crumb" data-act="fbCd" data-path="${esc(parts.slice(0, i + 1).join('/'))}">${esc(c)}</button>`)].join('<span class="crumb-sep">‹</span>');
  const folderRows = [...subs].sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([p, n]) => `<div class="fbrow" data-act="fbCd" data-path="${esc(p)}">
      <span class="fold">${ic('folder')}</span><div class="fmeta"><div class="lt">${esc(baseOf(p))}</div><div class="lu">${n} ملف</div></div>
      ${st.editable ? `<button class="icon sm" data-act="fbRmDir" data-path="${esc(p)}" aria-label="حذف المجلد">${ic('x')}</button>` : ic('fwd', 'sm')}</div>`).join('');
  const fileRows = here.map(({ f, i }) => `<div class="fbrow" data-act="fbOpen" data-i="${i}">${extBadge(f.name)}
      <div class="fmeta"><div class="lt">${esc(f.name)}</div><div class="lu">${fmtSize(f.size)}${f.file ? ' · جديد' : ''}</div></div>
      ${st.editable ? `<button class="icon sm" data-act="rmAtt" data-kind="files" data-i="${i}" aria-label="حذف">${ic('x')}</button>`
        : `<button class="icon sm" data-act="dlBlob" data-id="${f.id}" data-name="${esc(f.name)}" aria-label="تحميل">${ic('download')}</button>`}</div>`).join('');
  st.el.innerHTML = `${cwd || subs.size ? `<div class="crumbs">${crumbs}</div>` : ''}
    <div class="fblist">${folderRows}${fileRows}${!folderRows && !fileRows ? `<div class="fb-empty">${st.editable ? 'ما فيه ملفات هنا. أضف ملفات أو مجلد.' : 'المجلد فاضي'}</div>` : ''}</div>`;
}

async function openPreview(it) {
  const blob = it.file || await withProgress('جاري فك التشفير', g => Store.getBlob(it.id, g));
  if (!blob) return toast('الملف مو موجود');
  const url = URL.createObjectURL(blob), e = extOf(it.name), type = it.type || blob.type || '';
  const ov = document.createElement('div'); ov.className = 'preview';
  ov.innerHTML = `<header class="bar"><button class="icon" data-pv="x" aria-label="إغلاق">${ic('x')}</button>
      <div class="pv-title"><div class="lt">${esc(it.name)}</div><div class="lu">${fmtSize(blob.size)}</div></div>
      <div class="bar-actions"><button class="icon" data-pv="open" aria-label="فتح">${ic('external')}</button>
      <button class="icon" data-pv="dl" aria-label="تحميل">${ic('download')}</button></div></header>
    <div class="pv-body"><div class="spin"></div></div>`;
  document.body.append(ov);
  const body = $('.pv-body', ov);
  let showSheet = () => {};
  ov.onclick = ev => {
    const k = ev.target.closest('[data-pv]')?.dataset.pv;
    if (k === 'x') { URL.revokeObjectURL(url); ov.remove(); }
    else if (k === 'open') window.open(url, '_blank');
    else if (k === 'dl') download(blob, it.name);
    const tab = ev.target.closest('[data-sheet]'); if (tab) showSheet(+tab.dataset.sheet);
  };
  try {
    if (type.startsWith('image/')) body.innerHTML = `<img src="${url}" alt="">`;
    else if (type.startsWith('video/')) body.innerHTML = `<video src="${url}" controls autoplay playsinline></video>`;
    else if (type.startsWith('audio/')) body.innerHTML = `<div class="pv-audio">${extBadge(it.name)}<audio src="${url}" controls autoplay></audio></div>`;
    else if (type === 'application/pdf' || e === 'pdf') body.innerHTML = `<iframe src="${url}" title="PDF"></iframe><div class="pv-note">لو ما ظهر الملف، اضغط زر الفتح ${ic('external', 'sm')} فوق</div>`;
    else if (e === 'csv' || e === 'tsv') body.innerHTML = `<div class="pv-table">${aoaHTML(parseCSV((await blob.text()).replace(/^\ufeff/, '')))}</div>`;
    else if (['xlsx', 'xls', 'ods', 'xlsm'].includes(e)) {
      const X = await loadXLSX(), wb = X.read(await blob.arrayBuffer());
      showSheet = i => {
        const ws = wb.Sheets[wb.SheetNames[i]];
        body.innerHTML = `${wb.SheetNames.length > 1 ? `<div class="pv-tabs">${wb.SheetNames.map((n, j) => `<button class="${j === i ? 'on' : ''}" data-sheet="${j}">${esc(n)}</button>`).join('')}</div>` : ''}
          <div class="pv-table">${aoaHTML(X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false }))}</div>`;
      };
      showSheet(0);
    } else if (type.startsWith('text/') || type.includes('json') || TEXT_EXT.includes(e)) {
      if (blob.size > 5e6) throw new Error('big');
      body.innerHTML = '<pre dir="auto"></pre>'; $('pre', body).textContent = await blob.text();
    } else throw new Error('unsupported');
  } catch {
    body.innerHTML = `<div class="pv-none">${extBadge(it.name)}<p>ما أقدر أعرض هذا النوع داخل التطبيق.<br>افتحه بتطبيق ثاني أو حمّله.</p>
      <div class="row"><button class="btn" data-pv="open">${ic('external')} فتح</button><button class="btn primary" data-pv="dl">${ic('download')} تحميل</button></div></div>`;
  }
}

Object.assign(ACT, {
  fbCd: a => { S.fb.cwd = a.dataset.path; renderFB(); },
  fbOpen: a => openPreview(S.fb.post.files[+a.dataset.i]),
  fbNewDir: () => {
    const n = prompt('اسم المجلد الجديد'); if (!n || !n.trim()) return;
    const p = joinPath(S.fb.cwd, n.trim().replace(/[/\\]/g, '-'));
    if (!S.fb.post.folders.includes(p)) S.fb.post.folders.push(p);
    S.fb.cwd = p; S.dirty = true; renderFB();
  },
  fbRmDir: a => {
    const p = a.dataset.path, pre = p + '/', post = S.fb.post;
    const inside = post.files.filter(f => (f.path || '') === p || (f.path || '').startsWith(pre));
    if (inside.length && !confirm(`تحذف المجلد و${inside.length} ملف داخله؟`)) return;
    for (const f of inside) if (!f.file) S.ed.removed.push(f.id);
    post.files = post.files.filter(f => !inside.includes(f));
    post.folders = post.folders.filter(d => d !== p && !d.startsWith(pre));
    S.dirty = true; renderFB();
  },
  fbAddDir: () => { const pk = $('#dirPicker'); pk.value = ''; pk.click(); },
});
