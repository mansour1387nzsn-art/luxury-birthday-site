(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const markOpened = detail => document.dispatchEvent(new CustomEvent('surprise:opened', { detail }));

  const clock = document.querySelector('.clock-face');
  if (clock) {
    const now = new Date();
    clock.style.setProperty('--hour-angle', `${(now.getHours() % 12 + now.getMinutes() / 60) * 30}deg`);
    clock.style.setProperty('--minute-angle', `${now.getMinutes() * 6}deg`);
    clock.style.setProperty('--second-angle', `${now.getSeconds() * 6}deg`);
    const portals = document.querySelectorAll('[data-portal]');
    const view = document.querySelector('[data-portal-view]');
    const visited = new Set();
    const messages = [
      'بعضی لحظه‌ها هیچ‌وقت قدیمی نمی‌شن.',
      'امروز، روزیه که باید تمام دنیا بهونه‌ای برای لبخند تو باشه.',
      'امیدوارم قشنگ‌ترین اتفاق‌های زندگیت هنوز در راه باشن.',
    ];
    portals.forEach((portal, index) => {
      portal.addEventListener('click', () => {
        portals.forEach(item => item.setAttribute('aria-pressed', String(item === portal)));
        const p = document.createElement('p');
        p.textContent = messages[index];
        view.dataset.era = String(index);
        view.replaceChildren(p);
        visited.add(index);
        if (visited.size === messages.length) markOpened('time');
      });
    });
  }

  const envelopes = document.querySelectorAll('.envelope-button');
  const read = new Set();
  envelopes.forEach(button => {
    const card = button.closest('.mood-card');
    const paper = document.getElementById(button.getAttribute('aria-controls'));
    const output = paper.querySelector('[data-typed]');
    const letter = paper.querySelector('[data-letter]').textContent;
    let typing;
    let closing;
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      cancelAnimationFrame(typing);
      clearTimeout(closing);
      button.setAttribute('aria-expanded', String(open));
      card.classList.toggle('letter-open', open);
      if (!open) {
        if (reduce.matches) paper.hidden = true;
        else closing = setTimeout(() => { paper.hidden = true; }, 280);
        return;
      }
      paper.hidden = false;
      read.add(button);
      if (read.size === envelopes.length) markOpened('letters');
      if (reduce.matches) {
        output.textContent = letter;
        return;
      }
      output.textContent = '';
      const start = performance.now();
      function type(now) {
        const length = 1 + Math.floor((now - start) / 20);
        output.textContent = letter.slice(0, length);
        if (length < letter.length) typing = requestAnimationFrame(type);
      }
      typing = requestAnimationFrame(type);
    });
  });

  if (document.body.classList.contains('heart-home-page')) {
    const back = document.querySelector('.surprise-back');
    if (!reduce.matches) {
      const code = document.querySelector('.home-code code');
      const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
      const parts = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        parts.push({ node, value: node.textContent });
      }
      const total = parts.reduce((length, part) => length + part.value.length, 0);
      const started = performance.now() + 250;
      function typeCode(now) {
        let available = Math.max(0, Math.floor((now - started) / 20));
        const finished = available >= total || reduce.matches;
        for (const { node, value } of parts) {
          node.textContent = finished ? value : value.slice(0, available);
          available = Math.max(0, available - value.length);
        }
        if (!finished) requestAnimationFrame(typeCode);
      }
      typeCode(performance.now());
    }
    back.addEventListener('click', event => {
      if (reduce.matches || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      document.body.classList.add('leaving');
      setTimeout(() => { location.assign(back.href); }, 260);
    });
    addEventListener('pageshow', () => document.body.classList.remove('leaving'));
  }
})();
