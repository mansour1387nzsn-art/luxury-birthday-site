
(() => {
  const supabaseClient = window.supabaseClient;

  if (!supabaseClient) {
    document.body.innerHTML =
      '<div style="direction:rtl;text-align:center;padding:40px;color:white;background:#10152d">خطا در اتصال به Supabase. فایل supabase.js را بررسی کنید.</div>';
    return;
  }

  const style = document.createElement("style");
  style.textContent = `
    body.auth-locked > *:not(#auth-screen) {
      display: none !important;
    }

    #auth-screen {
      position: fixed;
      inset: 0;
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      direction: rtl;
      background: radial-gradient(circle at top, #30204f, #10152d 65%);
      font-family: Tahoma, sans-serif;
      color: white;
    }

    #auth-screen .auth-card {
      width: 100%;
      max-width: 390px;
      padding: 32px 25px;
      border: 1px solid rgba(255,255,255,.15);
      border-radius: 22px;
      background: rgba(255,255,255,.08);
      box-shadow: 0 20px 60px rgba(0,0,0,.3);
      text-align: center;
    }

    #auth-screen h2 {
      margin: 0 0 12px;
      font-size: 25px;
    }

    #auth-screen p {
      color: #d7cce9;
      line-height: 1.8;
      font-size: 14px;
    }

    #auth-screen input {
      box-sizing: border-box;
      width: 100%;
      padding: 14px;
      margin-top: 13px;
      border: 1px solid rgba(255,255,255,.2);
      border-radius: 11px;
      background: rgba(0,0,0,.2);
      color: white;
      font-size: 15px;
      outline: none;
    }

    #auth-screen input::placeholder {
      color: #c4bbd2;
    }

    #auth-screen button {
      width: 100%;
      padding: 14px;
      margin-top: 17px;
      border: 0;
      border-radius: 11px;
      background: linear-gradient(100deg,#d66ba8,#8e70db);
      color: white;
      font-size: 16px;
      font-weight: bold;
      cursor: pointer;
    }

    #auth-screen button:disabled {
      opacity: .6;
      cursor: wait;
    }

    #auth-message {
      min-height: 28px;
      margin-top: 12px;
      color: #ffd2e6;
      font-size: 13px;
      line-height: 1.7;
    }

    #auth-logout {
      position: fixed;
      z-index: 999998;
      top: 15px;
      left: 15px;
      width: auto;
      padding: 9px 14px;
      border: 1px solid rgba(255,255,255,.3);
      border-radius: 9px;
      background: #30204f;
      color: white;
      cursor: pointer;
    }
  `;
  document.head.appendChild(style);

  const screen = document.createElement("div");
  screen.id = "auth-screen";
  screen.innerHTML = `
    <div class="auth-card">
      <h2>خوش آمدی</h2>
      <p>برای ورود به دنیای خاطرات، اطلاعات حساب خودت را وارد کن.</p>
      <form id="auth-form">
        <input id="auth-email" type="email"
          placeholder="ایمیل" autocomplete="username" required>
        <input id="auth-password" type="password"
          placeholder="رمز عبور" autocomplete="current-password" required>
        <button id="auth-submit" type="submit">ورود به سایت</button>
      </form>
      <div id="auth-message" role="status"></div>
    </div>
  `;
  document.body.appendChild(screen);

  const form = document.getElementById("auth-form");
  const message = document.getElementById("auth-message");
  const submit = document.getElementById("auth-submit");

  let checking = false;

  function lockPage() {
    document.body.classList.add("auth-locked");
    screen.style.display = "flex";
    const logout = document.getElementById("auth-logout");
    if (logout) logout.remove();
  }

  function showPage(user) {
    document.body.classList.remove("auth-locked");
    screen.style.display = "none";

    let logout = document.getElementById("auth-logout");

    if (!logout) {
      logout = document.createElement("button");
      logout.id = "auth-logout";
      logout.textContent = "خروج";
      document.body.appendChild(logout);

      logout.addEventListener("click", async () => {
        await supabaseClient.auth.signOut();
        lockPage();
      });
    }
  }

  async function checkMembership(user) {
    const { data, error } = await supabaseClient
      .from("workspace_members")
      .select("workspace_id,role")
      .eq("user_id", user.id)
      .limit(1);

    if (error) throw error;

    if (!data || data.length === 0) {
      throw new Error("این حساب عضو فضای مشترک نیست.");
    }

    return data[0];
  }

  async function validateUser(user) {
    lockPage();

    try {
      await checkMembership(user);
      showPage(user);
      message.textContent = "";
    } catch (error) {
      await supabaseClient.auth.signOut();
      lockPage();
      message.textContent =
        error.message || "بررسی دسترسی حساب ناموفق بود.";
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (checking) return;
    checking = true;
    submit.disabled = true;
    submit.textContent = "در حال ورود...";
    message.textContent = "";

    const email = document.getElementById("auth-email").value.trim();
    const password = document.getElementById("auth-password").value;

    try {
      const { data, error } = await supabaseClient.auth
        .signInWithPassword({ email, password });

      if (error) throw error;

      await validateUser(data.user);
    } catch (error) {
      message.textContent =
        error.message || "ورود ناموفق بود. اطلاعات را بررسی کن.";
    } finally {
      checking = false;
      submit.disabled = false;
      submit.textContent = "ورود به سایت";
      document.getElementById("auth-password").value = "";
    }
  });

  async function initializeAuth() {
    lockPage();

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      message.textContent = "خطا در بررسی نشست حساب: " + error.message;
      return;
    }

    if (data.session?.user) {
      await validateUser(data.session.user);
    } else {
      lockPage();
    }

    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        lockPage();
      }
    });
  }

  initializeAuth();
})();
