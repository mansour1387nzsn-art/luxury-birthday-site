/* Floating pink hearts.
   Two canvas layers: a fuller one behind the content and a sparse, softer one
   in front of it, for depth. Hearts are pre-rendered sprites (no per-frame blur).
   Also exposes window.heartBurst(x, y, n) for little bursts (taps, music button).
   Usage: <script src="/luxury-birthday-site/assets/hearts-float.js" defer></script> */
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLORS = ['#ff6b9d', '#ff8fb8', '#ffb3cf', '#f472b6', '#ff9ec8', '#f0a6ff'];

  function layer(id) {
    const c = document.createElement('canvas');
    c.id = id;
    c.className = 'hearts-layer';
    c.setAttribute('aria-hidden', 'true');
    document.body.appendChild(c);
    return { c, ctx: c.getContext('2d'), items: [] };
  }
  const back = layer('hearts-back');
  const front = layer('hearts-front');

  /* ---------- sprites ---------- */
  const SPR = 96; // sprite size in px (heart ~60% of it, rest is glow room)
  function heartPath(ctx, cx, cy, s) {
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const t = (i / 64) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      const px = cx + (x / 17) * s;
      const py = cy - (y / 17) * s - s * 0.08;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  function makeSprite(color, kind) {
    const c = document.createElement('canvas');
    c.width = c.height = SPR;
    const g = c.getContext('2d');
    const cx = SPR / 2, cy = SPR / 2, s = SPR * 0.3;
    if (kind === 'soft') {
      // blurred bokeh heart for the front layer
      if ('filter' in g) g.filter = 'blur(3px)';
      heartPath(g, cx, cy, s);
      g.fillStyle = color;
      g.fill();
      return c;
    }
    g.shadowColor = color;
    g.shadowBlur = SPR * 0.16;
    heartPath(g, cx, cy, s);
    if (kind === 'line') {
      g.lineWidth = SPR * 0.03;
      g.strokeStyle = color;
      g.stroke();
      return c;
    }
    const grad = g.createRadialGradient(cx - s * 0.35, cy - s * 0.4, s * 0.05, cx, cy, s * 1.2);
    grad.addColorStop(0, '#fff3f8');
    grad.addColorStop(0.35, color);
    grad.addColorStop(1, shade(color));
    g.fillStyle = grad;
    g.fill();
    g.shadowBlur = 0;
    // tiny glossy highlight
    g.globalAlpha = 0.55;
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(cx - s * 0.42, cy - s * 0.38, s * 0.16, s * 0.09, -0.7, 0, Math.PI * 2);
    g.fill();
    return c;
  }
  function shade(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) * 0.62, gg = ((n >> 8) & 255) * 0.45, b = (n & 255) * 0.7;
    return `rgb(${r | 0},${gg | 0},${b | 0})`;
  }
  const sprites = {
    solid: COLORS.map((c) => makeSprite(c, 'solid')),
    line: COLORS.map((c) => makeSprite(c, 'line')),
    soft: COLORS.slice(0, 4).map((c) => makeSprite(c, 'soft')),
  };
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ---------- particles ---------- */
  let W = 0, H = 0, dpr = 1;

  function newBack(anyY) {
    const size = rand(10, Math.min(30, 16 + W / 90));
    return {
      x: Math.random() * W,
      y: anyY ? Math.random() * H : H + size,
      size,
      vy: rand(14, 34) * (size / 22),
      amp: rand(8, 26),
      freq: rand(0.25, 0.7),
      phase: Math.random() * 6.28,
      rot: rand(-0.35, 0.35),
      alpha: rand(0.45, 0.9),
      img: Math.random() < 0.28 ? pick(sprites.line) : pick(sprites.solid),
    };
  }
  function newFront(anyY) {
    const size = rand(22, Math.min(54, 30 + W / 60));
    return {
      x: Math.random() * W,
      y: anyY ? Math.random() * H : H + size,
      size,
      vy: rand(10, 22),
      amp: rand(14, 34),
      freq: rand(0.15, 0.4),
      phase: Math.random() * 6.28,
      rot: rand(-0.3, 0.3),
      alpha: rand(0.14, 0.3),
      img: pick(sprites.soft),
    };
  }

  function fill() {
    const area = W * H;
    const nBack = Math.round(Math.max(12, Math.min(38, area / 24000)));
    const nFront = Math.round(Math.max(3, Math.min(8, area / 140000)));
    back.items = back.items.filter((p) => !p.burst).slice(0, nBack);
    while (back.items.length < nBack) back.items.push(newBack(true));
    front.items = front.items.filter((p) => !p.burst).slice(0, nFront);
    while (front.items.length < nFront) front.items.push(newFront(true));
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    for (const l of [back, front]) {
      l.c.width = W * dpr;
      l.c.height = H * dpr;
      l.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    fill();
  }

  function drawItem(ctx, p, t) {
    const x = p.x + Math.sin(t * p.freq + p.phase) * p.amp;
    // fade in from the bottom, fade out towards the top
    const edge = Math.min(1, (H + p.size - p.y) / (H * 0.18), (p.y + p.size) / (H * 0.3));
    const a = p.alpha * Math.max(0, edge) * (p.burst ? Math.max(0, p.life) : 1);
    if (a <= 0.01) return;
    const s = p.size * (SPR / (SPR * 0.6)); // sprite has glow padding
    ctx.globalAlpha = a;
    ctx.setTransform(dpr, 0, 0, dpr, x * dpr, p.y * dpr);
    ctx.rotate(p.rot + Math.sin(t * p.freq * 1.3 + p.phase) * 0.12);
    ctx.drawImage(p.img, -s / 2, -s / 2, s, s);
  }

  function step(l, dt, t, spawn) {
    const ctx = l.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (let i = l.items.length - 1; i >= 0; i--) {
      const p = l.items[i];
      if (p.burst) {
        p.vx *= 0.96;
        p.vyb = p.vyb * 0.96 - 40 * dt;
        p.x += p.vx * dt;
        p.y += p.vyb * dt;
        p.life -= dt / p.ttl;
        if (p.life <= 0) {
          l.items.splice(i, 1);
          continue;
        }
      } else {
        p.y -= p.vy * dt;
        if (p.y < -p.size * 2) l.items[i] = spawn(false);
      }
      drawItem(ctx, l.items[i], t);
    }
    ctx.globalAlpha = 1;
  }

  let last = 0;
  function frame(now) {
    const t = now / 1000;
    const dt = Math.min(0.05, last ? t - last : 0.016);
    last = t;
    step(back, dt, t, newBack);
    step(front, dt, t, newFront);
    if (!reduce) requestAnimationFrame(frame);
  }

  /* ---------- bursts ---------- */
  window.heartBurst = function (x, y, n) {
    if (reduce) return;
    n = n || 8;
    for (let i = 0; i < n; i++) {
      const ang = rand(-Math.PI, 0); // upwards half
      const sp = rand(70, 190);
      front.items.push({
        burst: true,
        x, y,
        size: rand(10, 22),
        vx: Math.cos(ang) * sp,
        vyb: Math.sin(ang) * sp,
        amp: rand(2, 8),
        freq: rand(1, 2),
        phase: Math.random() * 6.28,
        rot: rand(-0.4, 0.4),
        alpha: rand(0.75, 1),
        life: 1,
        ttl: rand(1.2, 2),
        img: pick(sprites.solid),
      });
    }
  };

  resize();
  addEventListener('resize', () => {
    resize();
    if (reduce) frame(performance.now());
  });
  requestAnimationFrame(frame);
})();
