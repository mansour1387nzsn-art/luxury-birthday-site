
// =====================================
// SUPABASE CONNECTION
// =====================================

const SUPABASE_URL = "https://qosoxtaupoudpelobhew.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_eCMfmv8L0W7Qhzy7otdsbQ_Fe5pyPy5";

// Create Supabase Client
const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

// Make client available to other scripts
window.supabaseClient = supabaseClient;

console.log("Supabase connected successfully!");
