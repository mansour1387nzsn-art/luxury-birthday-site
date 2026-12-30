// =====================================
// SUPABASE CONNECTION
// =====================================

const SUPABASE_URL = "https://qosoxtaupoudpelobhew.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_eCMfmv8L0W7Qhzy7otdsbQ_Fe5pyPy5";
const SUPABASE_WORKSPACE_ID = "e1888a78-3bce-4dd3-873a-a7cd1d88cf08";

window.SUPABASE_URL = SUPABASE_URL;
window.SUPABASE_WORKSPACE_ID = SUPABASE_WORKSPACE_ID;

if (window.supabase && typeof window.supabase.createClient === "function") {
  const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );
  window.supabaseClient = supabaseClient;
} else {
  console.warn("Supabase client library is unavailable.");
}
