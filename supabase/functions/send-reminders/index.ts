/* ============================================================================
 * Supabase Edge Function: send-reminders
 * - ارسال روزانه‌ی یادآوری‌های ماه‌گرد، سالگرد، تولد و رویدادهای دستی از طریق:
 *     ۱) اعلان Web Push مرورگر کروم (RFC 8291 aes128gcm + RFC 8292 ES256 VAPID)
 *     ۲) ایمیل مشترک با Resend (در صورت تنظیم RESEND_API_KEY / SHARED_EMAIL / FROM_EMAIL)
 * - متغیرها و کلیدها (فقط سمت سرور — از Env Secrets یا Vault via service_role RPC):
 *     CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_JWK, VAPID_SUBJECT,
 *     RESEND_API_KEY, SHARED_EMAIL, FROM_EMAIL,
 *     SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 * - امنیت:
 *   * هیچ endpoint عمومی وجود ندارد: یا هدر x-cron-secret (برای pg_cron) یا JWT معتبر
 *     یک عضو workspace_members (برای دکمه‌های تست) الزامی است.
 *   * ایمیل مشترک، کلید خصوصی، endpointها و متن پیام‌ها در هیچ لاگی چاپ نمی‌شوند.
 *   * کلید یکتای (event_id, send_date, type) در reminder_log جلوی ارسال تکراری را می‌گیرد.
 * ============================================================================ */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import jalaali from "npm:jalaali-js@1.2.8";

const WORKSPACE_ID = "e1888a78-3bce-4dd3-873a-a7cd1d88cf08";
const ALLOWED_ORIGINS = new Set([
  "https://luxury-birthday-site.mansour1387nzsn.workers.dev",
  "https://mansour1387nzsn-art.github.io"
]);
const NOTIFICATION_TITLE = "یادآوری";

interface EventRow {
  id: string;
  title: string;
  type: "monthly" | "anniversary" | "birthday" | "manual";
  persian_month: number | null;
  persian_day: number;
  start_year: number | null;
  start_month: number | null;
  birth_year: number | null;
  is_recurring: boolean;
  interval_days: number | null;
}

interface PushSubRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface ServerSecrets {
  vapidPublicKey: string;
  vapidPrivateJwk: string;
  vapidSubject: string;
  cronSecret: string;
}

const textEncoder = new TextEncoder();
const faDigits = (v: string | number) => String(v).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const pad2 = (n: number) => String(n).padStart(2, "0");
const faDate = (y: number, m: number, d: number) => `${faDigits(y)}/${faDigits(pad2(m))}/${faDigits(pad2(d))}`;

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://luxury-birthday-site.mansour1387nzsn.workers.dev";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}

function jsonResponse(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(req), "Content-Type": "application/json" }
  });
}

/** مقایسه ثابت‌زمان برای جلوگیری از حملات زمانی روی CRON_SECRET */
function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function b64uEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64uDecode(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

async function hmacSha256(keyBytes: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, message);
  return new Uint8Array(sig);
}

/** تولید JWT امضاشده با ES256 طبق RFC 8292 (VAPID) */
async function createVapidJwt(
  audience: string,
  subject: string,
  privateKey: CryptoKey
): Promise<string> {
  const header = b64uEncode(textEncoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = b64uEncode(textEncoder.encode(JSON.stringify({ aud: audience, exp, sub: subject })));
  const unsigned = `${header}.${payload}`;
  const sigBuf = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    textEncoder.encode(unsigned)
  );
  return `${unsigned}.${b64uEncode(new Uint8Array(sigBuf))}`;
}

