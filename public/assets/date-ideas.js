/* Date ideas: guest browsing/filtering/randomizer on exact 49 initial items + Supabase cross-device sync when signed in. */
(() => {
  'use strict';
  if (document.body.dataset.page !== 'date-ideas') return;

  const client = window.supabaseClient;
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const CATEGORIES = [
    'غذا و کافه',
    'فیلم و سریال',
    'ورزش و فعالیت بیرونی',
    'سفر کوتاه',
    'خلاقانه',
    'بازی و سرگرمی',
    'فرهنگی',
    'ساده و خانگی'
  ];
  const BUDGETS = ['رایگان', 'کم', 'متوسط', 'زیاد'];
  const SETTINGS = ['داخل خونه', 'بیرون'];
  const BUDGET_CLASS = {
    'رایگان': 'budget-free',
    'کم': 'budget-low',
    'متوسط': 'budget-mid',
    'زیاد': 'budget-high'
  };

  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  };
  const fa = n => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n);
  const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long' });
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const normalize = s => String(s || '')
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const initialSeed = () => (window.INITIAL_DATE_IDEAS || []).map(item => ({
    key: `seed-${item.id}`,
    dbId: null,
    seedId: item.id,
    title: item.title,
    description: item.description || '',
    category: item.category || '',
    budget: item.budget || '',
    duration: item.duration || '',
    setting: item.setting || '',
    status: 'want',
    completedDate: null,
    completedNote: ''
  }));

  let ideas = initialSeed();
  let session = null;
  let memberReady = false;
  let busy = false;
  let lastPickedKey = null;
  let activeDoneTarget = null;
  let pickedKey = null;

  // Elements
  const syncBar = $('di-sync-bar');
  const syncText = $('di-sync-text');
  const openAuthBtn = $('di-open-auth');
  const logoutBtn = $('di-logout');
  const authPanel = $('di-auth-panel');
  const authForm = $('di-auth-form');
  const authEmail = $('di-auth-email');
  const authPassword = $('di-auth-password');
  const authError = $('di-auth-error');
  const authSubmit = $('di-auth-submit');
  const authClose = $('di-auth-close');
  const statusEl = $('di-status');

  const statTotal = $('di-stat-total');
  const statWant = $('di-stat-want');
  const statDone = $('di-stat-done');
  const randomBtn = $('di-random-btn');
  const toggleAddBtn = $('di-toggle-add');
  const addPanel = $('di-add-panel');
  const addForm = $('di-add-form');
  const cancelAddBtn = $('di-cancel-add');

  const searchInput = $('di-search');
  const catSelect = $('di-filter-category');
  const budgetSelect = $('di-filter-budget');
  const durationSelect = $('di-filter-duration');
  const settingSelect = $('di-filter-setting');
  const clearFiltersBtn = $('di-clear-filters');
  const filterCount = $('di-filter-count');

  const spotlight = $('di-spotlight');
  const wantGrid = $('di-want-grid');
  const doneGrid = $('di-done-grid');
  const wantCount = $('di-want-count');
  const doneCount = $('di-done-count');

  const doneBackdrop = $('di-done-backdrop');
  const doneForm = $('di-done-form');
  const doneModalTitle = $('di-done-modal-title');
  const doneDateInput = $('di-done-date');
  const doneNoteInput = $('di-done-note');
  const doneCancelBtn = $('di-done-cancel');
  const doneSaveBtn = $('di-done-save');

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
    if (/Email not confirmed/i.test(m)) return 'ایمیل این حساب هنوز تأیید نشده است.';
    if (/row-level security|permission denied/i.test(m)) return 'این حساب اجازه دسترسی به ایده‌ها را ندارد.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'ارتباط با Supabase برقرار نشد. اینترنت یا VPN را بررسی کن.';
    return 'انجام عملیات ممکن نشد. کمی بعد دوباره تلاش کن.';
  }
  function setBusy(v) {
    busy = v;
    if (doneSaveBtn) doneSaveBtn.disabled = v;
    if (addForm) addForm.querySelectorAll('button').forEach(b => { b.disabled = v; });
    if (logoutBtn) logoutBtn.disabled = v;
  }

  function populateSelect(select, values, firstLabel) {
    const prev = select.value;
    select.replaceChildren();
    const allOpt = el('option', '', firstLabel);
    allOpt.value = '';
    select.append(allOpt);
    values.forEach(v => {
      const opt = el('option', '', v);
      opt.value = v;
      select.append(opt);
    });
    if (values.includes(prev)) select.value = prev;
  }

  function refreshDurationOptions() {
    const seen = new Set();
    ideas.forEach(i => { if (i.duration) seen.add(i.duration); });
    populateSelect(durationSelect, [...seen], 'همه‌ی مدت‌زمان‌ها');
  }

  function getFiltered(list) {
    const q = normalize(searchInput.value);
    const cat = catSelect.value;
    const budget = budgetSelect.value;
    const duration = durationSelect.value;
    const setting = settingSelect.value;
    return list.filter(item => {
      if (cat && item.category !== cat) return false;
      if (budget && item.budget !== budget) return false;
      if (duration && item.duration !== duration) return false;
      if (setting && item.setting !== setting) return false;
      if (q) {
        const hay = normalize([item.title, item.description, item.category, item.duration, item.setting, item.budget, item.completedNote].join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function requireSignInPrompt(actionLabel) {
    announce(`برای ${actionLabel} و همگام‌سازی بین دستگاه‌ها، با حساب Supabase وارد شو.`, false);
    authPanel.hidden = false;
    authPanel.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
    authEmail.focus({ preventScroll: true });
  }

  function badgeRow(item) {
    const wrap = el('div', 'di-badges');
    if (item.category) wrap.append(el('span', 'di-badge cat', item.category));
    if (item.budget) wrap.append(el('span', `di-badge ${BUDGET_CLASS[item.budget] || ''}`, `بودجه: ${item.budget}`));
    if (item.duration) wrap.append(el('span', 'di-badge', `⏱ ${item.duration}`));
    if (item.setting) wrap.append(el('span', 'di-badge setting', item.setting === 'بیرون' ? '🌿 بیرون' : '🏠 داخل خونه'));
    return wrap;
  }

  function makeCard(item) {
    const card = el('article', 'di-card' + (item.status === 'done' ? ' is-done' : '') + (item.key === pickedKey ? ' is-picked' : ''));
    card.dataset.key = item.key;
    card.dataset.gsId = String(item.dbId || item.seedId || item.key);
    if (item.seedId != null) card.dataset.gsSeed = String(item.seedId);

    const top = el('div', 'di-card-top');
    top.append(el('h3', '', item.title));
    if (item.seedId != null) top.append(el('span', 'di-id', `#${fa(item.seedId)}`));
    card.append(top);

    if (item.description) card.append(el('p', 'di-card-desc', item.description));
    card.append(badgeRow(item));

    if (item.status === 'done') {
      const meta = el('div', 'di-done-meta');
      if (item.completedDate) {
        const d = new Date(item.completedDate + 'T12:00:00');
        const t = el('time', '', `انجام‌شده در ${dateFmt.format(d)}`);
        t.dateTime = item.completedDate;
        meta.append(t);
      } else {
        meta.append(el('time', '', 'انجام شده ✓'));
      }
      if (item.completedNote) meta.append(el('p', '', item.completedNote));
      card.append(meta);
    }

    const actions = el('div', 'di-card-actions');
    if (item.status === 'done') {
      const editBtn = el('button', 'di-chip-btn', 'ویرایش تاریخ / یادداشت');
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => openDoneModal(item));
      const undoBtn = el('button', 'di-chip-btn', 'بازگشت به لیست');
      undoBtn.type = 'button';
      undoBtn.addEventListener('click', () => markWant(item));
      actions.append(editBtn, undoBtn);
    } else {
      const doneBtn = el('button', 'di-chip-btn is-accent', '✓ انجام شد');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => openDoneModal(item));
      actions.append(doneBtn);
    }

    if (memberReady && item.dbId) {
      const delBtn = el('button', 'di-chip-btn is-danger', 'حذف');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => deleteIdea(item));
      actions.append(delBtn);
    }

    card.append(actions);
    return card;
  }

  function renderSpotlight(item) {
    if (!item) {
      spotlight.hidden = true;
      spotlight.replaceChildren();
      return;
    }
    spotlight.replaceChildren();
    spotlight.hidden = false;

    const head = el('div', 'di-spotlight-head');
    head.append(el('span', 'di-spotlight-label', '✦ پیشنهاد تصادفی برای این قرار'));
    const closeBtn = el('button', 'di-chip-btn', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'بستن پیشنهاد');
    closeBtn.addEventListener('click', () => {
      pickedKey = null;
      spotlight.hidden = true;
      render();
    });
    head.append(closeBtn);
    spotlight.append(head);

    spotlight.append(el('h2', '', item.title));
    if (item.description) spotlight.append(el('p', '', item.description));
    spotlight.append(badgeRow(item));

    const actions = el('div', 'di-spotlight-actions');
    const againBtn = el('button', 'di-chip-btn is-accent', '🎲 یه ایده دیگه');
    againBtn.type = 'button';
    againBtn.addEventListener('click', pickRandomIdea);
    actions.append(againBtn);

    if (item.status !== 'done') {
      const doneBtn = el('button', 'di-chip-btn', '✓ همین رو انجام دادیم');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => openDoneModal(item));
      actions.append(doneBtn);
    }
    spotlight.append(actions);

    if (!reduce.matches) {
      spotlight.style.animation = 'none';
      void spotlight.offsetWidth;
      spotlight.style.animation = '';
    }
  }

  function render() {
    const allWant = ideas.filter(i => i.status !== 'done');
    const allDone = ideas.filter(i => i.status === 'done');
    statTotal.textContent = fa(ideas.length);
    statWant.textContent = fa(allWant.length);
    statDone.textContent = fa(allDone.length);

    const filteredWant = getFiltered(allWant);
    const filteredDone = getFiltered(allDone);
    const totalFiltered = filteredWant.length + filteredDone.length;

    filterCount.textContent = `نمایش ${fa(totalFiltered)} ایده از ${fa(ideas.length)}`;
    wantCount.textContent = `${fa(filteredWant.length)} ایده`;
    doneCount.textContent = `${fa(filteredDone.length)} ایده`;

    wantGrid.replaceChildren();
    if (!filteredWant.length) {
      wantGrid.append(el('p', 'di-empty', 'ایده‌ای با این فیلترها در لیست «می‌خوایم امتحان کنیم» پیدا نشد.'));
    } else {
      filteredWant.forEach(item => wantGrid.append(makeCard(item)));
    }

    doneGrid.replaceChildren();
    if (!filteredDone.length) {
      doneGrid.append(el('p', 'di-empty', allDone.length ? 'هیچ ایده انجام‌شده‌ای با این فیلترها مطابقت ندارد.' : 'هنوز قراری علامت «انجام شد» نخورده؛ اولین خاطره‌تون رو بسازید.'));
    } else {
      filteredDone.sort((a, b) => String(b.completedDate || '').localeCompare(String(a.completedDate || '')));
      filteredDone.forEach(item => doneGrid.append(makeCard(item)));
    }

    if (pickedKey) {
      const current = ideas.find(i => i.key === pickedKey);
      if (current) renderSpotlight(current);
      else { pickedKey = null; renderSpotlight(null); }
    }
  }

  function pickRandomIdea() {
    const wantPool = getFiltered(ideas.filter(i => i.status !== 'done'));
    const pool = wantPool.length ? wantPool : getFiltered(ideas);
    if (!pool.length) {
      announce('با این فیلترها هیچ ایده‌ای برای انتخاب نیست. فیلترها رو کمی بازتر کن.', true);
      return;
    }
    const candidates = pool.length > 1 ? pool.filter(i => i.key !== lastPickedKey) : pool;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastPickedKey = chosen.key;
    pickedKey = chosen.key;

    if (!reduce.matches) {
      randomBtn.classList.remove('is-rolling');
      void randomBtn.offsetWidth;
      randomBtn.classList.add('is-rolling');
    }
    announce('');
    render();
    renderSpotlight(chosen);
    spotlight.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
  }

  // ---------- Modals & mutations ----------
  function openDoneModal(item) {
    if (!memberReady) {
      requireSignInPrompt('ثبت تاریخ و وضعیت «انجام شد»');
      return;
    }
    activeDoneTarget = item;
    doneModalTitle.textContent = item.title;
    doneDateInput.value = item.completedDate || today();
    doneNoteInput.value = item.completedNote || '';
    doneBackdrop.hidden = false;
    doneDateInput.focus();
  }
  function closeDoneModal() {
    activeDoneTarget = null;
    doneBackdrop.hidden = true;
  }

  async function saveDoneModal(event) {
    event.preventDefault();
    if (!activeDoneTarget || !memberReady || busy) return;
    const completedDate = doneDateInput.value || today();
    const completedNote = doneNoteInput.value.trim();
    setBusy(true);
    announce('در حال ذخیره در Supabase…');
    try {
      const { error } = await client.from('date_ideas').update({
        status: 'done',
        completed_date: completedDate,
        completed_note: completedNote
      }).eq('id', activeDoneTarget.dbId);
      if (error) throw error;
      closeDoneModal();
      await loadFromSupabase();
      announce('ثبت شد و به بخش «انجام‌شده‌ها» رفت! 💗');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  async function markWant(item) {
    if (!memberReady) {
      requireSignInPrompt('تغییر وضعیت ایده');
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await client.from('date_ideas').update({
        status: 'want',
        completed_date: null,
        completed_note: ''
      }).eq('id', item.dbId);
      if (error) throw error;
      await loadFromSupabase();
      announce('به لیست «می‌خوایم امتحان کنیم» برگشت.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  async function deleteIdea(item) {
    if (!memberReady || busy || !window.confirm(`ایده «${item.title}» حذف شود؟`)) return;
    setBusy(true);
    try {
      const { error } = await client.from('date_ideas').delete().eq('id', item.dbId);
      if (error) throw error;
      if (pickedKey === item.key) { pickedKey = null; renderSpotlight(null); }
      await loadFromSupabase();
      announce('ایده حذف شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSubmit(event) {
    event.preventDefault();
    if (!memberReady) {
      requireSignInPrompt('افزودن ایده جدید');
      return;
    }
    if (busy) return;
    const title = $('di-new-title').value.trim();
    if (!title) {
      announce('عنوان ایده الزامی است.', true);
      $('di-new-title').focus();
      return;
    }
    const payload = {
      workspace_id: WORKSPACE_ID,
      author_id: session.user.id,
      title,
      description: $('di-new-desc').value.trim(),
      category: $('di-new-category').value,
      budget: $('di-new-budget').value,
      duration: $('di-new-duration').value.trim(),
      setting: $('di-new-setting').value,
      status: 'want'
    };
    setBusy(true);
    announce('در حال ثبت ایده در Supabase…');
    try {
      const { error } = await client.from('date_ideas').insert(payload);
      if (error) throw error;
      addForm.reset();
      addPanel.hidden = true;
      toggleAddBtn.setAttribute('aria-expanded', 'false');
      await loadFromSupabase();
      announce('ایده جدید اضافه شد و بین دستگاه‌ها همگام است!');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  // ---------- Supabase sync & auth ----------
  function mapRow(row) {
    return {
      key: `db-${row.id}`,
      dbId: row.id,
      seedId: row.seed_id,
      title: row.title,
      description: row.description || '',
      category: row.category || '',
      budget: row.budget || '',
      duration: row.duration || '',
      setting: row.setting || '',
      status: row.status === 'done' ? 'done' : 'want',
      completedDate: row.completed_date || null,
      completedNote: row.completed_note || ''
    };
  }

  async function loadFromSupabase() {
    const { data, error } = await client
      .from('date_ideas')
      .select('id,seed_id,title,description,category,budget,duration,setting,status,completed_date,completed_note,created_at')
      .eq('workspace_id', WORKSPACE_ID)
      .order('seed_id', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });
    if (error) throw error;
    ideas = (data || []).map(mapRow);
    refreshDurationOptions();
    render();
  }

  function showGuestMode(msg = '') {
    session = null;
    memberReady = false;
    ideas = initialSeed();
    syncBar.classList.remove('is-connected');
    syncText.textContent = msg || 'حالت مشاهده: برای افزودن ایده، علامت «انجام شد» و همگام‌سازی بین دستگاه‌ها وارد حساب Supabase شو.';
    openAuthBtn.hidden = false;
    logoutBtn.hidden = true;
    refreshDurationOptions();
    render();
  }

  async function activateSession(nextSession) {
    session = nextSession;
    if (!session?.user) {
      showGuestMode();
      return;
    }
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
        syncBar.classList.remove('is-connected');
        syncText.textContent = 'این حساب هنوز به فضای مشترک این سایت اضافه نشده است.';
        openAuthBtn.hidden = true;
        logoutBtn.hidden = false;
        setAuthError('این حساب اجازه دسترسی به ایده‌های مشترک را ندارد.');
        authPanel.hidden = false;
        return;
      }
      memberReady = true;
      authPanel.hidden = true;
      syncBar.classList.add('is-connected');
      syncText.textContent = `متصل به Supabase (${session.user.email}) — همه تغییرات بین دستگاه‌ها همگام می‌شوند.`;
      openAuthBtn.hidden = true;
      logoutBtn.hidden = false;
      await loadFromSupabase();
    } catch (err) {
      showGuestMode();
      announce(friendlyError(err), true);
    }
  }

  // ---------- Wire events ----------
  populateSelect(catSelect, CATEGORIES, 'همه‌ی دسته‌ها');
  populateSelect(budgetSelect, BUDGETS, 'همه‌ی بودجه‌ها');
  populateSelect(settingSelect, SETTINGS, 'همه‌ی محیط‌ها');
  populateSelect($('di-new-category'), CATEGORIES, 'انتخاب دسته (اختیاری)');
  populateSelect($('di-new-budget'), BUDGETS, 'انتخاب بودجه (اختیاری)');
  populateSelect($('di-new-setting'), SETTINGS, 'انتخاب محیط (اختیاری)');
  refreshDurationOptions();
  render();

  [searchInput, catSelect, budgetSelect, durationSelect, settingSelect].forEach(ctrl => {
    ctrl.addEventListener(ctrl === searchInput ? 'input' : 'change', render);
  });
  clearFiltersBtn.addEventListener('click', () => {
    searchInput.value = '';
    catSelect.value = '';
    budgetSelect.value = '';
    durationSelect.value = '';
    settingSelect.value = '';
    render();
  });

  randomBtn.addEventListener('click', pickRandomIdea);

  toggleAddBtn.addEventListener('click', () => {
    if (!memberReady) {
      requireSignInPrompt('افزودن ایده جدید');
      return;
    }
    const open = addPanel.hidden;
    addPanel.hidden = !open;
    toggleAddBtn.setAttribute('aria-expanded', String(open));
    if (open) $('di-new-title').focus();
  });
  cancelAddBtn.addEventListener('click', () => {
    addForm.reset();
    addPanel.hidden = true;
    toggleAddBtn.setAttribute('aria-expanded', 'false');
  });
  addForm.addEventListener('submit', handleAddSubmit);

  doneForm.addEventListener('submit', saveDoneModal);
  doneCancelBtn.addEventListener('click', closeDoneModal);
  doneBackdrop.addEventListener('click', e => { if (e.target === doneBackdrop) closeDoneModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !doneBackdrop.hidden) closeDoneModal(); });

  openAuthBtn.addEventListener('click', () => {
    authPanel.hidden = !authPanel.hidden;
    if (!authPanel.hidden) authEmail.focus();
  });
  authClose.addEventListener('click', () => { authPanel.hidden = true; setAuthError(''); });
  authForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!client) {
      setAuthError('اتصال Supabase در دسترس نیست.');
      return;
    }
    const email = authEmail.value.trim();
    const password = authPassword.value;
    if (!email || !password) {
      setAuthError('ایمیل و رمز عبور را وارد کن.');
      return;
    }
    setAuthError('');
    authSubmit.disabled = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      authPassword.value = '';
      await activateSession(data.session);
      announce('وارد شدی! حالا همه‌چیز بین دستگاه‌ها ذخیره می‌شه.');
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
    showGuestMode();
    announce('از حساب خارج شدی.');
  });

  async function init() {
    if (!client) {
      showGuestMode('حالت مشاهده: اتصال Supabase بارگذاری نشد.');
      return;
    }
    client.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') showGuestMode();
      else if (event === 'SIGNED_IN' && nextSession?.user?.id !== session?.user?.id) activateSession(nextSession);
    });
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session) showGuestMode();
    else await activateSession(data.session);
  }
  init();
})();
