'use strict';
/* المنبه: تنبيه لكل منشور + إشعارات + إضافة للتقويم */

const REPEATS = { none: 'مرة وحدة', daily: 'كل يوم', weekly: 'كل أسبوع', monthly: 'كل شهر', yearly: 'كل سنة' };
const RRULE = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' };
const fmtWhen = t => new Date(t).toLocaleString('ar', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn', calendar: 'gregory' });
const toLocalInput = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const isDue = r => r && !r.done && r.at <= Date.now();

function nextAt(at, repeat) {
  if (repeat === 'none') return at;
  const d = new Date(at), now = Date.now();
  while (d.getTime() <= now) {
    if (repeat === 'daily') d.setDate(d.getDate() + 1);
    else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
    else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
    else d.setFullYear(d.getFullYear() + 1);
  }
  return d.getTime();
}
function remChip(r) {
  if (!r || r.done) return '';
  return `<span class="chip2 rem${isDue(r) ? ' due' : ''}">${ic(r.cal ? 'calendar' : 'bell')}${fmtWhen(r.at)}${r.repeat !== 'none' ? ' · ' + REPEATS[r.repeat] : ''}</span>`;
}
function remBox(posts) {
  const now = Date.now(), act = posts.filter(p => p.reminder && !p.reminder.done);
  const due = act.filter(p => p.reminder.at <= now).sort((a, b) => a.reminder.at - b.reminder.at);
  const soon = act.filter(p => p.reminder.at > now && p.reminder.at < now + 7 * 864e5).sort((a, b) => a.reminder.at - b.reminder.at);
  if (!due.length && !soon.length) return '';
  const row = (p, d) => `<div class="rem-row${d ? ' due' : ''}"><a href="#/p/${p.id}"><div class="lt">${esc(p.title)}</div>${remChip(p.reminder)}</a>
    ${d ? `<button class="btn sm" data-act="remDone" data-id="${p.id}">${p.reminder.repeat === 'none' ? 'تم' : 'تم، للمرة الجاية'}</button>` : ''}</div>`;
  return `<section class="rem-box"><div class="rem-h">${ic('bell')} ${due.length ? `عندك ${due.length} تنبيه الحين` : 'تنبيهات هالأسبوع'}</div>
    ${due.map(p => row(p, true)).join('')}${soon.map(p => row(p, false)).join('')}</section>`;
}

/* ---- التقويم ---- */
const icsDate = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function gcalUrl(title, at, repeat) {
  const u = new URL('https://calendar.google.com/calendar/render');
  u.searchParams.set('action', 'TEMPLATE');
  u.searchParams.set('text', title);
  u.searchParams.set('dates', `${icsDate(at)}/${icsDate(at + 30 * 60000)}`);
  u.searchParams.set('details', 'تنبيه من خزنتي');
  if (repeat !== 'none') u.searchParams.set('recur', 'RRULE:FREQ=' + RRULE[repeat]);
  return u.href;
}
const BEFORE = { 0: 'بس وقت الموعد', 10: 'وقبله بـ 10 دقائق', 60: 'وقبله بساعة', 1440: 'وقبله بيوم' };
// موعد مهم في التقويم: العنوان نفسه اللي كتبته، أولوية عالية، ومنبه وقت الموعد (+ منبه قبله لو تبي).
// ملاحظة: تطبيقات التقويم في أندرويد ما تحدّث موعد موجود من ملف، عشان كذا التحديث التلقائي يكون عبر تقويم Google.
function icsBlob(title, at, repeat, id = uid(), before = 0) {
  const e = s => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
  const fold = l => { const out = []; let cur = ''; for (const ch of l) { if (TE_ICS.encode(cur + ch).length > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch; } out.push(cur); return out.join('\r\n'); };
  const alarm = mins => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e(title)}`, `TRIGGER:${mins ? `-PT${mins}M` : 'PT0M'}`, 'END:VALARM'];
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//khaznati//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${id}@khaznati`, `SEQUENCE:${Math.floor(Date.now() / 1000)}`, `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(at)}`, `DTEND:${icsDate(at + 30 * 60000)}`, `SUMMARY:${e(title)}`, 'DESCRIPTION:موعد مهم من خزنتي',
    'PRIORITY:1', 'X-MICROSOFT-CDO-IMPORTANCE:2', 'CATEGORIES:مهم', 'STATUS:CONFIRMED', 'TRANSP:OPAQUE'];
  if (repeat !== 'none') L.push('RRULE:FREQ=' + RRULE[repeat]);
  L.push(...alarm(0), 'BEGIN:VALARM', 'ACTION:AUDIO', 'TRIGGER:PT0M', 'END:VALARM');
  if (+before) L.push(...alarm(+before));
  L.push('END:VEVENT', 'END:VCALENDAR');
  return new Blob([L.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
}
const TE_ICS = new TextEncoder();
// اسم الملف إنجليزي عشان يشتغل على كل الأجهزة. العنوان اللي يطلع في التقويم من داخل الملف.
const icsName = () => `khaznati-${new Date().toISOString().slice(0, 10)}.ics`;

/* ---- الإشعارات ---- */
function notifState() {
  if (!('Notification' in window)) return `<p class="muted">المتصفح هذا ما يدعم الإشعارات. استخدم التقويم تحت.</p>`;
  if (Notification.permission === 'granted') return `<p class="ok">✅ الإشعارات مفعّلة</p>`;
  if (Notification.permission === 'denied') return `<p class="muted">الإشعارات مرفوضة. فعّلها من إعدادات الموقع في Chrome.</p>`;
  return `<button type="button" class="btn" id="askNotif">${ic('bell')} فعّل الإشعارات</button>`;
}
async function notify(id, title) {
  toast('🔔 ' + title);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body: 'تنبيه من خزنتي', tag: id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: location.pathname + '#/p/' + id } };
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await reg.showNotification(title, opts); else new Notification(title, opts); } catch { /* ignore */ }
}
// يشتغل حتى والخزنة مقفلة: يستخدم فهرس الأوقات، والعنوان ما يطلع إلا لو الخزنة مفتوحة
async function checkReminders() {
  if (!DB.db) return;
  const idx = (await getMeta('rem')) || {}, now = Date.now(); let changed = false;
  for (const [id, r] of Object.entries(idx)) {
    if (r.at <= now && (r.notified || 0) < r.at) {
      r.notified = now; changed = true;
      const p = S.unlocked && Vault.key ? await Store.post(id).catch(() => null) : null;
      notify(id, p ? p.title : 'عندك تنبيه في خزنتي');
    }
  }
  if (changed) await setMeta('rem', idx);
}
setInterval(checkReminders, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkReminders, 500); });