/** رمزنگاری payload اعلان طبق RFC 8291 (aes128gcm) */
async function encryptWebPushPayload(
  plaintext: Uint8Array,
  p256dhB64u: string,
  authB64u: string
): Promise<Uint8Array> {
  const uaPublicBytes = b64uDecode(p256dhB64u);
  const authSecret = b64uDecode(authB64u);

  const uaPublicKey = await crypto.subtle.importKey(
    "raw",
    uaPublicBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const asKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", asKeyPair.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: uaPublicKey },
      asKeyPair.privateKey,
      256
    )
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(textEncoder.encode("WebPush: info\0"), uaPublicBytes, asPublicBytes);
  const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([1])));

  const prk = await hmacSha256(salt, ikm);
  const cekFull = await hmacSha256(prk, concatBytes(textEncoder.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])));
  const nonceFull = await hmacSha256(prk, concatBytes(textEncoder.encode("Content-Encoding: nonce\0"), new Uint8Array([1])));
  const cek = cekFull.slice(0, 16);
  const nonce = nonceFull.slice(0, 12);

  const padded = concatBytes(plaintext, new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, padded)
  );

  const header = new Uint8Array(16 + 4 + 1 + asPublicBytes.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPublicBytes.length;
  header.set(asPublicBytes, 21);

  return concatBytes(header, ciphertext);
}

async function sendSingleWebPush(
  sub: PushSubRow,
  payloadObj: Record<string, unknown>,
  vapidPublicKey: string,
  vapidSubject: string,
  vapidPrivateKey: CryptoKey
): Promise<{ ok: boolean; status: number; expired: boolean }> {
  let audience = "";
  try {
    const parsed = new URL(sub.endpoint);
    if (parsed.protocol !== "https:") return { ok: false, status: 400, expired: true };
    audience = parsed.origin;
  } catch {
    return { ok: false, status: 400, expired: true };
  }

  const jwt = await createVapidJwt(audience, vapidSubject, vapidPrivateKey);
  const encryptedBody = await encryptWebPushPayload(
    textEncoder.encode(JSON.stringify(payloadObj)),
    sub.p256dh,
    sub.auth
  );

  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      "TTL": "86400",
      "Urgency": "normal",
      "Authorization": `vapid t=${jwt}, k=${vapidPublicKey}`
    },
    body: encryptedBody
  });

  return { ok: res.ok, status: res.status, expired: res.status === 404 || res.status === 410 };
}

async function loadServerSecrets(admin: ReturnType<typeof createClient>): Promise<ServerSecrets> {
  const envPublic = Deno.env.get("VAPID_PUBLIC_KEY") || "";
  const envPrivateJwk = Deno.env.get("VAPID_PRIVATE_JWK") || "";
  const envSubject = Deno.env.get("VAPID_SUBJECT") || "";
  const envCron = Deno.env.get("CRON_SECRET") || "";

  let vaultData: Record<string, string> = {};
  if (!envPublic || !envPrivateJwk || !envSubject || !envCron) {
    const { data } = await admin.rpc("get_reminder_secrets");
    if (data && typeof data === "object") {
      vaultData = data as Record<string, string>;
    }
  }

  return {
    vapidPublicKey: envPublic || vaultData.reminders_vapid_public_key || "",
    vapidPrivateJwk: envPrivateJwk || vaultData.reminders_vapid_private_jwk || "",
    vapidSubject: envSubject || vaultData.reminders_vapid_subject || "",
    cronSecret: envCron || vaultData.reminders_cron_secret || ""
  };
}

