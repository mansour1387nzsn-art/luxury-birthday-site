/* Twinkling star field with occasional shooting stars.
   Usage: <canvas id="stars"></canvas> + <script src="/luxury-birthday-site/assets/stars.js" defer></script> */
(function () {
  const canvas = document.getElementById('stars');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tints = ['255,255,255', '255,214,231', '214,232,255', '233,214,255'];
  let W = 0, H = 0, dpr = 1, stars = [], meteors = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(320, Math.round((W * H) / 4200));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() < 0.08 ? 1.2 + Math.random() * 1.1 : 0.3 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      speed: 0.6 + Math.random() * 1.8,
      tint: tints[(Math.random() * tints.length) | 0],
      drift: 0.02 + Math.random() * 0.06,
    }));
  }

  function spawnMeteor() {
    const fromRight = Math.random() < 0.5;
    meteors.push({
      x: fromRight ? W * (0.5 + Math.random() * 0.5) : W * Math.random() * 0.5,
      y: H * Math.random() * 0.35,
      vx: (fromRight ? -1 : 1) * (6 + Math.random() * 4),
      vy: 2.5 + Math.random() * 2,
      life: 1,
    });
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    const time = t / 1000;
    for (const s of stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(time * s.speed + s.phase));
      ctx.globalAlpha = a;
      ctx.fillStyle = `rgb(${s.tint})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      if (s.r > 1.2) {
        // little cross sparkle on bright stars
        ctx.globalAlpha = a * 0.5;
        ctx.fillRect(s.x - s.r * 3, s.y - 0.25, s.r * 6, 0.5);
        ctx.fillRect(s.x - 0.25, s.y - s.r * 3, 0.5, s.r * 6);
      }
      if (!reduce) {
        s.y -= s.drift;
        if (s.y < -4) s.y = H + 4;
      }
    }
    ctx.globalAlpha = 1;

    if (!reduce && Math.random() < 0.004 && meteors.length < 2) spawnMeteor();
    meteors = meteors.filter((m) => m.life > 0);
    for (const m of meteors) {
      const tail = 14;
      const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * tail, m.y - m.vy * tail);
      g.addColorStop(0, `rgba(255,255,255,${m.life})`);
      g.addColorStop(0.3, `rgba(255,150,200,${m.life * 0.5})`);
      g.addColorStop(1, 'rgba(96,165,250,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - m.vx * tail, m.y - m.vy * tail);
      ctx.stroke();
      m.x += m.vx;
      m.y += m.vy;
      m.life -= 0.012;
    }

    if (!reduce) requestAnimationFrame(draw);
  }

  resize();
  window.addEventListener('resize', () => {
    resize();
    if (reduce) draw(performance.now());
  });
  requestAnimationFrame(draw);
})();
