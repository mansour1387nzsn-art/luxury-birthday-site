(() => {
  function opened(detail) {
    document.dispatchEvent(new CustomEvent('surprise:opened', { detail }));
  }
  const message = document.querySelector('.gold-message');
  const box = document.querySelector('.gift-box');
  if (box) {
    const gifts = [
      ['✦', 'یه آرزوی قشنگ برای تمام روزهای آینده‌ات.', 'gift-one'],
      ['♡', 'یه عالمه لبخند برای وقت‌هایی که دنیا خسته‌ات می‌کنه.', 'gift-two'],
      ['♕', 'و یک یادآوری: تو لایق بهترین اتفاق‌های دنیایی.', 'gift-three'],
    ];
    const next = document.querySelector('.next-gift');
    let index = 0;
    function revealGift() {
      const [symbol, wish, animation] = gifts[index++];
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = symbol;
      message.className = 'gold-message ' + animation;
      message.replaceChildren(icon, wish);
      next.hidden = index === gifts.length;
      if (next.hidden) {
        opened('gift');
        message.tabIndex = -1;
        message.focus();
      } else {
        next.focus();
      }
    }
    box.addEventListener('click', () => {
      box.classList.add('open');
      box.setAttribute('aria-expanded', 'true');
      box.setAttribute('aria-disabled', 'true');
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) revealGift();
      else setTimeout(revealGift, 960);
    }, { once: true });
    next.addEventListener('click', revealGift);
    return;
  }

  const wishes = [
    'امیدوارم همیشه دلت به قشنگی بهار باشه.',
    'برای تمام روزهایی که منتظر اتفاق‌های خوبی، امیدوار بمون.',
    'کاش فاصله‌ها هیچ‌وقت مانع رسیدن حس‌های قشنگ نشن.',
    'تو لایق آرامشی هستی که هیچ اتفاقی نتونه ازت بگیره.',
  ];
  const butterflies = document.querySelectorAll('.butterfly');
  const visited = new Set();
  butterflies.forEach((butterfly, index) => {
    butterfly.addEventListener('click', () => {
      butterflies.forEach((item) => item.setAttribute('aria-pressed', String(item === butterfly)));
      message.textContent = wishes[index];
      visited.add(index);
      if (visited.size === wishes.length) opened('butterflies');
    });
  });
})();