/** تاریخ میلادی امروز و فردا بر اساس منطقه‌ی زمانی Asia/Tehran */
function getTehranDates() {
  const todayIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
  const [y, m, d] = todayIso.split("-").map(Number);
  const tomUtc = new Date(Date.UTC(y, m - 1, d + 1));
  const tomorrowIso = `${tomUtc.getUTCFullYear()}-${pad2(tomUtc.getUTCMonth() + 1)}-${pad2(tomUtc.getUTCDate())}`;
  return {
    todayIso,
    tomorrowIso,
    todayJ: jalaali.toJalaali(y, m, d),
    tomorrowJ: jalaali.toJalaali(tomUtc.getUTCFullYear(), tomUtc.getUTCMonth() + 1, tomUtc.getUTCDate())
  };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** قالب ایمیل فارسی راست‌به‌چپ ساده، بدون هرگونه یادداشت، امتیاز یا جزئیات قرار */
function buildEmailHtml(title: string, message: string): string {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:24px;background:#0d0a24;font-family:Vazirmatn,Tahoma,Arial,sans-serif;direction:rtl;color:#f6eeff;">
  <div style="max-width:520px;margin:0 auto;background:#19123a;border:1px solid rgba(255,179,207,0.28);border-radius:18px;padding:28px 24px;text-align:right;">
    <p style="margin:0 0 8px;font-size:13px;color:#ffb3cf;">یادآوری سایت ما</p>
    <h1 style="margin:0 0 14px;font-size:22px;color:#ffffff;font-weight:700;">${escapeHtml(title)}</h1>
    <p style="margin:0;font-size:16px;line-height:1.9;color:#efe4ff;">${escapeHtml(message)}</p>
  </div>
</body>
</html>`;
}

/** تولید پیام کوتاه برای هر نوع رویداد (فقط تاریخ و سن/مدت، بدون جزئیات شخصی) */
function buildReminderMessage(
  ev: EventRow,
  kind: "on_day" | "day_before",
  targetJ: { jy: number; jm: number; jd: number }
): string | null {
  if (ev.type === "monthly") {
    if (kind !== "on_day") return null; // رویدادهای ماهانه فقط در روز خودش
    const effectiveDay = Math.min(ev.persian_day, jalaali.jalaaliMonthLength(targetJ.jy, targetJ.jm));
    if (targetJ.jd !== effectiveDay) return null;
    const startY = ev.start_year ?? targetJ.jy;
    const startM = ev.start_month ?? targetJ.jm;
    const months = (targetJ.jy - startY) * 12 + (targetJ.jm - startM);
    if (ev.title.includes("پشتیبان")) {
      if (months < 0) return null;
      return "وقت پشتیبان‌گیری ماهانه از داده‌های سایت رسیده. می‌تونی از بخش پشتیبان‌گیری یک فایل JSON ذخیره کنی.";
    }
    if (/ماه‌?\s*گرد/.test(ev.title)) {
      if (months < 1) return null;
      return `امروز ماهگردتونه! ${faDigits(months)} ماه از ${faDate(startY, startM, ev.persian_day)} گذشته.`;
    }
    if (months < 0) return null;
    return `امروز روز «${ev.title}» است.`;
  }

  // رویداد دوره‌ای بر اساس تعداد روز (مثلاً هر ۴۰ روز یک بار)
  if (ev.interval_days && ev.interval_days > 0) {
    if (!ev.start_year || !ev.persian_month) return null;
    const anchorDay = Math.min(ev.persian_day, jalaali.jalaaliMonthLength(ev.start_year, ev.persian_month));
    const anchorG = jalaali.toGregorian(ev.start_year, ev.persian_month, anchorDay);
    const targetG = jalaali.toGregorian(targetJ.jy, targetJ.jm, targetJ.jd);
    const anchorDayNum = Math.floor(Date.UTC(anchorG.gy, anchorG.gm - 1, anchorG.gd) / 86400000);
    const targetDayNum = Math.floor(Date.UTC(targetG.gy, targetG.gm - 1, targetG.gd) / 86400000);
    const diff = targetDayNum - anchorDayNum;
    if (diff < 0 || diff % ev.interval_days !== 0) return null;
    return kind === "on_day"
      ? `امروز روز «${ev.title}» است.`
      : `فردا روز «${ev.title}» است.`;
  }

  if (ev.persian_month !== targetJ.jm || ev.persian_day !== targetJ.jd) return null;
  if (!ev.is_recurring && ev.start_year && ev.start_year !== targetJ.jy) return null;

  if (ev.type === "anniversary") {
    const startY = ev.start_year ?? 1405;
    const years = targetJ.jy - startY;
    if (years < 1) return null;
    const yearWord = years === 1 ? "یه سال" : `${faDigits(years)} سال`;
    return kind === "on_day"
      ? `امروز سالگردتونه! ${yearWord} از ${faDate(startY, ev.persian_month!, ev.persian_day)} گذشت.`
      : `فردا سالگردتونه! ${yearWord} از ${faDate(startY, ev.persian_month!, ev.persian_day)} می‌گذره.`;
  }

  if (ev.type === "birthday") {
    const who = ev.title.replace(/^تولد\s+/, "").trim();
    const age = ev.birth_year ? targetJ.jy - ev.birth_year : null;
    if (kind === "on_day") {
      return age && age > 0
        ? `امروز تولد ${who} است! تولد ${faDigits(age)} سالگی مبارک!`
        : `امروز تولد ${who} است! تولدش مبارک!`;
    }
    return age && age > 0
      ? `فردا تولد ${who} است! فردا ${faDigits(age)} ساله می‌شه.`
      : `فردا تولد ${who} است!`;
  }

  return kind === "on_day"
    ? `امروز روز «${ev.title}» است.`
    : `فردا روز «${ev.title}» است.`;
}

function hasResendSecrets(): boolean {
  return Boolean(
    Deno.env.get("RESEND_API_KEY") &&
    Deno.env.get("SHARED_EMAIL") &&
    Deno.env.get("FROM_EMAIL")
  );
}

async function sendViaResend(subject: string, html: string): Promise<{ ok: boolean; status: number }> {
  const apiKey = Deno.env.get("RESEND_API_KEY") || "";
  const to = Deno.env.get("SHARED_EMAIL") || "";
  const from = Deno.env.get("FROM_EMAIL") || "";
  if (!apiKey || !to || !from) {
    return { ok: false, status: 503 };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ from, to: [to], subject, html })
  });
  return { ok: res.ok, status: res.status };
}

async function broadcastWebPush(
  admin: ReturnType<typeof createClient>,
  subs: PushSubRow[],
  payloadObj: Record<string, unknown>,
  secrets: ServerSecrets
): Promise<{ sent: number; failed: number; removed: number }> {
  if (!subs.length || !secrets.vapidPublicKey || !secrets.vapidPrivateJwk || !secrets.vapidSubject) {
    return { sent: 0, failed: 0, removed: 0 };
  }
  let privateKey: CryptoKey;
  try {
    const jwk = JSON.parse(secrets.vapidPrivateJwk) as JsonWebKey;
    privateKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"]
    );
  } catch {
    console.error("send_reminders_vapid_import_failed");
    return { sent: 0, failed: subs.length, removed: 0 };
  }

  let sent = 0;
  let failed = 0;
  let removed = 0;

  for (const sub of subs) {
    try {
      const res = await sendSingleWebPush(sub, payloadObj, secrets.vapidPublicKey, secrets.vapidSubject, privateKey);
      if (res.ok) {
        sent++;
      } else if (res.expired) {
        await admin.from("push_subscriptions").delete().eq("id", sub.id);
        removed++;
      } else {
        failed++;
      }
    } catch {
      failed++;
    }
  }
  return { sent, failed, removed };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  if (req.method !== "POST") return jsonResponse(req, { error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const secrets = await loadServerSecrets(admin);

  // ۱) احراز هویت: یا cron داخلی یا عضو واردشده workspace_members
  const incomingCron = req.headers.get("x-cron-secret") || "";
  let caller: "cron" | "member" | null = null;
  let callerUserId = "";

  if (secrets.cronSecret && incomingCron && safeEqual(incomingCron, secrets.cronSecret)) {
    caller = "cron";
  } else {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (token && anonKey) {
      const userClient = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${token}` } }
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (!userErr && userData?.user?.id) {
        const { data: member } = await admin
          .from("workspace_members")
          .select("workspace_id")
          .eq("workspace_id", WORKSPACE_ID)
          .eq("user_id", userData.user.id)
          .maybeSingle();
        if (member) {
          caller = "member";
          callerUserId = userData.user.id;
        }
      }
    }
  }

  if (!caller) return jsonResponse(req, { error: "Unauthorized" }, 401);

  let payload: { action?: string; endpoint?: string; event_id?: string } = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  // ۲) ارسال تست اعلان Web Push مرورگر کروم توسط عضو واردشده یا cron
  if (payload.action === "test_push") {
    if (!secrets.vapidPublicKey || !secrets.vapidPrivateJwk || !secrets.vapidSubject) {
      return jsonResponse(req, { error: "missing_vapid_secrets" }, 503);
    }
    let query = admin
      .from("push_subscriptions")
      .select("id,endpoint,p256dh,auth")
      .eq("workspace_id", WORKSPACE_ID);
    if (payload.endpoint && callerUserId) {
      query = query.eq("user_id", callerUserId).eq("endpoint", payload.endpoint);
    }
    const { data: subs, error: subErr } = await query;
    if (subErr) {
      return jsonResponse(req, { error: "db_error" }, 500);
    }
    if (!subs || !subs.length) {
      return jsonResponse(req, { error: "no_push_subscription" }, 404);
    }

    let pushBody = "تست یادآوری کروم موفق بود! از این به بعد در روز مناسبت‌ها مثل ماهگرد و سالگرد برات پیام میاد.";
    if (payload.event_id) {
      const { data: ev } = await admin
        .from("events")
        .select("id,title,type,persian_month,persian_day,start_year,start_month,birth_year,is_recurring,interval_days")
        .eq("workspace_id", WORKSPACE_ID)
        .eq("id", payload.event_id)
        .maybeSingle();
      if (!ev) {
        return jsonResponse(req, { error: "event_not_found" }, 404);
      }
      const evRow = ev as EventRow;
      const { todayJ } = getTehranDates();
      if (evRow.type === "monthly" && /ماه‌?\s*گرد/.test(evRow.title)) {
        const startY = evRow.start_year ?? todayJ.jy;
        const startM = evRow.start_month ?? todayJ.jm;
        const months = Math.max(1, (todayJ.jy - startY) * 12 + (todayJ.jm - startM));
        pushBody = `امروز ماهگردتونه! ${faDigits(months)} ماه از ${faDate(startY, startM, evRow.persian_day)} گذشته.`;
      } else {
        const simulatedJ = evRow.type === "monthly"
          ? { jy: todayJ.jy, jm: todayJ.jm, jd: Math.min(evRow.persian_day, jalaali.jalaaliMonthLength(todayJ.jy, todayJ.jm)) }
          : { jy: todayJ.jy, jm: evRow.persian_month ?? todayJ.jm, jd: evRow.persian_day };
        pushBody = buildReminderMessage(evRow, "on_day", simulatedJ) || `امروز روز «${evRow.title}» است.`;
      }
    }

    const pushRes = await broadcastWebPush(
      admin,
      subs as PushSubRow[],
      {
        title: NOTIFICATION_TITLE,
        body: pushBody,
        url: "/reminders",
        tag: `reminder-test-${Date.now()}`
      },
      secrets
    );
    if (pushRes.sent === 0) {
      console.error("send_reminders_push_test_failed", pushRes);
      return jsonResponse(req, { error: "push_failed", ...pushRes }, 502);
    }
    return jsonResponse(req, { ok: true, mode: "test_push", body: pushBody, ...pushRes });
  }

  // ۳) ارسال ایمیل تست توسط عضو واردشده
  if (payload.action === "test") {
    const missingSecrets = ["RESEND_API_KEY", "SHARED_EMAIL", "FROM_EMAIL"].filter(k => !Deno.env.get(k));
    if (missingSecrets.length) {
      return jsonResponse(req, { error: "missing_secrets", missing: missingSecrets }, 503);
    }
    const result = await sendViaResend(
      "تست یادآوری‌ها",
      buildEmailHtml("تست یادآوری‌ها", "اتصال ایمیل مشترک برای یادآوری‌های ماه‌گرد، سالگرد و تولد با موفقیت کار می‌کند.")
    );
    if (!result.ok) {
      console.error("send_reminders_test_failed", { status: result.status });
      return jsonResponse(req, { error: "resend_failed", status: result.status }, 502);
    }
    return jsonResponse(req, { ok: true, mode: "test" });
  }

  // ۴) اجرای روزانه‌ی cron (فقط توسط cron مجاز است)
  if (caller !== "cron") {
    return jsonResponse(req, { error: "Forbidden" }, 403);
  }

  const emailReady = hasResendSecrets();
  const pushReady = Boolean(secrets.vapidPublicKey && secrets.vapidPrivateJwk && secrets.vapidSubject);

  const { todayIso, todayJ, tomorrowJ } = getTehranDates();
  const [{ data: events, error: evErr }, { data: pushSubs }] = await Promise.all([
    admin
      .from("events")
      .select("id,title,type,persian_month,persian_day,start_year,start_month,birth_year,is_recurring,interval_days")
      .eq("workspace_id", WORKSPACE_ID),
    pushReady
      ? admin
          .from("push_subscriptions")
          .select("id,endpoint,p256dh,auth")
          .eq("workspace_id", WORKSPACE_ID)
      : Promise.resolve({ data: [] as PushSubRow[] })
  ]);

  if (evErr) {
    console.error("send_reminders_query_failed");
    return jsonResponse(req, { error: "db_error" }, 500);
  }

  const subs = (pushSubs || []) as PushSubRow[];
  if (!emailReady && !subs.length) {
    console.log("send_reminders_summary", { checked: (events || []).length, sent: 0, skipped: 0, failed: 0, channels: 0 });
    return jsonResponse(req, { ok: true, checked: (events || []).length, sent: 0, skipped: 0, failed: 0, reason: "no_active_channels" });
  }

  let sent = 0;
  let emailSent = 0;
  let pushSent = 0;
  let pushFailed = 0;
  let pushRemoved = 0;
  let skipped = 0;
  let failed = 0;

  for (const ev of (events || []) as EventRow[]) {
    const checks: Array<{ kind: "on_day" | "day_before"; targetJ: { jy: number; jm: number; jd: number } }> = [
      { kind: "on_day", targetJ: todayJ },
      { kind: "day_before", targetJ: tomorrowJ }
    ];

    for (const check of checks) {
      const msg = buildReminderMessage(ev, check.kind, check.targetJ);
      if (!msg) continue;

      // رزرو اتمیک در reminder_log برای تضمین عدم ارسال تکراری
      const { error: logErr } = await admin.from("reminder_log").insert({
        workspace_id: WORKSPACE_ID,
        event_id: ev.id,
        send_date: todayIso,
        type: check.kind
      });

      if (logErr) {
        if (logErr.code === "23505") {
          skipped++;
          continue;
        }
        failed++;
        continue;
      }

      let deliveredAny = false;

      if (subs.length) {
        const pRes = await broadcastWebPush(
          admin,
          subs,
          {
            title: NOTIFICATION_TITLE,
            body: msg,
            url: "/reminders",
            tag: `reminder-${ev.id}-${check.kind}-${todayIso}`
          },
          secrets
        );
        pushSent += pRes.sent;
        pushFailed += pRes.failed;
        pushRemoved += pRes.removed;
        if (pRes.sent > 0) deliveredAny = true;
      }

      if (emailReady) {
        const sendRes = await sendViaResend(ev.title, buildEmailHtml(NOTIFICATION_TITLE, msg));
        if (sendRes.ok) {
          emailSent++;
          deliveredAny = true;
        } else {
          console.error("send_reminders_resend_failed", { status: sendRes.status });
        }
      }

      if (!deliveredAny) {
        await admin
          .from("reminder_log")
          .delete()
          .eq("event_id", ev.id)
          .eq("send_date", todayIso)
          .eq("type", check.kind);
        failed++;
      } else {
        sent++;
      }
    }
  }

  // فقط خلاصه عددی لاگ می‌شود — هیچ ایمیل، endpoint یا متنی ثبت نمی‌شود
  console.log("send_reminders_summary", {
    checked: (events || []).length,
    sent,
    emailSent,
    pushSent,
    pushFailed,
    pushRemoved,
    skipped,
    failed
  });
  return jsonResponse(req, {
    ok: true,
    checked: (events || []).length,
    sent,
    emailSent,
    pushSent,
    pushFailed,
    pushRemoved,
    skipped,
    failed
  });
});
