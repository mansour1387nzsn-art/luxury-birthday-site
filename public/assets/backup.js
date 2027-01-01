/* ============================================================================
 * پشتیبان‌گیری کامل (Full Backup & Restore)
 * - خروجی یکپارچه JSON با نام backup-YYYY-MM-DD.json شامل فیلد version و تاریخ ساخت
 * - پوشش همه‌ی کلیدهای محلی سایت (از جمله یادآوری‌ها، تم و تاریخچه‌ها) و جداول Supabase
 *   بدون ذخیره توکن‌های نشست احراز هویت (sb-*)
 * - پیش‌نمایش جدولی قبل از بازگردانی + ادغام بر اساس id یا جایگزینی با پشتیبان خودکار قبلی
 * - تأیید دومرحله‌ای برای همه‌ی عملیات حساس (بازگردانی، جایگزینی، حذف کامل)
 * - هشدار حجم نزدیک سقف مرورگر + ابزار فشرده‌سازی عکس base64 قبل از ذخیره
 * - بدون هیچ‌گونه console.log از محتوای داده‌ها
 * ============================================================================ */
(() => {
  'use strict';

  const BACKUP_VERSION = 1;
  const LAST_BACKUP_KEY = 'mahdieh-backup-last-v1';
  const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // سقف متداول localStorage (~5 MB)
  const WARN_RATIO = 0.75;
  const MONTHLY_MS = 30 * 24 * 60 * 60 * 1000;
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';

  const KNOWN_LOCAL_LABELS = {
    'mahdieh-theme-v1': 'تم سایت',
    'mahdieh-mood-actor-v1': 'هویت فعال (ماهی / کوروش)',
    'mahdieh-daily-mood-v1': 'مود روزانه (محلی)',
    'mahdieh-mood-reminder-v1': 'تنظیمات یادآور مود',
    'mahdieh-our-rules-v1': 'قانون‌هامون (محلی)',
    'mahdieh-media-list-v1': 'فیلم و کتاب ما (محلی)',
    'mahdieh-shared-playlist-v1': 'پلی‌لیست ما (محلی)',
    'mahdieh-daily-draft-v1': 'پیش‌نویس حرف‌های روزانه',
    'mahdieh-date-ideas-v1': 'ایده‌های قرار دیت (محلی)',
    'mahdieh-global-search-recent-v1': 'آخرین جستجوها',
    'mahdieh-together-milestones-v1': 'نقاط عطف دیده‌شده شمارنده',
    'mahdieh-reminders-push-v1': 'تنظیم اعلان مرورگر یادآوری‌ها',
    'mahdieh-music': 'تنظیمات موزیک‌پلیر',
    'mahdieh-backup-last-v1': 'تاریخ آخرین پشتیبان‌گیری'
  };

  // کلیدهای موقت و وابسته به هر دستگاه که نباید بین مرورگرها پشتیبان‌گیری/بازگردانی شوند
  const EXCLUDED_LOCAL_KEYS = new Set([
    'mahdieh-reminders-email-v1',
    'mahdieh-reminders-notified-v1'
  ]);

  // ترتیب جدول‌ها مهم است: جدول والد (memories) قبل از جدول فرزند (photos) قرار می‌گیرد
  // تا در بازگردانی، حذف به صورت معکوس (فرزند ← والد) و درج به صورت رو به جلو (والد ← فرزند) انجام شود.
  // جدول push_subscriptions عمداً در بکاپ نیست چون endpoint هر مرورگر فقط متعلق به همان دستگاه است.
  const SUPABASE_TABLES = [
    { name: 'memories', label: 'دفتر خاطرات', writable: true },
    { name: 'photos', label: 'اطلاعات عکس‌های خاطرات', writable: true },
    { name: 'videos', label: 'اطلاعات ویدیوها', writable: true },
    { name: 'free_notes', label: 'حرف‌های روزانه', writable: true },
    { name: 'wishes', label: 'آرزوهای مشترک', writable: true },
    { name: 'date_ideas', label: 'ایده‌های قرار دیت', writable: true },
    { name: 'daily_moods', label: 'مود روزانه', writable: true, onConflict: 'workspace_id,entry_date,person' },
    { name: 'our_rules', label: 'قانون‌هامون', writable: true },
    { name: 'media_items', label: 'فیلم و کتاب ما', writable: true },
    { name: 'playlist_tracks', label: 'پلی‌لیست ما', writable: true },
    { name: 'events', label: 'رویدادهای یادآوری', writable: true },
    { name: 'reminder_log', label: 'تاریخچه ارسال یادآوری', writable: false },
    { name: 'relationship_settings', label: 'تاریخ شروع رابطه', writable: true, onConflict: 'workspace_id' },
    { name: 'calendar_events', label: 'تقویم', writable: true },
    { name: 'timeline', label: 'تایم‌لاین خاطرات', writable: true },
    { name: 'future_messages', label: 'نامه‌های زمان‌بندی‌شده', writable: true },
    { name: 'journal_entries', label: 'ژورنال', writable: true },
    { name: 'shared_messages', label: 'پیام‌های مشترک', writable: true },
    { name: 'songs', label: 'آهنگ‌های قبلی', writable: true }
  ];

  // ---------- ابزارهای کمکی خالص (قابل تست بدون مرورگر) ----------
  const faNum = n => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n);
  const faDateTime = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'medium', timeStyle: 'short' });
  const pad2 = n => String(n).padStart(2, '0');
  const todayFileName = () => {
    const d = new Date();
    return `backup-${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}.json`;
  };
  const isSiteKey = k => typeof k === 'string' && k.startsWith('mahdieh-') && !k.startsWith('sb-');
  const isBackupLocalKey = k => isSiteKey(k) && !EXCLUDED_LOCAL_KEYS.has(k);

  function formatBytes(bytes) {
    if (bytes < 1024) return `${faNum(bytes)} بایت`;
    if (bytes < 1024 * 1024) return `${faNum(Math.round(bytes / 1024))} کیلوبایت`;
    return `${new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(bytes / (1024 * 1024))} مگابایت`;
  }

  function itemIdentity(row, fallbackIdx) {
    if (row && typeof row === 'object') {
      if (row.id !== undefined && row.id !== null && row.id !== '') return `id:${row.id}`;
      if (row.date && row.person) return `dp:${row.date}__${row.person}`;
      if (row.entry_date && row.person) return `dp:${row.entry_date}__${row.person}`;
      if (row.seed_id !== undefined && row.seed_id !== null) return `seed:${row.seed_id}`;
    }
    return `raw:${fallbackIdx}:${JSON.stringify(row)}`;
  }

  /** ادغام دو آرایه بر اساس id بدون ایجاد مورد تکراری */
  function mergeArrayById(existingArr, incomingArr) {
    const map = new Map();
    (Array.isArray(existingArr) ? existingArr : []).forEach((item, idx) => {
      map.set(itemIdentity(item, `old-${idx}`), item);
    });
    (Array.isArray(incomingArr) ? incomingArr : []).forEach((item, idx) => {
      map.set(itemIdentity(item, `new-${idx}`), item);
    });
    return [...map.values()];
  }

  /** اعتبارسنجی دقیق ساختار فایل پشتیبان بدون تغییر داده‌های فعلی */
  function validateBackupObject(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'ساختار فایل JSON معتبر نیست.' };
    }
    if (typeof parsed.version !== 'number') {
      return { ok: false, error: 'فیلد version در فایل پشتیبان وجود ندارد.' };
    }
    if (parsed.version > BACKUP_VERSION || parsed.version < 1) {
      return { ok: false, error: `نسخه‌ی فایل (${faNum(parsed.version)}) با نسخه‌ی فعلی سایت (${faNum(BACKUP_VERSION)}) سازگار نیست.` };
    }
    const ls = parsed.localStorage && typeof parsed.localStorage === 'object' && !Array.isArray(parsed.localStorage) ? parsed.localStorage : {};
    const sb = parsed.supabase && typeof parsed.supabase === 'object' && !Array.isArray(parsed.supabase) ? parsed.supabase : {};
    if (!Object.keys(ls).length && !Object.keys(sb).length) {
      return { ok: false, error: 'این فایل هیچ بخش قابل بازگردانی ندارد.' };
    }
    return { ok: true, localStorage: ls, supabase: sb };
  }

  /** محاسبه خلاصه جدولی پیش‌نمایش فایل پشتیبان */
  function summarizeBackup(validated) {
    const rows = [];
    let totalItems = 0;

    for (const [k, val] of Object.entries(validated.localStorage)) {
      if (!isBackupLocalKey(k)) continue;
      const count = Array.isArray(val) ? val.length : (val !== null && val !== undefined && val !== '' ? 1 : 0);
      totalItems += count;
      rows.push({ label: KNOWN_LOCAL_LABELS[k] || k, source: 'مرورگر', count });
    }
    for (const [tbl, val] of Object.entries(validated.supabase)) {
      if (!Array.isArray(val)) continue;
      const def = SUPABASE_TABLES.find(t => t.name === tbl);
      if (!def) continue;
      totalItems += val.length;
      rows.push({ label: def.label, source: 'Supabase', count: val.length });
    }
    return { rows, sections: rows.length, totalItems };
  }

  /** فشرده‌سازی عکس به base64 کم‌حجم قبل از ذخیره در مرورگر */
  async function compressImageFile(file, maxDim = 1280, quality = 0.78) {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('image_load_failed'));
        el.src = imgUrl;
      });
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/webp', quality);
      return {
        dataUrl,
        originalBytes: file.size,
        compressedBytes: Math.round((dataUrl.length * 3) / 4)
      };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  // API عمومی برای سایر بخش‌ها و تست
  window.SiteBackup = {
    version: BACKUP_VERSION,
    validate: validateBackupObject,
    summarize: summarizeBackup,
    mergeArrayById,
    compressImageFile
  };

  if (document.body.dataset.page !== 'backup') return;

  // ---------- ارجاع به المان‌های صفحه ----------
  const $ = id => document.getElementById(id);
  const statusEl = $('bk-status');
  const syncBar = $('bk-sync-bar');
  const syncText = $('bk-sync-text');
  const lastBackupEl = $('bk-last-backup');
  const openAuthBtn = $('bk-open-auth');
  const logoutBtn = $('bk-logout');
  const authPanel = $('bk-auth-panel');
  const authForm = $('bk-auth-form');
  const authEmail = $('bk-auth-email');
  const authPassword = $('bk-auth-password');
  const authError = $('bk-auth-error');
  const authSubmit = $('bk-auth-submit');
  const authClose = $('bk-auth-close');
  const localOnlyBanner = $('bk-local-only-banner');
  const bannerLoginBtn = $('bk-banner-login');

  const monthlyBanner = $('bk-monthly-banner');
  const monthlyText = $('bk-monthly-text');
  const bannerExportBtn = $('bk-banner-export');

  const quotaLabel = $('bk-quota-label');
  const meter = $('bk-meter');
  const meterFill = $('bk-meter-fill');
  const quotaWarn = $('bk-quota-warn');

  const exportBtn = $('bk-export-btn');
  const clearLocalBtn = $('bk-clear-local-btn');
  const fileInput = $('bk-file-input');
  const fileNameEl = $('bk-file-name');
  const previewEl = $('bk-preview');
  const previewSummary = $('bk-preview-summary');
  const previewWarn = $('bk-preview-warn');
  const previewBody = $('bk-preview-body');
  const mergeBtn = $('bk-merge-btn');
  const replaceBtn = $('bk-replace-btn');
  const cancelPreviewBtn = $('bk-cancel-preview');

  const compressInput = $('bk-compress-input');
  const compressResult = $('bk-compress-result');

  const confirmBackdrop = $('bk-confirm-backdrop');
  const confirmTitle = $('bk-confirm-title');
  const confirmText = $('bk-confirm-text');
  const confirmOk = $('bk-confirm-ok');
  const confirmCancel = $('bk-confirm-cancel');

  const client = window.supabaseClient;
  let session = null;
  let memberReady = false;
  let pendingBackup = null;
  let pendingAction = null;
  let confirmStep = 0;

  function announce(msg, isError = false) {
    statusEl.textContent = msg;
    statusEl.dataset.error = String(isError);
  }
  function setAuthError(msg = '') {
    authError.textContent = msg;
    authError.hidden = !msg;
  }
  function updatePreviewWarning() {
    if (!pendingBackup) {
      previewWarn.hidden = true;
      return;
    }
    const hasSupabaseData = SUPABASE_TABLES.some(t => t.writable && Array.isArray(pendingBackup.supabase[t.name]) && pendingBackup.supabase[t.name].length > 0);
    if (hasSupabaseData && !memberReady) {
      previewWarn.hidden = false;
      previewWarn.textContent = 'هشدار: این فایل شامل داده‌های Supabase (مثل یادآوری‌ها و خاطرات) است، اما الان وارد حساب مشترک نشدی؛ اگر الان بازگردانی کنی فقط داده‌های مرورگر برمی‌گردند.';
    } else {
      previewWarn.hidden = true;
    }
  }

  // ---------- خواندن همه‌ی داده‌های محلی (بدون توکن‌های احراز هویت و کلیدهای موقت دستگاه) ----------
  function collectLocalSnapshot() {
    const data = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!isBackupLocalKey(k)) continue;
        const raw = localStorage.getItem(k);
        try { data[k] = JSON.parse(raw); } catch { data[k] = raw; }
      }
    } catch {}
    return data;
  }

  function updateQuotaUI() {
    let bytes = 0;
    let hasLargeBase64 = false;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        const v = localStorage.getItem(k) || '';
        bytes += (k.length + v.length) * 2;
        if (v.includes('data:image/') && v.length > 150000) hasLargeBase64 = true;
      }
    } catch {}
    const pct = Math.min(100, Math.round((bytes / STORAGE_QUOTA_BYTES) * 100));
    quotaLabel.textContent = `${formatBytes(bytes)} از ۵ مگابایت (${faNum(pct)}٪)`;
    meter.setAttribute('aria-valuenow', String(pct));
    meterFill.style.width = `${Math.max(pct, bytes ? 2 : 0)}%`;
    meterFill.classList.toggle('is-warn', pct >= 75 && pct < 90);
    meterFill.classList.toggle('is-danger', pct >= 90);
    if (pct >= 75 || hasLargeBase64) {
      quotaWarn.hidden = false;
      quotaWarn.textContent = hasLargeBase64
        ? 'هشدار: داده عکس base64 حجیم در مرورگر پیدا شد. بهتر است قبل از ذخیره فشرده شود یا پشتیبان گرفته شود.'
        : 'هشدار: حجم ذخیره‌سازی مرورگر به سقف ۵ مگابایت نزدیک شده است. حتماً فایل پشتیبان کامل دانلود کن.';
    } else {
      quotaWarn.hidden = true;
    }
  }

  function updateMonthlyBanner() {
    let lastIso = null;
    try { lastIso = localStorage.getItem(LAST_BACKUP_KEY); } catch {}
    if (!lastIso) {
      lastBackupEl.textContent = 'هنوز پشتیبانی در این مرورگر ثبت نشده';
      monthlyBanner.hidden = false;
      monthlyText.textContent = 'یادآور ماهانه: هنوز فایل پشتیبان کامل دانلود نکردی؛ بهتره الان یک نسخه ذخیره کنی.';
      return;
    }
    const lastMs = Date.parse(lastIso);
    lastBackupEl.textContent = Number.isNaN(lastMs) ? '' : `آخرین پشتیبان: ${faDateTime.format(new Date(lastMs))}`;
    if (!Number.isNaN(lastMs) && Date.now() - lastMs >= MONTHLY_MS) {
      monthlyBanner.hidden = false;
      monthlyText.textContent = 'یادآور ماهانه: بیش از یک ماه از آخرین پشتیبان‌گیری گذشته؛ وقت یه پشتیبان تازه است.';
    } else {
      monthlyBanner.hidden = true;
    }
  }

  async function collectSupabaseSnapshot() {
    if (!memberReady || !client) return { data: {}, failed: [], tablesOk: 0, rowCount: 0 };
    const data = {};
    const failed = [];
    let tablesOk = 0;
    let rowCount = 0;
    await Promise.all(SUPABASE_TABLES.map(async t => {
      try {
        const { data: rows, error } = await client.from(t.name).select('*').eq('workspace_id', WORKSPACE_ID);
        if (error || !Array.isArray(rows)) {
          failed.push(t.label);
          return;
        }
        data[t.name] = rows;
        tablesOk++;
        rowCount += rows.length;
      } catch {
        failed.push(t.label);
      }
    }));
    return { data, failed, tablesOk, rowCount };
  }

  function triggerDownload(payload) {
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = todayFileName();
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  async function downloadFullBackup(updateTimestamp = true) {
    const localSnapshot = collectLocalSnapshot();
    const sbResult = await collectSupabaseSnapshot();
    const payload = {
      version: BACKUP_VERSION,
      app: 'luxury-birthday-site',
      createdAt: new Date().toISOString(),
      localStorage: localSnapshot,
      supabase: sbResult.data
    };
    triggerDownload(payload);
    const isComplete = memberReady && sbResult.failed.length === 0;
    if (updateTimestamp && isComplete) {
      try { localStorage.setItem(LAST_BACKUP_KEY, payload.createdAt); } catch {}
      updateMonthlyBanner();
      updateQuotaUI();
    }
    return {
      payload,
      localCount: Object.keys(localSnapshot).length,
      sbResult,
      isComplete
    };
  }

  // ---------- بازگردانی و تأیید دومرحله‌ای ----------
  function openConfirm(title, message, actionFn) {
    confirmStep = 1;
    pendingAction = actionFn;
    confirmTitle.textContent = title;
    confirmText.textContent = `${message} (مرحله ۱ از ۲)`;
    confirmOk.textContent = 'ادامه به تأیید نهایی';
    confirmBackdrop.hidden = false;
    confirmCancel.focus();
  }
  function closeConfirm() {
    confirmStep = 0;
    pendingAction = null;
    confirmBackdrop.hidden = true;
  }

  async function applyRestore(mode) {
    if (!pendingBackup) return;
    if (mode === 'replace') {
      // قبل از هر جایگزینی، یک پشتیبان خودکار از وضعیت فعلی دانلود می‌شود
      await downloadFullBackup(false);
    }

    // ۱) بازگردانی کلیدهای localStorage (بدون دست زدن به توکن‌های نشست و کلیدهای موقت دستگاه)
    if (mode === 'replace') {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (isBackupLocalKey(k)) toRemove.push(k);
      }
      toRemove.forEach(k => localStorage.removeItem(k));
    }
    for (const [k, incomingVal] of Object.entries(pendingBackup.localStorage)) {
      if (!isBackupLocalKey(k)) continue;
      if (mode === 'merge' && Array.isArray(incomingVal)) {
        let cur = [];
        try { const parsed = JSON.parse(localStorage.getItem(k) || '[]'); if (Array.isArray(parsed)) cur = parsed; } catch {}
        localStorage.setItem(k, JSON.stringify(mergeArrayById(cur, incomingVal)));
      } else {
        localStorage.setItem(k, typeof incomingVal === 'string' ? incomingVal : JSON.stringify(incomingVal));
      }
    }

    // ۲) بازگردانی جداول Supabase با ترتیب امن کلید خارجی و بررسی دقیق خطاها
    const failedTables = [];
    const failedDeleteNames = new Set();
    let restoredTables = 0;
    const hasSupabaseBackup = SUPABASE_TABLES.some(
      t => t.writable && Array.isArray(pendingBackup.supabase[t.name]) && pendingBackup.supabase[t.name].length > 0
    );

    if (memberReady && client) {
      const writableToRestore = SUPABASE_TABLES.filter(
        t => t.writable && Array.isArray(pendingBackup.supabase[t.name]) && pendingBackup.supabase[t.name].length > 0
      );

      if (mode === 'replace') {
        // حذف معکوس (فرزند قبل از والد، مثلاً photos قبل از memories)
        for (const tbl of [...writableToRestore].reverse()) {
          const { error: delErr } = await client.from(tbl.name).delete().eq('workspace_id', WORKSPACE_ID);
          if (delErr) {
            failedDeleteNames.add(tbl.name);
            failedTables.push(`${tbl.label} (حذف)`);
          }
        }
      }

      // درج/به‌روزرسانی رو به جلو (والد قبل از فرزند، مثلاً memories قبل از photos)
      for (const tbl of writableToRestore) {
        if (failedDeleteNames.has(tbl.name)) continue;
        const rows = pendingBackup.supabase[tbl.name];
        const conflictTarget = mode === 'merge' && tbl.onConflict ? tbl.onConflict : 'id';
        const normalizedRows = rows.map(r => {
          const copy = { ...r, workspace_id: WORKSPACE_ID };
          if (session?.user?.id && 'author_id' in copy) copy.author_id = session.user.id;
          if (conflictTarget !== 'id') delete copy.id;
          return copy;
        });
        const { error: upErr } = await client.from(tbl.name).upsert(normalizedRows, { onConflict: conflictTarget });
        if (upErr) {
          failedTables.push(tbl.label);
        } else {
          restoredTables++;
        }
      }
    }

    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('gs:data-changed'));
    }
    pendingBackup = null;
    previewEl.hidden = true;
    previewWarn.hidden = true;
    fileInput.value = '';
    fileNameEl.textContent = 'هیچ فایلی انتخاب نشده';
    updateQuotaUI();
    updateMonthlyBanner();

    if (failedTables.length) {
      announce(`بازگردانی با خطا در این بخش‌ها متوقف/ناقص شد: ${failedTables.join('، ')}. فایل پشتیبان خودکار قبلی را نگه دار.`, true);
      return;
    }
    if (hasSupabaseBackup && !memberReady) {
      announce('فقط داده‌های مرورگر بازگردانی شدند؛ برای بازگردانی جداول Supabase ابتدا با ایمیل مشترک وارد شو و دوباره فایل را انتخاب کن.', true);
      return;
    }
    announce(mode === 'replace'
      ? `بازگردانی کامل (${faNum(restoredTables)} جدول Supabase + داده‌های مرورگر) انجام شد و یک نسخه پشتیبان از وضعیت قبلی دانلود گردید.`
      : `ادغام داده‌ها (${faNum(restoredTables)} جدول Supabase + داده‌های مرورگر) با موفقیت انجام شد.`);
  }

  function clearAllLocalData() {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (isBackupLocalKey(k)) toRemove.push(k);
    }
    toRemove.forEach(k => localStorage.removeItem(k));
    updateQuotaUI();
    updateMonthlyBanner();
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('gs:data-changed'));
    }
    announce('همه‌ی داده‌های محلی مرورگر پاک شدند.');
  }

  // ---------- رویدادها ----------
  const handleExport = async () => {
    exportBtn.disabled = true;
    try {
      const res = await downloadFullBackup(true);
      if (!memberReady) {
        announce(`فایل ${todayFileName()} با ${faNum(res.localCount)} کلید محلی دانلود شد (چون وارد حساب مشترک نشدی، جداول Supabase داخل فایل نیستند).`, true);
      } else if (res.sbResult.failed.length) {
        announce(`فایل ${todayFileName()} دانلود شد اما خواندن این جداول خطا داد: ${res.sbResult.failed.join('، ')}. دوباره امتحان کن.`, true);
      } else {
        announce(`فایل پشتیبان کامل ${todayFileName()} دانلود شد (${faNum(res.sbResult.rowCount)} ردیف از ${faNum(res.sbResult.tablesOk)} جدول Supabase + ${faNum(res.localCount)} کلید مرورگر).`);
      }
    } catch {
      announce('ساخت فایل پشتیبان الان ممکن نشد.', true);
    } finally {
      exportBtn.disabled = false;
    }
  };
  exportBtn.addEventListener('click', handleExport);
  bannerExportBtn.addEventListener('click', handleExport);

  const openLoginPanel = () => {
    authPanel.hidden = false;
    setAuthError();
    authEmail.focus();
  };
  openAuthBtn.addEventListener('click', openLoginPanel);
  bannerLoginBtn.addEventListener('click', openLoginPanel);
  authClose.addEventListener('click', () => {
    authPanel.hidden = true;
    setAuthError();
  });
  authForm.addEventListener('submit', async e => {
    e.preventDefault();
    setAuthError();
    authSubmit.disabled = true;
    try {
      const { error } = await client.auth.signInWithPassword({
        email: authEmail.value.trim(),
        password: authPassword.value
      });
      if (error) throw error;
      authForm.reset();
      authPanel.hidden = true;
      announce('با موفقیت وارد حساب مشترک شدی؛ الان پشتیبان شامل همه‌ی جداول Supabase است.');
    } catch {
      setAuthError('ایمیل مشترک یا رمز عبور اشتباه است.');
    } finally {
      authSubmit.disabled = false;
    }
  });
  logoutBtn.addEventListener('click', async () => {
    if (window.ReminderPush) {
      await window.ReminderPush.unsubscribeAndDelete(client, true);
      window.ReminderPush.clearSavedState();
    }
    if (client) await client.auth.signOut();
    announce('از حساب خارج شدی؛ تا قبل از ورود مجدد فقط داده‌های محلی پشتیبان‌گیری می‌شوند.');
  });

  fileInput.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    fileNameEl.textContent = file.name;
    try {
      const parsed = JSON.parse(await file.text());
      const validated = validateBackupObject(parsed);
      if (!validated.ok) {
        pendingBackup = null;
        previewEl.hidden = true;
        previewWarn.hidden = true;
        announce(validated.error, true);
        return;
      }
      pendingBackup = validated;
      const summary = summarizeBackup(validated);
      previewSummary.textContent = `این فایل شامل ${faNum(summary.totalItems)} آیتم در ${faNum(summary.sections)} بخش است.`;
      previewBody.replaceChildren();
      summary.rows.forEach(r => {
        const tr = document.createElement('tr');
        const td1 = document.createElement('td'); td1.textContent = r.label;
        const td2 = document.createElement('td'); td2.textContent = r.source;
        const td3 = document.createElement('td'); td3.textContent = faNum(r.count);
        tr.append(td1, td2, td3);
        previewBody.append(tr);
      });
      updatePreviewWarning();
      previewEl.hidden = false;
      announce('فایل بررسی شد؛ قبل از بازگردانی جدول پیش‌نمایش را ببین.');
    } catch {
      pendingBackup = null;
      previewEl.hidden = true;
      previewWarn.hidden = true;
      announce('فایل معیوب است یا فرمت JSON ندارد؛ هیچ تغییری در داده‌های فعلی اعمال نشد.', true);
    }
  });

  mergeBtn.addEventListener('click', () => {
    openConfirm(
      'تأیید ادغام داده‌ها',
      'آیتم‌های جدید با داده‌های فعلی ادغام می‌شوند و موارد تکراری به‌روزرسانی می‌شوند.',
      () => applyRestore('merge')
    );
  });
  replaceBtn.addEventListener('click', () => {
    openConfirm(
      'تأیید جایگزین کردن کل داده‌ها',
      'تمام داده‌های فعلی جایگزین می‌شوند. قبل از جایگزینی یک نسخه پشتیبان از وضعیت فعلی به‌صورت خودکار دانلود خواهد شد.',
      () => applyRestore('replace')
    );
  });
  clearLocalBtn.addEventListener('click', () => {
    openConfirm(
      'حذف کامل داده‌های محلی',
      'تمام داده‌های محلی مرورگر (به‌جز داده‌های سرور Supabase و کلیدهای موقت ورود) پاک می‌شوند.',
      async () => clearAllLocalData()
    );
  });
  cancelPreviewBtn.addEventListener('click', () => {
    pendingBackup = null;
    previewEl.hidden = true;
    previewWarn.hidden = true;
    fileInput.value = '';
    fileNameEl.textContent = 'هیچ فایلی انتخاب نشده';
  });

  confirmOk.addEventListener('click', async () => {
    if (confirmStep === 1) {
      confirmStep = 2;
      confirmText.textContent = 'آخرین تأیید (مرحله ۲ از ۲): مطمئنی که این عملیات انجام شود؟';
      confirmOk.textContent = 'بله، اجرا کن';
      return;
    }
    const fn = pendingAction;
    closeConfirm();
    if (fn) {
      try { await fn(); } catch { announce('انجام عملیات با خطا متوقف شد؛ داده‌ها بررسی شوند.', true); }
    }
  });
  confirmCancel.addEventListener('click', closeConfirm);
  confirmBackdrop.addEventListener('click', e => { if (e.target === confirmBackdrop) closeConfirm(); });

  compressInput.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressResult.textContent = 'در حال فشرده‌سازی…';
    try {
      const res = await compressImageFile(file);
      const savedPct = Math.max(0, Math.round((1 - res.compressedBytes / Math.max(1, res.originalBytes)) * 100));
      compressResult.textContent = `حجم اصلی: ${formatBytes(res.originalBytes)} ← پس از فشرده‌سازی: ${formatBytes(res.compressedBytes)} (${faNum(savedPct)}٪ کاهش)`;
    } catch {
      compressResult.textContent = 'فشرده‌سازی این فایل ممکن نشد.';
    }
  });

  async function applySession(nextSession) {
    session = nextSession;
    memberReady = false;
    syncBar.classList.remove('is-connected');
    if (!client) {
      syncText.textContent = 'حالت محلی — اتصال Supabase در دسترس نیست.';
      openAuthBtn.hidden = true;
      logoutBtn.hidden = true;
      localOnlyBanner.hidden = false;
      updatePreviewWarning();
      return;
    }
    if (!session) {
      syncText.textContent = 'حالت محلی — برای شامل شدن جداول Supabase با ایمیل مشترک وارد شو.';
      openAuthBtn.hidden = false;
      logoutBtn.hidden = true;
      localOnlyBanner.hidden = false;
      updatePreviewWarning();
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
        syncText.textContent = 'این حساب عضو فضای مشترک نیست؛ فقط داده‌های محلی پشتیبان‌گیری می‌شوند.';
        localOnlyBanner.hidden = false;
        updatePreviewWarning();
        return;
      }
      memberReady = true;
      localOnlyBanner.hidden = true;
      authPanel.hidden = true;
      syncBar.classList.add('is-connected');
      syncText.textContent = `متصل به ایمیل مشترک (${session.user.email}) — پشتیبان شامل ۱۹ جدول Supabase و داده‌های مرورگر است.`;
      updatePreviewWarning();
    } catch {
      syncText.textContent = 'حالت محلی — ارتباط با Supabase برقرار نشد.';
      localOnlyBanner.hidden = false;
      updatePreviewWarning();
    }
  }

  updateQuotaUI();
  updateMonthlyBanner();
  if (client) {
    client.auth.getSession().then(({ data }) => applySession(data?.session || null));
    client.auth.onAuthStateChange((_ev, s) => applySession(s || null));
  } else {
    applySession(null);
  }
})();
