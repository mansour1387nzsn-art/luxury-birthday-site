/* ============================================================================
 * مدیریت تم‌های سایت (Theme Switcher)
 * - دو بخش: «پیش‌فرض» (روشن، تاریک، طبق سیستم) و «تم‌های ویژه» (۱۰ تم کامل)
 * - بدون انتخابگر شش‌رنگ تأکید (هر تم ویژه پالت تأکید اختصاصی خودش را دارد)
 * - به‌روزرسانی خودکار <meta name="theme-color"> با مقدار --bg تم فعال
 * - پشتیبانی کامل از کیبورد (Tab، کلیدهای جهت‌نما، Enter/Space، Esc) و aria-label
 * ============================================================================ */
(() => {
  'use strict';

  const STORAGE_KEY = 'mahdieh-theme-v1';

  const DEFAULT_OPTIONS = [
    { id: 'light', name: 'روشن', modeLabel: 'پیش‌فرض', mode: 'light', dots: ['#f8f3ff', '#b83276', '#4c82c3'] },
    { id: 'dark', name: 'تاریک', modeLabel: 'پیش‌فرض', mode: 'dark', dots: ['#07061a', '#ff6b9d', '#60a5fa'] },
    { id: 'system', name: 'طبق سیستم', modeLabel: 'خودکار', mode: 'auto', dots: ['#07061a', '#c084fc', '#f8f3ff'] }
  ];

  const SPECIAL_THEMES = [
    { id: 'rose', name: 'رز عاشقانه', mode: 'light', bg: '#FFF6F7', primary: '#C2185B', accent: '#F48FB1' },
    { id: 'paris-night', name: 'شب پاریس', mode: 'dark', bg: '#1B1424', primary: '#E8A0BF', accent: '#C9A0FF' },
    { id: 'desert-sunset', name: 'غروب کویری', mode: 'light', bg: '#FFF4E6', primary: '#B84A1C', accent: '#F2B65B' },
    { id: 'rainforest', name: 'جنگل بارونی', mode: 'dark', bg: '#111A16', primary: '#7FC8A9', accent: '#C7E9A0' },
    { id: 'calm-ocean', name: 'اقیانوس آرام', mode: 'light', bg: '#EEF6FA', primary: '#1F6F9F', accent: '#7EC8E3' },
    { id: 'autumn-cafe', name: 'کافه‌ی پاییزی', mode: 'light', bg: '#F7F0E8', primary: '#7A4A2A', accent: '#C8A27A' },
    { id: 'neon-city', name: 'نئون شهری', mode: 'dark', bg: '#0B0B14', primary: '#FF2E88', accent: '#00E5FF' },
    { id: 'galaxy', name: 'شب کهکشانی', mode: 'dark', bg: '#0D1330', primary: '#F7C873', accent: '#8E7CFF' },
    { id: 'lilac', name: 'یاس و لاوندر', mode: 'light', bg: '#F6F2FB', primary: '#7B4FB0', accent: '#C9B3E6' },
    { id: 'luxury-gold', name: 'طلایی لاکچری', mode: 'dark', bg: '#0F0F0F', primary: '#D4AF37', accent: '#F5E6B3' }
  ];

  const ALL_BY_ID = new Map([
    ...DEFAULT_OPTIONS.map(t => [t.id, t]),
    ...SPECIAL_THEMES.map(t => [t.id, t])
  ]);
  const BG_BY_RESOLVED = {
    dark: '#07061a',
    light: '#f8f3ff',
    ...Object.fromEntries(SPECIAL_THEMES.map(t => [t.id, t.bg]))
  };
  const MODE_BY_RESOLVED = {
    dark: 'dark',
    light: 'light',
    ...Object.fromEntries(SPECIAL_THEMES.map(t => [t.id, t.mode]))
  };

  function getSavedPref() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      if (v && ALL_BY_ID.has(v)) return v;
    } catch {}
    return 'dark';
  }

  function resolveTheme(pref) {
    if (pref === 'system') {
      const prefersDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
      return prefersDark ? 'dark' : 'light';
    }
    return ALL_BY_ID.has(pref) ? pref : 'dark';
  }

  function updateThemeColorMeta(resolvedId) {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    let bg = BG_BY_RESOLVED[resolvedId] || '#07061a';
    try {
      const cssBg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
      if (cssBg) bg = cssBg;
    } catch {}
    meta.setAttribute('content', bg);
  }

  let currentPref = getSavedPref();
  let backdrop = null;
  let cardBtns = [];
  let triggerBtn = null;

  function applyTheme(pref, persist = true) {
    currentPref = ALL_BY_ID.has(pref) ? pref : 'dark';
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, currentPref); } catch {}
    }
    const resolved = resolveTheme(currentPref);
    const mode = MODE_BY_RESOLVED[resolved] || 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-theme-mode', mode);
    document.documentElement.setAttribute('data-theme-pref', currentPref);
    updateThemeColorMeta(resolved);
    cardBtns.forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.themeChoice === currentPref));
    });
  }

  function makeCard({ id, name, modeLabel, dots }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'th-card';
    btn.dataset.themeChoice = id;
    btn.setAttribute('aria-pressed', String(currentPref === id));
    btn.setAttribute('aria-label', `انتخاب تم ${name} (${modeLabel})`);

    const meta = document.createElement('span');
    meta.className = 'th-card-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'th-card-name';
    nameEl.textContent = name;
    const modeEl = document.createElement('span');
    modeEl.className = 'th-card-mode';
    modeEl.textContent = modeLabel;
    meta.append(nameEl, modeEl);

    const dotsWrap = document.createElement('span');
    dotsWrap.className = 'th-dots';
    dotsWrap.setAttribute('aria-hidden', 'true');
    dots.forEach(hex => {
      const dot = document.createElement('span');
      dot.className = 'th-dot';
      dot.style.background = hex;
      dotsWrap.append(dot);
    });

    btn.append(meta, dotsWrap);
    btn.addEventListener('click', () => applyTheme(id, true));
    btn.addEventListener('keydown', e => {
      const idx = cardBtns.indexOf(btn);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        cardBtns[(idx + 1) % cardBtns.length]?.focus();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        cardBtns[(idx - 1 + cardBtns.length) % cardBtns.length]?.focus();
      }
    });
    return btn;
  }

  function ensureModal() {
    if (backdrop) return;
    backdrop = document.createElement('div');
    backdrop.className = 'th-backdrop';
    backdrop.hidden = true;

    const dialog = document.createElement('div');
    dialog.className = 'th-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'انتخاب تم سایت');

    const head = document.createElement('div');
    head.className = 'th-head';
    const title = document.createElement('h2');
    title.textContent = '🎨 انتخاب تم سایت';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'th-close';
    closeBtn.textContent = 'بستن';
    closeBtn.setAttribute('aria-label', 'بستن منوی تم');
    closeBtn.addEventListener('click', closePicker);
    head.append(title, closeBtn);

    const defTitle = document.createElement('h3');
    defTitle.className = 'th-group-title';
    defTitle.textContent = 'پیش‌فرض';
    const defGrid = document.createElement('div');
    defGrid.className = 'th-default-grid';

    const specTitle = document.createElement('h3');
    specTitle.className = 'th-group-title';
    specTitle.textContent = 'تم‌های ویژه';
    const specGrid = document.createElement('div');
    specGrid.className = 'th-special-grid';

    cardBtns = [];
    DEFAULT_OPTIONS.forEach(opt => {
      const card = makeCard(opt);
      cardBtns.push(card);
      defGrid.append(card);
    });
    SPECIAL_THEMES.forEach(t => {
      const card = makeCard({
        id: t.id,
        name: t.name,
        modeLabel: t.mode === 'light' ? 'روشن' : 'تاریک',
        dots: [t.bg, t.primary, t.accent]
      });
      cardBtns.push(card);
      specGrid.append(card);
    });

    dialog.append(head, defTitle, defGrid, specTitle, specGrid);
    backdrop.append(dialog);
    document.body.append(backdrop);

    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) closePicker();
    });
  }

  function openPicker() {
    ensureModal();
    backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    const active = cardBtns.find(b => b.dataset.themeChoice === currentPref) || cardBtns[0];
    requestAnimationFrame(() => active?.focus());
  }

  function closePicker() {
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.style.overflow = '';
    triggerBtn?.focus();
  }

  function mountTrigger() {
    if (document.querySelector('.th-trigger')) return;
    const host = document.querySelector('header.nav .wrap, header.mb-nav, header.sp-nav, header.or-nav, header.dm-nav, header.di-nav, header.nb-nav, header.rm-nav, header.bk-nav');
    if (!host) return;
    triggerBtn = document.createElement('button');
    triggerBtn.type = 'button';
    triggerBtn.className = 'th-trigger';
    triggerBtn.setAttribute('aria-label', 'انتخاب تم');
    triggerBtn.title = 'انتخاب تم';

    const ico = document.createElement('span');
    ico.textContent = '🎨';
    ico.setAttribute('aria-hidden', 'true');
    const lbl = document.createElement('span');
    lbl.className = 'th-trigger-label';
    lbl.textContent = 'تم';
    triggerBtn.append(ico, lbl);
    triggerBtn.addEventListener('click', openPicker);

    const searchBtn = host.querySelector('.gs-trigger');
    if (searchBtn) host.insertBefore(triggerBtn, searchBtn);
    else host.append(triggerBtn);
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && backdrop && !backdrop.hidden) {
      e.preventDefault();
      closePicker();
    }
  });

  // واکنش زنده به تغییر حالت تاریک/روشن سیستم در حالت «طبق سیستم»
  if (typeof matchMedia === 'function') {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onSysChange = () => {
      if (currentPref === 'system') applyTheme('system', false);
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onSysChange);
  }

  // همگام‌سازی تم بین تب‌های باز
  window.addEventListener('storage', e => {
    if (e.key === STORAGE_KEY) applyTheme(getSavedPref(), false);
  });

  window.SiteThemes = {
    apply: id => applyTheme(id, true),
    open: openPicker,
    close: closePicker,
    list: () => ({ defaults: DEFAULT_OPTIONS, special: SPECIAL_THEMES }),
    current: () => ({ pref: currentPref, resolved: resolveTheme(currentPref) })
  };

  function init() {
    applyTheme(currentPref, false);
    mountTrigger();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
