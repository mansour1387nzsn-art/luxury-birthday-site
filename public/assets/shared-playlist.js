/* ============================================================================
 * پلی‌لیست ما (Shared Playlist) — کامپوننت مستقل HTML/CSS/JS
 * - همگام‌سازی با Supabase (جدول public.playlist_tracks با RLS) + پشتیبان‌گیری localStorage و JSON
 * - رنگ اختصاصی این بخش: ماهی = آبی، کوروش = قرمز
 * - تبدیل خودکار لینک‌های یوتیوب و اسپاتیفای به embed امن (iframe) با اعتبارسنجی دقیق شناسه
 * - تغییر ترتیب بالا/پایین، جستجو روی عنوان و هنرمند، ویرایش و حذف با تأیید دوباره برای آهنگ طرف مقابل
 * ============================================================================ */
(() => {
  'use strict';
  if (document.body.dataset.page !== 'shared-playlist') return;

  // ---------- ثابت‌ها ----------
  const STORAGE_KEY = 'mahdieh-shared-playlist-v1';
  const SHARED_ACTOR_KEY = 'mahdieh-mood-actor-v1'; // هماهنگ با سایر صفحات مشترک ('me'=ماهی, 'partner'=کوروش)
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const MAX_TITLE = 160;
  const MAX_ARTIST = 160;
  const MAX_URL = 500;
  const MAX_NOTE = 200;

  const ACTOR_LABEL = { mahi: 'ماهی', kurosh: 'کوروش' };

  // ---------- ابزارهای کمکی ----------
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  };
  const fa = n => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n);
  const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', year: 'numeric' });
  const uid = () => globalThis.crypto?.randomUUID?.() || ('local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  const normalize = s => String(s || '')
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const clip = (s, max) => Array.from(String(s || '').trim()).slice(0, max).join('');
  const todayIso = () => {
    const d = new Date();
    const p = x => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  /**
   * بررسی امن لینک و تبدیل خودکار لینک یوتیوب یا اسپاتیفای به URL مناسب برای iframe.
   * فقط پروتکل‌های http/https پذیرفته می‌شوند و شناسه‌ها با regex سخت‌گیرانه اعتبارسنجی می‌شوند.
   */
  function parseMediaEmbed(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return { safeUrl: '', embed: null };
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { safeUrl: '', embed: null };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { safeUrl: '', embed: null };
    }
    const safeUrl = parsed.href;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const parts = parsed.pathname.split('/').filter(Boolean);

    // یوتیوب: youtube.com / m.youtube.com / music.youtube.com / youtu.be
    if (host === 'youtu.be' && parts[0] && /^[A-Za-z0-9_-]{11}$/.test(parts[0])) {
      return {
        safeUrl,
        embed: { platform: 'youtube', label: 'یوتیوب', src: `https://www.youtube-nocookie.com/embed/${parts[0]}`, tall: false }
      };
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) {
        return {
          safeUrl,
          embed: { platform: 'youtube', label: 'یوتیوب', src: `https://www.youtube-nocookie.com/embed/${v}`, tall: false }
        };
      }
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1] && /^[A-Za-z0-9_-]{11}$/.test(parts[1])) {
        return {
          safeUrl,
          embed: { platform: 'youtube', label: 'یوتیوب', src: `https://www.youtube-nocookie.com/embed/${parts[1]}`, tall: false }
        };
      }
      const listId = parsed.searchParams.get('list');
      if (parts[0] === 'playlist' && listId && /^[A-Za-z0-9_-]{10,64}$/.test(listId)) {
        return {
          safeUrl,
          embed: { platform: 'youtube', label: 'پلی‌لیست یوتیوب', src: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(listId)}`, tall: false }
        };
      }
    }

    // اسپاتیفای: open.spotify.com/(intl-xx/)?(track|album|playlist|episode|show)/ID
    if (host === 'open.spotify.com') {
      const cleanParts = /^intl-[a-z]{2}(-[a-z]{2})?$/i.test(parts[0] || '') ? parts.slice(1) : parts;
      const offset = cleanParts[0] === 'embed' ? 1 : 0;
      const kind = cleanParts[offset];
      const id = cleanParts[offset + 1];
      if (['track', 'album', 'playlist', 'episode', 'show'].includes(kind) && id && /^[A-Za-z0-9]{15,30}$/.test(id)) {
        return {
          safeUrl,
          embed: {
            platform: 'spotify',
            label: 'اسپاتیفای',
            src: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
            tall: kind === 'album' || kind === 'playlist'
          }
        };
      }
    }

    return { safeUrl, embed: null };
  }

  // ---------- وضعیت ----------
  const client = window.supabaseClient;
  let tracks = [];
  let actor = loadActor();
  let session = null;
  let memberReady = false;
  let busy = false;
  let activeEditId = null;
  let pendingDeleteId = null;

  // ---------- ارجاع به المان‌ها ----------
  const syncBar = $('sp-sync-bar');
  const syncText = $('sp-sync-text');
  const openAuthBtn = $('sp-open-auth');
  const logoutBtn = $('sp-logout');
  const authPanel = $('sp-auth-panel');
  const authForm = $('sp-auth-form');
  const authEmail = $('sp-auth-email');
  const authPassword = $('sp-auth-password');
  const authError = $('sp-auth-error');
  const authSubmit = $('sp-auth-submit');
  const authClose = $('sp-auth-close');
  const statusEl = $('sp-status');

  const addForm = $('sp-add-form');
  const newTitle = $('sp-new-title');
  const newArtist = $('sp-new-artist');
  const newUrl = $('sp-new-url');
  const newNote = $('sp-new-note');
  const newChar = $('sp-new-char');
  const addBtn = $('sp-add-btn');

  const searchInput = $('sp-search');
  const countLabel = $('sp-count-label');
  const reorderHint = $('sp-reorder-hint');
  const listEl = $('sp-list');
  const exportBtn = $('sp-export-json');
  const importInput = $('sp-import-json');

  const editBackdrop = $('sp-edit-backdrop');
  const editForm = $('sp-edit-form');
  const editTitle = $('sp-edit-title');
  const editArtist = $('sp-edit-artist');
  const editUrl = $('sp-edit-url');
  const editNote = $('sp-edit-note');
  const editChar = $('sp-edit-char');
  const editCancel = $('sp-edit-cancel');

  const delBackdrop = $('sp-del-backdrop');
  const delText = $('sp-del-text');
  const delConfirm = $('sp-del-confirm');
  const delCancel = $('sp-del-cancel');

  // ---------- هویت و localStorage ----------
  function loadActor() {
    try {
      const v = localStorage.getItem(SHARED_ACTOR_KEY);
      if (v === 'partner' || v === 'kurosh') return 'kurosh';
      return 'mahi';
    } catch { return 'mahi'; }
  }
  function saveActor(next) {
    actor = next === 'kurosh' ? 'kurosh' : 'mahi';
    try { localStorage.setItem(SHARED_ACTOR_KEY, actor === 'kurosh' ? 'partner' : 'me'); } catch {}
    document.querySelectorAll('[data-actor]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.actor === actor));
    });
  }
  function loadLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(isValidTrack).map(normalizeTrack) : [];
    } catch { return []; }
  }
  function saveLocal(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch {}
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('gs:data-changed'));
    }
  }

  function isValidTrack(t) {
    return t && typeof t.title === 'string' && t.title.trim().length > 0;
  }
  function normalizeTrack(t, idx = 0) {
    return {
      id: t.id || uid(),
      title: clip(t.title, MAX_TITLE),
      artist: clip(t.artist || '', MAX_ARTIST),
      url: clip(t.url || '', MAX_URL),
      addedBy: t.addedBy === 'kurosh' || t.added_by === 'kurosh' ? 'kurosh' : 'mahi',
      note: clip(t.note || '', MAX_NOTE),
      addedDate: t.addedDate || t.added_date || todayIso(),
      sortOrder: Number.isFinite(t.sortOrder) ? t.sortOrder : (Number.isFinite(t.sort_order) ? t.sort_order : idx),
      createdAt: t.createdAt || t.created_at || new Date().toISOString()
    };
  }
  function sortTracks(list) {
    return [...list].sort((a, b) => a.sortOrder - b.sortOrder || String(a.createdAt).localeCompare(String(b.createdAt)));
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
    if (/row-level security|permission denied/i.test(m)) return 'این حساب اجازه دسترسی به پلی‌لیست ما را ندارد.';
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
  function toDbPatch(t) {
    return {
      title: t.title,
      artist: t.artist,
      url: t.url,
      added_by: t.addedBy,
      note: t.note,
      added_date: t.addedDate,
      sort_order: t.sortOrder
    };
  }
  async function pullFromSupabase() {
    const { data, error } = await client
      .from('playlist_tracks')
      .select('id,title,artist,url,added_by,note,added_date,sort_order,created_at,updated_at')
      .eq('workspace_id', WORKSPACE_ID)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw error;
    tracks = sortTracks((data || []).map(normalizeTrack));
    saveLocal(tracks);
    render();
  }
  async function addTrack(draft) {
    const nextOrder = tracks.length ? Math.max(...tracks.map(t => t.sortOrder)) + 1 : 0;
    const item = { ...draft, sortOrder: nextOrder };
    setBusy(true);
    try {
      if (memberReady && client && session?.user?.id) {
        const { error } = await client.from('playlist_tracks').insert({
          workspace_id: WORKSPACE_ID,
          author_id: session.user.id,
          ...toDbPatch(item)
        });
        if (error) throw error;
        await pullFromSupabase();
      } else {
        tracks = sortTracks([...tracks, normalizeTrack({ ...item, id: uid(), createdAt: new Date().toISOString() })]);
        saveLocal(tracks);
        render();
      }
      announce('آهنگ به پلی‌لیست اضافه شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }
  async function updateTrack(next, message) {
    setBusy(true);
    try {
      if (memberReady && client && !String(next.id).startsWith('local-')) {
        const { error } = await client.from('playlist_tracks').update(toDbPatch(next)).eq('id', next.id);
        if (error) throw error;
        await pullFromSupabase();
      } else {
        tracks = sortTracks(tracks.map(t => (t.id === next.id ? next : t)));
        saveLocal(tracks);
        render();
      }
      if (message) announce(message);
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }
  async function moveTrack(trackId, delta) {
    if (busy || searchInput.value.trim()) return;
    const ordered = sortTracks(tracks);
    const idx = ordered.findIndex(t => t.id === trackId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ordered.length) return;

    const swapped = [...ordered];
    [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];
    const normalizedOrder = swapped.map((t, i) => ({ ...t, sortOrder: i }));

    setBusy(true);
    try {
      if (memberReady && client && normalizedOrder.every(t => !String(t.id).startsWith('local-'))) {
        await Promise.all(normalizedOrder.map(t => {
          const prev = ordered.find(x => x.id === t.id);
          if (prev && prev.sortOrder === t.sortOrder) return Promise.resolve();
          return client.from('playlist_tracks').update({ sort_order: t.sortOrder }).eq('id', t.id).then(({ error }) => {
            if (error) throw error;
          });
        }));
        await pullFromSupabase();
      } else {
        tracks = normalizedOrder;
        saveLocal(tracks);
        render();
      }
      announce('ترتیب پلی‌لیست به‌روزرسانی شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }
  async function performDelete(track) {
    setBusy(true);
    try {
      if (memberReady && client && !String(track.id).startsWith('local-')) {
        const { error } = await client.from('playlist_tracks').delete().eq('id', track.id);
        if (error) throw error;
        await pullFromSupabase();
      } else {
        tracks = tracks.filter(t => t.id !== track.id);
        saveLocal(tracks);
        render();
      }
      announce('آهنگ حذف شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }
  function requestDelete(track) {
    if (busy) return;
    if (track.addedBy === actor) {
      performDelete(track);
      return;
    }
    // حذف آهنگ طرف مقابل نیازمند تأیید دوباره است
    pendingDeleteId = track.id;
    delText.textContent = `آهنگ «${track.title}» رو ${ACTOR_LABEL[track.addedBy]} اضافه کرده. مطمئنی می‌خوای از پلی‌لیست حذفش کنی؟`;
    delBackdrop.hidden = false;
    delCancel.focus();
  }
  function closeDelModal() {
    pendingDeleteId = null;
    delBackdrop.hidden = true;
  }

  // ---------- ویرایش ----------
  function openEditModal(track) {
    activeEditId = track.id;
    editTitle.value = track.title;
    editArtist.value = track.artist;
    editUrl.value = track.url;
    editNote.value = track.note;
    updateCounter(editNote, editChar);
    editBackdrop.hidden = false;
    editTitle.focus();
  }
  function closeEditModal() {
    activeEditId = null;
    editBackdrop.hidden = true;
  }

  // ---------- رندر ----------
  function formatDate(d) {
    if (!d) return dateFmt.format(new Date());
    const isoDay = /^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? `${d}T12:00:00` : d;
    const dt = new Date(isoDay);
    return Number.isNaN(dt.getTime()) ? '' : dateFmt.format(dt);
  }
  function buildCard(track, index, total, isSearching) {
    const card = el('article', `sp-card by-${track.addedBy}`);
    card.dataset.gsId = String(track.id);
    const { safeUrl, embed } = parseMediaEmbed(track.url);

    const top = el('div', 'sp-card-top');
    const meta = el('div', 'sp-meta');
    meta.append(
      el('span', 'sp-num', fa(index + 1)),
      el('span', `sp-actor-tag ${track.addedBy}`, ACTOR_LABEL[track.addedBy]),
      el('span', '', formatDate(track.addedDate || track.createdAt))
    );
    if (embed) meta.append(el('span', 'sp-platform-tag', embed.label));

    const reorder = el('div', 'sp-reorder');
    const upBtn = el('button', 'sp-chip-btn is-icon', '↑');
    upBtn.type = 'button';
    upBtn.title = 'انتقال به بالا';
    upBtn.setAttribute('aria-label', 'انتقال به بالا');
    upBtn.disabled = isSearching || index === 0;
    upBtn.addEventListener('click', () => moveTrack(track.id, -1));

    const downBtn = el('button', 'sp-chip-btn is-icon', '↓');
    downBtn.type = 'button';
    downBtn.title = 'انتقال به پایین';
    downBtn.setAttribute('aria-label', 'انتقال به پایین');
    downBtn.disabled = isSearching || index === total - 1;
    downBtn.addEventListener('click', () => moveTrack(track.id, 1));
    reorder.append(upBtn, downBtn);

    top.append(meta, reorder);
    card.append(top);

    const head = el('div', 'sp-track-head');
    head.append(el('h3', 'sp-track-title', track.title));
    if (track.artist) head.append(el('p', 'sp-track-artist', track.artist));
    card.append(head);

    if (track.note) card.append(el('p', 'sp-note', track.note));

    if (embed) {
      const wrap = el('div', `sp-embed-wrap ${embed.platform === 'youtube' ? 'is-youtube' : (embed.tall ? 'is-spotify-tall' : 'is-spotify')}`);
      const frame = document.createElement('iframe');
      frame.src = embed.src;
      frame.title = `پخش ${track.title}`;
      frame.loading = 'lazy';
      frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      if (embed.platform === 'youtube') frame.allowFullscreen = true;
      wrap.append(frame);
      card.append(wrap);
    }

    const actions = el('div', 'sp-card-actions');
    if (safeUrl) {
      const ext = el('a', 'sp-chip-btn', 'باز کردن لینک ↗');
      ext.href = safeUrl;
      ext.target = '_blank';
      ext.rel = 'noopener noreferrer';
      actions.append(ext);
    }
    const editBtn = el('button', 'sp-chip-btn', 'ویرایش');
    editBtn.type = 'button';
    editBtn.addEventListener('click', () => openEditModal(track));

    const delBtn = el('button', 'sp-chip-btn is-danger', 'حذف');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => requestDelete(track));
    actions.append(editBtn, delBtn);

    card.append(actions);
    return card;
  }

  function render() {
    const q = normalize(searchInput.value);
    const isSearching = q.length > 0;
    const ordered = sortTracks(tracks);
    const filtered = isSearching
      ? ordered.filter(t => normalize(`${t.title} ${t.artist}`).includes(q))
      : ordered;

    countLabel.textContent = `${fa(filtered.length)} آهنگ`;
    reorderHint.textContent = isSearching
      ? 'برای تغییر ترتیب، متن جستجو رو پاک کن'
      : 'با دکمه‌های ↑ و ↓ می‌تونی ترتیب رو عوض کنی';

    listEl.replaceChildren();
    if (!filtered.length) {
      listEl.append(el('p', 'sp-empty', tracks.length ? 'آهنگی با این جستجو پیدا نشد.' : 'هنوز آهنگی اضافه نشده؛ اولین آهنگ مشترک‌مون رو بذار.'));
      return;
    }
    filtered.forEach((track, i) => listEl.append(buildCard(track, i, filtered.length, isSearching)));
  }

  // ---------- پشتیبان‌گیری JSON ----------
  function exportJson() {
    const payload = { version: 1, exportedAt: new Date().toISOString(), tracks: sortTracks(tracks) };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `shared-playlist-${todayIso()}.json`;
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
      const raw = Array.isArray(parsed) ? parsed : parsed?.tracks;
      if (!Array.isArray(raw)) throw new Error('invalid');
      const cleaned = raw.filter(isValidTrack).map(normalizeTrack);
      const baseOrder = tracks.length ? Math.max(...tracks.map(t => t.sortOrder)) + 1 : 0;
      const positioned = cleaned.map((t, idx) => ({ ...t, sortOrder: baseOrder + idx }));
      if (memberReady && client && session?.user?.id) {
        const rows = positioned.map(t => ({ workspace_id: WORKSPACE_ID, author_id: session.user.id, ...toDbPatch(t) }));
        if (rows.length) {
          const { error } = await client.from('playlist_tracks').insert(rows);
          if (error) throw error;
          await pullFromSupabase();
        }
      } else {
        tracks = sortTracks([...tracks, ...positioned]);
        saveLocal(tracks);
        render();
      }
      announce(`${fa(cleaned.length)} آهنگ از فایل JSON اضافه شد.`);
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
      syncText.textContent = `متصل به حساب مشترک Supabase (${session.user.email}) — پلی‌لیست همگام است.`;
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
  newNote.addEventListener('input', () => updateCounter(newNote, newChar));
  editNote.addEventListener('input', () => updateCounter(editNote, editChar));
  searchInput.addEventListener('input', render);

  addForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const title = clip(newTitle.value, MAX_TITLE);
    if (!title) {
      announce('لطفاً عنوان آهنگ رو بنویس.', true);
      newTitle.focus();
      return;
    }
    const rawUrl = clip(newUrl.value, MAX_URL);
    if (rawUrl && !parseMediaEmbed(rawUrl).safeUrl) {
      announce('لینک معتبر نیست؛ با https:// شروع کن.', true);
      newUrl.focus();
      return;
    }
    await addTrack({
      title,
      artist: clip(newArtist.value, MAX_ARTIST),
      url: rawUrl,
      addedBy: actor,
      note: clip(newNote.value, MAX_NOTE),
      addedDate: todayIso()
    });
    addForm.reset();
    updateCounter(newNote, newChar);
  });

  editForm.addEventListener('submit', async e => {
    e.preventDefault();
    const track = tracks.find(t => t.id === activeEditId);
    if (!track) return closeEditModal();
    const title = clip(editTitle.value, MAX_TITLE);
    if (!title) {
      editTitle.focus();
      return;
    }
    const rawUrl = clip(editUrl.value, MAX_URL);
    if (rawUrl && !parseMediaEmbed(rawUrl).safeUrl) {
      announce('لینک معتبر نیست؛ با https:// شروع کن.', true);
      editUrl.focus();
      return;
    }
    const next = {
      ...track,
      title,
      artist: clip(editArtist.value, MAX_ARTIST),
      url: rawUrl,
      note: clip(editNote.value, MAX_NOTE)
    };
    closeEditModal();
    await updateTrack(next, 'تغییرات آهنگ ذخیره شد.');
  });
  editCancel.addEventListener('click', closeEditModal);
  editBackdrop.addEventListener('click', e => { if (e.target === editBackdrop) closeEditModal(); });

  delConfirm.addEventListener('click', async () => {
    const track = tracks.find(t => t.id === pendingDeleteId);
    closeDelModal();
    if (track) await performDelete(track);
  });
  delCancel.addEventListener('click', closeDelModal);
  delBackdrop.addEventListener('click', e => { if (e.target === delBackdrop) closeDelModal(); });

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
  tracks = sortTracks(loadLocal());
  saveActor(actor);
  updateCounter(newNote, newChar);
  render();

  if (client) {
    client.auth.getSession().then(({ data }) => applySession(data?.session || null));
    client.auth.onAuthStateChange((_ev, s) => { applySession(s || null); });
  } else {
    applySession(null);
  }
})();
