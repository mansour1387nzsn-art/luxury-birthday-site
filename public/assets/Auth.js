
(() => {
  "use strict";

  const supabase = window.supabaseClient;

  if (!supabase) {
    document.body.innerHTML = `
      <div style="direction:rtl;text-align:center;padding:40px;font-family:sans-serif">
        اتصال Supabase پیدا نشد. فایل supabase.js را بررسی کنید.
      </div>`;
    return;
  }

  // جلوگیری از نمایش سایت قبل از تأیید ورود
  const pageStyle = document.createElement("style");
  pageStyle.textContent = `
    body.auth-locked > *:not(#birthday-auth-overlay) {
      visibility: hidden !important;
    }

    #birthday-auth-overlay {
      position: fixed;
      inset: 0;
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      direction: rtl;
      background:
        radial-gradient(circle at 20% 20%, #45306d 0%, transparent 40%),
        radial-gradient(circle at 80% 80%, #652c65 0%, transparent 40%),
        linear-gradient(135deg, #090d20, #17132d 55%, #25152e);
      font-family: Tahoma, sans-serif;
      color: #fff;
    }

    #birthday-auth-overlay * {
      box-sizing: border-box;
    }

    .birthday-login-card {
      width: 100%;
      max-width: 410px;
      padding: 35px 25px;
      border: 1px solid rgba(255,255,255,.18);
      border-radius: 24px;
      background: rgba(255,255,255,.09);
      box-shadow: 0 20px 70px rgba(0,0,0,.35);
      backdrop-filter: blur(18px);
      text-align: center;
    }

    .birthday-login-card h2 {
      margin: 0 0 10px;
      font-size: 25px;
      color: #fff;
    }

    .birthday-login-card p {
      margin: 0 0 25px;
      color: #ddd4eb;
      font-size: 14px;
      line-height: 1.9;
    }

    .birthday-login-card input {
      display: block;
      width: 100%;
      height: 49px;
      margin: 12px 0;
      padding: 0 15px;
      border: 1px solid rgba(255,255,255,.2);
      border-radius: 12px;
      outline: none;
      background: rgba(0,0,0,.2);
      color: white;
      font-size: 14px;
      text-align: right;
    }

    .birthday-login-card input::placeholder {
      color: #c9c1d5;
    }

    .birthday-login-card button {
      width: 100%;
      height: 49px;
      margin-top: 12px;
      border: 0;
      border-radius: 12px;
      background: linear-gradient(100deg, #d879b8, #9274e8);
      color: white;
      font-size: 16px;
      font-weight: bold;
      cursor: pointer;
    }

    .birthday-login-card button:disabled {
      opacity: .6;
      cursor: wait;
    }

    #birthday-auth-message {
      min-height: 28px;
      margin-top: 15px;
      color: #ffd1df;
      font-size: 13px;
      line-height: 1.8;
    }

    #birthday-auth-user {
      position: fixed;
      z-index: 99998;
      top: 12px;
      left: 12px;
      display: none;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border: 1px solid rgba(255,255,255,.2);
      border-radius: 20px;
      background: rgba(15,15,35,.85);
      color: white;
      font: 12px Tahoma, sans-serif;
    }

    #birthday-auth-user button {
      border: 0;
      border-radius: 12px;
      padding: 6px 10px;
      background: #a64e83;
      color: white;
      cursor: pointer;
    }
  `;
  document.head.appendChild(pageStyle);

  document.body.classList.add("auth-locked");

  // ساخت صفحه ورود
  const overlay = document.createElement("div");
  overlay.id = "birthday-auth-overlay";
  overlay.innerHTML = `
    <div class="birthday-login-card">
      <div style="font-size:42px;margin-bottom:12px">✦</div>
      <h2>به دنیای دونفره‌مان خوش آمدی</h2>
      <p>برای ورود به خاطرات مشترک، با حساب خودت وارد شو.</p>

      <form id="birthday-login-form">
        <input
          id="birthday-email"
          type="email"
          placeholder="آدرس ایمیل"
          autocomplete="username"
          required
        >

        <input
          id="birthday-password"
          type="password"
          placeholder="رمز عبور حساب"
          autocomplete="current-password"
          required
        >

        <button id="birthday-login-button" type="submit">
          ورود به سایت
        </button>
      </form>

      <div id="birthday-auth-message" role="status"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  // نوار حساب کاربری و خروج
  const userBar = document.createElement("div");
  userBar.id = "birthday-auth-user";
  userBar.innerHTML = `
    <span id="birthday-current-email"></span>
    <button id="birthday-logout-button" type="button">خروج</button>
  `;
  document.body.appendChild(userBar);

  const form = document.getElementById("birthday-login-form");
  const loginButton = document.getElementById("birthday-login-button");
  const message = document.getElementById("birthday-auth-message");
  const emailInput = document.getElementById("birthday-email");
  const passwordInput = document.getElementById("birthday-password");

  let checking = false;

  function showMessage(text) {
    message.textContent = text;
  }

  function showLogin(text = "") {
    document.body.classList.add("auth-locked");
    overlay.style.display = "flex";
    userBar.style.display = "none";
    showMessage(text);
  }

  function showWebsite(user) {
    overlay.style.display = "none";
    document.body.classList.remove("auth-locked");
    userBar.style.display = "flex";
    document.getElementById("birthday-current-email").textContent =
      user.email || "حساب کاربری";
  }

  // بررسی عضویت کاربر در فضای مشترک
  async function checkMembership(user) {
    const { data, error } = await supabase
      .from("workspace_members")
      .select("workspace_id, role")
      .eq("user_id", user.id)
      .limit(1);

    if (error) {
      console.error("Membership check error:", error);
      showLogin("خطا در بررسی دسترسی. تنظیمات دسترسی جدول workspace_members را بررسی کنید.");
      return false;
    }

    if (!data || data.length === 0) {
      await supabase.auth.signOut();
      showLogin("این حساب به فضای مشترک سایت دسترسی ندارد.");
      return false;
    }

    return true;
  }

  async function verifyUser(user) {
    if (!user || checking) return;

    checking = true;
    showMessage("در حال بررسی دسترسی حساب...");

    try {
      const allowed = await checkMembership(user);

      if (allowed) {
        showWebsite(user);
      }
    } catch (error) {
      console.error(error);
      showLogin("بررسی حساب با مشکل روبه‌رو شد. دوباره تلاش کنید.");
    } finally {
      checking = false;
    }
  }

  // ورود با ایمیل و رمز عبور
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      showMessage("ایمیل و رمز عبور را وارد کنید.");
      return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "در حال ورود...";
    showMessage("");

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) {
        showMessage("ورود انجام نشد. ایمیل یا رمز عبور را بررسی کنید.");
        return;
      }

      if (!data.user) {
        showMessage("اطلاعات حساب دریافت نشد. دوباره تلاش کنید.");
        return;
      }

      checking = true;
      showMessage("ورود موفق بود؛ در حال بررسی دسترسی...");

      const allowed = await checkMembership(data.user);

      if (allowed) {
        showWebsite(data.user);
        passwordInput.value = "";
      }
    } catch (error) {
      console.error(error);
      showMessage("خطایی رخ داد. اتصال اینترنت و تنظیمات را بررسی کنید.");
    } finally {
      checking = false;
      loginButton.disabled = false;
      loginButton.textContent = "ورود به سایت";
    }
  });

  // خروج از حساب
  document.getElementById("birthday-logout-button")
    .addEventListener("click", async () => {
      const { error } = await supabase.auth.signOut();

      if (error) {
        alert("خروج انجام نشد. دوباره تلاش کنید.");
        return;
      }

      showLogin("از حساب خارج شدید.");
    });

  // کنترل تغییر وضعیت ورود
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      showLogin("برای مشاهده سایت دوباره وارد شوید.");
    }
  });

  // بررسی اینکه قبلاً وارد شده‌ای یا نه
  (async () => {
    showLogin("در حال بررسی وضعیت ورود...");

    const { data, error } = await supabase.auth.getSession();

    if (error) {
      showLogin("دریافت وضعیت حساب با مشکل روبه‌رو شد.");
      return;
    }

    if (!data.session || !data.session.user) {
      showLogin("");
      return;
    }

    await verifyUser(data.session.user);
  })();

})();
