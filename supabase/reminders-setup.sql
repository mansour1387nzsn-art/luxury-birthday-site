-- ============================================================================
-- راه‌اندازی کامل یادآوری‌ها (Events + Reminder Log + pg_cron ساعت ۹ صبح تهران)
-- توجه: جدول‌های events و reminder_log و ۴ رکورد اولیه از قبل روی پروژه اعمال شده‌اند.
-- پس از وارد کردن secretها در داشبورد Supabase (بخش Edge Functions -> Secrets):
--   RESEND_API_KEY, SHARED_EMAIL, FROM_EMAIL, CRON_SECRET
-- مقدار مشابه CRON_SECRET را در Vault ذخیره و job زیر را اجرا کنید.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 1) ذخیره CRON_SECRET و آدرس Edge Function در Vault (مقدار واقعی را جایگزین کنید)
SELECT vault.create_secret('<YOUR_RANDOM_CRON_SECRET>', 'reminders_cron_secret');
SELECT vault.create_secret('https://qosoxtaupoudpelobhew.supabase.co/functions/v1/send-reminders', 'reminders_function_url');

-- 2) زمان‌بندی روزانه ساعت 09:00 Asia/Tehran = 05:30 UTC (بدون DST)
SELECT cron.schedule(
  'daily-reminders-tehran-9am',
  '30 5 * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reminders_function_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reminders_cron_secret')
    ),
    body := jsonb_build_object('action', 'run_daily')
  );
  $$
);

-- برای مشاهده وضعیت job:
-- SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'daily-reminders-tehran-9am';

-- برای اجرای دستی تست از SQL Editor (پس از ثبت secretها):
-- SELECT net.http_post(
--   url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reminders_function_url'),
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reminders_cron_secret')
--   ),
--   body := jsonb_build_object('action', 'run_daily')
-- );
