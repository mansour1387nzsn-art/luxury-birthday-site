/* Shared private notebooks backed by Supabase Auth, Postgres (RLS), and Storage. */
(() => {
  'use strict';
  const kind = document.body.dataset.notebook;
  if (!['memories', 'daily', 'wishes'].includes(kind)) return;

  const client = window.supabaseClient;
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const BUCKET = 'birthday-files';
  const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
  const DRAFT_KEY = 'mahdieh-daily-draft-v1';
  const ALLOWED_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'heic', 'heif']);
  const MIME_EXT = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'image/bmp': 'bmp',
    'image/heic': 'heic',
    'image/heif': 'heif'
  };

  const selfScript = document.querySelector('script[src*="notebooks.js"]');
  const basePrefix = selfScript
    ? new URL(selfScript.src, location.href).pathname.replace(/\/assets\/notebooks\.js$/, '')
    : '';

  const $ = id => document.getElementById(id);
  const authPanel = $('nb-auth');
  const authForm = $('nb-auth-form');
  const authEmail = $('auth-email');
  const authPassword = $('auth-password');
  const authSubmit = $('auth-submit');
  const authError = $('nb-auth-error');
  const workspaceEl = $('nb-workspace');
  const userBar = $('nb-user-bar');
  const userLabel = $('nb-user-email');
  const logoutBtn = $('nb-logout');

  const form = $('entry-form');
  const field = $('entry-text');
  const save = $('save-entry');
  const status = $('nb-status');
  const cancel = $('cancel-edit');
  const heading = $('editor-heading');
  const title = $('entry-title');
  const date = $('entry-date');
  const photoInput = $('entry-photos');
  const originalHeading = heading.textContent;
  const originalSave = save.textContent;

  let session = null;
  let memberReady = false;
  let entries = [];
  let editing = null;
  let existingPhotos = [];
  let removedPhotos = [];
  let newPhotos = [];
  let previewUrls = [];
  let busy = false;
  let draftTimer = 0;

  const number = n => new Intl.NumberFormat('fa-IR').format(n);
  const dateFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long' });
  const timeFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long', timeStyle: 'short' });
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const uid = () => globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  const el = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const button = (label, fn) => {
    const b = el('button', 'nb-small', label);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  };
  const STATIC_IMG_RE = /^\/img\//;
  const isStaticPath = p => typeof p === 'string' && STATIC_IMG_RE.test(p);
  const resolveStatic = p => (basePrefix || '') + p;

  function announce(message, error = false) {
    status.textContent = message;
    status.dataset.error = String(error);
  }
  function setAuthError(message = '') {
    if (!authError) return;
    authError.textContent = message;
    authError.hidden = !message;
  }
  function setBusy(value) {
    busy = value;
    if (form) form.querySelectorAll('input,textarea,button').forEach(node => { node.disabled = value || !memberReady; });
    document.querySelectorAll('.nb-history button,.nb-history input').forEach(node => { node.disabled = value; });
    if (logoutBtn) logoutBtn.disabled = value;
  }
  function revoke(urls) {
    urls.forEach(url => URL.revokeObjectURL(url));
    urls.length = 0;
  }
  function friendlyError(err) {
    const msg = String(err?.message || err || '');
    if (/Invalid login credentials/i.test(msg)) return 'ایمیل یا رمز عبور اشتباه است.';
    if (/Email not confirmed/i.test(msg)) return 'ایمیل این حساب هنوز تأیید نشده است.';
    if (/row-level security|permission denied/i.test(msg)) return 'این حساب اجازه دسترسی به دفترها را ندارد.';
    if (/Failed to fetch|NetworkError/i.test(msg)) return 'ارتباط با Supabase برقرار نشد. اینترنت یا VPN را بررسی کن و دوباره تلاش کن.';
    return 'انجام عملیات ممکن نشد. کمی بعد دوباره تلاش کن.';
  }

  // ---------- Local draft recovery for daily notes ----------
  function saveDraft() {
    if (kind !== 'daily') return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        if (field.value || editing) {
          localStorage.setItem(DRAFT_KEY, JSON.stringify({
            text: field.value,
            editingId: editing?.id || null,
            updatedAt: Date.now()
          }));
          $('draft-status').textContent = field.value ? 'پیش‌نویس روی این مرورگر ذخیره شد.' : '';
        } else {
          localStorage.removeItem(DRAFT_KEY);
          $('draft-status').textContent = '';
        }
      } catch {
        $('draft-status').textContent = '';
      }
    }, 250);
  }
  function clearDraft() {
    if (kind !== 'daily') return;
    clearTimeout(draftTimer);
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    const ds = $('draft-status');
    if (ds) ds.textContent = '';
  }
  function restoreDraft() {
    if (kind !== 'daily') return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (!draft || typeof draft.text !== 'string') return;
      editing = draft.editingId ? (entries.find(e => e.id === draft.editingId) || null) : null;
      field.value = draft.text;
      if (editing) {
        heading.textContent = 'ویرایش';
        save.textContent = 'ذخیره تغییرات';
        cancel.hidden = false;
      }
      if (draft.text) $('draft-status').textContent = 'پیش‌نویس قبلی بازیابی شد.';
    } catch {}
  }

  // ---------- Photo previews & rendering ----------
  function renderFormPhotos() {
    revoke(previewUrls);
    if (!photoInput) return;
    const container = $('photo-preview');
    container.replaceChildren();

    existingPhotos.forEach((p, idx) => {
      const figure = el('figure');
      const img = el('img');
      img.src = p.url || '';
      img.alt = 'عکس ذخیره‌شده ' + number(idx + 1);
      img.loading = 'lazy';
      figure.append(img);
      const caption = el('figcaption');
      caption.append(button('حذف عکس', () => {
        removedPhotos.push(existingPhotos.splice(idx, 1)[0]);
        renderFormPhotos();
      }));
      figure.append(caption);
      container.append(figure);
    });

    newPhotos.forEach((file, idx) => {
      const figure = el('figure');
      const img = el('img');
      const url = URL.createObjectURL(file);
      previewUrls.push(url);
      img.src = url;
      img.alt = 'عکس جدید ' + number(idx + 1);
      figure.append(img);
      const caption = el('figcaption');
      caption.append(button('حذف عکس', () => {
        newPhotos.splice(idx, 1);
        renderFormPhotos();
      }));
      figure.append(caption);
      container.append(figure);
    });
  }

  function renderEntryPhotos(container, list) {
    container.replaceChildren();
    list.forEach((p, index) => {
      if (!p.url) return;
      const figure = el('figure');
      const link = el('a');
      link.href = p.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const img = el('img');
      img.src = p.url;
      img.alt = p.caption || ('عکس خاطره ' + number(index + 1));
      img.loading = 'lazy';
      link.append(img);
      figure.append(link);
      container.append(figure);
    });
  }

  function resetForm() {
    editing = null;
    existingPhotos = [];
    removedPhotos = [];
    newPhotos = [];
    form.reset();
    if (date) date.value = today();
    renderFormPhotos();
    heading.textContent = originalHeading;
    save.textContent = originalSave;
    cancel.hidden = true;
    clearDraft();
  }

  async function beginEdit(entry) {
    if (busy || !memberReady) return;
    if (field.value.trim() && editing?.id !== entry.id && !window.confirm('نوشته فعلی هنوز ثبت نشده. تغییرات فعلی کنار گذاشته شوند؟')) return;
    editing = entry;
    field.value = entry.text;
    if (title) title.value = entry.title || '';
    if (date) date.value = entry.date || today();
    existingPhotos = [...(entry.photos || [])];
    removedPhotos = [];
    newPhotos = [];
    renderFormPhotos();
    heading.textContent = 'ویرایش';
    save.textContent = 'ذخیره تغییرات';
    cancel.hidden = false;
    saveDraft();
    form.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    field.focus({ preventScroll: true });
  }

  function celebrate(x, y) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = $('nb-celebration');
    for (let i = 0; i < 22; i++) {
      const dot = el('span', 'nb-spark', i % 3 === 0 ? '♥' : '✦');
      const a = i * Math.PI * 2 / 22;
      const r = 45 + Math.random() * 90;
      dot.style.left = x + 'px';
      dot.style.top = y + 'px';
      dot.style.setProperty('--x', Math.cos(a) * r + 'px');
      dot.style.setProperty('--y', Math.sin(a) * r + 'px');
      dot.style.setProperty('--r', (i * 37 - 160) + 'deg');
      dot.style.setProperty('--spark', ['var(--pink)', 'var(--purple)', 'var(--blue-soft)'][i % 3]);
      layer.append(dot);
      setTimeout(() => dot.remove(), 1000);
    }
  }

  // ---------- Supabase CRUD ----------
  async function attachSignedUrls(photoRows) {
    const privatePaths = [...new Set(photoRows.map(p => p.file_path).filter(fp => fp && !isStaticPath(fp)))];
    const signedMap = new Map();
    if (privatePaths.length) {
      const { data, error } = await client.storage.from(BUCKET).createSignedUrls(privatePaths, 3600);
      if (!error && Array.isArray(data)) {
        data.forEach((item, idx) => {
          if (item?.signedUrl) signedMap.set(item.path || privatePaths[idx], item.signedUrl);
        });
      }
    }
    return photoRows.map(p => ({
      ...p,
      url: isStaticPath(p.file_path) ? resolveStatic(p.file_path) : (signedMap.get(p.file_path) || '')
    }));
  }

  async function fetchEntries() {
    if (kind === 'memories') {
      const [{ data: mems, error: mErr }, { data: photoRows, error: pErr }] = await Promise.all([
        client.from('memories')
          .select('id,title,description,memory_date,created_at,updated_at')
          .eq('workspace_id', WORKSPACE_ID)
          .order('memory_date', { ascending: false })
          .order('created_at', { ascending: false }),
        client.from('photos')
          .select('id,memory_id,file_path,caption,taken_at,created_at')
          .eq('workspace_id', WORKSPACE_ID)
          .not('memory_id', 'is', null)
          .order('created_at', { ascending: true })
      ]);
      if (mErr) throw mErr;
      if (pErr) throw pErr;
      const withUrls = await attachSignedUrls(photoRows || []);
      const grouped = new Map();
      withUrls.forEach(p => {
        if (!grouped.has(p.memory_id)) grouped.set(p.memory_id, []);
        grouped.get(p.memory_id).push(p);
      });
      return (mems || []).map(row => ({
        id: row.id,
        title: row.title,
        text: row.description || '',
        date: row.memory_date || today(),
        createdAt: Date.parse(row.created_at) || Date.now(),
        photos: grouped.get(row.id) || []
      }));
    }

    if (kind === 'daily') {
      const { data, error } = await client.from('free_notes')
        .select('id,title,content,created_at,updated_at')
        .eq('workspace_id', WORKSPACE_ID)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map(row => ({
        id: row.id,
        title: row.title || '',
        text: row.content,
        createdAt: Date.parse(row.created_at) || Date.now()
      }));
    }

    const { data, error } = await client.from('wishes')
      .select('id,title,description,is_completed,completed_at,created_at,updated_at')
      .eq('workspace_id', WORKSPACE_ID)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(row => ({
      id: row.id,
      text: row.title,
      done: !!row.is_completed,
      completedAt: row.completed_at ? Date.parse(row.completed_at) : null,
      createdAt: Date.parse(row.created_at) || Date.now()
    }));
  }

  async function uploadMemoryPhoto(memoryId, file, caption, takenAt) {
    const extFromName = (file.name.split('.').pop() || '').toLowerCase();
    const ext = MIME_EXT[file.type.toLowerCase()] || (ALLOWED_EXT.has(extFromName) ? extFromName : 'jpg');
    const storagePath = `${WORKSPACE_ID}/memories/${memoryId}/${uid()}.${ext}`;
    const { error: upErr } = await client.storage.from(BUCKET).upload(storagePath, file, {
      contentType: file.type || 'image/jpeg',
      upsert: false
    });
    if (upErr) throw upErr;

    const { error: insErr } = await client.from('photos').insert({
      workspace_id: WORKSPACE_ID,
      author_id: session.user.id,
      memory_id: memoryId,
      file_path: storagePath,
      caption: caption || null,
      taken_at: takenAt || null
    });
    if (insErr) {
      await client.storage.from(BUCKET).remove([storagePath]).catch(() => {});
      throw insErr;
    }
  }

  async function removePhotoRecords(list) {
    if (!list.length) return;
    const ids = list.map(p => p.id).filter(Boolean);
    if (ids.length) {
      const { error } = await client.from('photos').delete().in('id', ids);
      if (error) throw error;
    }
    const privatePaths = list.map(p => p.file_path).filter(fp => fp && !isStaticPath(fp));
    if (privatePaths.length) {
      await client.storage.from(BUCKET).remove(privatePaths).catch(() => {});
    }
  }

  async function removeEntry(entry) {
    if (busy || !memberReady || !window.confirm('مطمئنی می‌خوای این مورد رو حذف کنی؟')) return;
    setBusy(true);
    try {
      const table = kind === 'memories' ? 'memories' : kind === 'daily' ? 'free_notes' : 'wishes';
      const privatePaths = kind === 'memories'
        ? (entry.photos || []).map(p => p.file_path).filter(fp => fp && !isStaticPath(fp))
        : [];
      const { error } = await client.from(table).delete().eq('id', entry.id);
      if (error) throw error;
      if (privatePaths.length) {
        await client.storage.from(BUCKET).remove(privatePaths).catch(() => {});
      }
      if (editing?.id === entry.id) resetForm();
      await refresh();
      announce('حذف شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  async function toggleWish(entry, checked, checkbox) {
    if (busy || !memberReady) return;
    const rect = checkbox.getBoundingClientRect();
    const completedAt = checked ? new Date().toISOString() : null;
    setBusy(true);
    try {
      const { error } = await client.from('wishes').update({
        is_completed: checked,
        completed_by: checked ? session.user.id : null,
        completed_at: completedAt
      }).eq('id', entry.id);
      if (error) throw error;
      if (editing?.id === entry.id) {
        editing = { ...editing, done: checked, completedAt: completedAt ? Date.parse(completedAt) : null };
      }
      await refresh();
      announce(checked ? 'یه آرزوی دیگه به واقعیت تبدیل شد!' : 'آرزو به فهرست در انتظار برگشت.');
      if (checked) celebrate(rect.left + rect.width / 2, rect.top + rect.height / 2);
    } catch (err) {
      checkbox.checked = !checked;
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  function renderEntry(entry) {
    const article = el('article', 'nb-entry' + (entry.done ? ' is-done' : ''));
    article.dataset.gsId = String(entry.id);
    if (kind === 'wishes') {
      const label = el('label', 'nb-wish-check');
      const check = el('input');
      check.type = 'checkbox';
      check.checked = !!entry.done;
      check.addEventListener('change', () => toggleWish(entry, check.checked, check));
      label.append(check, el('span', '', entry.text));
      article.append(label);
      if (entry.done && entry.completedAt) {
        const t = el('time', '', 'انجام‌شده در ' + dateFormat.format(new Date(entry.completedAt)));
        t.dateTime = new Date(entry.completedAt).toISOString();
        article.append(t);
      }
    } else {
      if (kind === 'memories') article.append(el('h3', '', entry.title));
      const d = kind === 'memories' ? new Date(entry.date + 'T12:00:00') : new Date(entry.createdAt);
      const t = el('time', '', kind === 'memories' ? dateFormat.format(d) : timeFormat.format(d));
      t.dateTime = kind === 'memories' ? entry.date : d.toISOString();
      article.append(t, el('p', '', entry.text));
      if (entry.photos?.length) {
        const grid = el('div', 'nb-photos');
        renderEntryPhotos(grid, entry.photos);
        article.append(grid);
      }
    }
    const actions = el('div', 'nb-entry-actions');
    actions.append(button('ویرایش', () => beginEdit(entry)), button('حذف', () => removeEntry(entry)));
    article.append(actions);
    return article;
  }

  function renderList(container, data, empty) {
    container.replaceChildren();
    if (!data.length) container.append(el('p', 'nb-empty', empty));
    else data.forEach(item => container.append(renderEntry(item)));
  }

  async function refresh() {
    entries = await fetchEntries();
    if (kind === 'wishes') {
      const done = entries.filter(e => e.done);
      const pending = entries.filter(e => !e.done);
      renderList($('entries'), pending, 'هنوز آرزویی در انتظار نیست.');
      renderList($('completed'), done, 'هنوز آرزویی انجام نشده.');
      $('wish-total').textContent = number(entries.length);
      $('wish-done').textContent = number(done.length);
      $('wish-bar').max = Math.max(1, entries.length);
      $('wish-bar').value = done.length;
    } else {
      renderList($('entries'), entries, kind === 'daily' ? 'هنوز نوشته‌ای ثبت نشده.' : 'هنوز خاطره‌ای ثبت نشده.');
    }
  }

  // ---------- Auth state ----------
  function showSignedOut(message = '') {
    session = null;
    memberReady = false;
    entries = [];
    if (workspaceEl) workspaceEl.hidden = true;
    if (userBar) userBar.hidden = true;
    if (authPanel) authPanel.hidden = false;
    setAuthError(message);
    setBusy(false);
    if (authSubmit) authSubmit.disabled = false;
    announce('');
  }

  async function activateSession(nextSession) {
    session = nextSession;
    if (!session?.user) {
      showSignedOut();
      return;
    }
    setAuthError('');
    if (userLabel) userLabel.textContent = session.user.email || 'حساب فعال';
    if (userBar) userBar.hidden = false;
    announce('در حال بارگذاری از Supabase…');
    setBusy(true);
    try {
      const { data: membership, error: memErr } = await client
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', WORKSPACE_ID)
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (memErr) throw memErr;
      if (!membership) {
        memberReady = false;
        if (workspaceEl) workspaceEl.hidden = true;
        if (authPanel) authPanel.hidden = false;
        setAuthError('این حساب هنوز به دفترهای این سایت اضافه نشده است.');
        announce('');
        setBusy(false);
        return;
      }
      memberReady = true;
      if (authPanel) authPanel.hidden = true;
      if (workspaceEl) workspaceEl.hidden = false;
      if (date && !date.value) date.value = today();
      await refresh();
      if (kind === 'daily') restoreDraft();
      announce('');
    } catch (err) {
      memberReady = false;
      if (workspaceEl) workspaceEl.hidden = true;
      if (authPanel) authPanel.hidden = false;
      setAuthError(friendlyError(err));
      announce('');
    } finally {
      setBusy(false);
    }
  }

  // ---------- Event handlers ----------
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !memberReady) return;
    const textVal = field.value.trim();
    const titleVal = title ? title.value.trim() : '';
    if (!textVal || (title && !titleVal)) {
      announce('لطفاً متن و عنوان لازم را وارد کن.', true);
      return;
    }
    setBusy(true);
    announce('در حال ذخیره در Supabase…');
    try {
      if (kind === 'memories') {
        const memDate = date.value || today();
        let memoryId = editing?.id;
        if (editing) {
          const { error } = await client.from('memories').update({
            title: titleVal,
            description: textVal,
            memory_date: memDate
          }).eq('id', memoryId);
          if (error) throw error;
          await removePhotoRecords(removedPhotos);
        } else {
          const { data, error } = await client.from('memories').insert({
            workspace_id: WORKSPACE_ID,
            author_id: session.user.id,
            title: titleVal,
            description: textVal,
            memory_date: memDate
          }).select('id').single();
          if (error) throw error;
          memoryId = data.id;
        }
        for (const file of newPhotos) {
          await uploadMemoryPhoto(memoryId, file, titleVal, memDate);
        }
      } else if (kind === 'daily') {
        if (editing) {
          const { error } = await client.from('free_notes').update({
            content: textVal
          }).eq('id', editing.id);
          if (error) throw error;
        } else {
          const { error } = await client.from('free_notes').insert({
            workspace_id: WORKSPACE_ID,
            author_id: session.user.id,
            content: textVal
          });
          if (error) throw error;
        }
      } else {
        if (editing) {
          const { error } = await client.from('wishes').update({
            title: textVal
          }).eq('id', editing.id);
          if (error) throw error;
        } else {
          const { error } = await client.from('wishes').insert({
            workspace_id: WORKSPACE_ID,
            author_id: session.user.id,
            title: textVal,
            is_completed: false
          });
          if (error) throw error;
        }
      }
      resetForm();
      await refresh();
      announce('با موفقیت در Supabase ذخیره شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  });

  cancel.addEventListener('click', () => {
    if (busy || !window.confirm('از ویرایش انصراف می‌دی؟')) return;
    resetForm();
    announce('ویرایش لغو شد.');
  });

  if (photoInput) {
    photoInput.addEventListener('change', async () => {
      const files = [...photoInput.files];
      photoInput.value = '';
      if (!files.length || busy || !memberReady) return;
      setBusy(true);
      try {
        let valid = 0;
        let oversized = 0;
        for (const file of files) {
          if (!/^image\/(jpeg|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.type)) continue;
          if (file.size > MAX_PHOTO_BYTES) {
            oversized++;
            continue;
          }
          const url = URL.createObjectURL(file);
          try {
            const image = new Image();
            image.src = url;
            await image.decode();
            newPhotos.push(file);
            valid++;
          } catch {} finally {
            URL.revokeObjectURL(url);
          }
        }
        renderFormPhotos();
        if (oversized) announce('حجم بعضی عکس‌ها بیشتر از ۱۰ مگابایت بود و اضافه نشدند.', true);
        else if (valid < files.length) announce('بعضی عکس‌ها قابل نمایش نبودند. از JPG، PNG یا WebP استفاده کن.', true);
        else announce('عکس‌ها آماده آپلود هستند.');
      } finally {
        setBusy(false);
      }
    });
  }

  if (kind === 'daily') field.addEventListener('input', saveDraft);

  if (authForm) {
    authForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (!client) return;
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
      } catch (err) {
        setAuthError(friendlyError(err));
      } finally {
        authSubmit.disabled = false;
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (!client || busy) return;
      setBusy(true);
      await client.auth.signOut().catch(() => {});
      resetForm();
      showSignedOut();
    });
  }

  window.addEventListener('pagehide', () => revoke(previewUrls));

  // ---------- Init ----------
  async function init() {
    if (!client) {
      showSignedOut('اتصال Supabase بارگذاری نشد. اینترنت یا VPN را بررسی کن و صفحه را تازه‌سازی کن.');
      return;
    }
    client.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') {
        resetForm();
        showSignedOut();
      } else if (event === 'SIGNED_IN' && nextSession?.user?.id !== session?.user?.id) {
        activateSession(nextSession);
      }
    });
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session) {
      showSignedOut();
      return;
    }
    await activateSession(data.session);
  }

  init();
})();
