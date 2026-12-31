-- ============================================================================
-- راه‌اندازی اعلان Web Push مرورگر کروم (جدول push_subscriptions + RLS + Cron)
-- بدون هیچ کلید محرمانه در مخزن — کلیدها فقط در Supabase Vault یا Edge Secrets
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE CHECK (endpoint ~ '^https://'),
  p256dh text NOT NULL CHECK (char_length(p256dh) BETWEEN 16 AND 512),
  auth text NOT NULL CHECK (char_length(auth) BETWEEN 8 AND 128),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_workspace_id_idx ON public.push_subscriptions (workspace_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx ON public.push_subscriptions (user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;

CREATE POLICY "Members can select own push subscriptions"
  ON public.push_subscriptions FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id) AND user_id = (select auth.uid()));

CREATE POLICY "Members can insert own push subscriptions"
  ON public.push_subscriptions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id) AND user_id = (select auth.uid()));

CREATE POLICY "Members can update own push subscriptions"
  ON public.push_subscriptions FOR UPDATE
  TO authenticated
  USING (public.is_workspace_member(workspace_id) AND user_id = (select auth.uid()))
  WITH CHECK (public.is_workspace_member(workspace_id) AND user_id = (select auth.uid()));

CREATE POLICY "Members can delete own push subscriptions"
  ON public.push_subscriptions FOR DELETE
  TO authenticated
  USING (public.is_workspace_member(workspace_id) AND user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.get_reminder_secrets()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_object_agg(name, decrypted_secret)
  INTO result
  FROM vault.decrypted_secrets
  WHERE name IN (
    'reminders_vapid_public_key',
    'reminders_vapid_private_jwk',
    'reminders_vapid_subject',
    'reminders_cron_secret',
    'reminders_function_url'
  );
  RETURN COALESCE(result, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_reminder_secrets() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_reminder_secrets() TO service_role;

-- زمان‌بندی روزانه ساعت 09:00 Asia/Tehran = 05:30 UTC
-- SELECT cron.schedule(
--   'daily-reminders-tehran-9am',
--   '30 5 * * *',
--   $job$
--   SELECT net.http_post(
--     url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reminders_function_url'),
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'reminders_cron_secret')
--     ),
--     body := jsonb_build_object('action', 'run_daily')
--   );
--   $job$
-- );
