/* ============================================================================
 * فیلم و کتاب ما (Movies & Books) — کامپوننت مستقل HTML/CSS/JS
 * - همگام‌سازی با Supabase (جدول public.media_items با RLS) + پشتیبان‌گیری localStorage و JSON
 * - رنگ اختصاصی این بخش: ماهی = آبی، کوروش = قرمز
 * - تغییر وضعیت یک‌کلیکی: می‌خوایم -> در حال -> تمام شده (باز کردن مودال امتیازدهی و یادداشت دو نفر)
 * - فیلتر بر اساس نوع، وضعیت و افزوده‌شده توسط، جستجو روی عنوان، انتخاب تصادفی و آمار عددی ماه
 * ============================================================================ */
(() => {
  'use strict';
  if (document.body.dataset.page !== 'movies-books') return;

  // ---------- ثابت‌ها ----------
  const STORAGE_KEY = 'mahdieh-media-list-v1';
  const SHARED_ACTOR_KEY = 'mahdieh-mood-actor-v1'; // هماهنگ با سایر صفحات مشترک ('me'=ماهی, 'partner'=کوروش)
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const MAX_TITLE = 160;
  const MAX_NOTE = 300;

  const ACTOR_LABEL = { mahi: 'ماهی', kurosh: 'کوروش' };
  const TYPE_LABEL = { movie: 'فیلم', series: 'سریال', book: 'کتاب' };
  const TYPE_ICON = { movie: '🎬', series: '📺', book: '📚' };
  const STATUS_LABEL = {
    want: 'می‌خوایم ببینیم / بخونیم',
    in_progress: 'در حال انجام',
    done: 'تمام شده'
  };
  const STATUS_NEXT = { want: 'in_progress', in_progress: 'done', done: 'want' };
  const STATUS_NEXT_LABEL = {
    want: 'شروع کنیم ← در حال',
    in_progress: 'تمام شد ← امتیاز بدیم',
    done: 'برگردون به می‌خوایم'
  };

  // ---------- ابزارهای کمکی ----------
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  };
  const fa = n => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n);
  const faAvg = n => new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(n);
  const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric' });
  const persianMonthFmt = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: 'numeric' });
  const uid = () => globalThis.crypto?.randomUUID?.() || ('local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  const normalize = s => String(s || '')
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const clip = (s, max) => Array.from(String(s || '').trim()).slice(0, max).join('');
  const parseRating = raw => {
    if (raw === '' || raw === null || raw === undefined) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 10) return null;
    return n;
  };
  const todayIso = () => {
    const d = new Date();
    const p = x => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const monthKey = dateInput => {
    const d = dateInput ? new Date(dateInput) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    try {
      const parts = persianMonthFmt.formatToParts(d);
      const y = parts.find(p => p.type === 'year')?.value;
      const m = parts.find(p => p.type === 'month')?.value;
      if (y && m) return `${y}-${m}`;
    } catch {}
    return `${d.getFullYear()}-${d.getMonth() + 1}`;
  };

  // ---------- وضعیت ----------
  const client = window.supabaseClient;
  let items = [];
  let actor = loadActor(); // null تا اولین انتخاب کاربر، سپس 'mahi' | 'kurosh'
  let session = null;
  let memberReady = false;
  let busy = false;
  let lastRandomId = null;
  let activeDoneId = null;
  let activeEditId = null;

  // ---------- ارجاع به المان‌ها ----------
  const syncBar = $('mb-sync-bar');
  const syncText = $('mb-sync-text');
  const openAuthBtn = $('mb-open-auth');
  const logoutBtn = $('mb-logout');
  const authPanel = $('mb-auth-panel');
  const authForm = $('mb-auth-form');
  const authEmail = $('mb-auth-email');
  const authPassword = $('mb-auth-password');
  const authError = $('mb-auth-error');
  const authSubmit = $('mb-auth-submit');
  const authClose = $('mb-auth-close');
  const statusEl = $('mb-status');

  const whoPrompt = $('mb-who-prompt');
  const actorBar = $('mb-actor-bar');

  const statMonth = $('mb-stat-month');
  const statMahi = $('mb-stat-mahi');
  const statKurosh = $('mb-stat-kurosh');
  const randomBtn = $('mb-random-btn');
  const spotlight = $('mb-spotlight');

  const toggleAddBtn = $('mb-toggle-add');
  const addPanel = $('mb-add-panel');
  const addForm = $('mb-add-form');
  const cancelAddBtn = $('mb-cancel-add');
  const newTitle = $('mb-new-title');
  const newType = $('mb-new-type');
  const newStatus = $('mb-new-status');
  const newRatingMahi = $('mb-new-rating-mahi');
  const newRatingKurosh = $('mb-new-rating-kurosh');
  const newNote = $('mb-new-note');
  const newChar = $('mb-new-char');
  const addBtn = $('mb-add-btn');

  const searchInput = $('mb-search');
  const filterType = $('mb-filter-type');
  const filterStatus = $('mb-filter-status');
  const filterActor = $('mb-filter-actor');
  const filterCount = $('mb-filter-count');
  const clearFiltersBtn = $('mb-clear-filters');
  const exportBtn = $('mb-export-json');
  const importInput = $('mb-import-json');

  const listCount = $('mb-list-count');
  const listEl = $('mb-list');

  const doneBackdrop = $('mb-done-backdrop');
  const doneTitle = $('mb-done-title');
  const doneForm = $('mb-done-form');
  const doneRatingMahi = $('mb-done-rating-mahi');
  const doneRatingKurosh = $('mb-done-rating-kurosh');
  const doneNote = $('mb-done-note');
  const doneChar = $('mb-done-char');
  const doneCancel = $('mb-done-cancel');

  const editBackdrop = $('mb-edit-backdrop');
  const editForm = $('mb-edit-form');
  const editTitle = $('mb-edit-title');
  const editType = $('mb-edit-type');
  const editStatus = $('mb-edit-status');
  const editRatingMahi = $('mb-edit-rating-mahi');
  const editRatingKurosh = $('mb-edit-rating-kurosh');
  const editNote = $('mb-edit-note');
  const editChar = $('mb-edit-char');
  const editCancel = $('mb-edit-cancel');

  // ---------- هویت و localStorage ----------
  function loadActor() {
    try {
      const v = localStorage.getItem(SHARED_ACTOR_KEY);
      if (v === 'partner' || v === 'kurosh') return 'kurosh';
      if (v === 'me' || v === 'mahi') return 'mahi';
      return null;
    } catch { return null; }
  }
  function saveActor(next) {
    actor = next === 'kurosh' ? 'kurosh' : 'mahi';
    try { localStorage.setItem(SHARED_ACTOR_KEY, actor === 'kurosh' ? 'partner' : 'me'); } catch {}
    renderActorUI();
  }
  function renderActorUI() {
    whoPrompt.hidden = Boolean(actor);
    actorBar.hidden = !actor;
    document.querySelectorAll('[data-actor]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.actor === actor));
    });
  }
  function loadLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(isValidItem).map(normalizeItem) : [];
    } catch { return []; }
  }
  function saveLocal(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch {}
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('gs:data-changed'));
    }
  }

  function isValidItem(x) {
    return x && typeof x.title === 'string' && x.title.trim().length > 0
      && ['movie', 'series', 'book'].includes(x.mediaType || x.media_type || 'movie')
      && ['want', 'in_progress', 'done'].includes(x.status || 'want');
  }
  function normalizeItem(x) {
    const status = ['want', 'in_progress', 'done'].includes(x.status) ? x.status : 'want';
    return {
      id: x.id || uid(),
      title: clip(x.title, MAX_TITLE),
      mediaType: ['movie', 'series', 'book'].includes(x.mediaType) ? x.mediaType : (['movie', 'series', 'book'].includes(x.media_type) ? x.media_type : 'movie'),
      status,
      ratingMahi: parseRating(x.ratingMahi ?? x.rating_mahi),
      ratingKurosh: parseRating(x.ratingKurosh ?? x.rating_kurosh),
      note: clip(x.note || '', MAX_NOTE),
      addedBy: x.addedBy === 'kurosh' || x.added_by === 'kurosh' ? 'kurosh' : 'mahi',
      addedDate: x.addedDate || x.added_date || todayIso(),
      completedAt: status === 'done' ? (x.completedAt || x.completed_at || null) : null,
      createdAt: x.createdAt || x.created_at || new Date().toISOString()
    };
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
    if (/row-level security|permission denied/i.test(m)) return 'این حساب اجازه دسترسی به فیلم و کتاب ما را ندارد.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'ارتباط با Supabase برقرار نشد؛ فعلاً روی همین مرورگر ذخیره می‌شود.';
    return 'انجام این کار الان ممکن نشد. کمی بعد دوباره امتحان کن.';
  }
  function setBusy(v) {
    busy = v;
    addBtn.disabled = v;
    if (logoutBtn) logoutBtn.disabled = v;
  }
  function updateCounter(input, target) {
    target.textContent = `${fa(Array.from(input.value).length)} / ${fa(MAX_NOTE)}`;
  }

  // ---------- همگام‌سازی Supabase / محلی ----------
  function toDbPatch(item) {
    return {
      title: item.title,
      media_type: item.mediaType,
      status: item.status,
      rating_mahi: item.ratingMahi,
      rating_kurosh: item.ratingKurosh,
      note: item.note,
      added_by: item.addedBy,
      added_date: item.addedDate,
      completed_at: item.completedAt
    };
  }
  async function pullFromSupabase() {
    const { data, error } = await client
      .from('media_items')
      .select('id,title,media_type,status,rating_mahi,rating_kurosh,note,added_by,added_date,completed_at,created_at,updated_at')
      .eq('workspace_id', WORKSPACE_ID)
      .order('created_at', { ascending: false });
    if (error) throw error;
    items = (data || []).map(normalizeItem);
    saveLocal(items);
    render();
  }
  async function insertItem(draft) {
    setBusy(true);
    try {
      if (memberReady && client && session?.user?.id) {
        const { error } = await client.from('media_items').insert({
          workspace_id: WORKSPACE_ID,
          author_id: session.user.id,
          ...toDbPatch(draft)
        });
        if (error) throw error;
        await pullFromSupabase();
      } else {
        items = [normalizeItem({ ...draft, id: uid(), createdAt: new Date().toISOString() }), ...items];
        saveLocal(items);
        render();
      }
      announce('آیتم جدید اضافه شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }
  async function updateItem(next, message) {
    setBusy(true);
    try {
      if (memberReady && client && !String(next.id).startsWith('local-')) {
        const { error } = await client.from('media_items').update(toDbPatch(next)).eq('id', next.id);
        if (error) throw error;
        await pullFromSupabase();
      } else {
        items = items.map(x => (x.id === next.id ? next : x));
        saveLocal(items);
        render();
      }
      if (message) announce(message);
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }
  async function deleteItem(item) {
    if (busy) return;
    setBusy(true);
    try {
      if (memberReady && client && !String(item.id).startsWith('local-')) {
        const { error } = await client.from('media_items').delete().eq('id', item.id);
        if (error) throw error;
        await pullFromSupabase();
      } else {
        items = items.filter(x => x.id !== item.id);
        saveLocal(items);
        render();
      }
      if (lastRandomId === item.id) {
        lastRandomId = null;
        spotlight.hidden = true;
      }
      announce('آیتم حذف شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  // ---------- فیلتر و آمار ----------
  function getFiltered() {
    const q = normalize(searchInput.value);
    const t = filterType.value;
    const s = filterStatus.value;
    const a = filterActor.value;
    return items.filter(item => {
      if (t !== 'all' && item.mediaType !== t) return false;
      if (s !== 'all' && item.status !== s) return false;
      if (a !== 'all' && item.addedBy !== a) return false;
      if (q && !normalize(item.title).includes(q)) return false;
      return true;
    });
  }
  function renderStats() {
    const curMonth = monthKey(new Date());
    const doneThisMonth = items.filter(x => x.status === 'done' && x.completedAt && monthKey(x.completedAt) === curMonth).length;
    const mahiRatings = items.map(x => x.ratingMahi).filter(v => v !== null);
    const kuroshRatings = items.map(x => x.ratingKurosh).filter(v => v !== null);
    const mahiAvg = mahiRatings.length ? mahiRatings.reduce((a, b) => a + b, 0) / mahiRatings.length : null;
    const kuroshAvg = kuroshRatings.length ? kuroshRatings.reduce((a, b) => a + b, 0) / kuroshRatings.length : null;
    statMonth.textContent = fa(doneThisMonth);
    statMahi.textContent = mahiAvg === null ? '—' : faAvg(mahiAvg);
    statKurosh.textContent = kuroshAvg === null ? '—' : faAvg(kuroshAvg);
  }

  // ---------- انتخاب تصادفی از بین «می‌خوایم» ----------
  function pickRandomWant() {
    const filteredWants = getFiltered().filter(x => x.status === 'want');
    const pool = filteredWants.length ? filteredWants : items.filter(x => x.status === 'want');
    if (!pool.length) {
      announce('هیچ آیتمی توی وضعیت «می‌خوایم ببینیم / بخونیم» نیست.', true);
      spotlight.hidden = true;
      return;
    }
    const candidates = pool.length > 1 ? pool.filter(x => x.id !== lastRandomId) : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    lastRandomId = picked.id;

    randomBtn.classList.remove('is-rolling');
    void randomBtn.offsetWidth;
    randomBtn.classList.add('is-rolling');

    spotlight.replaceChildren();
    const head = el('div', 'mb-spotlight-head');
    head.append(el('span', 'mb-spotlight-kicker', '🎲 پیشنهاد الانمون'));
    const closeBtn = el('button', 'mb-chip-btn', 'بستن');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => { spotlight.hidden = true; });
    head.append(closeBtn);

    const title = el('h3', 'mb-spotlight-title', `${TYPE_ICON[picked.mediaType]} ${picked.title}`);
    const meta = el('div', 'mb-badges');
    meta.append(
      el('span', 'mb-badge', TYPE_LABEL[picked.mediaType]),
      el('span', `mb-badge actor-${picked.addedBy}`, `افزوده‌شده توسط ${ACTOR_LABEL[picked.addedBy]}`)
    );
    spotlight.append(head, title, meta);
    if (picked.note) spotlight.append(el('p', 'mb-note', picked.note));
    spotlight.hidden = false;
    spotlight.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------- مودال‌ها ----------
  function openDoneModal(item) {
    activeDoneId = item.id;
    doneTitle.textContent = `${TYPE_ICON[item.mediaType]} ${item.title}`;
    doneRatingMahi.value = item.ratingMahi ?? '';
    doneRatingKurosh.value = item.ratingKurosh ?? '';
    doneNote.value = item.note || '';
    updateCounter(doneNote, doneChar);
    doneBackdrop.hidden = false;
    doneRatingMahi.focus();
  }
  function closeDoneModal() {
    activeDoneId = null;
    doneBackdrop.hidden = true;
  }
  function openEditModal(item) {
    activeEditId = item.id;
    editTitle.value = item.title;
    editType.value = item.mediaType;
    editStatus.value = item.status;
    editRatingMahi.value = item.ratingMahi ?? '';
    editRatingKurosh.value = item.ratingKurosh ?? '';
    editNote.value = item.note || '';
    updateCounter(editNote, editChar);
    editBackdrop.hidden = false;
    editTitle.focus();
  }
  function closeEditModal() {
    activeEditId = null;
    editBackdrop.hidden = true;
  }

  // ---------- رندر کارت‌ها ----------
  function formatDate(d) {
    if (!d) return dateFmt.format(new Date());
    const isoDay = /^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? `${d}T12:00:00` : d;
    const dt = new Date(isoDay);
    return Number.isNaN(dt.getTime()) ? '' : dateFmt.format(dt);
  }
  function buildCard(item) {
    const card = el('article', `mb-card by-${item.addedBy}`);
    card.dataset.gsId = String(item.id);
    const top = el('div', 'mb-card-top');
    const badges = el('div', 'mb-badges');
    badges.append(
      el('span', 'mb-badge', `${TYPE_ICON[item.mediaType]} ${TYPE_LABEL[item.mediaType]}`),
      el('span', `mb-badge status-${item.status}`, STATUS_LABEL[item.status]),
      el('span', `mb-badge actor-${item.addedBy}`, ACTOR_LABEL[item.addedBy])
    );
    top.append(badges, el('span', 'mb-date', formatDate(item.addedDate || item.createdAt)));
    card.append(top);

    card.append(el('h3', 'mb-card-title', item.title));

    if (item.ratingMahi !== null || item.ratingKurosh !== null) {
      const ratings = el('div', 'mb-ratings');
      if (item.ratingMahi !== null) ratings.append(el('span', 'mb-rating-pill mahi', `ماهی: ${fa(item.ratingMahi)} از ۱۰`));
      if (item.ratingKurosh !== null) ratings.append(el('span', 'mb-rating-pill kurosh', `کوروش: ${fa(item.ratingKurosh)} از ۱۰`));
      card.append(ratings);
    }

    if (item.note) card.append(el('p', 'mb-note', item.note));

    const actions = el('div', 'mb-card-actions');
    const nextStatus = STATUS_NEXT[item.status];
    const advBtn = el('button', `mb-chip-btn ${item.status === 'in_progress' ? 'is-ok' : 'is-advance'}`, STATUS_NEXT_LABEL[item.status]);
    advBtn.type = 'button';
    advBtn.addEventListener('click', () => {
      if (busy) return;
      if (nextStatus === 'done') {
        openDoneModal(item);
      } else {
        updateItem(
          { ...item, status: nextStatus, completedAt: null },
          nextStatus === 'in_progress' ? 'وضعیت به «در حال انجام» تغییر کرد.' : 'برگشت به لیست «می‌خوایم».'
        );
      }
    });

    const editBtn = el('button', 'mb-chip-btn', 'ویرایش');
    editBtn.type = 'button';
    editBtn.addEventListener('click', () => openEditModal(item));

    const delBtn = el('button', 'mb-chip-btn is-danger', 'حذف');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => deleteItem(item));

    actions.append(advBtn, editBtn, delBtn);
    card.append(actions);
    return card;
  }

  function render() {
    renderStats();
    const filtered = getFiltered();
    filterCount.textContent = `نمایش ${fa(filtered.length)} از ${fa(items.length)}`;
    listCount.textContent = `${fa(filtered.length)} آیتم`;

    listEl.replaceChildren();
    if (!filtered.length) {
      listEl.append(el('p', 'mb-empty', items.length ? 'هیچ آیتمی با این فیلتر پیدا نشد.' : 'هنوز فیلم یا کتابی اضافه نشده؛ اولین مورد رو اضافه کن.'));
      return;
    }
    filtered.forEach(item => listEl.append(buildCard(item)));
  }

  // ---------- پشتیبان‌گیری JSON ----------
  function exportJson() {
    const payload = { version: 1, exportedAt: new Date().toISOString(), items };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `movies-books-${todayIso()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    announce('فایل پشتیبان JSON دانلود شد.');
  }
  async function importJson(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const raw = Array.isArray(parsed) ? parsed : parsed?.items;
      if (!Array.isArray(raw)) throw new Error('invalid');
      const cleaned = raw.filter(isValidItem).map(normalizeItem);
      if (memberReady && client && session?.user?.id) {
        const rows = cleaned.map(x => ({ workspace_id: WORKSPACE_ID, author_id: session.user.id, ...toDbPatch(x) }));
        if (rows.length) {
          const { error } = await client.from('media_items').insert(rows);
          if (error) throw error;
          await pullFromSupabase();
        }
      } else {
        items = [...cleaned, ...items];
        saveLocal(items);
        render();
      }
      announce(`${fa(cleaned.length)} آیتم از فایل JSON اضافه شد.`);
    } catch {
      announce('فایل JSON معتبر نبود.', true);
    } finally {
      importInput.value = '';
    }
  }

  // ---------- اتصال به Supabase ----------
  async function applySession(nextSession) {
    session = nextSession;
    memberReady = false;
    syncBar.classList.remove('is-connected');
    if (!client) {
      syncText.textContent = 'حالت محلی — روی همین مرورگر ذخیره می‌شود (خروجی JSON در دسترس است).';
      openAuthBtn.hidden = true;
      logoutBtn.hidden = true;
      render();
      return;
    }
    if (!session) {
      syncText.textContent = 'حالت محلی — برای همگام‌سازی بین دستگاه‌ها وارد حساب Supabase شو.';
      openAuthBtn.hidden = false;
      logoutBtn.hidden = true;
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
        syncText.textContent = 'این حساب عضو فضای مشترک نیست؛ فعلاً روی همین مرورگر ذخیره می‌شود.';
        render();
        return;
      }
      memberReady = true;
      syncBar.classList.add('is-connected');
      syncText.textContent = `متصل به حساب مشترک Supabase (${session.user.email}) — لیست فیلم و کتاب همگام است.`;
      await pullFromSupabase();
    } catch (err) {
      syncText.textContent = 'خطا در اتصال به Supabase؛ فعلاً از داده محلی استفاده می‌شود.';
      announce(friendlyError(err), true);
      render();
    }
  }

  // ---------- رویدادها ----------
  document.querySelectorAll('[data-actor]').forEach(btn => {
    btn.addEventListener('click', () => saveActor(btn.dataset.actor));
  });
  toggleAddBtn.addEventListener('click', () => {
    const open = addPanel.hidden;
    addPanel.hidden = !open;
    toggleAddBtn.setAttribute('aria-expanded', String(open));
    if (open) newTitle.focus();
  });
  cancelAddBtn.addEventListener('click', () => {
    addPanel.hidden = true;
    toggleAddBtn.setAttribute('aria-expanded', 'false');
  });
  newNote.addEventListener('input', () => updateCounter(newNote, newChar));
  doneNote.addEventListener('input', () => updateCounter(doneNote, doneChar));
  editNote.addEventListener('input', () => updateCounter(editNote, editChar));

  addForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    if (!actor) {
      announce('اول انتخاب کن الان با اسم ماهی وارد شدی یا کوروش.', true);
      whoPrompt.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const title = clip(newTitle.value, MAX_TITLE);
    if (!title) {
      announce('لطفاً عنوان رو بنویس.', true);
      newTitle.focus();
      return;
    }
    const status = newStatus.value;
    await insertItem({
      title,
      mediaType: newType.value,
      status,
      ratingMahi: parseRating(newRatingMahi.value),
      ratingKurosh: parseRating(newRatingKurosh.value),
      note: clip(newNote.value, MAX_NOTE),
      addedBy: actor,
      addedDate: todayIso(),
      completedAt: status === 'done' ? new Date().toISOString() : null
    });
    addForm.reset();
    updateCounter(newNote, newChar);
    addPanel.hidden = true;
    toggleAddBtn.setAttribute('aria-expanded', 'false');
  });

  doneForm.addEventListener('submit', async e => {
    e.preventDefault();
    const item = items.find(x => x.id === activeDoneId);
    if (!item) return closeDoneModal();
    const next = {
      ...item,
      status: 'done',
      ratingMahi: parseRating(doneRatingMahi.value),
      ratingKurosh: parseRating(doneRatingKurosh.value),
      note: clip(doneNote.value, MAX_NOTE),
      completedAt: item.completedAt || new Date().toISOString()
    };
    closeDoneModal();
    await updateItem(next, 'آفرین! به لیست تمام‌شده‌ها اضافه شد.');
  });
  doneCancel.addEventListener('click', closeDoneModal);
  doneBackdrop.addEventListener('click', e => { if (e.target === doneBackdrop) closeDoneModal(); });

  editForm.addEventListener('submit', async e => {
    e.preventDefault();
    const item = items.find(x => x.id === activeEditId);
    if (!item) return closeEditModal();
    const title = clip(editTitle.value, MAX_TITLE);
    if (!title) {
      editTitle.focus();
      return;
    }
    const nextStatus = editStatus.value;
    const next = {
      ...item,
      title,
      mediaType: editType.value,
      status: nextStatus,
      ratingMahi: parseRating(editRatingMahi.value),
      ratingKurosh: parseRating(editRatingKurosh.value),
      note: clip(editNote.value, MAX_NOTE),
      completedAt: nextStatus === 'done' ? (item.completedAt || new Date().toISOString()) : null
    };
    closeEditModal();
    await updateItem(next, 'تغییرات ذخیره شد.');
  });
  editCancel.addEventListener('click', closeEditModal);
  editBackdrop.addEventListener('click', e => { if (e.target === editBackdrop) closeEditModal(); });

  [searchInput, filterType, filterStatus, filterActor].forEach(ctrl => {
    ctrl.addEventListener('input', render);
    ctrl.addEventListener('change', render);
  });
  clearFiltersBtn.addEventListener('click', () => {
    searchInput.value = '';
    filterType.value = 'all';
    filterStatus.value = 'all';
    filterActor.value = 'all';
    render();
  });
  randomBtn.addEventListener('click', pickRandomWant);
  exportBtn.addEventListener('click', exportJson);
  importInput.addEventListener('change', e => importJson(e.target.files?.[0]));

  openAuthBtn.addEventListener('click', () => { authPanel.hidden = false; setAuthError(); authEmail.focus(); });
  authClose.addEventListener('click', () => { authPanel.hidden = true; setAuthError(); });
  authForm.addEventListener('submit', async e => {
    e.preventDefault();
    setAuthError();
    authSubmit.disabled = true;
    try {
      const { error } = await client.auth.signInWithPassword({ email: authEmail.value.trim(), password: authPassword.value });
      if (error) throw error;
      authForm.reset();
      authPanel.hidden = true;
    } catch (err) {
      setAuthError(friendlyError(err));
    } finally {
      authSubmit.disabled = false;
    }
  });
  logoutBtn.addEventListener('click', async () => {
    if (client) await client.auth.signOut();
  });

  // ---------- شروع ----------
  items = loadLocal();
  renderActorUI();
  updateCounter(newNote, newChar);
  render();

  if (client) {
    client.auth.getSession().then(({ data }) => applySession(data?.session || null));
    client.auth.onAuthStateChange((_ev, s) => { applySession(s || null); });
  } else {
    applySession(null);
  }
})();
