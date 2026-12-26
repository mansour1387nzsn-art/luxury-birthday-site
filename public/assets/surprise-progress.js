(() => {
  const key = 'mahdieh-surprises-v1';
  const secrets = new Map([
    ['snow', 'جادوی زمستان'], ['hearts', 'قلبی از واژه‌ها'], ['rose', 'رز و ما'],
    ['time', 'ماشین زمان'], ['letters', 'نامه‌های چهارگانه'],
    ['gift', 'جعبهٔ هدیه'], ['butterflies', 'باغ پروانه‌ها'],
  ]);
  let sessionProgress = new Set();

  function opened() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved)) {
        sessionProgress = new Set([...sessionProgress, ...saved.filter(id => secrets.has(id))]);
      }
    } catch {}
    return sessionProgress;
  }

  document.addEventListener('surprise:opened', ({ detail }) => {
    if (!secrets.has(detail)) return;
    const progress = opened();
    progress.add(detail);
    try { localStorage.setItem(key, JSON.stringify([...progress])); } catch {}
  });

  const original = document.querySelector('script[data-opened]')?.dataset.opened;
  if (original) {
    requestAnimationFrame(() => {
      document.dispatchEvent(new CustomEvent('surprise:opened', { detail: original }));
    });
  }

  const locks = document.querySelector('.secret-locks');
  if (!locks) return;
  const count = document.querySelector('.secret-count');
  const trigger = document.querySelector('.gate-trigger');
  const final = document.querySelector('.gate-final');
  const status = document.querySelector('.gate-status');
  const elements = [...secrets].map(([id, title]) => {
    const item = document.createElement('li');
    const indicator = document.createElement('span');
    indicator.setAttribute('aria-hidden', 'true');
    const state = document.createElement('small');
    item.append(indicator, title, state);
    locks.append(item);
    return { id, item, indicator, state };
  });

  function render() {
    const progress = opened();
    for (const { id, item, indicator, state } of elements) {
      const unlocked = progress.has(id);
      item.classList.toggle('unlocked', unlocked);
      indicator.textContent = unlocked ? '🔓' : '🔒';
      state.textContent = unlocked ? 'باز شد' : 'بسته';
    }
    count.textContent = `${progress.size}/${secrets.size}`;
    trigger.disabled = progress.size !== secrets.size;
    status.textContent = trigger.disabled ? 'با کشف سورپرایزها، قفل‌ها یکی‌یکی باز می‌شن.' : 'هر هفت قفل باز شده‌اند.';
  }

  trigger.addEventListener('click', () => {
    if (opened().size !== secrets.size || !final.hidden) return;
    const message = document.createElement('p');
    message.textContent = 'از برف و واژه‌ها تا آخرین راز، همهٔ این لحظه‌ها برای تو بودن. تولدت مبارک، مهدیه جان.';
    final.replaceChildren(message);
    final.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    final.focus();
  });
  addEventListener('pageshow', render);
  addEventListener('storage', event => { if (event.key === key) render(); });
  render();
})();
