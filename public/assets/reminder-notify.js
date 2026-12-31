/* ============================================================================
 * اعلان‌های یادآوری مرورگر کروم (سراسری + اشتراک Web Push)
 * - فقط برای مرورگرهایی که ایمیل مشترک در آن‌ها وارد و ذخیره شده اجرا می‌شود.
 * - کلید عمومی VAPID برای Web Push طراحی‌شده تا در کلاینت قرار بگیرد (کلید خصوصی فقط در سرور).
 * - روی دسکتاپ و اندروید کروم از ServiceWorkerRegistration.showNotification استفاده می‌کند.
 * ============================================================================ */
(() => {
  'use strict';

  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const VAPID_PUBLIC_KEY = 'BO-WXdPIuDZPjboe3mkRciL0_QYQJPyY-ZdAWS9CGKsKhOH6Rvsn0GNqEWYl3tEijIoZSG3XxVEgZR0rf1C7dpU';
  const PUSH_PREF_KEY = 'mahdieh-reminders-push-v1';
  const SAVED_EMAIL_KEY = 'mahdieh-reminders-email-v1';
  const NOTIFIED_LOG_KEY = 'mahdieh-reminders-notified-v1';
  const NOTIFICATION_TITLE = 'یادآوری';

  const scriptSrc = document.currentScript?.src || new URL('assets/reminder-notify.js', location.href).href;
  const appBaseUrl = new URL('../', scriptSrc);
  const swUrl = new URL('sw.js', appBaseUrl).href;
  const swScope = appBaseUrl.pathname;
  const iconUrl = new URL('img/couple.jpg', appBaseUrl).href;
  const remindersPageUrl = new URL('reminders', appBaseUrl).href;

  // ---------- تبدیل دقیق تقویم میلادی <-> جلالی ----------
  const div = (a, b) => Math.trunc(a / b);
  const mod = (a, b) => a - Math.trunc(a / b) * b;

  function jalCal(jy) {
    const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
    const gy = jy + 621;
    let leapJ = -14;
    let jp = breaks[0];
    let jump = 0;
    for (let i = 1; i < breaks.length; i++) {
      const jm = breaks[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }
    let n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
    const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    let leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { leap, gy, march };
  }
  function g2d(gy, gm, gd) {
    let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
      + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
    return d;
  }
  function d2g(jdn) {
    let j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = div(mod(j, 1461), 4) * 5 + 308;
    const gd = div(mod(i, 153), 5) + 1;
    const gm = mod(div(i, 153), 12) + 1;
    const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return { gy, gm, gd };
  }
  function j2d(jy, jm, jd) {
    const r = jalCal(jy);
    return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  }
  function d2j(jdn) {
    const gy = d2g(jdn).gy;
    let jy = gy - 621;
    const r = jalCal(jy);
    const jdn1f = g2d(gy, 3, r.march);
    let k = jdn - jdn1f;
    let jm, jd;
    if (k >= 0) {
      if (k <= 185) { jm = 1 + div(k, 31); jd = mod(k, 31) + 1; return { jy, jm, jd }; }
      k -= 186;
    } else {
      jy -= 1;
      k += 179;
      if (r.leap === 1) k += 1;
    }
    jm = 7 + div(k, 30);
    jd = mod(k, 30) + 1;
    return { jy, jm, jd };
  }
  function jalaliMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return jalCal(jy).leap === 0 ? 30 : 29;
  }

  const faDigits = v => String(v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const pad2 = n => String(n).padStart(2, '0');
  const faDate = (y, m, d) => `${faDigits(y)}/${faDigits(pad2(m))}/${faDigits(pad2(d))}`;
  const isMonthiversary = ev => ev.type === 'monthly' && /ماه‌?\s*گرد/.test(ev.title || '');
  const isBackupEvent = ev => ev.type === 'monthly' && (ev.title || '').includes('پشتیبان');

  function getTehranToday() {
    const iso = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
    const [gy, gm, gd] = iso.split('-').map(Number);
    const jdn = g2d(gy, gm, gd);
    return { iso, gy, gm, gd, jdn, j: d2j(jdn) };
  }

  function formatTodayMessage(ev, todayJ) {
    if (ev.type === 'monthly') {
      const effectiveDay = Math.min(ev.persian_day, jalaliMonthLength(todayJ.jy, todayJ.jm));
      if (todayJ.jd !== effectiveDay) return null;
      const startY = ev.start_year ?? todayJ.jy;
      const startM = ev.start_month ?? todayJ.jm;
      const months = (todayJ.jy - startY) * 12 + (todayJ.jm - startM);
      if (isBackupEvent(ev)) {
        return months >= 0 ? 'وقت پشتیبان‌گیری ماهانه از داده‌های سایت رسیده.' : null;
      }
      if (isMonthiversary(ev)) {
        if (months < 1) return null;
        return `امروز ماهگردتونه! ${faDigits(months)} ماه از ${faDate(startY, startM, ev.persian_day)} گذشته.`;
      }
      return months >= 0 ? `امروز روز «${ev.title}» است.` : null;
    }
    if (ev.interval_days && ev.interval_days > 0 && ev.start_year && ev.persian_month) {
      const anchorDay = Math.min(ev.persian_day, jalaliMonthLength(ev.start_year, ev.persian_month));
      const diff = j2d(todayJ.jy, todayJ.jm, todayJ.jd) - j2d(ev.start_year, ev.persian_month, anchorDay);
      if (diff < 0 || diff % ev.interval_days !== 0) return null;
      return `امروز روز «${ev.title}» است.`;
    }
    if (ev.persian_month !== todayJ.jm || ev.persian_day !== todayJ.jd) return null;
    if (!ev.is_recurring && ev.start_year && ev.start_year !== todayJ.jy) return null;
    if (ev.type === 'anniversary') {
      const startY = ev.start_year ?? 1405;
      const years = todayJ.jy - startY;
      if (ev.start_year && years < 1) return null;
      const yearWord = years === 1 ? 'یه سال' : `${faDigits(years)} سال`;
      return `امروز سالگردتونه! ${yearWord} از ${faDate(startY, ev.persian_month, ev.persian_day)} گذشت.`;
    }
    if (ev.type === 'birthday') {
      const who = (ev.title || '').replace(/^تولد\s+/, '').trim() || ev.title;
      const age = ev.birth_year ? todayJ.jy - ev.birth_year : null;
      return age && age > 0
        ? `امروز تولد ${who} است! تولد ${faDigits(age)} سالگی مبارک!`
        : `امروز تولد ${who} است! تولدش مبارک!`;
    }
    return `امروز روز «${ev.title}» است.`;
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const output = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) output[i] = rawData.charCodeAt(i);
    return output;
  }

  function arrayBufferToB64u(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  const readPref = () => {
    try { return localStorage.getItem(PUSH_PREF_KEY) === 'on'; } catch { return false; }
  };
  const writePref = on => {
    try { localStorage.setItem(PUSH_PREF_KEY, on ? 'on' : 'off'); } catch {}
  };
  const getSavedEmail = () => {
    try { return localStorage.getItem(SAVED_EMAIL_KEY) || ''; } catch { return ''; }
  };
  const setSavedEmail = email => {
    try {
      if (email) localStorage.setItem(SAVED_EMAIL_KEY, email);
      else localStorage.removeItem(SAVED_EMAIL_KEY);
    } catch {}
  };
  const clearSavedState = () => {
    writePref(false);
    setSavedEmail('');
    try { localStorage.removeItem(NOTIFIED_LOG_KEY); } catch {}
  };

  const isNotificationSupported = () => typeof Notification !== 'undefined';
  const isPushSupported = () =>
    isNotificationSupported() && 'serviceWorker' in navigator && 'PushManager' in window;

  let swPromise = null;
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    if (!swPromise) {
      swPromise = navigator.serviceWorker
        .register(swUrl, { scope: swScope })
        .then(reg => navigator.serviceWorker.ready.then(() => reg).catch(() => reg))
        .catch(() => null);
    }
    return swPromise;
  }

  async function getExistingSubscription() {
    if (!isPushSupported()) return null;
    try {
      const reg = await registerServiceWorker();
      if (!reg || !reg.pushManager) return null;
      return await reg.pushManager.getSubscription();
    } catch {
      return null;
    }
  }

  async function saveSubscriptionToSupabase(client, userId, sub) {
    if (!client || !userId || !sub) return false;
    const p256dhBuf = sub.getKey('p256dh');
    const authBuf = sub.getKey('auth');
    if (!p256dhBuf || !authBuf) return false;
    const payload = {
      workspace_id: WORKSPACE_ID,
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh: arrayBufferToB64u(p256dhBuf),
      auth: arrayBufferToB64u(authBuf),
      user_agent: (navigator.userAgent || '').slice(0, 300),
      updated_at: new Date().toISOString()
    };
    const { error } = await client
      .from('push_subscriptions')
      .upsert(payload, { onConflict: 'endpoint' });
    return !error;
  }

  async function subscribeAndSave(client, session) {
    if (!client || !session?.user?.id) return { ok: false, reason: 'auth_required' };
    if (!isNotificationSupported()) return { ok: false, reason: 'unsupported' };

    let perm = Notification.permission;
    if (perm !== 'granted') {
      perm = await Notification.requestPermission();
    }
    if (perm !== 'granted') {
      writePref(false);
      return { ok: false, reason: 'denied' };
    }

    writePref(true);
    setSavedEmail(session.user.email || '');

    if (!isPushSupported()) {
      return { ok: true, mode: 'in_page_only', endpoint: null };
    }

    try {
      const reg = await registerServiceWorker();
      if (!reg || !reg.pushManager) return { ok: true, mode: 'in_page_only', endpoint: null };
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      const saved = await saveSubscriptionToSupabase(client, session.user.id, sub);
      return { ok: true, mode: saved ? 'web_push' : 'in_page_only', endpoint: sub.endpoint, saved };
    } catch {
      return { ok: true, mode: 'in_page_only', endpoint: null };
    }
  }

  async function unsubscribeAndDelete(client, clearEmail = false) {
    writePref(false);
    if (clearEmail) setSavedEmail('');
    try {
      const sub = await getExistingSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        if (client && endpoint) {
          await client.from('push_subscriptions').delete().eq('endpoint', endpoint);
        }
        await sub.unsubscribe();
      }
    } catch {}
  }

  async function syncSubscriptionIfAllowed(client, session) {
    if (!client || !session?.user?.id) return;
    if (!readPref() || !isPushSupported() || Notification.permission !== 'granted') return;
    try {
      const reg = await registerServiceWorker();
      if (!reg || !reg.pushManager) return;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      await saveSubscriptionToSupabase(client, session.user.id, sub);
    } catch {}
  }

  async function showBrowserNotification(title, body, tag) {
    const options = {
      body,
      dir: 'rtl',
      lang: 'fa',
      icon: iconUrl,
      badge: iconUrl,
      tag,
      renotify: true,
      data: { url: remindersPageUrl }
    };
    if ('serviceWorker' in navigator) {
      try {
        const reg = await registerServiceWorker();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return true;
        }
      } catch {}
    }
    try {
      new Notification(title, options);
      return true;
    } catch {
      return false;
    }
  }

  async function checkAndNotifyToday(events) {
    if (!Array.isArray(events) || !events.length) return 0;
    if (!readPref() || !isNotificationSupported() || Notification.permission !== 'granted') return 0;
    const today = getTehranToday();
    let state = { date: today.iso, ids: [] };
    try {
      const saved = JSON.parse(localStorage.getItem(NOTIFIED_LOG_KEY) || 'null');
      if (saved && saved.date === today.iso && Array.isArray(saved.ids)) state = saved;
    } catch {}
    const seen = new Set(state.ids);
    let shown = 0;

    for (const ev of events) {
      if (!ev || seen.has(ev.id)) continue;
      const body = formatTodayMessage(ev, today.j);
      if (!body) continue;
      const ok = await showBrowserNotification(
        NOTIFICATION_TITLE,
        body,
        `reminder-${ev.id}-on_day-${today.iso}`
      );
      if (ok) {
        seen.add(ev.id);
        shown++;
      }
    }
    if (shown > 0) {
      try {
        localStorage.setItem(NOTIFIED_LOG_KEY, JSON.stringify({ date: today.iso, ids: [...seen] }));
      } catch {}
    }
    return shown;
  }

  async function sendTestPush(client, session) {
    if (!client || !session?.user?.id) return { ok: false, error: 'auth_required' };
    const subRes = await subscribeAndSave(client, session);
    if (!subRes.ok) return { ok: false, error: subRes.reason };
    if (subRes.mode !== 'web_push' || !subRes.endpoint) {
      const shown = await showBrowserNotification(
        NOTIFICATION_TITLE,
        'تست یادآوری کروم موفق بود! از این به بعد در روز مناسبت‌ها مثل ماهگرد و سالگرد برات پیام میاد.',
        `reminder-test-local-${Date.now()}`
      );
      return shown ? { ok: true, mode: 'local_fallback' } : { ok: false, error: 'push_unavailable' };
    }
    const { data, error } = await client.functions.invoke('send-reminders', {
      body: { action: 'test_push', endpoint: subRes.endpoint }
    });
    if (error || data?.error) {
      return { ok: false, error: data?.error || 'invoke_failed' };
    }
    return { ok: true, mode: 'web_push', ...data };
  }

  window.ReminderPush = {
    VAPID_PUBLIC_KEY,
    PUSH_PREF_KEY,
    SAVED_EMAIL_KEY,
    NOTIFIED_LOG_KEY,
    NOTIFICATION_TITLE,
    jalali: { div, mod, jalCal, g2d, d2g, j2d, d2j, jalaliMonthLength },
    getTehranToday,
    formatTodayMessage,
    readPref,
    writePref,
    getSavedEmail,
    setSavedEmail,
    clearSavedState,
    isNotificationSupported,
    isPushSupported,
    registerServiceWorker,
    getExistingSubscription,
    subscribeAndSave,
    unsubscribeAndDelete,
    syncSubscriptionIfAllowed,
    checkAndNotifyToday,
    sendTestPush
  };

  // در سایر صفحات سایت: اگر ایمیل مشترک در این مرورگر ذخیره شده و اعلان روشن است، بررسی خودکار انجام بده
  if (document.body?.dataset?.page === 'reminders') return;

  async function autoCheckOnSiteOpen() {
    const client = window.supabaseClient;
    if (!client || !readPref() || !isNotificationSupported() || Notification.permission !== 'granted') return;
    try {
      const { data } = await client.auth.getSession();
      const session = data?.session;
      if (!session?.user?.id) return;
      const { data: member } = await client
        .from('workspace_members')
        .select('workspace_id')
        .eq('workspace_id', WORKSPACE_ID)
        .maybeSingle();
      if (!member) return;
      setSavedEmail(session.user.email || '');
      syncSubscriptionIfAllowed(client, session);
      const { data: events, error } = await client
        .from('events')
        .select('id,title,type,persian_month,persian_day,start_year,start_month,birth_year,is_recurring,interval_days')
        .eq('workspace_id', WORKSPACE_ID);
      if (!error && Array.isArray(events)) {
        await checkAndNotifyToday(events);
      }
    } catch {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoCheckOnSiteOpen, { once: true });
  } else {
    autoCheckOnSiteOpen();
  }
})();
