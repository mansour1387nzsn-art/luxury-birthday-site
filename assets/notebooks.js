/* Private, device-local notebooks. IndexedDB stores entries and image blobs without a fixed app limit. */
(() => {
  'use strict';
  const kind = document.body.dataset.notebook;
  if (!['memories', 'daily', 'wishes'].includes(kind)) return;
  const $ = id => document.getElementById(id);
  const form = $('entry-form'), field = $('entry-text'), save = $('save-entry');
  const status = $('nb-status'), cancel = $('cancel-edit'), heading = $('editor-heading');
  const title = $('entry-title'), date = $('entry-date'), photoInput = $('entry-photos');
  const originalHeading = heading.textContent, originalSave = save.textContent;
  const draftKey = 'daily';
  let db, entries = [], editing = null, photos = [], busy = false, formUrls = [], listUrls = [];
  let draftQueue = Promise.resolve();
  const number = n => new Intl.NumberFormat('fa-IR').format(n);
  const dateFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {dateStyle:'long'});
  const timeFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {dateStyle:'long', timeStyle:'short'});
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  };
  const id = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const el = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  function announce(message, error = false) {
    status.textContent = message;
    status.dataset.error = String(error);
  }
  function openDb() {
    return new Promise((resolve,reject) => {
      const request = indexedDB.open('mahdieh-private-notebooks', 1);
      request.onupgradeneeded = () => {
        const d = request.result;
        const store = d.createObjectStore('entries', {keyPath:'id'});
        store.createIndex('kind','kind');
        d.createObjectStore('drafts', {keyPath:'key'});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Database blocked'));
    });
  }
  function read(store, method, value, index) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction(store,'readonly');
      const source = index ? tx.objectStore(store).index(index) : tx.objectStore(store);
      const req = source[method](value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function write(stores, action) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction(stores,'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error('Storage aborted'));
      tx.onerror = () => reject(tx.error || new Error('Storage error'));
      try { action(tx); } catch (error) { tx.abort(); reject(error); }
    });
  }
  const storeError = () => announce('ذخیره انجام نشد. فضای مرورگر یا دسترسی ذخیره‌سازی را بررسی کن و دوباره تلاش کن.',true);
  function setBusy(value) {
    busy = value;
    form.querySelectorAll('input,textarea,button').forEach(node => node.disabled = value);
    document.querySelectorAll('.nb-history button,.nb-history input').forEach(node => node.disabled = value);
  }
  function revoke(urls) { urls.forEach(url => URL.revokeObjectURL(url)); urls.length = 0; }
  function photoGrid(container, files, editable) {
    const urls = editable ? formUrls : listUrls;
    container.replaceChildren();
    files.forEach((file,index) => {
      const figure = el('figure');
      const img = el('img');
      const url = URL.createObjectURL(file); urls.push(url);
      img.src = url; img.alt = 'عکس خاطره ' + number(index+1); img.loading = 'lazy';
      if (editable) {
        figure.append(img);
        const caption = el('figcaption');
        const remove = button('حذف عکس', () => {
          photos.splice(index,1);
          renderPhotos();
        });
        caption.append(remove); figure.append(caption);
      } else {
        const link = el('a'); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.append(img); figure.append(link);
      }
      container.append(figure);
    });
  }
  function renderPhotos() {
    revoke(formUrls);
    if (photoInput) photoGrid($('photo-preview'), photos, true);
  }
  function button(label, fn) {
    const b = el('button','nb-small',label); b.type = 'button'; b.addEventListener('click',fn); return b;
  }
  function queueDraft() {
    if (kind !== 'daily' || !db) return;
    const snapshot = {key:draftKey, text:field.value, editing:editing?.id || null, updatedAt:Date.now()};
    $('draft-status').textContent = 'در حال ذخیره پیش‌نویس…';
    draftQueue = draftQueue.catch(() => {}).then(() => write(['drafts'], tx => {
      const store = tx.objectStore('drafts');
      if (snapshot.text || snapshot.editing) store.put(snapshot);
      else store.delete(draftKey);
    })).then(() => {
      $('draft-status').textContent = field.value ? 'پیش‌نویس ذخیره شد.' : '';
    }, () => {
      $('draft-status').textContent = 'پیش‌نویس ذخیره نشد.';
      storeError();
    });
  }
  function resetForm() {
    editing = null; photos = [];
    form.reset();
    if (date) date.value = today();
    renderPhotos();
    heading.textContent = originalHeading;
    save.textContent = originalSave;
    cancel.hidden = true;
    if (kind === 'daily') $('draft-status').textContent = '';
  }
  async function beginEdit(entry) {
    if (busy) return;
    if (field.value.trim() && (editing?.id !== entry.id) && !window.confirm('نوشته فعلی هنوز ثبت نشده. تغییرات فعلی کنار گذاشته شوند؟')) return;
    editing = entry;
    field.value = entry.text;
    if (title) title.value = entry.title;
    if (date) date.value = entry.date;
    photos = [...(entry.photos || [])]; renderPhotos();
    heading.textContent = 'ویرایش';
    save.textContent = 'ذخیره تغییرات';
    cancel.hidden = false;
    queueDraft();
    form.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    field.focus({preventScroll:true});
  }
  async function removeEntry(entry) {
    if (busy || !window.confirm('مطمئنی می‌خوای این مورد رو حذف کنی؟')) return;
    setBusy(true);
    try {
      await draftQueue;
      await write(kind === 'daily' ? ['entries','drafts'] : ['entries'], tx => {
        tx.objectStore('entries').delete(entry.id);
        if (kind === 'daily' && editing?.id === entry.id) tx.objectStore('drafts').delete(draftKey);
      });
      if (editing?.id === entry.id) resetForm();
      await refresh(); announce('حذف شد.');
    } catch { storeError(); }
    finally { setBusy(false); }
  }
  function celebrate(x,y) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = $('nb-celebration');
    for (let i=0;i<22;i++) {
      const dot = el('span','nb-spark',i%3===0?'♥':'✦');
      const a = i*Math.PI*2/22;
      const r = 45 + Math.random()*90;
      dot.style.left = x+'px'; dot.style.top = y+'px';
      dot.style.setProperty('--x', Math.cos(a)*r+'px'); dot.style.setProperty('--y', Math.sin(a)*r+'px');
      dot.style.setProperty('--r', (i*37-160)+'deg');
      dot.style.setProperty('--spark', ['var(--pink)','var(--purple)','var(--blue-soft)'][i%3]);
      layer.append(dot); setTimeout(() => dot.remove(), 1000);
    }
  }
  async function toggleWish(entry, checked, checkbox) {
    if (busy) return;
    const rect = checkbox.getBoundingClientRect();
    setBusy(true);
    try {
      await write(['entries'],tx => tx.objectStore('entries').put({...entry,done:checked,completedAt:checked?Date.now():null}));
      if (editing?.id===entry.id) editing = {...editing,done:checked,completedAt:checked?Date.now():null};
      await refresh();
      announce(checked?'یه آرزوی دیگه به واقعیت تبدیل شد!':'آرزو به فهرست در انتظار برگشت.');
      if (checked) celebrate(rect.left+rect.width/2,rect.top+rect.height/2);
    } catch { checkbox.checked = !checked; storeError(); }
    finally { setBusy(false); }
  }
  function renderEntry(entry) {
    const article = el('article','nb-entry'+(entry.done?' is-done':''));
    if (kind === 'wishes') {
      const label = el('label','nb-wish-check');
      const check = el('input'); check.type = 'checkbox'; check.checked = !!entry.done;
      check.addEventListener('change',() => toggleWish(entry,check.checked,check));
      label.append(check, el('span','',entry.text)); article.append(label);
      if (entry.done && entry.completedAt) {
        const t = el('time','', 'انجام‌شده در '+dateFormat.format(new Date(entry.completedAt))); t.dateTime = new Date(entry.completedAt).toISOString(); article.append(t);
      }
    } else {
      if (kind === 'memories') article.append(el('h3','',entry.title));
      const d = kind === 'memories' ? new Date(entry.date+'T12:00:00') : new Date(entry.createdAt);
      const t = el('time','',kind==='memories'?dateFormat.format(d):timeFormat.format(d));
      t.dateTime = kind==='memories'?entry.date:d.toISOString();
      article.append(t, el('p','',entry.text));
      if (entry.photos?.length) {
        const grid = el('div','nb-photos');
        photoGrid(grid,entry.photos,false); article.append(grid);
      }
    }
    const actions = el('div','nb-entry-actions');
    actions.append(button('ویرایش',()=>beginEdit(entry)),button('حذف',()=>removeEntry(entry)));
    article.append(actions); return article;
  }
  function renderList(container, data, empty) {
    container.replaceChildren();
    if (!data.length) container.append(el('p','nb-empty',empty));
    else data.forEach(item => container.append(renderEntry(item)));
  }
  async function refresh() {
    entries = await read('entries','getAll',kind,'kind');
    entries.sort((a,b) => kind==='memories' ? b.date.localeCompare(a.date)||b.createdAt-a.createdAt : b.createdAt-a.createdAt);
    revoke(listUrls);
    if (kind==='wishes') {
      const done = entries.filter(e=>e.done), pending = entries.filter(e=>!e.done);
      renderList($('entries'),pending,'هنوز آرزویی در انتظار نیست.');
      renderList($('completed'),done,'هنوز آرزویی انجام نشده.');
      $('wish-total').textContent = number(entries.length);
      $('wish-done').textContent = number(done.length);
      $('wish-bar').max = Math.max(1,entries.length); $('wish-bar').value = done.length;
    } else renderList($('entries'),entries,kind==='daily'?'هنوز نوشته‌ای ثبت نشده.':'هنوز خاطره‌ای ثبت نشده.');
  }
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (busy || !db) return;
    if (!field.value.trim() || (title && !title.value.trim())) {
      announce('لطفاً متن و عنوان لازم را وارد کن.',true); return;
    }
    const entry = {...editing,id:editing?.id||id(),kind,text:field.value.trim(),createdAt:editing?.createdAt||Date.now(),updatedAt:Date.now()};
    if (kind==='memories') Object.assign(entry,{title:title.value.trim(),date:date.value,photos:[...photos]});
    if (kind==='wishes') entry.done = editing?.done || false;
    setBusy(true);
    try {
      await draftQueue;
      await write(kind==='daily'?['entries','drafts']:['entries'],tx => {
        tx.objectStore('entries').put(entry);
        if (kind==='daily') tx.objectStore('drafts').delete(draftKey);
      });
      resetForm(); await refresh(); announce('با موفقیت ذخیره شد.');
      navigator.storage?.persist?.().catch(()=>{});
    } catch { storeError(); }
    finally { setBusy(false); }
  });
  cancel.addEventListener('click',async () => {
    if (busy || !window.confirm('از ویرایش انصراف می‌دی؟')) return;
    setBusy(true);
    try {
      await draftQueue;
      if (kind==='daily') await write(['drafts'],tx=>tx.objectStore('drafts').delete(draftKey));
      resetForm(); announce('ویرایش لغو شد.');
    } catch { storeError(); } finally { setBusy(false); }
  });
  if (photoInput) photoInput.addEventListener('change',async () => {
    const files = [...photoInput.files];
    photoInput.value = '';
    if (!files.length || busy) return;
    setBusy(true);
    try {
      let valid = 0;
      for (const file of files) {
        if (!/^image\/(jpeg|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.type)) continue;
        const url = URL.createObjectURL(file);
        try {
          const image = new Image(); image.src = url; await image.decode();
          photos.push(file); valid++;
        } catch {} finally { URL.revokeObjectURL(url); }
      }
      renderPhotos();
      if (valid < files.length) announce('بعضی عکس‌ها قابل نمایش نبودند. از JPG، PNG یا WebP استفاده کن.',true);
      else announce('عکس‌ها آماده ثبت هستند.');
    } finally { setBusy(false); }
  });
  if (kind==='daily') field.addEventListener('input',queueDraft);
  async function init() {
    setBusy(true);
    try {
      db = await openDb(); await refresh();
      if (date) date.value = today();
      if (kind==='daily') {
        const draft = await read('drafts','get',draftKey);
        if (draft) {
          editing = entries.find(e=>e.id===draft.editing) || null;
          field.value = draft.text;
          if (editing) { heading.textContent='ویرایش';save.textContent='ذخیره تغییرات';cancel.hidden=false; }
          $('draft-status').textContent='پیش‌نویس قبلی بازیابی شد.';
        }
      }
      db.onversionchange = () => { db.close(); setBusy(true); announce('برای ادامه صفحه را تازه‌سازی کن.',true); };
      setBusy(false);
    } catch { announce('ذخیره‌سازی این مرورگر در دسترس نیست؛ دفتر هنوز قابل استفاده نیست.',true); }
  }
  init();
})();
