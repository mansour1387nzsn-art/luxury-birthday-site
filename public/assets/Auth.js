
(() => {
  const supabaseClient = window.supabaseClient;
  const SHARED_EMAIL = "mansour1387nzsn@gmail.com";

  if (!supabaseClient) {
    document.body.textContent = "خطا در اتصال به Supabase.";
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
      background: radial-gradient(circle at top,#30204f,#10152d 65%);
      font-family: Tahoma,sans-serif;
      color: white;
    }
    .auth-card {
      width: 100%;
      max-width: 390px;
      padding: 32px 25px;
      border: 1px solid #ffffff25;
      border-radius: 22px;
      background: #ffffff12;
      text-align: center;
    }
    .auth-card h2 { font-size: 25px; }
    .auth-card p { color: #d7cce9; line-height: 1.8; }
    .auth-card input {
      box-sizing: border-box;
      width: 100%;
      padding: 14px;
      margin-top: 13px;
      border: 1px solid #ffffff35;
      border-radius: 11px;
      background: #0003;
      color: white;
      font-size: 15px;
    }
    .auth-card button {
      width: 100%;
      padding: 14px;
      margin-top: 17px;
      border: 0;
      border-radius: 11px;
      background: linear-gradient(100deg,#d66ba8,#8e70db);
      color: white;
      font-size: 16px;
      cursor: pointer;
    }
    #auth-message {
      min-height: 28px;
      margin-top: 12px;
      color: #ffd2e6;
      line-height: 1.7;
    }
    #auth-logout {
      position: fixed;
      z-index: 999998;
      top: 15px;
      left: 15px;
      padding: 9px 14px;
      border-radius: 9px;
      background: #30204f;
      color: white;
    }
  `;
  document.head.appendChild(style);

  const screen = document.createElement("div");
  screen.id = "auth-screen";
  screen.innerHTML = `
    <div class="auth-card">
      <h2>خوش آمدی</h2>
      <p>برای ورود به فضای خاطرات مشترک، رمز حساب را وارد کن.</p>
      <form id="auth-form">
        <input type="email" value="${SHARED_EMAIL}" readonly>
        <input id="auth-password" type="password"
          placeholder="رمز عبور" required autocomplete="current-password">
        <button id="auth-submit" type="submit">ورود به سایت</button>
      </form>
      <div id="auth-message" role="status"></div>
    </div>
  `;
  document.body.appendChild(screen);

  const form = document.getElementById("auth-form");
  const message = document.getElementById("auth-message");
  const submit = document.getElementById("auth-submit");

  function lockPage() {
    document.body.classList.add("auth-locked");
    screen.style.display = "flex";
    document.getElementById("auth-logout")?.remove();
  }

  function showPage() {
    document.body.classList.remove("auth-locked");
    screen.style.display = "none";

    if (!document.getElementById("auth-logout")) {
      const logout = document.createElement("button");
      logout.id = "auth-logout";
      logout.textContent = "خروج";
      document.body.appendChild(logout);

      logout.addEventListener("click", async () => {
        await supabaseClient.auth.signOut();
        lockPage();
      });
    }
  }

  async function validateSession(user) {
    lockPage();

    if (user.email?.toLowerCase() !== SHARED_EMAIL.toLowerCase()) {
      await supabaseClient.auth.signOut();
      message.textContent = "این حساب اجازه ورود ندارد.";
      return;
    }

    showPage();
    message.textContent = "";
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    submit.disabled = true;
    submit.textContent = "در حال ورود...";
    message.textContent = "";

    const password = document.getElementById("auth-password").value;

    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: SHARED_EMAIL,
        password
      });

      if (error) throw error;

      await validateSession(data.user);
    } catch (error) {
      message.textContent = "ورود ناموفق بود. رمز عبور را بررسی کن.";
    } finally {
      submit.disabled = false;
      submit.textContent = "ورود به سایت";
      document.getElementById("auth-password").value = "";
    }
  });

  async function initialize() {
    lockPage();

    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      message.textContent = "خطا در بررسی نشست حساب.";
      return;
    }

    if (data.session?.user) {
      await validateSession(data.session.user);
    }
  }

  initialize();

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) {
      lockPage();
    }
  });
})();
