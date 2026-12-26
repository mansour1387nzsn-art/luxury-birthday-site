(() => {
  const endpoint = "/api/notebook";
  const form = document.querySelector("#notebook-form");
  const submit = form.querySelector("[type=submit]");
  const saveStatus = document.querySelector("#save-status");
  const entriesStatus = document.querySelector("#entries-status");
  const entries = document.querySelector("#notebook-entries");
  const retry = document.querySelector("#notebook-retry");
  const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" });
  let pendingId;
  let loadRequest;

  function renderEntry(entry) {
    const item = document.createElement("article");
    const time = document.createElement("time");
    time.dateTime = entry.createdAt;
    time.textContent = dateFormat.format(new Date(entry.createdAt));
    const body = document.createElement("p");
    body.textContent = entry.body;
    item.append(time, body);
    if (entry.link) {
      const link = document.createElement("a");
      link.href = entry.link;
      link.textContent = "باز کردن پیوند";
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      item.append(link);
    }
    if (entry.attachmentName) {
      const attachment = document.createElement("a");
      attachment.href = endpoint + "?attachment=" + encodeURIComponent(entry.id);
      attachment.textContent = "دریافت پیوست: " + entry.attachmentName;
      item.append(attachment);
    }
    return item;
  }

  async function loadEntries() {
    loadRequest?.abort();
    const request = new AbortController();
    loadRequest = request;
    retry.hidden = true;
    entriesStatus.textContent = "در حال خواندن دفتر…";
    try {
      const response = await fetch(endpoint, { signal: request.signal });
      if (response.status === 401 || response.status === 403) {
        throw new Error("دسترسی دفتر تأیید نشد. پس از ورود به حساب Netlify دوباره تلاش کن.");
      }
      if (!response.ok) throw new Error("خواندن دفتر ممکن نشد. دوباره تلاش کن.");
      const data = await response.json();
      if (request.signal.aborted) return;
      entries.replaceChildren(...data.map(renderEntry));
      entriesStatus.textContent = data.length === 0 ? "هنوز نوشته‌ای در دفتر نیست." :
        data.length === 50 ? "۵۰ نوشتهٔ اخیر" : "";
    } catch (error) {
      if (request.signal.aborted) return;
      entriesStatus.textContent = error instanceof Error && error.message.startsWith("دسترسی")
        ? error.message : "خواندن دفتر ممکن نشد. دوباره تلاش کن.";
      retry.hidden = false;
    }
  }

  retry.addEventListener("click", loadEntries);
  form.addEventListener("input", () => { pendingId = undefined; });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const data = new FormData(form);
    if (data.get("attachment").size > 4 * 1024 * 1024) {
      saveStatus.textContent = "حجم پیوست باید حداکثر ۴ مگابایت باشد.";
      return;
    }
    pendingId ??= crypto.randomUUID();
    data.set("id", pendingId);
    submit.disabled = true;
    const inputs = form.querySelectorAll("input, textarea");
    inputs.forEach(input => { input.disabled = true; });
    saveStatus.textContent = "در حال ذخیره…";
    try {
      const response = await fetch(endpoint, { method: "POST", body: data });
      if (response.status === 401 || response.status === 403) {
        throw new Error("دسترسی دفتر تأیید نشد. نوشته‌ات در فرم مانده است.");
      }
      if (!response.ok) throw new Error();
      form.reset();
      pendingId = undefined;
      saveStatus.textContent = "نوشته در دفتر ذخیره شد.";
      await loadEntries();
    } catch (error) {
      saveStatus.textContent = error instanceof Error && error.message.startsWith("دسترسی")
        ? error.message : "ذخیره انجام نشد. نوشته‌ات در فرم مانده است. دوباره تلاش کن.";
    } finally {
      submit.disabled = false;
      inputs.forEach(input => { input.disabled = false; });
    }
  });

  loadEntries();
})();
