/* Background music: a play/pause button for /audio/music.mp3 (looped).
   - Nothing plays until the visitor presses the button.
   - The choice and the playback position are kept for this visit (sessionStorage),
     so the song carries on from the same spot when moving between pages.
   - On the experience pages the button sits in the .topbar; elsewhere it floats
     in the bottom corner. Any element with [data-music-toggle] also controls it.
   Usage: <script src="/assets/music.js" defer></script> */
(function () {
  const SRC = '/audio/music.mp3';
  const KEY = 'mahdieh-music';
  const VOLUME = 0.6;

  const audio = new Audio();
  audio.loop = true;
  audio.preload = 'none';
  audio.volume = 0;

  let wantPlay = false; // what the visitor asked for
  let waiting = false; // resume was blocked; waiting for a tap
  let fadeTimer = 0;
  let loaded = false;

  /* ---------- saved state ---------- */
  function readState() {
    try {
      return JSON.parse(sessionStorage.getItem(KEY)) || {};
    } catch (e) {
      return {};
    }
  }
  function saveState() {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ on: wantPlay, t: audio.currentTime || readState().t || 0 }));
    } catch (e) {}
  }

  /* ---------- button ---------- */
  const icons =
    '<svg class="mb-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>' +
    '<span class="mb-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';

  const topbar = document.querySelector('.topbar');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = topbar ? 'pill music-btn in-bar' : 'music-btn music-fab';
  btn.setAttribute('data-music-toggle', '');
  btn.innerHTML =
    '<span class="mb-icon">' + icons + '</span>' +
    '<span class="mb-label ml" data-play="پخش آهنگ" data-pause="توقف آهنگ">پخش آهنگ</span>';
  if (topbar && topbar.children.length > 1) {
    topbar.insertBefore(btn, topbar.children[1]);
  } else if (topbar) {
    topbar.appendChild(btn);
  } else {
    document.body.appendChild(btn);
  }

  function render() {
    const on = wantPlay && !waiting;
    document.querySelectorAll('[data-music-toggle]').forEach((el) => {
      el.classList.toggle('is-playing', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      el.setAttribute('aria-label', on ? 'توقف آهنگ پس‌زمینه' : 'پخش آهنگ پس‌زمینه');
      el.querySelectorAll('.ml').forEach((l) => {
        l.textContent = on ? l.dataset.pause : l.dataset.play;
      });
    });
  }

  /* ---------- volume fades ---------- */
  function fadeTo(target, ms, done) {
    clearInterval(fadeTimer);
    const start = audio.volume;
    const t0 = performance.now();
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      audio.volume = Math.max(0, Math.min(1, start + (target - start) * k));
      if (k >= 1) {
        clearInterval(fadeTimer);
        if (done) done();
      }
    }, 30);
  }

  /* ---------- play / pause ---------- */
  function ensureSource(startAt) {
    if (loaded) return;
    loaded = true;
    if (startAt > 0) {
      audio.addEventListener(
        'loadedmetadata',
        () => {
          try {
            audio.currentTime = startAt % (audio.duration || Infinity);
          } catch (e) {}
        },
        { once: true }
      );
    }
    audio.preload = 'auto';
    audio.src = SRC;
  }

  function play(fromGesture) {
    wantPlay = true;
    ensureSource(readState().t || 0);
    render();
    const p = audio.play();
    if (p && p.catch) {
      p.then(() => fadeTo(VOLUME, 1400)).catch(() => {
        if (fromGesture) {
          // a real failure (e.g. file missing): give up quietly
          wantPlay = false;
          render();
        } else {
          // the browser blocked resuming on a new page: wait for the first tap
          waitForGesture();
        }
        saveState();
      });
    } else {
      fadeTo(VOLUME, 1400);
    }
    saveState();
  }

  function pause() {
    wantPlay = false;
    render();
    saveState();
    fadeTo(0, 450, () => {
      if (!wantPlay) audio.pause();
    });
  }

  function toggle() {
    if (wantPlay) pause();
    else play(true);
  }

  /* resume after a blocked autoplay on the next user gesture anywhere */
  function waitForGesture() {
    if (waiting) return;
    waiting = true;
    btn.classList.add('is-waiting');
    render();
    const resume = (e) => {
      if (e.target.closest && e.target.closest('[data-music-toggle]')) return; // the button handles itself
      cleanup();
      if (wantPlay) play(true);
    };
    const cleanup = () => {
      waiting = false;
      btn.classList.remove('is-waiting');
      render();
      document.removeEventListener('pointerup', resume, true);
      document.removeEventListener('keydown', resume, true);
    };
    document.addEventListener('pointerup', resume, true);
    document.addEventListener('keydown', resume, true);
    waitForGesture.cleanup = cleanup;
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-music-toggle]');
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    if (waiting) {
      waitForGesture.cleanup();
      play(true);
    } else {
      toggle();
    }
    if (wantPlay && typeof window.heartBurst === 'function') {
      const r = el.getBoundingClientRect();
      window.heartBurst(r.left + r.width / 2, r.top + r.height / 2, 8);
    }
  });

  /* keep the position fresh for the next page */
  let lastSave = 0;
  audio.addEventListener('timeupdate', () => {
    const now = Date.now();
    if (now - lastSave > 1000) {
      lastSave = now;
      saveState();
    }
  });
  addEventListener('pagehide', saveState);
  addEventListener('pageshow', (e) => {
    if (e.persisted && readState().on && audio.paused) play(false);
  });

  /* ---------- start ---------- */
  render();
  if (readState().on) play(false);
})();
