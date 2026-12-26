(() => {
  const tracks = [
    { title: 'Ta Betoonam', artist: 'Behzad Leito, Isam', src: '/audio/ta-betoonam.m4a' },
    { title: 'آهنگ اصلی سایت', artist: '', src: '/audio/music.mp3' },
  ];
  const key = 'mahdieh-music';
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem(key)) || {}; } catch {}
  let index = saved.index === 0 ? 0 : 1;
  const audio = new Audio();
  audio.loop = true;
  audio.preload = 'metadata';
  audio.volume = Number.isFinite(saved.volume) ? Math.max(0, Math.min(1, saved.volume)) : .6;

  const panel = document.createElement('aside');
  panel.className = 'gold-player';
  panel.setAttribute('aria-label', 'پخش‌کنندهٔ موسیقی');
  panel.innerHTML = `
    <div class="player-heading">
      <div class="player-track" dir="auto"><strong></strong><small></small></div>
      <span class="player-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    </div>
    <div class="player-timeline" dir="ltr">
      <output>0:00</output><input class="player-seek" type="range" min="0" max="0" step=".1" value="0" aria-label="موقعیت پخش" disabled>
    </div>
    <div class="player-controls" dir="ltr">
      <button type="button" data-track-step="-1" aria-label="آهنگ قبلی">❮</button>
      <button type="button" data-music-toggle aria-label="پخش آهنگ">▶</button>
      <button type="button" data-track-step="1" aria-label="آهنگ بعدی">❯</button>
      <input class="player-volume" type="range" min="0" max="1" step=".01" aria-label="بلندی صدا">
      <button type="button" class="player-mute" aria-label="قطع صدا" aria-pressed="false">◖))</button>
    </div>
    <small class="player-status" role="status"></small>`;
  document.body.append(panel);
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/assets/music.css';
  document.head.append(css);

  const seek = panel.querySelector('.player-seek');
  const volume = panel.querySelector('.player-volume');
  const mute = panel.querySelector('.player-mute');
  const time = panel.querySelector('output');
  const status = panel.querySelector('.player-status');
  const playButton = panel.querySelector('[data-music-toggle]');
  volume.value = audio.volume;
  audio.muted = saved.muted === true;

  function save() {
    try {
      sessionStorage.setItem(key, JSON.stringify({ index, t: audio.currentTime, volume: audio.volume, muted: audio.muted }));
    } catch {}
  }

  function render() {
    const playing = !audio.paused;
    panel.classList.toggle('playing', playing);
    playButton.textContent = playing ? 'Ⅱ' : '▶';
    mute.setAttribute('aria-pressed', String(audio.muted));
    mute.setAttribute('aria-label', audio.muted ? 'وصل صدا' : 'قطع صدا');
    document.querySelectorAll('[data-music-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(playing));
      button.setAttribute('aria-label', playing ? 'توقف آهنگ' : 'پخش آهنگ');
      button.querySelectorAll('.ml').forEach((label) => {
        label.textContent = playing ? label.dataset.pause : label.dataset.play;
      });
    });
  }

  function select(position = 0) {
    audio.pause();
    status.textContent = '';
    seek.disabled = true;
    seek.value = 0;
    time.value = '0:00';
    const track = tracks[index];
    panel.querySelector('strong').textContent = track.title;
    panel.querySelector('.player-track small').textContent = track.artist;
    audio.src = track.src;
    if (position > 0) audio.currentTime = position;
  }

  async function play() {
    status.textContent = '';
    try {
      await audio.play();
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'پخش آهنگ ممکن نشد. دوباره تلاش کن.';
    }
  }

  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-music-toggle]');
    if (!toggle) return;
    if (audio.paused) play();
    else audio.pause();
    render();
  });

  panel.querySelectorAll('[data-track-step]').forEach((button) => {
    button.addEventListener('click', () => {
      const wasPlaying = !audio.paused;
      index = (index + Number(button.dataset.trackStep) + tracks.length) % tracks.length;
      select();
      save();
      if (wasPlaying) play();
    });
  });
  seek.addEventListener('input', () => { audio.currentTime = Number(seek.value); });
  volume.addEventListener('input', () => {
    audio.volume = Number(volume.value);
    audio.muted = false;
    render();
    save();
  });
  mute.addEventListener('click', () => {
    audio.muted = !audio.muted;
    render();
    save();
  });
  audio.addEventListener('loadedmetadata', () => {
    if (!Number.isFinite(audio.duration)) return;
    seek.max = audio.duration;
    seek.disabled = false;
  });
  audio.addEventListener('timeupdate', () => {
    const seconds = Math.floor(audio.currentTime);
    time.value = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    seek.value = audio.currentTime;
  });
  audio.addEventListener('play', render);
  audio.addEventListener('pause', render);
  audio.addEventListener('error', () => { status.textContent = 'فایل آهنگ بارگیری نشد.'; });
  addEventListener('pagehide', () => {
    save();
    audio.pause();
  });

  select(Number(saved.t) || 0);
  render();
})();
