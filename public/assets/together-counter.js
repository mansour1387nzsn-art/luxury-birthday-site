/* ============================================================================
 * شمارنده‌ی روزهای با هم (Days Together Counter)
 * - خواندن تاریخ شروع رابطه از جدول public.relationship_settings در Supabase
 *   (مقدار پیش‌فرض ایمن برای حالت آفلاین: ۱۴۰۵/۰۸/۰۴ شمسی = ۲۰۲۶/۱۰/۲۶ میلادی)
 * - محاسبه دقیق اختلاف روزها با JDN و تبدیل تقویم شمسی <-> میلادی با لحاظ سال کبیسه
 * - نمایش سال، ماه و روز شمسی، پیام ویژه سالگرد شمسی/میلادی و پیام یک‌باره نقاط عطف
 * - به‌روزرسانی خودکار هنگام نیمه‌شب و بازگشت به تب در صبح روز بعد
 * ============================================================================ */
(() => {
  'use strict';

  const root = document.getElementById('together-counter');
  if (!root) return;

  // ---------- ثابت‌ها ----------
  const DEFAULT_START_GREG = '2026-10-26'; // معادل ۱۴۰۵/۰۸/۰۴ شمسی
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const SEEN_MILESTONES_KEY = 'mahdieh-together-milestones-v1';
  const DAY_MILESTONES = [100, 200, 300, 500, 1000];

  // ---------- ارجاع به المان‌ها ----------
  const cardEl = root.querySelector('.tc-card');
  const numEl = document.getElementById('tc-days-num');
  const unitEl = document.getElementById('tc-days-unit');
  const breakdownEl = document.getElementById('tc-breakdown');
  const sentenceEl = document.getElementById('tc-sentence');
  const milestoneEl = document.getElementById('tc-milestone');

  // ---------- ابزارهای تبدیل تقویم میلادی <-> جلالی با کبیسه دقیق ----------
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

  function j2d(jy, jm, jd) {
    const r = jalCal(jy);
    return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  }

  function jalaliMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return jalCal(jy).leap === 0 ? 30 : 29;
  }

  function parseIsoDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
    if (!m) return null;
    return { gy: Number(m[1]), gm: Number(m[2]), gd: Number(m[3]) };
  }

  function parseJalaliSlash(str) {
    const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    return { jy: Number(m[1]), jm: Number(m[2]), jd: Number(m[3]) };
  }

  // ---------- قالب‌بندی فارسی ----------
  const faNum = n => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n);
  const faDigits = s => String(s).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const pad2 = n => String(n).padStart(2, '0');
  const formatJalaliFa = j => `${faDigits(j.jy)}/${faDigits(pad2(j.jm))}/${faDigits(pad2(j.jd))}`;

  /**
   * محاسبه دقیق تعداد سال، ماه و روز شمسی بین دو تاریخ (startJ <= todayJ)
   * با در نظر گرفتن طول واقعی ماه‌ها (۳۱ / ۳۰ / ۲۹) و سال کبیسه.
   */
  function diffJalaliYMD(startJ, todayJ) {
    let years = todayJ.jy - startJ.jy;
    let months = todayJ.jm - startJ.jm;
    let days = todayJ.jd - startJ.jd;

    if (days < 0) {
      let prevYear = todayJ.jy;
      let prevMonth = todayJ.jm - 1;
      if (prevMonth < 1) {
        prevMonth = 12;
        prevYear -= 1;
      }
      days += jalaliMonthLength(prevYear, prevMonth);
      months -= 1;
    }
    if (months < 0) {
      months += 12;
      years -= 1;
    }
    return { years, months, days };
  }

  function formatBreakdown({ years, months, days }) {
    const parts = [];
    if (years > 0) parts.push(`${faNum(years)} سال`);
    if (months > 0) parts.push(`${faNum(months)} ماه`);
    if (days > 0) parts.push(`${faNum(days)} روز`);
    return parts.length ? parts.join(' و ') : 'امروز روز اولمونه ✨';
  }

  // ---------- مدیریت نقاط عطف دیده‌شده (هر نقطه فقط یک بار نمایش داده شود) ----------
  function loadSeenMilestones() {
    try {
      const raw = JSON.parse(localStorage.getItem(SEEN_MILESTONES_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch {
      return new Set();
    }
  }
  function saveSeenMilestones(set) {
    try { localStorage.setItem(SEEN_MILESTONES_KEY, JSON.stringify([...set])); } catch {}
  }

  // ---------- وضعیت ----------
  let activeStartIso = DEFAULT_START_GREG;
  let activeStartJalali = null;
  let lastRenderedDayKey = '';
  let midnightTimer = null;
  let dbLoaded = false;

  /**
   * محاسبه کامل وضعیت شمارنده و رندر در صفحه.
   * onlyMarkMilestones = true فقط بعد از اطمینان از تاریخ واقعی دیتابیس فعال می‌شود.
   */
  function renderCounter(allowMarkMilestone) {
    const now = new Date();
    const todayG = { gy: now.getFullYear(), gm: now.getMonth() + 1, gd: now.getDate() };
    const todayDayKey = `${todayG.gy}-${pad2(todayG.gm)}-${pad2(todayG.gd)}`;
    lastRenderedDayKey = todayDayKey;

    const startG = parseIsoDate(activeStartIso) || parseIsoDate(DEFAULT_START_GREG);
    const startJ = activeStartJalali || d2j(g2d(startG.gy, startG.gm, startG.gd));
    const todayJdn = g2d(todayG.gy, todayG.gm, todayG.gd);
    const startJdn = g2d(startG.gy, startG.gm, startG.gd);
    const diffDays = todayJdn - startJdn;
    const todayJ = d2j(todayJdn);

    const startJalaliLabel = formatJalaliFa(startJ);

    // حالت تاریخ شروع در آینده (بدون نمایش عدد منفی)
    if (diffDays < 0) {
      numEl.textContent = 'هنوز شروع نشده';
      numEl.classList.add('is-future');
      unitEl.hidden = true;
      breakdownEl.textContent = '';
      sentenceEl.classList.remove('is-anniversary');
      sentenceEl.textContent = `شروع شمارش از ${startJalaliLabel}`;
      milestoneEl.hidden = true;
      cardEl.classList.remove('is-celebrating');
      return;
    }

    // نمایش عدد اصلی و خط سال/ماه/روز شمسی
    numEl.classList.remove('is-future');
    numEl.textContent = faNum(diffDays);
    unitEl.hidden = false;
    breakdownEl.textContent = formatBreakdown(diffJalaliYMD(startJ, todayJ));

    // بررسی روز سالگرد شمسی یا میلادی
    const isJalaliAnniv = todayJ.jm === startJ.jm && todayJ.jd === startJ.jd && todayJ.jy > startJ.jy;
    const isGregAnniv = todayG.gm === startG.gm && todayG.gd === startG.gd && todayG.gy > startG.gy;
    const jYears = todayJ.jy - startJ.jy;
    const gYears = todayG.gy - startG.gy;

    if (isJalaliAnniv && isGregAnniv) {
      sentenceEl.classList.add('is-anniversary');
      sentenceEl.textContent = `🎉 سالگرد شمسی و میلادی‌مون مبارک! ${faNum(jYears)} سال عاشقانه کنار هم`;
    } else if (isJalaliAnniv) {
      sentenceEl.classList.add('is-anniversary');
      sentenceEl.textContent = `🎉 سالگرد شمسی‌مون مبارک! ${faNum(jYears)} سال با هم بودن از ${startJalaliLabel}`;
    } else if (isGregAnniv) {
      sentenceEl.classList.add('is-anniversary');
      sentenceEl.textContent = `🎉 سالگرد میلادی‌مون مبارک! ${faNum(gYears)} سال قشنگ کنار هم`;
    } else {
      sentenceEl.classList.remove('is-anniversary');
      sentenceEl.textContent = `از ${startJalaliLabel} تا امروز با هم هستیم`;
    }

    // بررسی نقاط عطف (۱۰۰، ۲۰۰، ۳۰۰، ۵۰۰، ۱۰۰۰ روز و سالگردها) — هرکدام فقط یک بار
    let milestone = null;
    if (DAY_MILESTONES.includes(diffDays)) {
      milestone = { key: `days-${diffDays}`, text: `✨ مبارک‌مون باشه! امروز به ${faNum(diffDays)} روز با هم بودن رسیدیم.` };
    } else if (isJalaliAnniv) {
      milestone = { key: `j-anniv-${jYears}`, text: `💗 ${faNum(jYears)} سالگی رابطه‌مون مبارک!` };
    } else if (isGregAnniv) {
      milestone = { key: `g-anniv-${gYears}`, text: `💗 ${faNum(gYears)} سال از شروع قصه‌مون گذشت!` };
    }

    const seen = loadSeenMilestones();
    if (milestone && allowMarkMilestone && !seen.has(milestone.key)) {
      milestoneEl.textContent = milestone.text;
      milestoneEl.hidden = false;
      cardEl.classList.remove('is-celebrating');
      void cardEl.offsetWidth;
      cardEl.classList.add('is-celebrating');
      seen.add(milestone.key);
      saveSeenMilestones(seen);
    } else {
      milestoneEl.hidden = true;
      cardEl.classList.remove('is-celebrating');
    }
  }

  // ---------- زمان‌بندی به‌روزرسانی دقیق در نیمه‌شب ----------
  function scheduleMidnightRefresh() {
    if (midnightTimer) clearTimeout(midnightTimer);
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 150);
    const ms = Math.max(1000, nextMidnight.getTime() - now.getTime());
    midnightTimer = setTimeout(() => {
      renderCounter(dbLoaded);
      scheduleMidnightRefresh();
    }, ms);
  }

  // ---------- خواندن تاریخ شروع از Supabase ----------
  async function loadStartDateFromSupabase() {
    const client = window.supabaseClient;
    if (!client) {
      dbLoaded = true;
      renderCounter(true);
      return;
    }
    try {
      const { data, error } = await client
        .from('relationship_settings')
        .select('start_date,start_jalali')
        .eq('workspace_id', WORKSPACE_ID)
        .maybeSingle();
      if (!error && data?.start_date) {
        activeStartIso = String(data.start_date).slice(0, 10);
        const parsedG = parseIsoDate(activeStartIso);
        const parsedJ = parseJalaliSlash(data.start_jalali);
        // تنها اگر تاریخ شمسی معتبر و مطابق میلادی ذخیره شده باشد استفاده می‌کنیم
        if (parsedG && parsedJ && j2d(parsedJ.jy, parsedJ.jm, parsedJ.jd) === g2d(parsedG.gy, parsedG.gm, parsedG.gd)) {
          activeStartJalali = parsedJ;
        } else {
          activeStartJalali = null;
        }
      }
    } catch {
      // در صورت قطعی شبکه از تاریخ پیش‌فرض ۱۴۰۵/۰۸/۰۴ استفاده می‌شود
    } finally {
      dbLoaded = true;
      renderCounter(true);
    }
  }

  // هنگام بازگشت کاربر به تب (مثلاً صبح روز بعد)، اگر تاریخ عوض شده به‌روزرسانی کن
  function checkDateChange() {
    const now = new Date();
    const key = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    if (key !== lastRenderedDayKey) {
      renderCounter(dbLoaded);
      scheduleMidnightRefresh();
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkDateChange();
  });
  window.addEventListener('focus', checkDateChange);

  // رندر اولیه سریع با تاریخ پیش‌فرض، سپس همگام‌سازی زنده از Supabase
  renderCounter(false);
  scheduleMidnightRefresh();
  loadStartDateFromSupabase();
})();
