/* ============================================================================
 * جستجوی سراسری (Global Search)
 * - باز شدن از دکمه ذره‌بین هدر، کلید `/` یا `Ctrl+K` (و `Cmd+K` در مک)
 * - نمایش تمام‌صفحه روی موبایل، حرکت با کلیدهای ↑ / ↓ و باز کردن با Enter و بستن با Esc
 * - نرمال‌سازی دقیق فارسی: ی/ي، ک/ك، اعداد فارسی/انگلیسی، حذف نیم‌فاصله (ZWNJ) و اعراب
 * - حفظ حریم خصوصی:
 *   * عدم نمایش آیتم‌های حذف‌شده / سطل زباله
 *   * عدم نمایش تاریخچه‌ی تغییرات
 *   * عدم نمایش نامه‌های زمان‌بندی‌شده‌ی بازنشده (reveal_at > now)، حتی عنوانشان
 *   * در بخش «مود روزانه»، فقط مود خود کاربر فعلی و تنها یک خط کوتاه از یادداشت نمایش داده می‌شود
 * - ساخت ایندکس در هنگام بارگذاری و به‌روزرسانی فقط هنگام تغییر داده‌ها (نه با هر تایپ)
 * ============================================================================ */
(() => {
  'use strict';

  // ---------- ثابت‌ها ----------
  const WORKSPACE_ID = window.SUPABASE_WORKSPACE_ID || 'e1888a78-3bce-4dd3-873a-a7cd1d88cf08';
  const RECENT_KEY = 'mahdieh-global-search-recent-v1';
  const MAX_RECENT = 5;
  const DEBOUNCE_MS = 200;
  const MAX_PER_GROUP = 15;
  const MAX_TOTAL_RESULTS = 80;
  const SHARED_ACTOR_KEY = 'mahdieh-mood-actor-v1';

  const DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B\u200C\u200D\uFEFF]/g;
  const DIGIT_MAP = {
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9'
  };
  const CHAR_MAP = {
    'ي': 'ی', 'ى': 'ی', 'ئ': 'ی',
    'ك': 'ک',
    'ة': 'ه', 'ۀ': 'ه',
    'أ': 'ا', 'إ': 'ا', 'آ': 'ا',
    'ؤ': 'و'
  };
  const MOOD_LABEL = { great: 'عالی 😄', good: 'خوب 🙂', okay: 'معمولی 😐', tired: 'خسته 😔', sad: 'ناراحت 😢' };
  const MEDIA_TYPE_LABEL = { movie: 'فیلم', series: 'سریال', book: 'کتاب' };
  const RULE_STATUS_LABEL = { active: 'فعال', proposed: 'پیشنهاد تغییر', archived: 'بایگانی' };

  const faNum = n => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n);

  // ---------- نرمال‌سازی فارسی/انگلیسی و هایلایت امن ----------
  function normalizeChar(ch) {
    if (DIACRITICS_RE.test(ch)) {
      DIACRITICS_RE.lastIndex = 0;
      return '';
    }
    DIACRITICS_RE.lastIndex = 0;
    if (DIGIT_MAP[ch]) return DIGIT_MAP[ch];
    if (CHAR_MAP[ch]) return CHAR_MAP[ch];
    return ch.toLowerCase();
  }

  /**
   * تبدیل متن به فرم نرمال‌شده برای جستجوی بدون حساسیت به ی/ي، ک/ك، اعداد فارسی/انگلیسی، نیم‌فاصله و اعراب.
   */
  function normalizeText(input) {
    const str = String(input || '');
    let out = '';
    let prevSpace = true;
    for (let i = 0; i < str.length; i++) {
      const norm = normalizeChar(str[i]);
      if (!norm) continue;
      if (/\s/.test(norm)) {
        if (!prevSpace) { out += ' '; prevSpace = true; }
      } else {
        out += norm;
        prevSpace = false;
      }
    }
    return prevSpace ? out.slice(0, -1) : out;
  }

  /**
   * ساخت نقشه موقعیت کاراکترهای متن نرمال‌شده به متن اصلی، برای هایلایت دقیق با حفظ املای اصلی.
   */
  function buildNormMap(raw, ignoreSpaces = false) {
    const str = String(raw || '');
    let norm = '';
    const map = [];
    let prevSpace = true;
    for (let i = 0; i < str.length; i++) {
      const ch = normalizeChar(str[i]);
      if (!ch) continue;
      if (/\s/.test(ch)) {
        if (ignoreSpaces) continue;
        if (!prevSpace) {
          norm += ' ';
          map.push(i);
          prevSpace = true;
        }
      } else {
        for (let k = 0; k < ch.length; k++) {
          norm += ch[k];
          map.push(i);
        }
        prevSpace = false;
      }
    }
    if (!ignoreSpaces && prevSpace && norm.endsWith(' ')) {
      norm = norm.slice(0, -1);
      map.pop();
    }
    return { norm, map };
  }

  /**
   * درج ایمن متن همراه با <mark class="gs-hl"> روی همه‌ی تطبیق‌های کلمه جستجوشده (بدون innerHTML).
   * اگر جستجو با فاصله/بی‌فاصله متفاوت از نیم‌فاصله باشد (مثل «پیاده روی» در برابر «پیاده‌روی»)، با نقشه فشرده هایلایت می‌کند.
   */
  function appendHighlighted(parent, rawText, normQuery) {
    const raw = String(rawText || '');
    if (!normQuery || !raw) {
      parent.append(document.createTextNode(raw));
      return;
    }
    let { norm, map } = buildNormMap(raw, false);
    let q = normQuery;
    if (!norm.includes(q)) {
      const qCompact = normQuery.replace(/\s+/g, '');
      const compact = buildNormMap(raw, true);
      if (qCompact && compact.norm.includes(qCompact)) {
        norm = compact.norm;
        map = compact.map;
        q = qCompact;
      }
    }
    const ranges = [];
    let from = 0;
    while (from <= norm.length - q.length) {
      const idx = norm.indexOf(q, from);
      if (idx === -1) break;
      const startOrig = map[idx];
      const endOrig = map[idx + q.length - 1] + 1;
      if (ranges.length && startOrig <= ranges[ranges.length - 1][1]) {
        ranges[ranges.length - 1][1] = Math.max(ranges[ranges.length - 1][1], endOrig);
      } else {
        ranges.push([startOrig, endOrig]);
      }
      from = idx + q.length;
    }
    if (!ranges.length) {
      parent.append(document.createTextNode(raw));
      return;
    }
    let cursor = 0;
    ranges.forEach(([s, e]) => {
      if (s > cursor) parent.append(document.createTextNode(raw.slice(cursor, s)));
      const mark = document.createElement('mark');
      mark.className = 'gs-hl';
      mark.textContent = raw.slice(s, e);
      parent.append(mark);
      cursor = e;
    });
    if (cursor < raw.length) parent.append(document.createTextNode(raw.slice(cursor)));
  }

  const oneLineShort = (s, max = 72) => {
    const flat = String(s || '').replace(/\s+/g, ' ').trim();
    const chars = Array.from(flat);
    return chars.length > max ? chars.slice(0, max).join('') + '…' : flat;
  };

  // تشخیص مسیر پایه (سازگار با GitHub Pages و Cloudflare root)
  const selfScript = document.querySelector('script[src*="global-search.js"]');
  const basePrefix = selfScript
    ? new URL(selfScript.src, location.href).pathname.replace(/\/assets\/global-search\.js$/, '')
    : '';
  const buildUrl = (route, paramName, value) => {
    const path = (basePrefix || '') + route;
    if (!paramName || value === undefined || value === null || value === '') return path;
    const qs = new URLSearchParams({ [paramName]: String(value) });
    return `${path}?${qs.toString()}`;
  };

  // فیلتر مرکزی حریم خصوصی و حذف‌شده‌ها
  function isAllowedItem(raw) {
    if (!raw || typeof raw !== 'object') return false;
    // هیچ آیتم حذف‌شده / سطل زباله‌ای وارد ایندکس نمی‌شود
    if (raw.isDeleted || raw.is_deleted || raw.deleted_at || raw.deletedAt || raw.is_trash || raw.status === 'trash') {
      return false;
    }
    // هیچ نامه‌ی زمان‌بندی‌شده‌ی بازنشده (reveal_at > now) وارد ایندکس نمی‌شود
    const revealAt = raw.reveal_at || raw.revealAt;
    if (revealAt) {
      const ts = new Date(revealAt).getTime();
      if (Number.isNaN(ts) || ts > Date.now()) return false;
    }
    return true;
  }

  function currentMoodPerson() {
    try {
      const v = localStorage.getItem(SHARED_ACTOR_KEY);
      if (v === 'partner' || v === 'kurosh') return 'partner';
    } catch {}
    return 'me';
  }

  function readJsonArray(key, nestedProp) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(raw)) return raw;
      if (nestedProp && Array.isArray(raw?.[nestedProp])) return raw[nestedProp];
    } catch {}
    return [];
  }

  // ---------- وضعیت ایندکس و ثبت بخش‌های جدید ----------
  const customProviders = []; // امکان افزودن بخش‌های آینده با GlobalSearch.registerSection(...)
  let searchIndex = [];
  let indexBuilding = false;
  let indexDirty = true;
  let lastBuildTime = 0;

  // ---------- مبدل‌ها به آیتم ایندکس ----------
  function makeEntry({ section, groupLabel, icon, id, route, navParam, navValue, title, preview, meta, extraFields = [] }) {
    const rawTitle = String(title || '').trim() || 'بدون عنوان';
    const rawPreview = String(preview || '').trim();
    const rawFields = [rawTitle, rawPreview, meta || '', ...extraFields].filter(Boolean).join(' ');
    const normTitle = normalizeText(rawTitle);
    const normAll = normalizeText(rawFields);
    return {
      section,
      groupLabel,
      icon: icon || '✦',
      id: String(id || ''),
      route,
      href: buildUrl(route, navParam, navValue),
      navParam: navParam || '',
      navValue: navValue !== undefined && navValue !== null ? String(navValue) : '',
      title: rawTitle,
      preview: rawPreview,
      meta: String(meta || ''),
      normTitle,
      normTitleCompact: normTitle.replace(/\s+/g, ''),
      normAll,
      normAllCompact: normAll.replace(/\s+/g, '')
    };
  }

  // جمع‌آوری داده‌های محلی + داده‌های از پیش آماده‌شده
  function collectLocalEntries() {
    const out = [];
    const seenKeys = new Set();
    const push = (raw, entry) => {
      if (!isAllowedItem(raw)) return;
      const k = `${entry.section}::${entry.id || entry.normTitle}`;
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      out.push(entry);
    };

    // ۱) فیلم و کتاب ما
    readJsonArray('mahdieh-media-list-v1', 'items').forEach(x => {
      push(x, makeEntry({
        section: 'movies-books',
        groupLabel: 'فیلم و کتاب ما',
        icon: '🎬',
        id: x.id,
        route: '/movies-books',
        navParam: 'gs_item',
        navValue: x.id,
        title: x.title,
        preview: x.note,
        meta: MEDIA_TYPE_LABEL[x.mediaType || x.media_type] || '',
        extraFields: [x.addedBy === 'kurosh' || x.added_by === 'kurosh' ? 'کوروش' : 'ماهی']
      }));
    });

    // ۲) پلی‌لیست ما
    readJsonArray('mahdieh-shared-playlist-v1', 'tracks').forEach(t => {
      push(t, makeEntry({
        section: 'playlist',
        groupLabel: 'پلی‌لیست ما',
        icon: '🎧',
        id: t.id,
        route: '/shared-playlist',
        navParam: 'gs_item',
        navValue: t.id,
        title: t.title,
        preview: t.artist ? `${t.artist}${t.note ? ' — ' + t.note : ''}` : t.note,
        meta: t.addedBy === 'kurosh' || t.added_by === 'kurosh' ? 'کوروش' : 'ماهی',
        extraFields: [t.artist, t.note]
      }));
    });

    // ۳) قانون‌هامون (متن قانون + همه نظرها)
    readJsonArray('mahdieh-our-rules-v1', 'rules').forEach(r => {
      const commentsText = Array.isArray(r.comments) ? r.comments.map(c => c?.text || '').filter(Boolean) : [];
      push(r, makeEntry({
        section: 'rules',
        groupLabel: 'قانون‌هامون',
        icon: '📜',
        id: r.id,
        route: '/our-rules',
        navParam: 'gs_item',
        navValue: r.id,
        title: oneLineShort(r.text, 78),
        preview: r.proposedText || commentsText[0] || '',
        meta: RULE_STATUS_LABEL[r.status] || '',
        extraFields: [r.text, r.proposedText, r.lastRejectReason, ...commentsText, r.writer === 'kurosh' ? 'کوروش' : 'ماهی']
      }));
    });

    // ۴) ایده‌های قرار دیت (داده‌های ذخیره محلی + window.INITIAL_DATE_IDEAS از date-ideas-data.js)
    const seedIdeas = Array.isArray(window.INITIAL_DATE_IDEAS)
      ? window.INITIAL_DATE_IDEAS
      : (Array.isArray(window.DATE_IDEAS_SEED) ? window.DATE_IDEAS_SEED : []);
    const localIdeas = readJsonArray('mahdieh-date-ideas-v1', 'ideas');
    [...localIdeas, ...seedIdeas].forEach(d => {
      const id = d.id ?? d.seedId ?? d.seed_id;
      push(d, makeEntry({
        section: 'date-ideas',
        groupLabel: 'ایده‌های قرار دیت',
        icon: '🎲',
        id: id || d.title,
        route: '/date-ideas',
        navParam: 'gs_item',
        navValue: id || '',
        title: d.title,
        preview: d.description || d.completedNote || d.completed_note || '',
        meta: d.category || '',
        extraFields: [d.description, d.budget, d.duration, d.setting, d.completedNote || d.completed_note]
      }));
    });

    // ۵) مود روزانه (حریم خصوصی: فقط مود خود کاربر فعلی و تنها یک خط کوتاه از یادداشت)
    const myPerson = currentMoodPerson();
    readJsonArray('mahdieh-daily-mood-v1', 'entries').forEach(m => {
      if (m.person !== myPerson) return;
      push(m, makeEntry({
        section: 'daily-mood',
        groupLabel: 'مود روزانه (فقط ثبت‌های من)',
        icon: '😄',
        id: `${m.date}_${m.person}`,
        route: '/daily-mood',
        navParam: 'gs_date',
        navValue: m.date,
        title: `${MOOD_LABEL[m.mood] || m.mood} — ${m.date}`,
        preview: oneLineShort(m.note, 68),
        meta: m.person === 'partner' ? 'کوروش' : 'ماهی',
        extraFields: [MOOD_LABEL[m.mood], m.date]
      }));
    });

    return out;
  }

  // خواندن ایمن از Supabase (در صورت اتصال کاربر) — هیچ جدول تاریخچه‌ی تغییراتی خوانده نمی‌شود
  async function fetchSupabaseEntries() {
    const client = window.supabaseClient;
    if (!client) return [];
    let session = null;
    try {
      const { data } = await client.auth.getSession();
      session = data?.session || null;
    } catch {
      return [];
    }
    if (!session) return [];

    const nowIso = new Date().toISOString();
    const myPerson = currentMoodPerson();

    const safeSelect = async (promise) => {
      try {
        const { data, error } = await promise;
        return error ? [] : (data || []);
      } catch {
        return [];
      }
    };

    const [
      media, tracks, ideas, rules, memories, wishes, notes, moods,
      calendar, timeline, futureMsgs, journals, sharedMsgs, songs
    ] = await Promise.all([
      safeSelect(client.from('media_items').select('id,title,media_type,note,added_by,status').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('playlist_tracks').select('id,title,artist,note,added_by').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('date_ideas').select('id,seed_id,title,description,category,budget,duration,setting,completed_note').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('our_rules').select('id,text,writer,status,proposed_text,last_reject_reason,comments').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('memories').select('id,title,description,memory_date,location').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('wishes').select('id,title,description,is_completed').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('free_notes').select('id,title,content').eq('workspace_id', WORKSPACE_ID)),
      // حریم خصوصی: فقط مود خود کاربر فعلی
      safeSelect(client.from('daily_moods').select('id,entry_date,person,mood,note').eq('workspace_id', WORKSPACE_ID).eq('person', myPerson)),
      safeSelect(client.from('calendar_events').select('id,title,description,starts_at').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('timeline').select('id,title,description,event_date').eq('workspace_id', WORKSPACE_ID)),
      // حریم خصوصی: نامه‌های زمان‌بندی‌شده‌ی بازنشده هرگز از سرور هم گرفته نمی‌شوند
      safeSelect(client.from('future_messages').select('id,title,content,reveal_at').eq('workspace_id', WORKSPACE_ID).lte('reveal_at', nowIso)),
      safeSelect(client.from('journal_entries').select('id,title,content,entry_date').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('shared_messages').select('id,content,created_at').eq('workspace_id', WORKSPACE_ID)),
      safeSelect(client.from('songs').select('id,title,artist,note').eq('workspace_id', WORKSPACE_ID))
    ]);

    const entries = [];
    const add = (raw, entry) => { if (isAllowedItem(raw)) entries.push(entry); };

    media.forEach(x => add(x, makeEntry({
      section: 'movies-books', groupLabel: 'فیلم و کتاب ما', icon: '🎬', id: x.id,
      route: '/movies-books', navParam: 'gs_item', navValue: x.id,
      title: x.title, preview: x.note, meta: MEDIA_TYPE_LABEL[x.media_type] || '',
      extraFields: [x.added_by === 'kurosh' ? 'کوروش' : 'ماهی']
    })));
    tracks.forEach(t => add(t, makeEntry({
      section: 'playlist', groupLabel: 'پلی‌لیست ما', icon: '🎧', id: t.id,
      route: '/shared-playlist', navParam: 'gs_item', navValue: t.id,
      title: t.title, preview: t.artist ? `${t.artist}${t.note ? ' — ' + t.note : ''}` : t.note,
      meta: t.added_by === 'kurosh' ? 'کوروش' : 'ماهی', extraFields: [t.artist, t.note]
    })));
    ideas.forEach(d => add(d, makeEntry({
      section: 'date-ideas', groupLabel: 'ایده‌های قرار دیت', icon: '🎲', id: d.id,
      route: '/date-ideas', navParam: 'gs_item', navValue: d.id,
      title: d.title, preview: d.description || d.completed_note || '', meta: d.category || '',
      extraFields: [d.description, d.budget, d.duration, d.setting, d.completed_note]
    })));
    rules.forEach(r => {
      const comments = Array.isArray(r.comments) ? r.comments.map(c => c?.text || '').filter(Boolean) : [];
      add(r, makeEntry({
        section: 'rules', groupLabel: 'قانون‌هامون', icon: '📜', id: r.id,
        route: '/our-rules', navParam: 'gs_item', navValue: r.id,
        title: oneLineShort(r.text, 78), preview: r.proposed_text || comments[0] || '',
        meta: RULE_STATUS_LABEL[r.status] || '',
        extraFields: [r.text, r.proposed_text, r.last_reject_reason, ...comments, r.writer === 'kurosh' ? 'کوروش' : 'ماهی']
      }));
    });
    memories.forEach(m => add(m, makeEntry({
      section: 'memories', groupLabel: 'تایم‌لاین و دفتر خاطرات', icon: '❦', id: m.id,
      route: '/memories', navParam: 'gs_item', navValue: m.id,
      title: m.title, preview: m.description, meta: m.memory_date || '',
      extraFields: [m.description, m.location, m.memory_date]
    })));
    wishes.forEach(w => add(w, makeEntry({
      section: 'wishes', groupLabel: 'لیست آرزوها', icon: '✧', id: w.id,
      route: '/shared-wishes', navParam: 'gs_item', navValue: w.id,
      title: w.title || oneLineShort(w.description, 72),
      preview: w.title ? w.description : '', meta: w.is_completed ? 'انجام‌شده' : 'در انتظار',
      extraFields: [w.description]
    })));
    notes.forEach(n => add(n, makeEntry({
      section: 'notes', groupLabel: 'حرف‌های روزانه', icon: '✎', id: n.id,
      route: '/daily-notes', navParam: 'gs_item', navValue: n.id,
      title: n.title || oneLineShort(n.content, 68),
      preview: n.title ? oneLineShort(n.content, 80) : '', extraFields: [n.content]
    })));
    moods.forEach(m => add(m, makeEntry({
      section: 'daily-mood', groupLabel: 'مود روزانه (فقط ثبت‌های من)', icon: '😄', id: m.id,
      route: '/daily-mood', navParam: 'gs_date', navValue: m.entry_date,
      title: `${MOOD_LABEL[m.mood] || m.mood} — ${m.entry_date}`,
      preview: oneLineShort(m.note, 68), meta: m.person === 'partner' ? 'کوروش' : 'ماهی',
      extraFields: [MOOD_LABEL[m.mood], m.entry_date]
    })));
    calendar.forEach(c => add(c, makeEntry({
      section: 'calendar', groupLabel: 'تقویم', icon: '🗓️', id: c.id,
      route: '/daily-mood', navParam: 'gs_date', navValue: c.starts_at ? String(c.starts_at).slice(0, 10) : '',
      title: c.title, preview: c.description, meta: c.starts_at ? String(c.starts_at).slice(0, 10) : ''
    })));
    timeline.forEach(t => add(t, makeEntry({
      section: 'timeline', groupLabel: 'تایم‌لاین خاطرات', icon: '⏳', id: t.id,
      route: '/memories', navParam: 'gs_item', navValue: t.id,
      title: t.title, preview: t.description, meta: t.event_date || ''
    })));
    futureMsgs.forEach(f => add(f, makeEntry({
      section: 'letters', groupLabel: 'نامه‌ها', icon: '💌', id: f.id,
      route: '/mood-letters', navParam: 'gs_item', navValue: f.id,
      title: f.title, preview: oneLineShort(f.content, 80), extraFields: [f.content]
    })));
    journals.forEach(j => add(j, makeEntry({
      section: 'notes', groupLabel: 'حرف‌های روزانه', icon: '✎', id: j.id,
      route: '/daily-notes', navParam: 'gs_item', navValue: j.id,
      title: j.title, preview: oneLineShort(j.content, 80), meta: j.entry_date || '', extraFields: [j.content]
    })));
    sharedMsgs.forEach(s => add(s, makeEntry({
      section: 'letters', groupLabel: 'نامه‌ها', icon: '💌', id: s.id,
      route: '/daily-notes', navParam: 'gs_item', navValue: s.id,
      title: oneLineShort(s.content, 72), extraFields: [s.content]
    })));
    songs.forEach(s => add(s, makeEntry({
      section: 'playlist', groupLabel: 'پلی‌لیست ما', icon: '🎧', id: `song-${s.id}`,
      route: '/shared-playlist', navParam: 'gs_item', navValue: s.id,
      title: s.title, preview: s.artist ? `${s.artist}${s.note ? ' — ' + s.note : ''}` : s.note,
      extraFields: [s.artist, s.note]
    })));

    return entries;
  }

  async function buildIndex() {
    if (indexBuilding) return;
    indexBuilding = true;
    setMetaStatus('در حال به‌روزرسانی فهرست جستجو…');
    try {
      const [dbEntries] = await Promise.all([fetchSupabaseEntries()]);
      const localEntries = collectLocalEntries();

      // ادغام نتایج Supabase و محلی بدون تکرار
      const merged = [];
      const seen = new Set();
      const pushUnique = item => {
        const key = `${item.section}::${item.id || item.normTitle}`;
        if (seen.has(key)) return;
        seen.add(key);
        merged.push(item);
      };
      dbEntries.forEach(pushUnique);
      localEntries.forEach(pushUnique);

      // اجرای providerهای ثبت‌شده‌ی آینده (مثل لیست خرید، تقسیم هزینه، نقشه‌ی سفرها)
      for (const provider of customProviders) {
        try {
          const items = await provider.getItems();
          if (Array.isArray(items)) {
            items.filter(isAllowedItem).forEach(raw => {
              pushUnique(makeEntry({
                section: provider.id,
                groupLabel: provider.label,
                icon: provider.icon || '✦',
                id: raw.id,
                route: raw.route || provider.route || '/',
                navParam: raw.navParam || 'gs_item',
                navValue: raw.navValue ?? raw.id,
                title: raw.title,
                preview: raw.preview || raw.description || raw.note || '',
                meta: raw.meta || '',
                extraFields: Array.isArray(raw.extraFields) ? raw.extraFields : []
              }));
            });
          }
        } catch {}
      }

      searchIndex = merged;
      indexDirty = false;
      lastBuildTime = Date.now();
      setMetaStatus(`${faNum(searchIndex.length)} مورد در ایندکس جستجو`);
      if (isOpen && inputEl && inputEl.value.trim()) runSearch(inputEl.value);
    } finally {
      indexBuilding = false;
    }
  }

  // ---------- جستجو روی ایندکس از پیش ساخته‌شده ----------
  function executeSearch(rawQuery) {
    const q = normalizeText(rawQuery);
    if (!q) return { q: '', groups: [], total: 0 };
    const qCompact = q.replace(/\s+/g, '');

    const groupsMap = new Map();
    let total = 0;

    for (let i = 0; i < searchIndex.length; i++) {
      const item = searchIndex[i];
      if (!item.normAll.includes(q) && (!qCompact || !item.normAllCompact.includes(qCompact))) continue;
      total++;
      if (!groupsMap.has(item.section)) {
        groupsMap.set(item.section, {
          id: item.section,
          label: item.groupLabel,
          icon: item.icon,
          count: 0,
          items: []
        });
      }
      const g = groupsMap.get(item.section);
      g.count++;
      if (g.items.length < MAX_PER_GROUP) {
        // اولویت به تطبیق در عنوان
        const score = (item.normTitle.includes(q) || (qCompact && item.normTitleCompact.includes(qCompact))) ? 0 : 1;
        g.items.push({ item, score });
      }
    }

    const groups = [...groupsMap.values()].map(g => ({
      ...g,
      items: g.items.sort((a, b) => a.score - b.score).map(x => x.item)
    }));

    return { q, groups, total };
  }

  // ---------- مدیریت آخرین ۵ جستجو ----------
  function loadRecent() {
    try {
      const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.trim()).slice(0, MAX_RECENT) : [];
    } catch { return []; }
  }
  function saveRecent(query) {
    const clean = String(query || '').trim();
    if (!clean) return;
    const normNew = normalizeText(clean);
    const next = [clean, ...loadRecent().filter(q => normalizeText(q) !== normNew)].slice(0, MAX_RECENT);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
  }
  function clearRecent() {
    try { localStorage.removeItem(RECENT_KEY); } catch {}
    renderEmptyOrRecent();
  }

  // ---------- رابط کاربری (مودال جستجو) ----------
  let backdrop = null;
  let inputEl = null;
  let metaStatusEl = null;
  let bodyEl = null;
  let lastTriggerEl = null;
  let isOpen = false;
  let debounceTimer = 0;
  let flatResultEls = [];
  let activeIdx = -1;

  function setMetaStatus(msg) {
    if (metaStatusEl) metaStatusEl.textContent = msg;
  }

  function createIconSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', '11'); c.setAttribute('cy', '11'); c.setAttribute('r', '7');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'm20 20-3.5-3.5');
    svg.append(c, p);
    return svg;
  }

  function ensureModal() {
    if (backdrop) return;
    backdrop = document.createElement('div');
    backdrop.className = 'gs-backdrop';
    backdrop.hidden = true;

    const dialog = document.createElement('div');
    dialog.className = 'gs-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'جستجوی سراسری در سایت');

    const bar = document.createElement('div');
    bar.className = 'gs-input-bar';
    const icon = createIconSvg();
    icon.classList.add('gs-input-icon');

    inputEl = document.createElement('input');
    inputEl.type = 'search';
    inputEl.className = 'gs-input';
    inputEl.placeholder = 'جستجو در فیلم و کتاب، پلی‌لیست، قرارها، قانون‌ها، خاطرات و…';
    inputEl.setAttribute('aria-label', 'کادر جستجوی سراسری');
    inputEl.autocomplete = 'off';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gs-icon-btn';
    closeBtn.textContent = 'بستن';
    closeBtn.setAttribute('aria-label', 'بستن جستجو');
    closeBtn.addEventListener('click', closeSearch);

    bar.append(icon, inputEl, closeBtn);

    const metaBar = document.createElement('div');
    metaBar.className = 'gs-meta-bar';
    metaStatusEl = document.createElement('span');
    metaStatusEl.textContent = 'آماده جستجو';
    const hints = document.createElement('div');
    hints.className = 'gs-hints';
    hints.textContent = '↑↓ انتخاب · Enter باز کردن · Esc بستن';
    metaBar.append(metaStatusEl, hints);

    bodyEl = document.createElement('div');
    bodyEl.className = 'gs-body';
    bodyEl.setAttribute('role', 'listbox');
    bodyEl.setAttribute('aria-label', 'نتایج جستجو');

    dialog.append(bar, metaBar, bodyEl);
    backdrop.append(dialog);
    document.body.append(backdrop);

    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) closeSearch();
    });
    inputEl.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => runSearch(inputEl.value), DEBOUNCE_MS);
    });
    inputEl.addEventListener('keydown', onInputKeydown);
  }

  function renderEmptyOrRecent() {
    flatResultEls = [];
    activeIdx = -1;
    bodyEl.replaceChildren();
    const recent = loadRecent();
    if (!recent.length) {
      const p = document.createElement('p');
      p.className = 'gs-empty';
      p.textContent = 'عبارت مورد نظرت رو بنویس — مثلاً نام یه فیلم، آهنگ، ایده قرار، قانون یا خاطره.';
      bodyEl.append(p);
      return;
    }
    const wrap = document.createElement('div');
    const head = document.createElement('div');
    head.className = 'gs-recent-head';
    const label = document.createElement('span');
    label.textContent = 'آخرین جستجوها';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'gs-icon-btn';
    clearBtn.textContent = 'پاک کردن';
    clearBtn.setAttribute('aria-label', 'پاک کردن آخرین جستجوها');
    clearBtn.addEventListener('click', clearRecent);
    head.append(label, clearBtn);

    const list = document.createElement('div');
    list.className = 'gs-recent-list';
    recent.forEach(term => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'gs-recent-chip';
      chip.textContent = `↺ ${term}`;
      chip.addEventListener('click', () => {
        inputEl.value = term;
        runSearch(term);
        inputEl.focus();
      });
      list.append(chip);
    });
    wrap.append(head, list);
    bodyEl.append(wrap);
  }

  function navigateToResult(item, query) {
    saveRecent(query);
    const targetPath = new URL(item.href, location.origin).pathname;
    if (location.pathname === targetPath && item.navParam) {
      closeSearch();
      focusTargetItem(item.navParam, item.navValue);
      return;
    }
    location.href = item.href;
  }

  function runSearch(rawQuery) {
    const trimmed = String(rawQuery || '').trim();
    if (!trimmed) {
      setMetaStatus(`${faNum(searchIndex.length)} مورد در ایندکس جستجو`);
      renderEmptyOrRecent();
      return;
    }
    const { q, groups, total } = executeSearch(trimmed);
    flatResultEls = [];
    activeIdx = -1;
    bodyEl.replaceChildren();

    setMetaStatus(total ? `${faNum(total)} نتیجه در ${faNum(groups.length)} بخش` : 'نتیجه‌ای پیدا نشد');

    if (!groups.length) {
      const empty = document.createElement('p');
      empty.className = 'gs-empty';
      empty.textContent = `برای «${trimmed}» نتیجه‌ای پیدا نشد. املای دیگه یا کلمه کوتاه‌تر امتحان کن.`;
      bodyEl.append(empty);
      return;
    }

    let rendered = 0;
    groups.forEach(g => {
      if (rendered >= MAX_TOTAL_RESULTS) return;
      const sectionEl = document.createElement('section');
      sectionEl.className = 'gs-group';

      const head = document.createElement('div');
      head.className = 'gs-group-head';
      const title = document.createElement('span');
      title.textContent = `${g.icon} ${g.label}`;
      const count = document.createElement('span');
      count.className = 'gs-group-count';
      count.textContent = `${faNum(g.count)} نتیجه`;
      head.append(title, count);
      sectionEl.append(head);

      g.items.forEach(item => {
        if (rendered >= MAX_TOTAL_RESULTS) return;
        rendered++;
        const a = document.createElement('a');
        a.className = 'gs-result';
        a.href = item.href;
        a.setAttribute('role', 'option');
        a.setAttribute('aria-selected', 'false');

        const top = document.createElement('div');
        top.className = 'gs-result-top';
        const titleSpan = document.createElement('span');
        titleSpan.className = 'gs-result-title';
        appendHighlighted(titleSpan, item.title, q);
        top.append(titleSpan);
        if (item.meta) {
          const metaSpan = document.createElement('span');
          metaSpan.className = 'gs-result-meta';
          metaSpan.textContent = item.meta;
          top.append(metaSpan);
        }
        a.append(top);

        if (item.preview) {
          const prev = document.createElement('span');
          prev.className = 'gs-result-preview';
          appendHighlighted(prev, item.preview, q);
          a.append(prev);
        }

        a.addEventListener('click', e => {
          e.preventDefault();
          navigateToResult(item, trimmed);
        });
        sectionEl.append(a);
        flatResultEls.push({ el: a, item });
      });

      bodyEl.append(sectionEl);
    });

    if (flatResultEls.length) setActiveIndex(0);
  }

  function setActiveIndex(idx) {
    flatResultEls.forEach((entry, i) => {
      const active = i === idx;
      entry.el.classList.toggle('is-active', active);
      entry.el.setAttribute('aria-selected', String(active));
      if (active) entry.el.scrollIntoView({ block: 'nearest' });
    });
    activeIdx = idx;
  }

  function onInputKeydown(e) {
    if (e.key === 'ArrowDown') {
      if (!flatResultEls.length) return;
      e.preventDefault();
      setActiveIndex((activeIdx + 1) % flatResultEls.length);
    } else if (e.key === 'ArrowUp') {
      if (!flatResultEls.length) return;
      e.preventDefault();
      setActiveIndex((activeIdx - 1 + flatResultEls.length) % flatResultEls.length);
    } else if (e.key === 'Enter') {
      if (activeIdx >= 0 && flatResultEls[activeIdx]) {
        e.preventDefault();
        navigateToResult(flatResultEls[activeIdx].item, inputEl.value.trim());
      } else if (inputEl.value.trim()) {
        saveRecent(inputEl.value.trim());
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch();
    }
  }

  function openSearch(triggerEl) {
    ensureModal();
    lastTriggerEl = triggerEl || document.activeElement;
    isOpen = true;
    backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    if (indexDirty || Date.now() - lastBuildTime > 120000) buildIndex();
    else setMetaStatus(`${faNum(searchIndex.length)} مورد در ایندکس جستجو`);
    if (!inputEl.value.trim()) renderEmptyOrRecent();
    requestAnimationFrame(() => inputEl.focus());
  }

  function closeSearch() {
    if (!backdrop || !isOpen) return;
    isOpen = false;
    backdrop.hidden = true;
    document.body.style.overflow = '';
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') lastTriggerEl.focus();
  }

  // ---------- اسکرول و هایلایت چندثانیه‌ای روی آیتم مقصد ----------
  function applyHighlight(el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('gs-target-highlight');
    void el.offsetWidth;
    el.classList.add('gs-target-highlight');
    setTimeout(() => el.classList.remove('gs-target-highlight'), 3400);
  }

  function findTargetEl(param, value) {
    const safeVal = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/"/g, '\\"');
    if (param === 'gs_date') {
      return document.querySelector(`.dm-entry[data-gs-date="${safeVal}"]`)
        || document.querySelector(`[data-gs-date="${safeVal}"]`);
    }
    return document.querySelector(`[data-gs-id="${safeVal}"]`)
      || document.querySelector(`[data-gs-seed="${safeVal}"]`);
  }

  function focusTargetItem(param, value) {
    window.dispatchEvent(new CustomEvent('gs:navigate', { detail: { param, value } }));
    const immediate = findTargetEl(param, value);
    if (immediate) {
      applyHighlight(immediate);
      return;
    }
    // انتظار کوتاه تا داده‌های Supabase رندر شوند
    const observer = new MutationObserver(() => {
      const hit = findTargetEl(param, value);
      if (hit) {
        observer.disconnect();
        clearTimeout(timer);
        applyHighlight(hit);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(() => observer.disconnect(), 6000);
  }

  function handleArrivalQuery() {
    const params = new URLSearchParams(location.search);
    const id = params.get('gs_item');
    const date = params.get('gs_date');
    if (id || date) {
      focusTargetItem(date ? 'gs_date' : 'gs_item', date || id);
      params.delete('gs_item');
      params.delete('gs_date');
      const nextSearch = params.toString();
      history.replaceState(null, '', location.pathname + (nextSearch ? `?${nextSearch}` : '') + location.hash);
    }
  }

  // ---------- تزریق دکمه ذره‌بین به هدر ----------
  function mountHeaderTrigger() {
    if (document.querySelector('.gs-trigger')) return;
    const host = document.querySelector('header.nav .wrap, header.mb-nav, header.sp-nav, header.or-nav, header.dm-nav, header.di-nav, header.nb-nav, header.rm-nav, header.bk-nav');
    if (!host) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gs-trigger';
    btn.setAttribute('aria-label', 'جستجوی سراسری');
    btn.title = 'جستجوی سراسری (Ctrl+K یا /)';
    const label = document.createElement('span');
    label.textContent = 'جستجو';
    const kbd = document.createElement('span');
    kbd.className = 'gs-trigger-kbd';
    kbd.textContent = 'Ctrl+K';
    btn.append(createIconSvg(), label, kbd);
    btn.addEventListener('click', () => openSearch(btn));
    host.append(btn);
  }

  // ---------- میانبرهای صفحه‌کلید ----------
  document.addEventListener('keydown', e => {
    const tag = (e.target?.tagName || '').toLowerCase();
    const editingText = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (isOpen) closeSearch(); else openSearch(document.querySelector('.gs-trigger'));
    } else if (!editingText && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
      e.preventDefault();
      openSearch(document.querySelector('.gs-trigger'));
    } else if (isOpen && e.key === 'Escape') {
      e.preventDefault();
      closeSearch();
    }
  });

  // به‌روزرسانی ایندکس هنگام تغییر داده‌ها (نه در حین تایپ)
  const scheduleRebuild = () => {
    indexDirty = true;
    clearTimeout(scheduleRebuild.t);
    scheduleRebuild.t = setTimeout(() => buildIndex(), 350);
  };
  window.addEventListener('storage', scheduleRebuild);
  window.addEventListener('gs:data-changed', scheduleRebuild);

  // ---------- API عمومی برای ثبت بخش‌های جدید (مثل لیست خرید، تقسیم هزینه، نقشه‌ی سفرها) ----------
  window.GlobalSearch = {
    open: () => openSearch(document.querySelector('.gs-trigger')),
    close: closeSearch,
    invalidate: scheduleRebuild,
    normalize: normalizeText,
    registerSection(provider) {
      if (!provider || !provider.id || typeof provider.getItems !== 'function') return;
      if (customProviders.some(p => p.id === provider.id)) return;
      customProviders.push(provider);
      scheduleRebuild();
    }
  };

  // ---------- شروع ----------
  function init() {
    mountHeaderTrigger();
    handleArrivalQuery();
    // ساخت غیرمسدودکننده ایندکس هنگام بارگذاری صفحه
    const kick = () => buildIndex();
    if (typeof requestIdleCallback === 'function') requestIdleCallback(kick, { timeout: 1200 });
    else setTimeout(kick, 250);
    if (window.supabaseClient?.auth?.onAuthStateChange) {
      window.supabaseClient.auth.onAuthStateChange(() => scheduleRebuild());
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
