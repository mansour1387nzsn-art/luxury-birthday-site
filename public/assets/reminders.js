/* ============================================================================
 * یادآوری‌ها (Reminders) — صفحه کلاینت بدون هیچ کلید یا ایمیل محرمانه
 * - خواندن رویدادها از public.events و آخرین ارسال از public.reminder_log
 * - محاسبه دقیق تاریخ بعدی میلادی با تبدیل تقویم جلالی <-> میلادی و کبیسه
 * - افزودن رویداد دستی («هر سال» / «هر ماه» / «هر ۴۰ روز یک بار» / «یک بار») و دکمه «ارسال تست به ایمیل مشترک»
 * - اعلان مرورگر اختیاری (پیش‌فرض خاموش) در روز رویدادهای ماه‌گرد، ماهانه، سالگرد، تولد و دستی
 * ============================================================================ */
(() => {
  'use strict';
  if (document.body.dataset.page !== 'reminders') return;

  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const PUSH_PREF_KEY = 'mahdieh-reminders-push-v1';
  const NOTIFIED_LOG_KEY = 'mahdieh-reminders-notified-v1';
  const MONTHS_FA = [
    'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
    'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
  ];
  const isMonthiversary = ev => ev.type === 'monthly' && /ماه‌?\s*گرد/.test(ev.title || '');
  const isBackupEvent = ev => ev.type === 'monthly' && (ev.title || '').includes('پشتیبان');
  const isBuiltInEvent = ev =>
    ev.type === 'anniversary' || ev.type === 'birthday' || isMonthiversary(ev) || isBackupEvent(ev);
  const badgeForEvent = ev => {
    if (isMonthiversary(ev)) return '🌙 ماه‌گرد';
    if (isBackupEvent(ev)) return '🛡️ ماهانه';
    if (ev.type === 'monthly') return '🔁 هر ماه';
    if (ev.interval_days) return `🔁 هر ${faDigits(ev.interval_days)} روز`;
    if (ev.type === 'anniversary') return '💍 سالگرد';
    if (ev.type === 'birthday') return '🎂 تولد';
    return '📌 دستی';
  };
  const repeatLabelForEvent = ev => {
    if (ev.type === 'monthly') return 'هر ماه';
    if (ev.interval_days) return `هر ${faDigits(ev.interval_days)} روز یک بار`;
    return ev.is_recurring ? 'هر سال' : 'یک بار';
  };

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
  const faDateTime = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'medium', timeStyle: 'short' });
  const gregFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  };

  /** محاسبه تاریخ بعدی میلادی برای هر رویداد بر اساس تاریخ امروز */
  function nextGregorianDate(ev) {
    const now = new Date();
    const todayJdn = g2d(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const todayJ = d2j(todayJdn);

    if (ev.type === 'monthly') {
      let jy = todayJ.jy;
      let jm = todayJ.jm;
      const hasStart = Boolean(ev.start_year && ev.start_month);
      const startKey = hasStart ? ev.start_year * 100 + ev.start_month : 0;
      const monthiversary = isMonthiversary(ev);
      for (let i = 0; i < 24; i++) {
        const day = Math.min(ev.persian_day, jalaliMonthLength(jy, jm));
        const jdn = j2d(jy, jm, day);
        const curKey = jy * 100 + jm;
        const startOk = !hasStart || (monthiversary ? curKey > startKey : curKey >= startKey);
        if (jdn >= todayJdn && startOk) {
          const g = d2g(jdn);
          return new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0);
        }
        jm++;
        if (jm > 12) { jm = 1; jy++; }
      }
      return null;
    }

    if (ev.interval_days && ev.interval_days > 0 && ev.start_year && ev.persian_month) {
      const anchorDay = Math.min(ev.persian_day, jalaliMonthLength(ev.start_year, ev.persian_month));
      const anchorJdn = j2d(ev.start_year, ev.persian_month, anchorDay);
      let nextJdn = anchorJdn;
      if (todayJdn > anchorJdn) {
        const rem = (todayJdn - anchorJdn) % ev.interval_days;
        nextJdn = rem === 0 ? todayJdn : todayJdn + (ev.interval_days - rem);
      }
      const g = d2g(nextJdn);
      return new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0);
    }

    if (!ev.persian_month) return null;
    if (!ev.is_recurring && ev.start_year) {
      const day = Math.min(ev.persian_day, jalaliMonthLength(ev.start_year, ev.persian_month));
      const g = d2g(j2d(ev.start_year, ev.persian_month, day));
      return new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0);
    }

    let jy = todayJ.jy;
    const minYear = ev.type === 'anniversary' && ev.start_year ? ev.start_year + 1 : jy;
    if (jy < minYear) jy = minYear;
    for (let i = 0; i < 5; i++) {
      const day = Math.min(ev.persian_day, jalaliMonthLength(jy, ev.persian_month));
      const jdn = j2d(jy, ev.persian_month, day);
      if (jdn >= todayJdn) {
        const g = d2g(jdn);
        return new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0);
      }
      jy++;
    }
    return null;
  }

  function formatEventJalali(ev) {
    if (ev.type === 'monthly') {
      return `روز ${faDigits(ev.persian_day)} هر ماه${ev.start_year && ev.start_month ? ` (شروع از ${faDigits(ev.start_year)}/${faDigits(pad2(ev.start_month))}/${faDigits(pad2(ev.persian_day))})` : ''}`;
    }
    if (ev.interval_days && ev.interval_days > 0 && ev.start_year && ev.persian_month) {
      return `شروع از ${faDigits(ev.persian_day)} ${MONTHS_FA[ev.persian_month - 1]} ${faDigits(ev.start_year)} (هر ${faDigits(ev.interval_days)} روز)`;
    }
    const base = `${faDigits(ev.persian_day)} ${MONTHS_FA[(ev.persian_month || 1) - 1]}`;
    if (!ev.is_recurring && ev.start_year) return `${base} ${faDigits(ev.start_year)} (یک بار)`;
    if (ev.birth_year) return `${base} ${faDigits(ev.birth_year)}`;
    if (ev.start_year) return `${base} (شروع ${faDigits(ev.start_year)})`;
    return base;
  }

  // ---------- ارجاع به المان‌ها ----------
  const client = window.supabaseClient;
  const pushHelper = window.ReminderPush;
  const syncBar = $('rm-sync-bar');
  const syncText = $('rm-sync-text');
  const openAuthBtn = $('rm-open-auth');
  const logoutBtn = $('rm-logout');
  const authPanel = $('rm-auth-panel');
  const authForm = $('rm-auth-form');
  const authEmail = $('rm-auth-email');
  const authPassword = $('rm-auth-password');
  const authError = $('rm-auth-error');
  const authSubmit = $('rm-auth-submit');
  const authClose = $('rm-auth-close');
  const statusEl = $('rm-status');

  const chromePanel = $('rm-chrome-panel');
  const pushStatusEl = $('rm-push-status');
  const pushBadgeEl = $('rm-push-badge');
  const sendTestPushBtn = $('rm-send-test-push');
  const toolbarEl = $('rm-toolbar');
  const listSectionEl = $('rm-list-section');

  const toggleAddBtn = $('rm-toggle-add');
  const addPanel = $('rm-add-panel');
  const addForm = $('rm-add-form');
  const addCancelBtn = $('rm-add-cancel');
  const newTitle = $('rm-new-title');
  const newYear = $('rm-new-year');
  const newYearLabel = $('rm-new-year-label');
  const newMonthField = $('rm-new-month-field');
  const newMonth = $('rm-new-month');
  const newDay = $('rm-new-day');
  const newDayLabel = $('rm-new-day-label');
  const newRepeat = $('rm-new-repeat');
  const repeatHint = $('rm-repeat-hint');
  const sendTestBtn = $('rm-send-test');
  const pushToggle = $('rm-push-toggle');
  const countEl = $('rm-count');
  const listEl = $('rm-list');

  let session = null;
  let memberReady = false;
  let events = [];
  let lastSentByEvent = new Map();
  let busy = false;

  MONTHS_FA.forEach((m, i) => {
    const opt = document.createElement('option');
    opt.value = String(i + 1);
    opt.textContent = m;
    newMonth.append(opt);
  });

  function announce(msg, isError = false) {
    statusEl.textContent = msg;
    statusEl.dataset.error = String(isError);
  }
  function setAuthError(msg = '') {
    authError.textContent = msg;
    authError.hidden = !msg;
  }

  function syncRepeatFields() {
    const mode = newRepeat.value;
    if (mode === 'monthly') {
      newMonthField.hidden = true;
      newMonth.required = false;
      newYearLabel.textContent = 'سال شروع (اختیاری)';
      newYear.required = false;
      newDayLabel.textContent = 'روز ماه (۱ تا ۳۱)';
      repeatHint.textContent = 'در تکرار ماهانه، یادآوری در همین روز از هر ماه می‌آید (برای روز ۳۱ یا ۳۰ در ماه‌های کوتاه‌تر، آخرین روز ماه). سال شروع اختیاری است و در صورت خالی‌ماندن از همین ماه شروع می‌شود.';
      repeatHint.hidden = false;
    } else if (mode === 'every_40_days') {
      const now = new Date();
      const todayJ = d2j(g2d(now.getFullYear(), now.getMonth() + 1, now.getDate()));
      newMonthField.hidden = false;
      newMonth.required = true;
      newYearLabel.textContent = 'سال شروع (الزامی)';
      newYear.required = true;
      newDayLabel.textContent = 'روز شروع';
      if (!newYear.value) newYear.value = String(todayJ.jy);
      if (!newDay.value) newDay.value = String(todayJ.jd);
      if (!newMonth.dataset.userPicked) newMonth.value = String(todayJ.jm);
      repeatHint.textContent = 'این رویداد دقیقاً هر ۴۰ روز یک بار از تاریخ شروع انتخاب‌شده تکرار و یادآوری می‌شود.';
      repeatHint.hidden = false;
    } else if (mode === 'once') {
      newMonthField.hidden = false;
      newMonth.required = true;
      newYearLabel.textContent = 'سال شمسی (الزامی)';
      newYear.required = true;
      newDayLabel.textContent = 'روز شمسی';
      repeatHint.hidden = true;
    } else {
      newMonthField.hidden = false;
      newMonth.required = true;
      newYearLabel.textContent = 'سال شروع (اختیاری)';
      newYear.required = false;
      newDayLabel.textContent = 'روز شمسی';
      repeatHint.hidden = true;
    }
  }

  /** بررسی وضعیت اعلان مرورگر کروم و بروزرسانی کارت وضعیت */
  async function updatePushUi() {
    if (!pushHelper || !pushHelper.isNotificationSupported()) {
      pushToggle.checked = false;
      pushToggle.disabled = true;
      sendTestPushBtn.disabled = true;
      pushBadgeEl.textContent = 'پشتیبانی نمی‌شود';
      pushBadgeEl.className = 'rm-badge is-off';
      pushStatusEl.textContent = 'این مرورگر از اعلان کروم پشتیبانی نمی‌کند.';
      return;
    }
    pushToggle.disabled = false;
    sendTestPushBtn.disabled = false;

    const prefOn = pushHelper.readPref();
    const perm = Notification.permission;
    const savedEmail = pushHelper.getSavedEmail() || session?.user?.email || '';

    if (perm === 'denied') {
      pushToggle.checked = false;
      pushBadgeEl.textContent = 'مسدود شده';
      pushBadgeEl.className = 'rm-badge is-off';
      pushStatusEl.textContent = 'اجازه‌ی اعلان برای این سایت در تنظیمات کروم مسدود شده. از کنار نوار آدرس (Site settings → Notifications) اجازه بده.';
      return;
    }
    if (!prefOn || perm !== 'granted') {
      pushToggle.checked = false;
      pushBadgeEl.textContent = 'غیرفعال';
      pushBadgeEl.className = 'rm-badge is-off';
      pushStatusEl.textContent = 'برای دریافت پیام با عنوان «یادآوری» روی این مرورگر کروم، گزینه فعال‌سازی زیر را روشن کن.';
      return;
    }

    pushToggle.checked = true;
    const sub = await pushHelper.getExistingSubscription();
    if (sub) {
      pushBadgeEl.textContent = 'فعال ✓';
      pushBadgeEl.className = 'rm-badge is-on';
      pushStatusEl.textContent = `این مرورگر کروم برای ایمیل مشترک (${savedEmail}) ثبت و ذخیره شده است و اعلان‌های پس‌زمینه را با عنوان «یادآوری» دریافت می‌کند.`;
    } else if (pushHelper.isPushSupported()) {
      pushBadgeEl.textContent = 'در انتظار ثبت';
      pushBadgeEl.className = 'rm-badge is-off';
      pushStatusEl.textContent = 'اعلان مرورگر روشن است؛ یک بار دکمه «ارسال تست اعلان کروم» را بزن یا گزینه را خاموش/روشن کن تا اشتراک Web Push کامل ثبت شود.';
    } else {
      pushBadgeEl.textContent = 'فعال (هنگام بازکردن)';
      pushBadgeEl.className = 'rm-badge is-on';
      pushStatusEl.textContent = `اعلان هنگام باز کردن سایت روی این مرورگر برای ایمیل مشترک (${savedEmail}) فعال است.`;
    }
  }

  async function maybeNotifyToday() {
    if (!pushHelper) return;
    await pushHelper.checkAndNotifyToday(events);
  }

  async function pullData() {
    const [evRes, logRes] = await Promise.all([
      client.from('events').select('id,title,type,persian_month,persian_day,start_year,start_month,birth_year,is_recurring,interval_days,created_at').eq('workspace_id', WORKSPACE_ID).order('type', { ascending: true }),
      client.from('reminder_log').select('event_id,send_date,type,sent_at').eq('workspace_id', WORKSPACE_ID).order('sent_at', { ascending: false })
    ]);
    if (evRes.error) throw evRes.error;
    events = evRes.data || [];
    lastSentByEvent = new Map();
    if (!logRes.error && Array.isArray(logRes.data)) {
      logRes.data.forEach(row => {
        if (!lastSentByEvent.has(row.event_id)) lastSentByEvent.set(row.event_id, row);
      });
    }
    render();
    await maybeNotifyToday();
  }

  function render() {
    countEl.textContent = `${faDigits(events.length)} رویداد`;
    listEl.replaceChildren();
    if (!memberReady) {
      listEl.append(el('p', 'rm-empty', 'برای مشاهده و مدیریت یادآوری‌ها، ابتدا با ایمیل مشترک وارد شو.'));
      return;
    }
    if (!events.length) {
      listEl.append(el('p', 'rm-empty', 'هنوز رویدادی ثبت نشده است.'));
      return;
    }

    events.forEach(ev => {
      const card = el('article', 'rm-card');
      const top = el('div', 'rm-card-top');
      top.append(
        el('span', 'rm-badge', badgeForEvent(ev)),
        el('span', 'rm-sub', repeatLabelForEvent(ev))
      );
      card.append(top, el('h3', 'rm-card-title', ev.title));

      const meta = el('div', 'rm-meta-list');
      const jLine = el('p', '');
      jLine.append(document.createTextNode('تاریخ شمسی: '), el('strong', '', formatEventJalali(ev)));
      meta.append(jLine);

      const nextG = nextGregorianDate(ev);
      const gLine = el('p', '');
      gLine.append(document.createTextNode('تاریخ بعدی میلادی: '), el('strong', 'en', nextG ? gregFmt.format(nextG) : 'گذشته'));
      meta.append(gLine);

      const lastLog = lastSentByEvent.get(ev.id);
      const sLine = el('p', '');
      sLine.append(
        document.createTextNode('آخرین ارسال: '),
        el('strong', '', lastLog ? faDateTime.format(new Date(lastLog.sent_at)) : 'هنوز ارسال نشده')
      );
      meta.append(sLine);
      card.append(meta);

      if (!isBuiltInEvent(ev)) {
        const del = el('button', 'rm-chip-btn is-danger', 'حذف رویداد');
        del.type = 'button';
        del.addEventListener('click', () => deleteEvent(ev));
        card.append(del);
      }
      listEl.append(card);
    });
  }

  async function deleteEvent(ev) {
    if (busy || !memberReady) return;
    busy = true;
    try {
      const { error } = await client.from('events').delete().eq('id', ev.id);
      if (error) throw error;
      await pullData();
      announce('رویداد حذف شد.');
    } catch {
      announce('حذف رویداد الان ممکن نشد.', true);
    } finally {
      busy = false;
    }
  }

  async function addManualEvent(e) {
    e.preventDefault();
    if (!memberReady || busy) return;
    const title = newTitle.value.trim();
    const repeat = newRepeat.value; // 'yearly' | 'monthly' | 'every_40_days' | 'once'
    const isMonthly = repeat === 'monthly';
    const isInterval40 = repeat === 'every_40_days';
    const isRecurring = repeat === 'yearly' || isMonthly || isInterval40;
    const yearRaw = newYear.value ? Number(newYear.value) : null;
    const month = isMonthly ? null : Number(newMonth.value);
    const day = Number(newDay.value);
    if (!title || day < 1 || day > 31 || (!isMonthly && !month)) {
      announce('لطفاً عنوان و تاریخ شمسی معتبر وارد کن.', true);
      return;
    }
    if ((repeat === 'once' || isInterval40) && !yearRaw) {
      announce(isInterval40 ? 'برای تکرار «هر ۴۰ روز یک بار»، سال شروع الزامی است.' : 'برای رویداد «یک بار»، سال شمسی الزامی است.', true);
      newYear.focus();
      return;
    }
    busy = true;
    try {
      const now = new Date();
      const todayJ = d2j(g2d(now.getFullYear(), now.getMonth() + 1, now.getDate()));
      const startYear = isMonthly ? (yearRaw || todayJ.jy) : yearRaw;
      const startMonth = isMonthly
        ? (yearRaw && yearRaw > todayJ.jy ? 1 : todayJ.jm)
        : null;
      const { error } = await client.from('events').insert({
        workspace_id: WORKSPACE_ID,
        author_id: session.user.id,
        title,
        type: isMonthly ? 'monthly' : 'manual',
        persian_month: month,
        persian_day: day,
        start_year: startYear,
        start_month: startMonth,
        interval_days: isInterval40 ? 40 : null,
        is_recurring: isRecurring
      });
      if (error) throw error;
      addForm.reset();
      delete newMonth.dataset.userPicked;
      syncRepeatFields();
      addPanel.hidden = true;
      toggleAddBtn.setAttribute('aria-expanded', 'false');
      await pullData();
      announce(isInterval40 ? 'رویداد هر ۴۰ روز یک بار ذخیره شد.' : isMonthly ? 'رویداد ماهانه ذخیره شد.' : 'رویداد دستی ذخیره شد.');
    } catch {
      announce('ذخیره رویداد الان ممکن نشد.', true);
    } finally {
      busy = false;
    }
  }

  async function sendTestEmail() {
    if (!memberReady) {
      announce('برای ارسال ایمیل تست، ابتدا با ایمیل مشترک وارد شو.', true);
      authPanel.hidden = false;
      return;
    }
    if (busy) return;
    busy = true;
    sendTestBtn.disabled = true;
    announce('در حال ارسال ایمیل تست…');
    try {
      const { data, error } = await client.functions.invoke('send-reminders', {
        body: { action: 'test' }
      });
      if (error || data?.error) {
        const errCode = data?.error || '';
        if (errCode === 'missing_secrets' || /503/.test(String(error?.message || ''))) {
          announce('تنظیمات Resend (RESEND_API_KEY / SHARED_EMAIL / FROM_EMAIL) هنوز در Supabase Secrets ثبت نشده‌اند.', true);
        } else {
          announce('ارسال ایمیل تست انجام نشد. وضعیت secretهای Resend و دامنه‌ی فرستنده را در Supabase بررسی کن.', true);
        }
        return;
      }
      announce('ایمیل تست با موفقیت به ایمیل مشترک ارسال شد! ✨');
    } catch {
      announce('ارتباط با تابع ارسال یادآوری برقرار نشد.', true);
    } finally {
      busy = false;
      sendTestBtn.disabled = false;
    }
  }

  async function handleSendTestPush() {
    if (!memberReady || !pushHelper || busy) return;
    busy = true;
    sendTestPushBtn.disabled = true;
    announce('در حال ثبت مرورگر و ارسال تست اعلان کروم…');
    try {
      const res = await pushHelper.sendTestPush(client, session);
      if (!res.ok) {
        if (res.error === 'denied') {
          announce('اجازه‌ی اعلان کروم داده نشد. از تنظیمات کنار آدرس سایت اجازه Notifications را فعال کن.', true);
        } else if (res.error === 'unsupported') {
          announce('این مرورگر از اعلان Web Push پشتیبانی نمی‌کند.', true);
        } else {
          announce('ارسال تست اعلان کروم الان انجام نشد. دوباره تلاش کن.', true);
        }
        return;
      }
      announce(
        res.mode === 'web_push'
          ? 'اعلان تست با عنوان «یادآوری» به این مرورگر کروم ارسال شد! ✨'
          : 'اعلان تست محلی نمایش داده شد (در صورت پشتیبانی کامل مرورگر، Web Push پس‌زمینه هم فعال می‌شود).'
      );
      await updatePushUi();
    } catch {
      announce('خطا در ارسال تست اعلان کروم.', true);
    } finally {
      busy = false;
      sendTestPushBtn.disabled = false;
    }
  }

  function initPushToggle() {
    pushToggle.addEventListener('change', async () => {
      if (!pushHelper) return;
      if (!memberReady) {
        pushToggle.checked = false;
        announce('اول با ایمیل مشترک وارد شو تا اعلان برای این مرورگر ذخیره شود.', true);
        return;
      }
      if (!pushToggle.checked) {
        await pushHelper.unsubscribeAndDelete(client, false);
        announce('اعلان مرورگر کروم روی این دستگاه خاموش شد و اشتراک آن حذف گردید.');
        await updatePushUi();
        return;
      }
      pushToggle.disabled = true;
      try {
        const res = await pushHelper.subscribeAndSave(client, session);
        if (!res.ok) {
          pushToggle.checked = false;
          if (res.reason === 'denied') {
            announce('اجازه‌ی اعلان در مرورگر داده نشد.', true);
          } else {
            announce('این مرورگر از اعلان کروم پشتیبانی نمی‌کند.', true);
          }
          return;
        }
        announce(
          res.mode === 'web_push'
            ? 'اعلان یادآوری در این مرورگر کروم فعال و برای ایمیل مشترک ذخیره شد! ✨'
            : 'اعلان مرورگر برای زمان باز کردن سایت فعال شد.'
        );
        await maybeNotifyToday();
      } finally {
        pushToggle.disabled = false;
        await updatePushUi();
      }
    });
  }

  function setLockedView(locked) {
    authPanel.hidden = !locked;
    authClose.hidden = locked;
    chromePanel.hidden = locked;
    toolbarEl.hidden = locked;
    listSectionEl.hidden = locked;
    if (locked) addPanel.hidden = true;
  }

  async function applySession(nextSession) {
    session = nextSession;
    memberReady = false;
    syncBar.classList.remove('is-connected');
    if (!client) {
      syncText.textContent = 'اتصال Supabase در دسترس نیست.';
      openAuthBtn.hidden = true;
      logoutBtn.hidden = true;
      setLockedView(true);
      render();
      return;
    }
    if (!session) {
      syncText.textContent = 'برای ورود به یادآوری‌ها، ایمیل مشترک را وارد کن.';
      openAuthBtn.hidden = true;
      logoutBtn.hidden = true;
      events = [];
      setLockedView(true);
      render();
      return;
    }
    openAuthBtn.hidden = true;
    logoutBtn.hidden = false;
    try {
      const { data: member } = await client
        .from('workspace_members')
        .select('workspace_id')
        .eq('workspace_id', WORKSPACE_ID)
        .maybeSingle();
      if (!member) {
        syncText.textContent = 'این ایمیل عضو فضای مشترک نیست.';
        setAuthError('این ایمیل دسترسی ندارد. لطفاً با ایمیل مشترک وارد شو.');
        setLockedView(true);
        render();
        return;
      }
      memberReady = true;
      setAuthError();
      if (pushHelper) {
        pushHelper.setSavedEmail(session.user.email || '');
      }
      syncBar.classList.add('is-connected');
      syncText.textContent = `متصل به ایمیل مشترک (${session.user.email}) — ذخیره‌شده در این مرورگر`;
      setLockedView(false);
      await pullData();
      if (pushHelper) {
        await pushHelper.syncSubscriptionIfAllowed(client, session);
      }
      await updatePushUi();
    } catch {
      syncText.textContent = 'خطا در اتصال به Supabase.';
      setLockedView(true);
      render();
    }
  }

  toggleAddBtn.addEventListener('click', () => {
    const open = addPanel.hidden;
    addPanel.hidden = !open;
    toggleAddBtn.setAttribute('aria-expanded', String(open));
    if (open) newTitle.focus();
  });
  addCancelBtn.addEventListener('click', () => {
    addPanel.hidden = true;
    toggleAddBtn.setAttribute('aria-expanded', 'false');
  });
  newMonth.addEventListener('change', () => { newMonth.dataset.userPicked = '1'; });
  newRepeat.addEventListener('change', syncRepeatFields);
  syncRepeatFields();
  addForm.addEventListener('submit', addManualEvent);
  sendTestBtn.addEventListener('click', sendTestEmail);
  sendTestPushBtn.addEventListener('click', handleSendTestPush);

  openAuthBtn.addEventListener('click', () => { authPanel.hidden = false; setAuthError(); authEmail.focus(); });
  authClose.addEventListener('click', () => { if (memberReady) { authPanel.hidden = true; setAuthError(); } });
  authForm.addEventListener('submit', async e => {
    e.preventDefault();
    setAuthError();
    authSubmit.disabled = true;
    try {
      const { error } = await client.auth.signInWithPassword({ email: authEmail.value.trim(), password: authPassword.value });
      if (error) throw error;
      authForm.reset();
    } catch {
      setAuthError('ایمیل مشترک یا رمز عبور اشتباه است.');
    } finally {
      authSubmit.disabled = false;
    }
  });
  logoutBtn.addEventListener('click', async () => {
    if (pushHelper) {
      await pushHelper.unsubscribeAndDelete(client, true);
      pushHelper.clearSavedState();
    }
    if (client) await client.auth.signOut();
    announce('از حساب خارج شدی و اعلان کروم این مرورگر لغو شد.');
  });

  initPushToggle();
  if (client) {
    client.auth.getSession().then(({ data }) => applySession(data?.session || null));
    client.auth.onAuthStateChange((_ev, s) => applySession(s || null));
  } else {
    applySession(null);
  }
})();
