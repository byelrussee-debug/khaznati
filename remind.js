'use strict';
/* المنبه: تنبيه لكل منشور + إشعارات */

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

/* ---- الإشعارات ---- */
function notifState() {
  if (!('Notification' in window)) return `<p class="muted">المتصفح هذا ما يدعم الإشعارات.</p>`;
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
  const d = document.createElement('dialog'); d.className = 'dlg';
  d.innerHTML = `<form><h2>${ic('bell')} تنبيه للمنشور</h2>
    <label>الوقت<input type="datetime-local" id="rAt" required value="${toLocalInput(r.at)}"></label>
    <label>التكرار<select id="rRep">${Object.entries(REPEATS).map(([k, v]) => `<option value="${k}" ${k === r.repeat ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="note-box"><div id="nState">${notifState()}</div>
      <p class="muted small">الإشعار يوصلك إذا كان التطبيق مفتوح أو شغّال بالخلفية، والتنبيهات الفايتة تطلع لك أول ما تفتحه.</p></div>
    <div class="dlg-actions">${had ? `<button type="button" class="btn danger ghost" id="rDel">${ic('trash')} حذف</button>` : ''}
      <span class="grow"></span><button type="button" class="btn ghost" id="rCancel">إلغاء</button><button class="btn primary">حفظ</button></div></form>`;
  document.body.append(d); d.showModal();
  d.onclose = () => d.remove();
  $('#rCancel', d).onclick = () => d.close();
  d.addEventListener('click', async e => {
    if (e.target.closest('#askNotif')) { await Notification.requestPermission(); $('#nState', d).innerHTML = notifState(); }
  });
  $('#rDel', d)?.addEventListener('click', async () => {
    const rec = await Store.post(p.id); delete rec.reminder; await Store.putPost(rec); d.close(); toast('انحذف التنبيه'); route();
  });
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const at = new Date($('#rAt', d).value).getTime(), repeat = $('#rRep', d).value; if (isNaN(at)) return;
    const rec = await Store.post(p.id);
    rec.reminder = { at, repeat, done: false };
    await Store.putPost(rec); d.close();
    await route();
    toast(at <= Date.now() ? 'الوقت هذا فات، بيطلع التنبيه الحين' : 'انحفظ التنبيه ✓ ' + fmtWhen(at));
    setTimeout(checkReminders, 800);
  };
}

Object.assign(ACT, {
  remind: async a => reminderDialog(await Store.post(a.dataset.id)),
  remDone: async a => {
    const p = await Store.post(a.dataset.id), r = p.reminder;
    if (r.repeat === 'none') r.done = true; else r.at = nextAt(r.at, r.repeat);
    await Store.putPost(p); toast(r.done ? 'تم ✓' : 'التنبيه الجاي: ' + fmtWhen(r.at)); route();
  },
});
