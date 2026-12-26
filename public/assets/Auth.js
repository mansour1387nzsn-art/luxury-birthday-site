
(() => {
  // حذف صفحه ورود و دکمه خروج
  document.getElementById("auth-screen")?.remove();
  document.getElementById("auth-logout")?.remove();

  // آزاد کردن نمایش صفحه
  document.body.classList.remove("auth-locked");

  // حذف استایل قفل ورود
  document.querySelectorAll("style").forEach((style) => {
    if (style.textContent.includes("auth-locked")) {
      style.remove();
    }
  });

  console.log("Guest access enabled.");
})();
