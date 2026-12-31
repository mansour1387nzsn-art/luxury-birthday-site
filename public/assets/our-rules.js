/* ============================================================================
 * قانون‌هامون (Our Rules) — کامپوننت مستقل HTML/CSS/JS
 * - ذخیره محلی در localStorage + پشتیبان‌گیری/بازیابی JSON
 * - همگام‌سازی زنده با Supabase (جدول public.our_rules با RLS) در صورت ورود به حساب
 * - نویسنده: ماهی (mahi) / کوروش (kurosh) — هماهنگ با هویت انتخاب‌شده در مود روزانه
 * - چرخه وضعیت: فعال -> پیشنهاد تغییر (تأیید یا رد با دلیل کوتاه فقط توسط طرف مقابل) -> بایگانی (قابل بازگشت، بدون حذف کامل)
 * - مرتب‌سازی بالا/پایین، نظر روی هر قانون و جستجوی متنی در فعال‌ها و بایگانی
 * ============================================================================ */
(() => {
  'use strict';
  if (document.body.dataset.page !== 'our-rules') return;

  // ---------- ثابت‌ها ----------
  const STORAGE_KEY = 'mahdieh-our-rules-v1';
  const SHARED_ACTOR_KEY = 'mahdieh-mood-actor-v1'; // هماهنگ با صفحه مود روزانه ('me'=ماهی, 'partner'=کوروش)
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const MAX_LEN = 200;

  const WRITER_LABEL = { mahi: 'ماهی', kurosh: 'کوروش' };
  const STATUS_LABEL = {
    active: 'فعال',
    proposed: 'پیشنهاد تغییر',
    archived: 'بایگانی'
  };
  const OTHER_WRITER = w => (w === 'mahi' ? 'kurosh' : 'mahi');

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
  const timeFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const uid = () => globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  const normalize = s => String(s || '')
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // ---------- وضعیت برنامه ----------
  const client = window.supabaseClient;
  let rules = [];
  let actor = loadActor(); // 'mahi' | 'kurosh'
  let session = null;
  let memberReady = false;
  let busy = false;
  const openComments = new Set();
  const openPropose = new Set();
  const openReject = new Set();

  // ---------- ارجاع به المان‌ها ----------
  const syncBar = $('or-sync-bar');
  const syncText = $('or-sync-text');
  const openAuthBtn = $('or-open-auth');
  const logoutBtn = $('or-logout');
  const authPanel = $('or-auth-panel');
  const authForm = $('or-auth-form');
  const authEmail = $('or-auth-email');
  const authPassword = $('or-auth-password');
  const authError = $('or-auth-error');
  const authSubmit = $('or-auth-submit');
  const authClose = $('or-auth-close');
  const statusEl = $('or-status');

  const addForm = $('or-add-form');
  const newText = $('or-new-text');
  const newChar = $('or-new-char');
  const addBtn = $('or-add-btn');

  const searchInput = $('or-search');
  const statActive = $('or-stat-active');
  const statProposed = $('or-stat-proposed');
  const statArchived = $('or-stat-archived');
  const activeCount = $('or-active-count');
  const archivedCount = $('or-archived-count');
  const activeList = $('or-active-list');
  const archivedList = $('or-archived-list');

  const exportBtn = $('or-export-json');
  const importInput = $('or-import-json');

  // ---------- مدیریت localStorage ----------
  function loadActor() {
    try {
      const v = localStorage.getItem(SHARED_ACTOR_KEY);
      if (v === 'partner' || v === 'kurosh') return 'kurosh';
      return 'mahi';
    } catch { return 'mahi'; }
  }
  function saveActor(w) {
    actor = w === 'kurosh' ? 'kurosh' : 'mahi';
    try { localStorage.setItem(SHARED_ACTOR_KEY, actor === 'kurosh' ? 'partner' : 'me'); } catch {}
    document.querySelectorAll('[data-writer]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.writer === actor));
    });
  }
  function loadLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(isValidRule).map(normalizeRule) : [];
    } catch { return []; }
  }
  function saveLocal(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch {}
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('gs:data-changed'));
    }
  }

  function isValidRule(r) {
    return r && typeof r.text === 'string' && r.text.trim().length > 0
      && (r.writer === 'mahi' || r.writer === 'kurosh')
      && ['active', 'proposed', 'archived'].includes(r.status || 'active');
  }
  function normalizeRule(r, idx = 0) {
    return {
      id: r.id || uid(),
      text: Array.from(String(r.text).trim()).slice(0, MAX_LEN).join(''),
      writer: r.writer === 'kurosh' ? 'kurosh' : 'mahi',
      status: ['active', 'proposed', 'archived'].includes(r.status) ? r.status : 'active',
      sortOrder: Number.isFinite(r.sortOrder) ? r.sortOrder : idx,
      proposedText: r.proposedText ? Array.from(String(r.proposedText)).slice(0, MAX_LEN).join('') : null,
      proposedBy: r.proposedBy === 'mahi' || r.proposedBy === 'kurosh' ? r.proposedBy : null,
      proposedAt: r.proposedAt || null,
      lastRejectReason: r.lastRejectReason ? Array.from(String(r.lastRejectReason)).slice(0, MAX_LEN).join('') : '',
      lastRejectedBy: r.lastRejectedBy === 'mahi' || r.lastRejectedBy === 'kurosh' ? r.lastRejectedBy : null,
      comments: Array.isArray(r.comments)
        ? r.comments.filter(c => c && typeof c.text === 'string' && c.text.trim()).map(c => ({
            id: c.id || uid(),
            writer: c.writer === 'kurosh' ? 'kurosh' : 'mahi',
            text: Array.from(String(c.text).trim()).slice(0, MAX_LEN).join(''),
            createdAt: c.createdAt || new Date().toISOString()
          }))
        : [],
      createdAt: r.createdAt || new Date().toISOString()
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
    if (/row-level security|permission denied/i.test(m)) return 'این حساب اجازه دسترسی به قانون‌هامون را ندارد.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'ارتباط با Supabase برقرار نشد؛ فعلاً روی همین مرورگر ذخیره می‌شود.';
    return 'انجام این کار الان ممکن نشد. کمی بعد دوباره امتحان کن.';
  }
  function setBusy(v) {
    busy = v;
    addBtn.disabled = v;
    if (logoutBtn) logoutBtn.disabled = v;
  }
  function updateNewCounter() {
    const len = Array.from(newText.value).length;
    newChar.textContent = `${fa(len)} / ${fa(MAX_LEN)}`;
  }

  // ---------- عملیات Supabase / محلی ----------
  function mapRow(row) {
    return normalizeRule({
      id: row.id,
      text: row.text,
      writer: row.writer,
      status: row.status,
      sortOrder: row.sort_order,
      proposedText: row.proposed_text,
      proposedBy: row.proposed_by,
      proposedAt: row.proposed_at,
      lastRejectReason: row.last_reject_reason,
      lastRejectedBy: row.last_rejected_by,
      comments: row.comments,
      createdAt: row.created_at
    });
  }
  function toDbPatch(rule) {
    return {
      text: rule.text,
      writer: rule.writer,
      status: rule.status,
      sort_order: rule.sortOrder,
      proposed_text: rule.proposedText,
      proposed_by: rule.proposedBy,
      proposed_at: rule.proposedAt,
      last_reject_reason: rule.lastRejectReason || '',
      last_rejected_by: rule.lastRejectedBy || null,
      comments: rule.comments
    };
  }

  async function pullFromSupabase() {
    const { data, error } = await client
      .from('our_rules')
      .select('id,text,writer,status,sort_order,proposed_text,proposed_by,proposed_at,last_reject_reason,last_rejected_by,comments,created_at,updated_at')
      .eq('workspace_id', WORKSPACE_ID)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw error;
    rules = (data || []).map(mapRow);
    saveLocal(rules);
    render();
  }

  function sortActive(list) {
    return [...list].sort((a, b) => a.sortOrder - b.sortOrder || String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  async function persistUpdate(rule, message) {
    setBusy(true);
    try {
      if (memberReady && client && !String(rule.id).startsWith('local-')) {
        const { error } = await client.from('our_rules').update(toDbPatch(rule)).eq('id', rule.id);
        if (error) throw error;
        await pullFromSupabase();
      } else {
        rules = rules.map(r => r.id === rule.id ? rule : r);
        saveLocal(rules);
        render();
      }
      if (message) announce(message);
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  async function addRule(event) {
    event.preventDefault();
    if (busy) return;
    const text = Array.from(newText.value.trim()).slice(0, MAX_LEN).join('');
    if (!text) {
      announce('لطفاً متن قانون رو بنویس.', true);
      newText.focus();
      return;
    }
    const activeItems = rules.filter(r => r.status !== 'archived');
    const nextOrder = activeItems.length ? Math.max(...activeItems.map(r => r.sortOrder)) + 1 : 0;

    setBusy(true);
    try {
      if (memberReady && client) {
        const { error } = await client.from('our_rules').insert({
          workspace_id: WORKSPACE_ID,
          author_id: session.user.id,
          text,
          writer: actor,
          status: 'active',
          sort_order: nextOrder,
          comments: []
        });
        if (error) throw error;
        await pullFromSupabase();
        announce(`قرار کوچیک جدید توسط ${WRITER_LABEL[actor]} ثبت شد و بین دستگاه‌ها همگام است 💗`);
      } else {
        const rec = normalizeRule({
          id: `local-${uid()}`,
          text,
          writer: actor,
          status: 'active',
          sortOrder: nextOrder,
          comments: [],
          createdAt: new Date().toISOString()
        });
        rules.push(rec);
        saveLocal(rules);
        render();
        announce(`قرار کوچیک جدید روی این مرورگر ثبت شد.`);
      }
      newText.value = '';
      updateNewCounter();
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  // ---------- جابه‌جایی ترتیب (بالا / پایین) ----------
  async function moveRule(rule, delta) {
    if (busy) return;
    const ordered = sortActive(rules.filter(r => r.status !== 'archived'));
    const idx = ordered.findIndex(r => r.id === rule.id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ordered.length) return;

    // بازنویسی مرتب sort_order تا هیچ مقدار تکراری یا پرش عجیبی باقی نماند
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(targetIdx, 0, moved);
    const updates = ordered.map((r, i) => ({ ...r, sortOrder: i }));

    setBusy(true);
    try {
      if (memberReady && client) {
        for (const r of updates) {
          const { error } = await client.from('our_rules').update({ sort_order: r.sortOrder }).eq('id', r.id);
          if (error) throw error;
        }
        await pullFromSupabase();
      } else {
        const orderMap = new Map(updates.map(u => [u.id, u.sortOrder]));
        rules = rules.map(r => orderMap.has(r.id) ? { ...r, sortOrder: orderMap.get(r.id) } : r);
        saveLocal(rules);
        render();
      }
      announce('ترتیب قانون‌ها به‌روز شد.');
    } catch (err) {
      announce(friendlyError(err), true);
    } finally {
      setBusy(false);
    }
  }

  // ---------- فیلتر جستجو ----------
  function matchesQuery(rule, q) {
    if (!q) return true;
    const hay = normalize([
      rule.text,
      rule.proposedText || '',
      rule.lastRejectReason || '',
      WRITER_LABEL[rule.writer],
      ...(rule.comments || []).map(c => c.text + ' ' + WRITER_LABEL[c.writer])
    ].join(' '));
    return hay.includes(q);
  }

  // ---------- ساخت کارت هر قانون ----------
  function makeCard(rule, idx, totalActive, isSearching) {
    const isArchived = rule.status === 'archived';
    const isProposed = rule.status === 'proposed';
    const card = el('article', 'or-card' + (rule.writer === 'kurosh' ? ' by-kurosh' : '') + (isProposed ? ' is-proposed' : '') + (isArchived ? ' is-archived' : ''));
    card.dataset.gsId = String(rule.id);

    // هدر کارت: شماره، نویسنده، تاریخ، وضعیت، و دکمه‌های بالا/پایین
    const top = el('div', 'or-card-top');
    const meta = el('div', 'or-meta');
    if (!isArchived) meta.append(el('span', 'or-num', fa(idx + 1)));
    meta.append(el('span', 'or-writer-tag' + (rule.writer === 'kurosh' ? ' kurosh' : ''), WRITER_LABEL[rule.writer]));
    meta.append(el('span', 'or-status-badge ' + rule.status, STATUS_LABEL[rule.status]));
    const dateSpan = el('time', '', dateFmt.format(new Date(rule.createdAt)));
    dateSpan.dateTime = rule.createdAt;
    meta.append(dateSpan);
    top.append(meta);

    if (!isArchived && !isSearching) {
      const reorder = el('div', 'or-reorder');
      const upBtn = el('button', 'or-chip-btn is-icon', '↑');
      upBtn.type = 'button';
      upBtn.disabled = idx === 0 || busy;
      upBtn.setAttribute('aria-label', 'انتقال به بالا');
      upBtn.addEventListener('click', () => moveRule(rule, -1));

      const downBtn = el('button', 'or-chip-btn is-icon', '↓');
      downBtn.type = 'button';
      downBtn.disabled = idx === totalActive - 1 || busy;
      downBtn.setAttribute('aria-label', 'انتقال به پایین');
      downBtn.addEventListener('click', () => moveRule(rule, 1));
      reorder.append(upBtn, downBtn);
      top.append(reorder);
    }
    card.append(top);

    // متن اصلی قانون
    card.append(el('p', 'or-rule-text', rule.text));

    // باکس پیشنهاد تغییر (در انتظار تأیید طرف مقابل)
    if (isProposed && rule.proposedText) {
      const pBox = el('div', 'or-proposal-box');
      const proposer = rule.proposedBy || OTHER_WRITER(rule.writer);
      const approver = OTHER_WRITER(proposer);
      pBox.append(el('div', 'or-proposal-head', `پیشنهاد تغییر از طرف ${WRITER_LABEL[proposer]} (منتظر نظر ${WRITER_LABEL[approver]})`));
      pBox.append(el('p', 'or-proposal-text', rule.proposedText));

      if (actor === approver) {
        const pActions = el('div', 'or-card-actions');
        const acceptBtn = el('button', 'or-chip-btn is-ok', '✓ تأیید و اعمال تغییر');
        acceptBtn.type = 'button';
        acceptBtn.addEventListener('click', () => {
          openReject.delete(rule.id);
          persistUpdate({
            ...rule,
            text: rule.proposedText,
            status: 'active',
            proposedText: null,
            proposedBy: null,
            proposedAt: null,
            lastRejectReason: '',
            lastRejectedBy: null
          }, 'تغییر پیشنهادی با توافق هر دو نفر اعمال شد! 💗');
        });
        const rejectToggle = el('button', 'or-chip-btn is-danger', 'رد کردن با دلیل کوتاه');
        rejectToggle.type = 'button';
        rejectToggle.addEventListener('click', () => {
          if (openReject.has(rule.id)) openReject.delete(rule.id);
          else openReject.add(rule.id);
          render();
        });
        pActions.append(acceptBtn, rejectToggle);
        pBox.append(pActions);

        if (openReject.has(rule.id)) {
          const rForm = el('form', 'or-inline-form');
          const rInput = el('input');
          rInput.type = 'text';
          rInput.maxLength = MAX_LEN;
          rInput.placeholder = 'دلیل کوتاه و دوستانه (اختیاری)…';
          const rBtns = el('div', 'or-card-actions');
          const sendReject = el('button', 'or-chip-btn is-danger', 'ثبت رد پیشنهاد');
          sendReject.type = 'submit';
          const cancelR = el('button', 'or-chip-btn', 'انصراف');
          cancelR.type = 'button';
          cancelR.addEventListener('click', () => { openReject.delete(rule.id); render(); });
          rBtns.append(sendReject, cancelR);
          rForm.append(rInput, rBtns);
          rForm.addEventListener('submit', e => {
            e.preventDefault();
            const reason = Array.from(rInput.value.trim()).slice(0, MAX_LEN).join('');
            openReject.delete(rule.id);
            persistUpdate({
              ...rule,
              status: 'active',
              proposedText: null,
              proposedBy: null,
              proposedAt: null,
              lastRejectReason: reason,
              lastRejectedBy: actor
            }, 'پیشنهاد تغییر رد شد و متن قبلی باقی ماند.');
          });
          pBox.append(rForm);
        }
      } else {
        pBox.append(el('p', 'or-sub', `برای تأیید یا رد کردن، هویت بالا را روی «${WRITER_LABEL[approver]}» بگذار.`));
      }
      card.append(pBox);
    }

    // نمایش آخرین دلیل رد پیشنهاد (اگر وجود داشته باشد)
    if (!isProposed && rule.lastRejectReason) {
      const who = rule.lastRejectedBy ? WRITER_LABEL[rule.lastRejectedBy] : 'طرف مقابل';
      card.append(el('p', 'or-reject-note', `یادداشت ${who} درباره تغییر قبلی: ${rule.lastRejectReason}`));
    }

    // دکمه‌های عملیاتی کارت
    const actions = el('div', 'or-card-actions');
    const cCount = (rule.comments || []).length;
    const commentToggle = el('button', 'or-chip-btn', cCount ? `💬 نظرها (${fa(cCount)})` : '💬 نظر دادن');
    commentToggle.type = 'button';
    commentToggle.addEventListener('click', () => {
      if (openComments.has(rule.id)) openComments.delete(rule.id);
      else openComments.add(rule.id);
      render();
    });
    actions.append(commentToggle);

    if (!isArchived) {
      // پیشنهاد تغییر — عمدتاً برای قانون طرف مقابل (ولی اگر هرکس خواست روی متن پیشنهادی خودش هم ویرایش بزند، فقط وقتی که فعال و مال طرف مقابل باشد یا به‌صورت واضح نشان داده شود)
      if (!isProposed && actor !== rule.writer) {
        const proposeBtn = el('button', 'or-chip-btn is-warn', '✎ پیشنهاد تغییر');
        proposeBtn.type = 'button';
        proposeBtn.addEventListener('click', () => {
          if (openPropose.has(rule.id)) openPropose.delete(rule.id);
          else openPropose.add(rule.id);
          render();
        });
        actions.append(proposeBtn);
      } else if (!isProposed && actor === rule.writer) {
        const hint = el('span', 'or-sub', `برای پیشنهاد تغییر، «${WRITER_LABEL[OTHER_WRITER(rule.writer)]}» انتخاب شود`);
        actions.append(hint);
      }

      const archiveBtn = el('button', 'or-chip-btn', 'انتقال به بایگانی');
      archiveBtn.type = 'button';
      archiveBtn.addEventListener('click', () => {
        if (!window.confirm('این قانون به بایگانی منتقل شود؟ (هر وقت خواستی می‌تونی برش گردونی)')) return;
        persistUpdate({ ...rule, status: 'archived', proposedText: null, proposedBy: null, proposedAt: null }, 'به بخش بایگانی منتقل شد.');
      });
      actions.append(archiveBtn);
    } else {
      const restoreBtn = el('button', 'or-chip-btn is-accent', 'بازگشت به فعال‌ها');
      restoreBtn.type = 'button';
      restoreBtn.addEventListener('click', () => {
        persistUpdate({ ...rule, status: 'active' }, 'قانون دوباره به لیست فعال‌ها برگشت.');
      });
      actions.append(restoreBtn);
    }
    card.append(actions);

    // فرم پیشنهاد تغییر
    if (!isArchived && !isProposed && openPropose.has(rule.id) && actor !== rule.writer) {
      const pForm = el('form', 'or-inline-form');
      const pLabel = el('label', 'or-sub', `متن جدید پیشنهادی از طرف ${WRITER_LABEL[actor]} (حداکثر ۲۰۰ کاراکتر):`);
      const pArea = el('textarea');
      pArea.maxLength = MAX_LEN;
      pArea.required = true;
      pArea.value = rule.text;
      const pBtns = el('div', 'or-card-actions');
      const sendP = el('button', 'or-chip-btn is-warn', 'ثبت پیشنهاد تغییر');
      sendP.type = 'submit';
      const cancelP = el('button', 'or-chip-btn', 'انصراف');
      cancelP.type = 'button';
      cancelP.addEventListener('click', () => { openPropose.delete(rule.id); render(); });
      pBtns.append(sendP, cancelP);
      pForm.append(pLabel, pArea, pBtns);
      pForm.addEventListener('submit', e => {
        e.preventDefault();
        const nextText = Array.from(pArea.value.trim()).slice(0, MAX_LEN).join('');
        if (!nextText) return;
        openPropose.delete(rule.id);
        persistUpdate({
          ...rule,
          status: 'proposed',
          proposedText: nextText,
          proposedBy: actor,
          proposedAt: new Date().toISOString()
        }, `پیشنهاد تغییر ثبت شد و منتظر تأیید ${WRITER_LABEL[OTHER_WRITER(actor)]} است.`);
      });
      card.append(pForm);
    }

    // بخش نظرها (کامنت‌ها)
    if (openComments.has(rule.id)) {
      const cWrap = el('div', 'or-comments');
      if (!cCount) {
        cWrap.append(el('p', 'or-sub', 'هنوز نظری ثبت نشده؛ می‌تونی بنویسی چرا این قانون مهمه یا چه حسی بهش داری.'));
      } else {
        rule.comments.forEach(c => {
          const item = el('div', 'or-comment-item');
          const cMeta = el('div', 'or-comment-meta');
          cMeta.append(el('span', 'or-writer-tag' + (c.writer === 'kurosh' ? ' kurosh' : ''), WRITER_LABEL[c.writer]));
          cMeta.append(el('time', '', timeFmt.format(new Date(c.createdAt))));
          item.append(cMeta, el('p', 'or-comment-text', c.text));
          cWrap.append(item);
        });
      }

      const cForm = el('form', 'or-comment-form');
      const cInput = el('textarea');
      cInput.maxLength = MAX_LEN;
      cInput.required = true;
      cInput.rows = 2;
      cInput.placeholder = `نظر ${WRITER_LABEL[actor]} درباره این قانون…`;
      const cBtn = el('button', 'or-chip-btn is-accent', 'ثبت نظر');
      cBtn.type = 'submit';
      cForm.append(cInput, cBtn);
      cForm.addEventListener('submit', e => {
        e.preventDefault();
        const text = Array.from(cInput.value.trim()).slice(0, MAX_LEN).join('');
        if (!text) return;
        const nextComments = [...(rule.comments || []), { id: uid(), writer: actor, text, createdAt: new Date().toISOString() }];
        persistUpdate({ ...rule, comments: nextComments }, 'نظرت ثبت شد.');
      });
      cWrap.append(cForm);
      card.append(cWrap);
    }

    return card;
  }

  // ---------- رندر صفحه ----------
  function render() {
    const q = normalize(searchInput.value);
    const allActive = sortActive(rules.filter(r => r.status !== 'archived'));
    const allArchived = rules.filter(r => r.status === 'archived');
    const proposedTotal = allActive.filter(r => r.status === 'proposed').length;

    statActive.textContent = fa(allActive.length);
    statProposed.textContent = fa(proposedTotal);
    statArchived.textContent = fa(allArchived.length);

    const shownActive = allActive.filter(r => matchesQuery(r, q));
    const shownArchived = allArchived.filter(r => matchesQuery(r, q));

    activeCount.textContent = `${fa(shownActive.length)} قانون`;
    archivedCount.textContent = `${fa(shownArchived.length)} قانون`;

    activeList.replaceChildren();
    if (!shownActive.length) {
      activeList.append(el('p', 'or-empty', q ? 'قانون فعالی با این جستجو پیدا نشد.' : 'هنوز قانونی اضافه نشده؛ اولین قرار کوچیک و مهربونتون رو بنویسید.'));
    } else {
      shownActive.forEach((rule, idx) => activeList.append(makeCard(rule, idx, shownActive.length, !!q)));
    }

    archivedList.replaceChildren();
    if (!shownArchived.length) {
      archivedList.append(el('p', 'or-empty', q ? 'موردی در بایگانی با این جستجو پیدا نشد.' : 'فعلاً قانونی در بایگانی نیست.'));
    } else {
      shownArchived.forEach((rule, idx) => archivedList.append(makeCard(rule, idx, shownArchived.length, true)));
    }
  }

  // ---------- پشتیبان‌گیری و بازیابی JSON ----------
  function exportJson() {
    const payload = { version: 1, exportedAt: new Date().toISOString(), rules };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `our-rules-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('فایل پشتیبان JSON دانلود شد.');
  }

  async function importJson(file) {
    if (!file) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      const raw = Array.isArray(parsed) ? parsed : parsed?.rules;
      if (!Array.isArray(raw)) throw new Error('invalid');
      const imported = raw.filter(isValidRule).map((r, i) => normalizeRule(r, i));
      if (!imported.length) {
        announce('قانون معتبری در فایل JSON پیدا نشد.', true);
        return;
      }

      if (memberReady && client) {
        for (const r of imported) {
          const { error } = await client.from('our_rules').insert({
            workspace_id: WORKSPACE_ID,
            author_id: session.user.id,
            ...toDbPatch(r)
          });
          if (error) throw error;
        }
        await pullFromSupabase();
      } else {
        const existingIds = new Set(rules.map(x => x.id));
        imported.forEach(r => {
          rules.push(existingIds.has(r.id) ? { ...r, id: `local-${uid()}` } : r);
        });
        saveLocal(rules);
        render();
      }
      announce(`${fa(imported.length)} قانون از فایل پشتیبان اضافه شد.`);
    } catch {
      announce('فایل JSON معتبر نیست یا ورود داده انجام نشد.', true);
    } finally {
      importInput.value = '';
      setBusy(false);
    }
  }

  // ---------- حالت محلی / Supabase Auth ----------
  function showLocalMode(msg = '') {
    session = null;
    memberReady = false;
    rules = loadLocal();
    syncBar.classList.remove('is-connected');
    syncText.textContent = msg || 'ذخیره محلی فعال است (localStorage) — برای همگام‌سازی بین ماهی و کوروش وارد حساب Supabase شو.';
    openAuthBtn.hidden = false;
    logoutBtn.hidden = true;
    render();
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
      syncText.textContent = `متصل به حساب مشترک Supabase (${session.user.email}) — همه قانون‌ها و نظرها همگام هستند.`;
      openAuthBtn.hidden = true;
      logoutBtn.hidden = false;
      await pullFromSupabase();
    } catch (err) {
      showLocalMode();
      announce(friendlyError(err), true);
    }
  }

  // ---------- اتصال رویدادها ----------
  saveActor(actor);
  document.querySelectorAll('[data-writer]').forEach(btn => {
    btn.addEventListener('click', () => {
      saveActor(btn.dataset.writer);
      render();
      announce(`الان به عنوان «${WRITER_LABEL[actor]}» فعالیت می‌کنی.`);
    });
  });

  newText.addEventListener('input', updateNewCounter);
  addForm.addEventListener('submit', addRule);
  searchInput.addEventListener('input', render);
  exportBtn.addEventListener('click', exportJson);
  importInput.addEventListener('change', () => importJson(importInput.files[0]));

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

  // ---------- شروع ----------
  async function init() {
    rules = loadLocal();
    updateNewCounter();
    render();
    if (!client) {
      showLocalMode('اتصال Supabase بارگذاری نشد؛ فعلاً در localStorage ذخیره می‌شود.');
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
