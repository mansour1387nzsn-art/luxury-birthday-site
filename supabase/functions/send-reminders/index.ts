/* ============================================================================
 * Supabase Edge Function: send-reminders
 * - ارسال روزانه‌ی یادآوری‌های ماه‌گرد، سالگرد، تولد و رویدادهای دستی با Resend
 * - متغیرهای محیطی (فقط سمت سرور، هرگز در کلاینت قرار نمی‌گیرند):
 *     RESEND_API_KEY, SHARED_EMAIL, FROM_EMAIL, CRON_SECRET,
 *     SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 * - امنیت:
 *   * هیچ endpoint عمومی وجود ندارد: یا هدر x-cron-secret (برای pg_cron) یا JWT معتبر
 *     یک عضو workspace_members (برای دکمه ارسال تست) الزامی است.
 *   * ایمیل مشترک و متن پیام‌ها در هیچ لاگی چاپ یا ذخیره نمی‌شوند.
 *   * کلید یکتای (event_id, send_date, type) در reminder_log جلوی ارسال تکراری را می‌گیرد.
 * ============================================================================ */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import jalaali from "npm:jalaali-js@1.2.8";

const WORKSPACE_ID = "e1888a78-3bce-4dd3-873a-a7cd1d88cf08";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "https://luxury-birthday-site.mansour1387nzsn.workers.dev",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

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

const faDigits = (v: string | number) => String(v).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const pad2 = (n: number) => String(n).padStart(2, "0");
const faDate = (y: number, m: number, d: number) => `${faDigits(y)}/${faDigits(pad2(m))}/${faDigits(pad2(d))}`;

/** مقایسه ثابت‌زمان برای جلوگیری از حملات زمانی روی CRON_SECRET */
function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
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
    // تطبیق با طول واقعی ماه شمسی (مثلاً روز ۳۱ در ماه‌های ۳۰/۲۹ روزه)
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
      return `امروز ماه‌گردتونه. ${faDigits(months)} ماه از ${faDate(startY, startM, ev.persian_day)} گذشته.`;
    }
    // رویداد ماهانه‌ی دستی ثبت‌شده توسط ماهی یا کوروش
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
      ? `سالگردتون مبارک! ${yearWord} از ${faDate(startY, ev.persian_month!, ev.persian_day)} گذشت.`
      : `فردا سالگردتونه! ${yearWord} از ${faDate(startY, ev.persian_month!, ev.persian_day)} می‌گذره.`;
  }

  if (ev.type === "birthday") {
    const who = ev.title.replace(/^تولد\s+/, "").trim();
    const age = ev.birth_year ? targetJ.jy - ev.birth_year : null;
    if (kind === "on_day") {
      return age && age > 0
        ? `امروز تولد ${who}ه. تولد ${faDigits(age)} سالگی مبارک!`
        : `امروز تولد ${who}ه. تولدش مبارک!`;
    }
    return age && age > 0
      ? `فردا تولد ${who}ه. فردا ${faDigits(age)} ساله می‌شه.`
      : `فردا تولد ${who}ه.`;
  }

  // رویداد دستی
  return kind === "on_day"
    ? `امروز روز «${ev.title}» است.`
    : `فردا روز «${ev.title}» است.`;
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

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const cronSecret = Deno.env.get("CRON_SECRET") || "";

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // ۱) احراز هویت: یا cron داخلی یا عضو واردشده workspace_members
  const incomingCron = req.headers.get("x-cron-secret") || "";
  let caller: "cron" | "member" | null = null;

  if (cronSecret && incomingCron && safeEqual(incomingCron, cronSecret)) {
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
        if (member) caller = "member";
      }
    }
  }

  if (!caller) return jsonResponse({ error: "Unauthorized" }, 401);

  let payload: { action?: string } = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const missingSecrets = ["RESEND_API_KEY", "SHARED_EMAIL", "FROM_EMAIL"].filter(k => !Deno.env.get(k));
  if (missingSecrets.length) {
    return jsonResponse({ error: "missing_secrets", missing: missingSecrets }, 503);
  }

  // ۲) ارسال ایمیل تست توسط عضو واردشده
  if (payload.action === "test") {
    const result = await sendViaResend(
      "تست یادآوری‌ها",
      buildEmailHtml("تست یادآوری‌ها", "اتصال ایمیل مشترک برای یادآوری‌های ماه‌گرد، سالگرد و تولد با موفقیت کار می‌کند.")
    );
    if (!result.ok) {
      console.error("send_reminders_test_failed", { status: result.status });
      return jsonResponse({ error: "resend_failed", status: result.status }, 502);
    }
    return jsonResponse({ ok: true, mode: "test" });
  }

  // ۳) اجرای روزانه‌ی cron (فقط توسط cron مجاز است)
  if (caller !== "cron") {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  const { todayIso, todayJ, tomorrowJ } = getTehranDates();
  const { data: events, error: evErr } = await admin
    .from("events")
    .select("id,title,type,persian_month,persian_day,start_year,start_month,birth_year,is_recurring,interval_days")
    .eq("workspace_id", WORKSPACE_ID);

  if (evErr) {
    console.error("send_reminders_query_failed");
    return jsonResponse({ error: "db_error" }, 500);
  }

  let sent = 0;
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

      const sendRes = await sendViaResend(ev.title, buildEmailHtml(ev.title, msg));
      if (!sendRes.ok) {
        // حذف رزرو در صورت خطای شبکه/Resend تا تلاش بعدی دوباره انجام شود
        await admin
          .from("reminder_log")
          .delete()
          .eq("event_id", ev.id)
          .eq("send_date", todayIso)
          .eq("type", check.kind);
        failed++;
        console.error("send_reminders_resend_failed", { status: sendRes.status });
      } else {
        sent++;
      }
    }
  }

  // فقط خلاصه عددی لاگ می‌شود — هیچ ایمیل یا متنی ثبت نمی‌شود
  console.log("send_reminders_summary", { checked: (events || []).length, sent, skipped, failed });
  return jsonResponse({ ok: true, checked: (events || []).length, sent, skipped, failed });
});