function reminderDialog(p) {
  const had = p.reminder && !p.reminder.done, r = had ? p.reminder : { at: (() => { const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0); return d.getTime(); })(), repeat: 'none' };
  const gOn = G.ready(), inG = had && r.gcal;
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = `<form><h2>${ic('bell')} تنبيه للمنشور</h2>
    <label>الوقت<input type="datetime-local" id="rAt" required value="${toLocalInput(r.at)}"></label>
    <label>التكرار<select id="rRep">${Object.entries(REPEATS).map(([k, v]) => `<option value="${k}" ${k === r.repeat ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>يرن<select id="rBefore">${Object.entries(BEFORE).map(([k, v]) => `<option value="${k}" ${+k === (r.before ?? 10) ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="cal-box">
      <div class="cal-title">${ic('calendar')} موعد مهم في التقويم</div>
      <p class="small">التقويم يرن عليك وقت الموعد حتى لو التطبيق مسكّر، ويكتب العنوان: <b>«${esc(p.title)}»</b></p>
      ${gOn ? `
        ${inG ? `<p class="small ok">${ic('check', 'sm')} هذا الموعد في تقويم Google. أي تعديل هنا (الوقت أو العنوان) يتحدّث هناك لحاله.</p>` : ''}
        <button class="btn primary wide" data-mode="gcal">${ic('calendar')} ${inG ? 'حفظ وتحديث التقويم' : 'حفظ في تقويم Google'}</button>
        ${inG ? `<button type="button" class="btn ghost sm" id="gOff">شيله من التقويم بس</button>` : ''}`
      : `
        ${r.cal ? `<p class="small warn">⚠️ أضفته للتقويم بملف قبل. الملف <b>ما يقدر يعدّل أو يحذف</b> موعد موجود: لو غيّرت الوقت احذف الموعد القديم من التقويم بيدك ثم أضفه من جديد.</p>` : ''}
        <button class="btn primary wide" data-mode="cal">${ic('calendar')} حفظ وإضافة للتقويم (ملف)</button>
        <p class="small">تبي الموعد <b>يتحدّث وينحذف لحاله</b>؟ اربط تقويم Google من <a href="#/s">الإعدادات</a>.</p>`}
      <button type="button" class="btn ghost sm" id="noSound">🔇 ما يطلع صوت؟</button>
      <p class="muted small">عنوان المنشور ووقته بس يروحون للتقويم، بدون المحتوى.</p></div>
    <div class="note-box"><div id="nState">${notifState()}</div>
      <p class="muted small">إشعار التطبيق نفسه يوصلك بس إذا كان التطبيق مفتوح أو شغّال بالخلفية.</p></div>
    <div class="dlg-actions">${had ? `<button type="button" class="btn danger ghost" id="rDel">${ic('trash')} حذف</button>` : ''}
      <span class="grow"></span><button type="button" class="btn ghost" id="rCancel">إلغاء</button>${inG ? '' : `<button class="btn" data-mode="save">حفظ بس</button>`}</div></form>`;
  document.body.append(d); d.showModal();
  const vals = () => ({ at: new Date($('#rAt', d).value).getTime(), repeat: $('#rRep', d).value, before: +$('#rBefore', d).value });
  d.onclose = () => d.remove();
  $('#rCancel', d).onclick = () => d.close();
  $('#noSound', d).onclick = () => soundHelp();
  d.addEventListener('click', async e => {
    if (e.target.closest('#askNotif')) { await Notification.requestPermission(); $('#nState', d).innerHTML = notifState(); }
  });
  // يشيل الموعد من تقويم Google (التصريح من الضغطة نفسها)
  const calRemove = async (msg) => {
    const tp = G.linked() ? G.token().catch(() => null) : null;
    await GCal.forget(p.id);
    if (tp && await tp) { try { await GCal.flush(); toast(msg + ' ومن التقويم ✓'); return; } catch (x) { console.warn(x); } }
    syncBadge(true); toast(msg + '. بينحذف من التقويم أول ما تزامن');
  };
  $('#rDel', d)?.addEventListener('click', async () => {
    const wasG = r.gcal, rec = await Store.post(p.id); delete rec.reminder; await Store.putPost(rec); d.close();
    if (wasG) await calRemove('انحذف التنبيه');
    else toast(r.cal ? 'انحذف التنبيه. الموعد اللي انضاف بملف احذفه من التقويم بيدك' : 'انحذف التنبيه');
    route();
  });
  $('#gOff', d)?.addEventListener('click', async () => {
    const rec = await Store.post(p.id); rec.reminder.gcal = false; delete rec.reminder.gsig; await Store.putPost(rec); d.close();
    await calRemove('انشال'); route();
  });
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const v = vals(); if (isNaN(v.at)) return;
    const mode = inG ? 'gcal' : e.submitter?.dataset.mode || 'save';
    // قبل أي انتظار: المتصفح يسمح بالتنزيل/نافذة Google بس من الضغطة نفسها
    if (mode === 'cal') download(icsBlob(p.title, v.at, v.repeat, p.id, v.before), icsName(p.title));
    const tp = mode === 'gcal' ? G.token().then(() => true, x => { toast(x.message); return false; }) : null;
    const rec = await Store.post(p.id);
    const same = r.at === v.at && r.repeat === v.repeat;
    rec.reminder = { at: v.at, repeat: v.repeat, before: v.before, done: false,
      cal: mode === 'cal' || (!!r.cal && same), gcal: mode === 'gcal', gsig: mode === 'gcal' ? r.gsig : undefined };
    await Store._put('posts', rec); await syncRem(rec.id, rec.reminder); d.close();
    await route();
    if (mode === 'gcal') {
      if (await tp) {
        try { await GCal.put(rec); rec.reminder.gsig = GCal.sig(rec); await Store._put('posts', rec); syncBadge(false); toast(`${inG ? 'تحدّث' : 'انضاف'} في تقويم Google ✓ ${fmtWhen(v.at)}`); }
        catch (x) { console.warn(x); syncBadge(true); toast(x.message === 'AUTH' ? 'انتهت جلسة Google، اضغط مزامنة' : 'انحفظ التنبيه، بس التقويم ما تحدّث: ' + x.message); }
      } else { syncBadge(true); toast('انحفظ التنبيه. بينضاف للتقويم أول ما تزامن'); }
    } else if (mode === 'cal') calHelp();
    else toast(v.at <= Date.now() ? 'الوقت هذا فات، بيطلع التنبيه الحين' : 'انحفظ التنبيه ✓ ' + fmtWhen(v.at));
    setTimeout(checkReminders, 800);
  };
}
function calHelp() {
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = `<form method="dialog"><h2>${ic('calendar')} آخر خطوة</h2>
    <ol class="steps"><li>نزل ملف الموعد. اضغط <b>«فتح»</b> في رسالة التنزيل تحت، أو افتحه من التنزيلات.</li>
    <li>يفتح لك التقويم (Samsung أو Google). اضغط <b>«حفظ»</b>.</li>
    <li>خلاص، التقويم بيرن عليك وقت الموعد ويكتب العنوان.</li></ol>
    <p class="small warn">⚠️ الموعد اللي ينضاف بملف ما يتحدّث لحاله. لو بتغيّر الوقت بعدين، احذفه من التقويم وأضفه من جديد، أو اربط تقويم Google من الإعدادات وخلّه يتحدّث تلقائي.</p>
    <div class="dlg-actions"><button type="button" class="btn ghost" id="chSnd">🔇 ما يطلع صوت؟</button><span class="grow"></span><button class="btn primary">تمام</button></div></form>`;
  document.body.append(d); d.showModal(); d.onclose = () => d.remove();
  $('#chSnd', d).onclick = () => soundHelp();
}
// الصوت يتحكم فيه تطبيق التقويم وإعدادات أندرويد، مو الموعد نفسه
function soundHelp() {
  const d = document.createElement('dialog'); d.className = 'dlg wide';
  d.innerHTML = `<form method="dialog"><h2>🔔 خلّ التقويم يرن بصوت</h2>
    <p class="small">صوت التنبيه يتحكم فيه تطبيق التقويم في جوالك، مو خزنتي. سوّها مرة وحدة وتنطبق على كل المواعيد:</p>
    <h4>تقويم Google</h4>
    <ol class="steps"><li>افتح <b>تقويم Google</b> ← ☰ ← <b>الإعدادات</b> ← <b>عام</b>: فعّل <b>«الإشعارات على هذا الجهاز»</b>.</li>
      <li>في نفس الصفحة اضغط <b>«إشعارات التطبيق»</b> (أو: إعدادات الجوال ← التطبيقات ← التقويم ← الإشعارات).</li>
      <li>افتح فئة <b>«الأحداث / Events»</b>: خلّها <b>«تنبيه» مو «صامت»</b>، واختر <b>نغمة</b>، وفعّل <b>الظهور على الشاشة</b>.</li></ol>
    <h4>تقويم Samsung</h4>
    <ol class="steps"><li>افتح <b>تقويم Samsung</b> ← ☰ ← ⚙️ <b>الإعدادات</b> ← <b>الإشعارات</b>.</li>
      <li>افتح <b>«إشعارات الأحداث»</b>: اختر <b>نغمة</b>، ونوع التنبيه <b>«منبثق / Pop-up»</b>، وفعّل الاهتزاز لو تبي.</li></ol>
    <h4>تأكد بعد من</h4>
    <ul class="small"><li>الجوال مو على <b>صامت/اهتزاز</b>، و<b>عدم الإزعاج</b> مطفي أو التقويم مستثنى منه.</li>
      <li>إعدادات الجوال ← التطبيقات ← التقويم ← البطارية: <b>«غير مقيّد»</b>، عشان ما يتأخر التنبيه.</li>
      <li>لو عندك تقويمين، الموعد يرن من التطبيق اللي الحساب مربوط فيه. اختبر بموعد بعد دقيقتين.</li></ul>
    <div class="dlg-actions"><span class="grow"></span><button class="btn primary">تمام</button></div></form>`;
  document.body.append(d); d.showModal(); d.onclose = () => d.remove();
}

Object.assign(ACT, {
  remind: async a => reminderDialog(await Store.post(a.dataset.id)),
  remDone: async a => {
    const p = await Store.post(a.dataset.id), r = p.reminder;
    if (r.repeat === 'none') r.done = true; else r.at = nextAt(r.at, r.repeat);
    await Store.putPost(p); toast(r.done ? 'تم ✓' : 'التنبيه الجاي: ' + fmtWhen(r.at)); route();
  },
});
