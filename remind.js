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
  return `<span class="chip2 rem${isDue(r) ? ' due' : ''}">${ic('bell')}${fmtWhen(r.at)}${r.repeat !== 'none' ? ' · ' + REPEATS[r.repeat] : ''}</span>`;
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
function icsBlob(title, at, repeat) {
  const e = s => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//khaznati//AR', 'BEGIN:VEVENT', `UID:${uid()}@khaznati`, `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(at)}`, `DTEND:${icsDate(at + 30 * 60000)}`, `SUMMARY:${e(title)}`, 'DESCRIPTION:تنبيه من خزنتي'];
  if (repeat !== 'none') L.push('RRULE:FREQ=' + RRULE[repeat]);
  L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR');
  return new Blob([L.join('\r\n')], { type: 'text/calendar' });
}

/* ---- الإشعارات ---- */
function notifState() {
  if (!('Notification' in window)) return `<p class="muted">المتصفح هذا ما يدعم الإشعارات. استخدم التقويم تحت.</p>`;
  if (Notification.permission === 'granted') return `<p class="ok">✅ الإشعارات مفعّلة</p>`;
  if (Notification.permission === 'denied') return `<p class="muted">الإشعارات مرفوضة. فعّلها من إعدادات الموقع في Chrome.</p>`;
  return `<button type="button" class="btn" id="askNotif">${ic('bell')} فعّل الإشعارات</button>`;
}
async function notify(p) {
  toast('🔔 ' + p.title);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body: 'تنبيه من خزنتي', tag: p.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: location.pathname + '#/p/' + p.id } };
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await reg.showNotification(p.title, opts); else new Notification(p.title, opts); } catch { /* ignore */ }
}
async function checkReminders() {
  if (!S.unlocked) return;
  const now = Date.now();
  for (const p of await DB.all('posts')) {
    const r = p.reminder;
    if (r && !r.done && r.at <= now && (r.notified || 0) < r.at) { r.notified = now; await DB.put('posts', p); notify(p); }
  }
}
setInterval(checkReminders, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkReminders, 500); });

function reminderDialog(p) {
  const r = p.reminder && !p.reminder.done ? p.reminder : { at: (() => { const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0); return d.getTime(); })(), repeat: 'none' };
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = `<form><h2>${ic('bell')} تنبيه للمنشور</h2>
    <label>الوقت<input type="datetime-local" id="rAt" required value="${toLocalInput(r.at)}"></label>
    <label>التكرار<select id="rRep">${Object.entries(REPEATS).map(([k, v]) => `<option value="${k}" ${k === r.repeat ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="note-box"><div id="nState">${notifState()}</div>
      <p class="muted">إشعار التطبيق يوصلك إذا كان التطبيق مفتوح أو شغّال بالخلفية. عشان يرن أكيد حتى لو سكّرت التطبيق، أضفه لتقويم جوالك:</p>
      <div class="row"><button type="button" class="btn sm" id="gcal">${ic('calendar')} تقويم Google</button>
      <button type="button" class="btn sm" id="ics">${ic('download')} ملف تقويم</button></div>
      <p class="muted small">عنوان المنشور بس يروح للتقويم، بدون المحتوى.</p></div>
    <div class="dlg-actions">${p.reminder && !p.reminder.done ? `<button type="button" class="btn danger ghost" id="rDel">${ic('trash')} حذف</button>` : ''}
      <span class="grow"></span><button type="button" class="btn ghost" id="rCancel">إلغاء</button><button class="btn primary">حفظ</button></div></form>`;
  document.body.append(d); d.showModal();
  const vals = () => ({ at: new Date($('#rAt', d).value).getTime(), repeat: $('#rRep', d).value });
  d.onclose = () => d.remove();
  $('#rCancel', d).onclick = () => d.close();
  $('#gcal', d).onclick = () => { const v = vals(); if (isNaN(v.at)) return; window.open(gcalUrl(p.title, v.at, v.repeat), '_blank', 'noopener'); };
  $('#ics', d).onclick = () => { const v = vals(); if (isNaN(v.at)) return; download(icsBlob(p.title, v.at, v.repeat), 'تنبيه.ics'); };
  d.addEventListener('click', async e => {
    if (e.target.closest('#askNotif')) { await Notification.requestPermission(); $('#nState', d).innerHTML = notifState(); }
  });
  $('#rDel', d)?.addEventListener('click', async () => { const rec = await DB.get('posts', p.id); delete rec.reminder; await DB.put('posts', rec); d.close(); toast('انحذف التنبيه'); route(); });
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const v = vals(); if (isNaN(v.at)) return;
    const rec = await DB.get('posts', p.id);
    rec.reminder = { at: v.at, repeat: v.repeat, done: false, notified: 0 };
    await DB.put('posts', rec); d.close();
    toast(v.at <= Date.now() ? 'الوقت هذا فات، بيطلع التنبيه الحين' : 'انحفظ التنبيه ✓ ' + fmtWhen(v.at));
    route(); setTimeout(checkReminders, 800);
  };
}

Object.assign(ACT, {
  remind: async a => reminderDialog(await DB.get('posts', a.dataset.id)),
  remDone: async a => {
    const p = await DB.get('posts', a.dataset.id), r = p.reminder;
    if (r.repeat === 'none') r.done = true; else { r.at = nextAt(r.at, r.repeat); r.notified = 0; }
    await DB.put('posts', p); toast(r.done ? 'تم ✓' : 'التنبيه الجاي: ' + fmtWhen(r.at)); route();
  },
});
