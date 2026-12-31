/* ============================================================================
 * مود روزانه (Daily Mood) — کامپوننت مستقل با HTML/CSS/JS ساده
 * - ذخیره محلی در localStorage (برای استفاده فوری و پشتیبان‌گیری آفلاین)
 * - اتصال به Supabase (جدول public.daily_moods با RLS) در صورت ورود به حساب
 * - تقویم ماهانه شمسی (جلالی) بدون کتابخانه خارجی
 * - حداکثر یک ثبت برای هر نفر در هر روز (با امکان ویرایش، حذف، خلاصه ماه و یادآور)
 * ============================================================================ */
(() => {
  'use strict';
  if (document.body.dataset.page !== 'daily-mood') return;

  // ---------- تنظیمات و ثابت‌ها ----------
  const STORAGE_KEY = 'mahdieh-daily-mood-v1';
  const ACTOR_KEY = 'mahdieh-mood-actor-v1';
  const REMINDER_KEY = 'mahdieh-mood-reminder-v1';
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const MAX_NOTE = 200;

  const MOODS = [
    { id: 'great', label: 'عالی', emoji: '😄' },
    { id: 'good', label: 'خوب', emoji: '🙂' },
    { id: 'okay', label: 'معمولی', emoji: '😐' },
    { id: 'tired', label: 'خسته', emoji: '😔' },
    { id: 'sad', label: 'ناراحت', emoji: '😢' }
  ];
  const MOOD_MAP = new Map(MOODS.map(m => [m.id, m]));
  const PEOPLE = [
    { id: 'me', label: 'ماهی' },
    { id: 'partner', label: 'کوروش' }
  ];
  const PERSON_LABEL = { me: 'ماهی', partner: 'کوروش' };
  const JALALI_MONTHS = [
    'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
    'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
  ];

  // ---------- ابزارهای تبدیل تقویم میلادی <-> جلالی (بدون کتابخانه) ----------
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
  function toGregorian(jy, jm, jd) { return d2g(j2d(jy, jm, jd)); }
  function toJalali(gy, gm, gd) { return d2j(g2d(gy, gm, gd)); }
  function jalaliMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return jalCal(jy).leap === 0 ? 30 : 29;
  }
  const pad = n => String(n).padStart(2, '0');
  const formatIso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const parseIso = iso => {
    const [y, m, d] = String(iso).split('-').map(Number);
    return { y, m, d };
  };
  const todayIso = () => {
    const d = new Date();
    return formatIso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  };
  const entryKey = (date, person) => `${date}__${person}`;
  const fa = n => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n);
  const fullDateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  // ---------- ابزارهای DOM امن (فقط textContent، بدون innerHTML برای داده کاربر) ----------
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  };

  // ---------- وضعیت برنامه ----------
  const client = window.supabaseClient;
  const nowIso = todayIso();
  const nowParts = parseIso(nowIso);
  const nowJ = toJalali(nowParts.y, nowParts.m, nowParts.d);

  let entries = []; // [{ id, date, person, mood, note, recordedAt }]
  let actor = loadActor(); // 'me' | 'partner' | null
  let selectedDate = nowIso; // روز انتخاب‌شده در تقویم
  let formDate = nowIso; // روزی که فرم در حال ثبت/ویرایش آن است
  let selectedMood = null;
  let viewJY = nowJ.jy;
  let viewJM = nowJ.jm;
  let session = null;
  let memberReady = false;
  let busy = false;
  let reminderTimer = 0;

  // ---------- ارجاع به المان‌ها ----------
  const syncBar = $('dm-sync-bar');
  const syncText = $('dm-sync-text');
  const openAuthBtn = $('dm-open-auth');
  const logoutBtn = $('dm-logout');
  const authPanel = $('dm-auth-panel');
  const authForm = $('dm-auth-form');
  const authEmail = $('dm-auth-email');
  const authPassword = $('dm-auth-password');
  const authError = $('dm-auth-error');
  const authSubmit = $('dm-auth-submit');
  const authClose = $('dm-auth-close');
  const statusEl = $('dm-status');

  const whoPrompt = $('dm-who-prompt');
  const actorBar = $('dm-actor-bar');
  const formHeading = $('dm-form-heading');
  const formDateLabel = $('dm-form-date-label');
  const editingBadge = $('dm-editing-badge');
  const resetToTodayBtn = $('dm-reset-today');
  const moodGrid = $('dm-mood-grid');
  const moodForm = $('dm-mood-form');
  const noteInput = $('dm-note');
  const charCount = $('dm-char-count');
  const saveBtn = $('dm-save-btn');
  const deleteCurrentBtn = $('dm-delete-current');

  const calTitle = $('dm-cal-title');
  const calDays = $('dm-cal-days');
  const prevMonthBtn = $('dm-prev-month');
  const nextMonthBtn = $('dm-next-month');
  const gotoTodayBtn = $('dm-goto-today');
  const dayListTitle = $('dm-day-list-title');
  const dayEntries = $('dm-day-entries');
  const summaryTitle = $('dm-summary-title');
  const summaryGrid = $('dm-summary-grid');

  const reminderToggle = $('dm-reminder-enabled');
  const reminderTime = $('dm-reminder-time');
  const reminderNote = $('dm-reminder-note');
  const reminderToast = $('dm-reminder-toast');
  const reminderDismiss = $('dm-reminder-dismiss');

  const exportBtn = $('dm-export-json');
  const importInput = $('dm-import-json');
  const clearAllBtn = $('dm-clear-all');
  const clearModal = $('dm-clear-backdrop');
  const clearStepText = $('dm-clear-text');
  const clearConfirmBtn = $('dm-clear-confirm');
  const clearCancelBtn = $('dm-clear-cancel');
  let clearStage = 0;

  // ---------- مدیریت localStorage ----------
  function loadActor() {
    try {
      const val = localStorage.getItem(ACTOR_KEY);
      return val === 'me' || val === 'partner' ? val : null;
    } catch { return null; }
  }
  function saveActor(val) {
    actor = val;
    try { localStorage.setItem(ACTOR_KEY, val); } catch {}
  }
  function loadLocalEntries() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(isValidEntry) : [];
    } catch { return []; }
  }
  function saveLocalEntries(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch {}
  }
  function loadReminder() {
    try {
      const raw = JSON.parse(localStorage.getItem(REMINDER_KEY) || '{}');
      return {
        enabled: !!raw.enabled,
        time: /^\d{2}:\d{2}$/.test(raw.time || '') ? raw.time : '21:00',
        lastDate: typeof raw.lastDate === 'string' ? raw.lastDate : ''
      };
    } catch { return { enabled: false, time: '21:00', lastDate: '' }; }
  }
  function saveReminder(cfg) {
    try { localStorage.setItem(REMINDER_KEY, JSON.stringify(cfg)); } catch {}
  }

  function isValidEntry(item) {
    return item
      && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
      && (item.person === 'me' || item.person === 'partner')
      && MOOD_MAP.has(item.mood)
      && typeof (item.note ?? '') === 'string';
  }

  function upsertLocal(record) {
    const map = new Map(entries.map(e => [entryKey(e.date, e.person), e]));
    map.set(entryKey(record.date, record.person), record);
    entries = [...map.values()];
    saveLocalEntries(entries);
  }
  function findEntry(date, person) {
    return entries.find(e => e.date === date && e.person === person) || null;
  }

  // ---------- پیام وضعیت ----------
  function announce(msg, isError = false) {
    statusEl.textContent = msg;
    statusEl.dataset.error = String(isError);
  }
  function setAuthError(msg = '') {
    authError.textContent = msg;
    authError.hidden = !msg;
  }
  function friendlyError(err) {
    const m = String(err?.message || err || '');
    if (/Invalid login credentials/i.test(m)) return 'ایمیل یا رمز عبور اشتباه است.';
    if (/row-level security|permission denied/i.test(m)) return 'این حساب اجازه دسترسی به مود روزانه را ندارد.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'ارتباط با Supabase برقرار نشد؛ فعلاً از ذخیره محلی استفاده می‌شود.';
    return 'انجام عملیات ممکن نشد. دوباره تلاش کن.';
  }
  function setBusy(v) {
    busy = v;
    saveBtn.disabled = v;
    deleteCurrentBtn.disabled = v;
    if (logoutBtn) logoutBtn.disabled = v;
    if (clearConfirmBtn) clearConfirmBtn.disabled = v;
  }

  // ---------- رندر انتخاب هویت («من» / «پارتنرم») ----------
  function renderActorUI() {
    whoPrompt.hidden = !!actor;
    actorBar.hidden = !actor;
    document.querySelectorAll('[data-actor]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.actor === actor));
    });
  }

  function chooseActor(val) {
    if (val !== 'me' && val !== 'partner') return;
    saveActor(val);
    renderActorUI();
    loadFormFor(formDate);
    announce(`الان به عنوان «${PERSON_LABEL[val]}» ثبت می‌کنی.`);
  }

  // ---------- ساخت دکمه‌های ۵ حالت مود ----------
  function buildMoodButtons() {
    moodGrid.replaceChildren();
    MOODS.forEach(m => {
      const btn = el('button', 'dm-mood-btn');
      btn.type = 'button';
      btn.dataset.mood = m.id;
      btn.setAttribute('aria-pressed', 'false');
      btn.append(el('span', 'emoji', m.emoji), el('span', '', m.label));
      btn.addEventListener('click', () => {
        selectedMood = m.id;
        syncMoodButtons();
      });
      moodGrid.append(btn);
    });
  }
  function syncMoodButtons() {
    moodGrid.querySelectorAll('.dm-mood-btn').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.mood === selectedMood));
    });
  }

  function updateCharCounter() {
    const len = Array.from(noteInput.value).length;
    charCount.textContent = `${fa(len)} / ${fa(MAX_NOTE)}`;
  }

  // بارگذاری فرم برای روز و شخص فعلی (اگر قبلاً ثبت شده، حالت ویرایش)
  function loadFormFor(dateIso) {
    formDate = dateIso;
    const isToday = dateIso === todayIso();
    const dObj = new Date(dateIso + 'T12:00:00');
    formHeading.textContent = isToday ? 'مود امروزت چطوره؟' : 'ثبت / ویرایش مود این روز';
    formDateLabel.textContent = `${fullDateFmt.format(dObj)}${actor ? ` · ${PERSON_LABEL[actor]}` : ''}`;
    resetToTodayBtn.hidden = isToday;

    const existing = actor ? findEntry(dateIso, actor) : null;
    if (existing) {
      selectedMood = existing.mood;
      noteInput.value = existing.note || '';
      editingBadge.hidden = false;
      saveBtn.textContent = 'ذخیره تغییرات';
      deleteCurrentBtn.hidden = false;
    } else {
      selectedMood = null;
      noteInput.value = '';
      editingBadge.hidden = true;
      saveBtn.textContent = isToday ? 'ثبت مود امروز' : 'ثبت مود این روز';
      deleteCurrentBtn.hidden = true;
    }
    syncMoodButtons();
    updateCharCounter();
  }

  // ---------- رندر تقویم ماهانه مشترک ----------
  function renderCalendar() {
    calTitle.textContent = `${JALALI_MONTHS[viewJM - 1]} ${fa(viewJY)}`;
    const daysInMonth = jalaliMonthLength(viewJY, viewJM);
    const firstG = toGregorian(viewJY, viewJM, 1);
    const firstDate = new Date(firstG.gy, firstG.gm - 1, firstG.gd);
    // تبدیل روز هفته میلادی (0=یکشنبه..6=شنبه) به شروع از شنبه (0=شنبه..6=جمعه)
    const startOffset = (firstDate.getDay() + 1) % 7;
    const today = todayIso();

    calDays.replaceChildren();
    for (let i = 0; i < startOffset; i++) {
      calDays.append(el('div', 'dm-day-spacer'));
    }

    for (let jd = 1; jd <= daysInMonth; jd++) {
      const g = toGregorian(viewJY, viewJM, jd);
      const iso = formatIso(g.gy, g.gm, g.gd);
      const meEntry = findEntry(iso, 'me');
      const partnerEntry = findEntry(iso, 'partner');

      const btn = el('button', 'dm-day' + (iso === today ? ' is-today' : '') + (iso === selectedDate ? ' is-selected' : ''));
      btn.type = 'button';
      btn.dataset.gsDate = iso;
      btn.setAttribute('aria-label', `${fa(jd)} ${JALALI_MONTHS[viewJM - 1]} ${fa(viewJY)}`);
      btn.append(el('span', 'dm-day-num', fa(jd)));

      const emojis = el('div', 'dm-day-emojis');
      const slotMe = el('span', 'dm-slot' + (meEntry ? '' : ' is-empty'), meEntry ? MOOD_MAP.get(meEntry.mood).emoji : '');
      const slotPartner = el('span', 'dm-slot' + (partnerEntry ? '' : ' is-empty'), partnerEntry ? MOOD_MAP.get(partnerEntry.mood).emoji : '');
      if (meEntry) slotMe.title = `ماهی: ${MOOD_MAP.get(meEntry.mood).label}`;
      if (partnerEntry) slotPartner.title = `کوروش: ${MOOD_MAP.get(partnerEntry.mood).label}`;
      emojis.append(slotMe, slotPartner);
      btn.append(emojis);

      btn.addEventListener('click', () => {
        selectedDate = iso;
        renderCalendar();
        renderDayList();
      });
      calDays.append(btn);
    }
  }

  // ---------- رندر لیست روزانه زیر تقویم ----------
  function renderDayList() {
    const dObj = new Date(selectedDate + 'T12:00:00');
    dayListTitle.textContent = `ثبت‌های ${fullDateFmt.format(dObj)}`;
    const dayItems = ['me', 'partner']
      .map(p => findEntry(selectedDate, p))
      .filter(Boolean);

    dayEntries.replaceChildren();
    if (!dayItems.length) {
      dayEntries.append(el('p', 'dm-empty', 'برای این روز هنوز مودی ثبت نشده.'));
      return;
    }

    dayItems.forEach(item => {
      const m = MOOD_MAP.get(item.mood);
      const card = el('article', 'dm-entry');
      card.dataset.gsDate = item.date;

      const top = el('div', 'dm-entry-top');
      const who = el('div', 'dm-entry-who');
      who.append(
        el('span', 'dm-person-tag' + (item.person === 'partner' ? ' partner' : ''), PERSON_LABEL[item.person]),
        el('span', `dm-mood-pill ${m.id}`, `${m.emoji} ${m.label}`)
      );
      const t = el('time', '', `ساعت ${timeFmt.format(new Date(item.recordedAt))}`);
      t.dateTime = item.recordedAt;
      top.append(who, t);
      card.append(top);

      if (item.note) card.append(el('p', '', item.note));

      const actions = el('div', 'dm-entry-actions');
      const editBtn = el('button', 'dm-chip-btn', 'ویرایش');
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => {
        saveActor(item.person);
        renderActorUI();
        loadFormFor(item.date);
        moodForm.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
      const delBtn = el('button', 'dm-chip-btn is-danger', 'حذف');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => deleteEntry(item));
      actions.append(editBtn, delBtn);
      card.append(actions);

      dayEntries.append(card);
    });
  }

  // ---------- رندر خلاصه‌ی ماه جاری برای هر نفر ----------
  function renderSummary() {
    summaryTitle.textContent = `خلاصه‌ی ${JALALI_MONTHS[viewJM - 1]} ${fa(viewJY)}`;
    const monthEntries = entries.filter(e => {
      const p = parseIso(e.date);
      const j = toJalali(p.y, p.m, p.d);
      return j.jy === viewJY && j.jm === viewJM;
    });

    summaryGrid.replaceChildren();
    PEOPLE.forEach(person => {
      const pEntries = monthEntries.filter(e => e.person === person.id);
      const counts = new Map(MOODS.map(m => [m.id, 0]));
      pEntries.forEach(e => counts.set(e.mood, (counts.get(e.mood) || 0) + 1));
      const maxCount = Math.max(1, ...counts.values());

      const box = el('div', 'dm-summary-box');
      box.append(el('h3', '', person.id === 'me' ? 'ماهی' : 'کوروش'));

      const parts = MOODS
        .filter(m => counts.get(m.id) > 0)
        .map(m => `${fa(counts.get(m.id))} روز ${m.label}`);
      box.append(el('p', 'dm-summary-line', parts.length ? `${person.label}: ${parts.join('، ')}` : `${person.label}: هنوز ثبتی در این ماه ندارد.`));

      const bars = el('div', 'dm-bars');
      MOODS.forEach(m => {
        const c = counts.get(m.id);
        const row = el('div', 'dm-bar-row');
        row.append(el('span', '', `${m.emoji} ${m.label}`));
        const track = el('div', 'dm-bar-track');
        const fill = el('div', `dm-bar-fill ${m.id}`);
        fill.style.width = c ? `${Math.max(8, Math.round(c / maxCount * 100))}%` : '0%';
        track.append(fill);
        row.append(track, el('span', 'dm-bar-num', fa(c)));
        bars.append(row);
      });
      box.append(bars);
      summaryGrid.append(box);
    });
  }

  function renderAll() {
    renderActorUI();
    renderCalendar();
    renderDayList();
    renderSummary();
  }

  // ---------- همگام‌سازی Supabase (CRUD) ----------
  function mapRow(row) {
    return {
      id: row.id,
      date: row.entry_date,
      person: row.person,
      mood: row.mood,
      note: row.note || '',
      recordedAt: row.recorded_at || row.updated_at || row.created_at
    };
  }

  async function pullFromSupabase() {
    const { data, error } = await client
      .from('daily_moods')
      .select('id,entry_date,person,mood,note,recorded_at,created_at,updated_at')
      .eq('workspace_id', WORKSPACE_ID)
      .order('entry_date', { ascending: false });
    if (error) throw error;
    entries = (data || []).map(mapRow);
    saveLocalEntries(entries);
    loadFormFor(formDate);
    renderAll();
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('gs:data-changed'));
    }
  }

  async function saveEntry(event) {
    event.preventDefault();
    if (busy) return;
    if (!actor) {
      whoPrompt.hidden = false;
      whoPrompt.scrollIntoView({ block: 'center', behavior: 'smooth' });
      announce('اول انتخاب کن «ماهی» هستی یا «کوروش».', true);
      return;
    }
    if (!selectedMood) {
      announce('لطفاً یکی از ۵ حالت مود را انتخاب کن.', true);
      return;
    }
    const cleanNote = Array.from(noteInput.value.trim()).slice(0, MAX_NOTE).join('');
    const recordedAt = new Date().toISOString();
    const localRec = { id: findEntry(formDate, actor)?.id || `local-${entryKey(formDate, actor)}`, date: formDate, person: actor, mood: selectedMood, note: cleanNote, recordedAt };

    setBusy(true);
    try {
      if (memberReady && client) {
        // اگر قبلاً ثبت شده فقط فیلدهای قابل ویرایش آپدیت می‌شوند تا author_id دست‌نخورده بماند
        const existing = findEntry(formDate, actor);
        if (existing && existing.id && !String(existing.id).startsWith('local-')) {
          const { error } = await client.from('daily_moods').update({
            mood: selectedMood,
            note: cleanNote,
            recorded_at: recordedAt
          }).eq('id', existing.id);
          if (error) throw error;
        } else {
          const { error } = await client.from('daily_moods').upsert({
            workspace_id: WORKSPACE_ID,
            author_id: session.user.id,
            entry_date: formDate,
            person: actor,
            mood: selectedMood,
            note: cleanNote,
            recorded_at: recordedAt
          }, { onConflict: 'workspace_id,entry_date,person' });
          if (error) throw error;
        }
        await pullFromSupabase();
        announce('مود ثبت شد و بین دستگاه‌ها همگام شد! 💗');
      } else {
        upsertLocal(localRec);
        loadFormFor(formDate);
        renderAll();
        announce('مود روی این مرورگر ذخیره شد (برای همگام‌سازی بین دستگاه‌ها وارد حساب Supabase شو).');
      }
      selectedDate = formDate;
      renderCalendar();
      renderDayList();
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  async function deleteEntry(item) {
    if (busy || !window.confirm(`ثبت ${PERSON_LABEL[item.person]} در این روز حذف شود؟`)) return;
    setBusy(true);
    try {
      if (memberReady && client && item.id && !String(item.id).startsWith('local-')) {
        const { error } = await client.from('daily_moods').delete().eq('id', item.id);
        if (error) throw error;
        await pullFromSupabase();
      } else {
        entries = entries.filter(e => entryKey(e.date, e.person) !== entryKey(item.date, item.person));
        saveLocalEntries(entries);
        loadFormFor(formDate);
        renderAll();
      }
      announce('ثبت حذف شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  // ---------- پشتیبان‌گیری و بازیابی JSON ----------
  function exportJson() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: entries.map(({ date, person, mood, note, recordedAt }) => ({ date, person, mood, note, recordedAt }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-mood-backup-${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('فایل پشتیبان JSON دانلود شد.');
  }

  async function importJson(file) {
    if (!file) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      const rawList = Array.isArray(parsed) ? parsed : parsed?.entries;
      if (!Array.isArray(rawList)) throw new Error('invalid');
      const valid = rawList.filter(isValidEntry).map(item => ({
        date: item.date,
        person: item.person,
        mood: item.mood,
        note: Array.from(String(item.note || '')).slice(0, MAX_NOTE).join(''),
        recordedAt: typeof item.recordedAt === 'string' ? item.recordedAt : new Date().toISOString()
      }));
      if (!valid.length) {
        announce('هیچ رکورد معتبری در فایل JSON پیدا نشد.', true);
        return;
      }

      if (memberReady && client) {
        for (const r of valid) {
          const { error } = await client.from('daily_moods').upsert({
            workspace_id: WORKSPACE_ID,
            author_id: session.user.id,
            entry_date: r.date,
            person: r.person,
            mood: r.mood,
            note: r.note,
            recorded_at: r.recordedAt
          }, { onConflict: 'workspace_id,entry_date,person' });
          if (error) throw error;
        }
        await pullFromSupabase();
      } else {
        valid.forEach(r => upsertLocal({ id: `local-${entryKey(r.date, r.person)}`, ...r }));
        loadFormFor(formDate);
        renderAll();
      }
      announce(`${fa(valid.length)} ثبت از فایل پشتیبان با موفقیت وارد شد.`);
    } catch (err) {
      announce('فایل JSON معتبر نیست یا ورود داده انجام نشد.', true);
    } finally {
      importInput.value = '';
      setBusy(false);
    }
  }

  // ---------- پاک کردن همه‌ی داده‌ها (با تأیید دومرحله‌ای) ----------
  function openClearModal() {
    clearStage = 1;
    clearStepText.textContent = memberReady
      ? 'این کار تمام ثبت‌های مود روزانه را هم از این مرورگر و هم از حساب مشترک Supabase پاک می‌کند. ادامه می‌دهی؟'
      : 'این کار تمام ثبت‌های مود روزانه ذخیره‌شده در این مرورگر را پاک می‌کند. ادامه می‌دهی؟';
    clearConfirmBtn.textContent = 'بله، مرحله بعد';
    clearModal.hidden = false;
  }
  async function handleClearConfirm() {
    if (clearStage === 1) {
      clearStage = 2;
      clearStepText.textContent = 'تأیید نهایی: این کار قابل بازگشت نیست! بهتر است قبلش یک خروجی JSON بگیری. مطمئنی همه‌ی داده‌ها پاک شوند؟';
      clearConfirmBtn.textContent = 'پاک کردن نهایی همه';
      return;
    }
    setBusy(true);
    try {
      if (memberReady && client) {
        const { error } = await client.from('daily_moods').delete().eq('workspace_id', WORKSPACE_ID);
        if (error) throw error;
      }
      entries = [];
      saveLocalEntries([]);
      clearModal.hidden = true;
      loadFormFor(todayIso());
      renderAll();
      announce('همه‌ی داده‌های مود روزانه پاک شدند.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  // ---------- یادآوری روزانه اختیاری (پیش‌فرض خاموش) ----------
  function initReminder() {
    const cfg = loadReminder();
    reminderToggle.checked = cfg.enabled;
    reminderTime.value = cfg.time;
    reminderTime.disabled = !cfg.enabled;
    updateReminderHint(cfg);

    function check() {
      const current = loadReminder();
      if (!current.enabled) return;
      const today = todayIso();
      if (current.lastDate === today) return;
      const now = new Date();
      const [hh, mm] = current.time.split(':').map(Number);
      if (now.getHours() === hh && now.getMinutes() === mm) {
        // اگر امروز برای نقش فعلی قبلاً ثبت شده، یادآوری نشان داده نشود
        if (actor && findEntry(today, actor)) return;
        current.lastDate = today;
        saveReminder(current);
        reminderToast.hidden = false;
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification('یادآوری مود روزانه 💗', { body: 'وقت ثبت مود امروزته!' });
          } catch {}
        }
      }
    }

    clearInterval(reminderTimer);
    reminderTimer = setInterval(check, 30000);
    check();
  }

  function updateReminderHint(cfg) {
    if (!cfg.enabled) {
      reminderNote.textContent = 'یادآوری خاموش است.';
      return;
    }
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    reminderNote.textContent = perm === 'granted'
      ? `یادآور هر روز ساعت ${cfg.time} (در زمان باز بودن صفحه) فعال است.`
      : `یادآور درون‌صفحه‌ای هر روز ساعت ${cfg.time} فعال است.`;
  }

  reminderToggle.addEventListener('change', async () => {
    const cfg = loadReminder();
    cfg.enabled = reminderToggle.checked;
    cfg.time = reminderTime.value || '21:00';
    reminderTime.disabled = !cfg.enabled;
    if (cfg.enabled && 'Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
    saveReminder(cfg);
    updateReminderHint(cfg);
  });
  reminderTime.addEventListener('change', () => {
    const cfg = loadReminder();
    cfg.time = reminderTime.value || '21:00';
    cfg.lastDate = '';
    saveReminder(cfg);
    updateReminderHint(cfg);
  });
  reminderDismiss.addEventListener('click', () => { reminderToast.hidden = true; });

  // ---------- حالت مهمان / Supabase Auth ----------
  function showLocalMode(msg = '') {
    session = null;
    memberReady = false;
    entries = loadLocalEntries();
    syncBar.classList.remove('is-connected');
    syncText.textContent = msg || 'ذخیره محلی فعال است (localStorage) — برای اشتراک‌گذاری زنده بین دو نفر وارد حساب Supabase شو.';
    openAuthBtn.hidden = false;
    logoutBtn.hidden = true;
    loadFormFor(formDate);
    renderAll();
  }

  async function activateSession(nextSession) {
    session = nextSession;
    if (!session?.user) { showLocalMode(); return; }
    setAuthError('');
    try {
      const { data: membership, error: mErr } = await client
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', WORKSPACE_ID)
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (mErr) throw mErr;
      if (!membership) {
        memberReady = false;
        openAuthBtn.hidden = true;
        logoutBtn.hidden = false;
        setAuthError('این حساب هنوز به فضای مشترک اضافه نشده است.');
        authPanel.hidden = false;
        return;
      }
      memberReady = true;
      authPanel.hidden = true;
      syncBar.classList.add('is-connected');
      syncText.textContent = `متصل به حساب مشترک Supabase (${session.user.email}) — همه ثبت‌ها بین دو نفر همگام می‌شوند.`;
      openAuthBtn.hidden = true;
      logoutBtn.hidden = false;
      await pullFromSupabase();
    } catch (err) {
      showLocalMode();
      announce(friendlyError(err), true);
    }
  }

  // ---------- اتصال رویدادها ----------
  buildMoodButtons();
  document.querySelectorAll('[data-actor]').forEach(btn => {
    btn.addEventListener('click', () => chooseActor(btn.dataset.actor));
  });
  noteInput.addEventListener('input', updateCharCounter);
  moodForm.addEventListener('submit', saveEntry);
  deleteCurrentBtn.addEventListener('click', () => {
    const existing = actor ? findEntry(formDate, actor) : null;
    if (existing) deleteEntry(existing);
  });
  resetToTodayBtn.addEventListener('click', () => {
    const t = todayIso();
    const tp = parseIso(t);
    const tj = toJalali(tp.y, tp.m, tp.d);
    viewJY = tj.jy; viewJM = tj.jm; selectedDate = t;
    loadFormFor(t);
    renderCalendar();
    renderDayList();
    renderSummary();
  });

  prevMonthBtn.addEventListener('click', () => {
    viewJM -= 1;
    if (viewJM < 1) { viewJM = 12; viewJY -= 1; }
    renderCalendar();
    renderSummary();
  });
  nextMonthBtn.addEventListener('click', () => {
    viewJM += 1;
    if (viewJM > 12) { viewJM = 1; viewJY += 1; }
    renderCalendar();
    renderSummary();
  });
  gotoTodayBtn.addEventListener('click', () => {
    const t = todayIso();
    const tp = parseIso(t);
    const tj = toJalali(tp.y, tp.m, tp.d);
    viewJY = tj.jy; viewJM = tj.jm; selectedDate = t;
    renderCalendar();
    renderDayList();
    renderSummary();
  });

  exportBtn.addEventListener('click', exportJson);
  importInput.addEventListener('change', () => importJson(importInput.files[0]));
  clearAllBtn.addEventListener('click', openClearModal);
  clearConfirmBtn.addEventListener('click', handleClearConfirm);
  clearCancelBtn.addEventListener('click', () => { clearModal.hidden = true; clearStage = 0; });
  clearModal.addEventListener('click', e => { if (e.target === clearModal) { clearModal.hidden = true; clearStage = 0; } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !clearModal.hidden) { clearModal.hidden = true; clearStage = 0; } });

  openAuthBtn.addEventListener('click', () => {
    authPanel.hidden = !authPanel.hidden;
    if (!authPanel.hidden) authEmail.focus();
  });
  authClose.addEventListener('click', () => { authPanel.hidden = true; setAuthError(''); });
  authForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!client) { setAuthError('اتصال Supabase در دسترس نیست.'); return; }
    const email = authEmail.value.trim();
    const password = authPassword.value;
    if (!email || !password) { setAuthError('ایمیل و رمز عبور را وارد کن.'); return; }
    setAuthError('');
    authSubmit.disabled = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      authPassword.value = '';
      await activateSession(data.session);
      announce('وارد حساب مشترک شدی!');
    } catch (err) {
      setAuthError(friendlyError(err));
    } finally {
      authSubmit.disabled = false;
    }
  });
  logoutBtn.addEventListener('click', async () => {
    if (!client || busy) return;
    setBusy(true);
    await client.auth.signOut().catch(() => {});
    setBusy(false);
    showLocalMode();
    announce('از حساب خارج شدی؛ داده‌های محلی همچنان در این مرورگر هستند.');
  });

  window.addEventListener('gs:navigate', e => {
    const val = e?.detail?.value;
    if (e?.detail?.param !== 'gs_date' || !/^\d{4}-\d{2}-\d{2}$/.test(String(val || ''))) return;
    const p = parseIso(val);
    const j = toJalali(p.y, p.m, p.d);
    viewJY = j.jy;
    viewJM = j.jm;
    selectedDate = val;
    renderAll();
  });

  // ---------- شروع ----------
  async function init() {
    entries = loadLocalEntries();
    loadFormFor(nowIso);
    renderAll();
    initReminder();

    if (!client) {
      showLocalMode('اتصال Supabase بارگذاری نشد؛ فعلاً روی این مرورگر (localStorage) ذخیره می‌شود.');
      return;
    }
    client.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') showLocalMode();
      else if (event === 'SIGNED_IN' && nextSession?.user?.id !== session?.user?.id) activateSession(nextSession);
    });
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session) showLocalMode();
    else await activateSession(data.session);
  }
  init();
})();
