/* One gesture-driven audio element. Keep the existing play/pause button and add a compact playlist panel. */
(() => {
  'use strict';
  const TRACKS=[
    {title:'آهنگ قبلی',artist:'موسیقی پس‌زمینه',src:'/luxury-birthday-site/audio/music.mp3'},
    {title:'Ta Betoonam',artist:'Behzad Leito, Isam',src:'/luxury-birthday-site/audio/ta-betoonam.m4a'},
    {title:'Giso Parsihan',artist:'AiVA, aryan sheikhzade',src:'/luxury-birthday-site/audio/giso-parsihan.m4a'}
  ];
  const KEY='mahdieh-music';
  if(document.querySelector('[data-music-player]'))return;
  const audio=new Audio();audio.preload='none';audio.loop=true;
  const read=()=>{try{return JSON.parse(sessionStorage.getItem(KEY))||{}}catch{return {}}};
  const old=read();
  let selected=Number.isInteger(old.track)&&TRACKS[old.track]?old.track:0;
  let volume=Number.isFinite(old.volume)?Math.max(0,Math.min(1,old.volume)):.6;
  let resumeAt=Number.isFinite(old.t)?Math.max(0,old.t):0;
  let loaded=-1, generation=0, wanted=false, seeking=false;
  audio.volume=volume;
  const save=()=>{try{sessionStorage.setItem(KEY,JSON.stringify({track:selected,t:loaded===selected?(audio.currentTime||0):resumeAt,volume,on:false}))}catch{}};
  const icon='<svg class="mb-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg><span class="mb-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  const topbar=document.querySelector('.topbar');
  const btn=document.createElement('button');btn.type='button';btn.className=topbar?'pill music-btn in-bar':'music-btn music-fab';
  btn.setAttribute('data-music-toggle','');
  btn.innerHTML='<span class="mb-icon">'+icon+'</span><span class="mb-label ml" data-play="پخش آهنگ" data-pause="توقف آهنگ">پخش آهنگ</span>';
  if(topbar)topbar.insertBefore(btn,topbar.children[1]||null);else document.body.append(btn);
  // The optional panel reuses the original pink, purple and blue palette.
  const link=document.createElement('link');link.rel='stylesheet';link.href='/luxury-birthday-site/assets/music-player.css';document.head.append(link);
  const dock=document.createElement('div');dock.className='music-dock'+(topbar?' music-dock-topbar':'');dock.setAttribute('data-music-player','');
  dock.innerHTML='<button class="music-dock-toggle" type="button" aria-expanded="false" aria-controls="music-player-panel">♫ <span>آهنگ‌ها</span></button><section class="music-player-panel" id="music-player-panel" aria-label="پخش‌کننده موسیقی" hidden><div class="music-player-head"><span>موسیقی</span><button type="button" class="music-close" aria-label="بستن پخش‌کننده">×</button></div><div class="music-track-info"><div class="music-track-art" aria-hidden="true">♫</div><div><strong id="music-title" dir="auto"></strong><p id="music-artist" dir="auto"></p></div><span class="music-visual" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span></div><label class="sr-music" for="music-select">انتخاب آهنگ</label><select id="music-select" aria-label="انتخاب آهنگ"></select><div class="music-time"><input id="music-progress" type="range" min="0" max="1" value="0" step="0.1" disabled aria-label="موقعیت پخش"><div><span id="music-current">0:00</span><span id="music-duration">–:–</span></div></div><div class="music-controls" dir="ltr"><button type="button" id="music-prev" aria-label="آهنگ قبلی">|◀</button><button type="button" id="music-main-play" data-music-toggle aria-label="پخش آهنگ">▶</button><button type="button" id="music-next" aria-label="آهنگ بعدی">▶|</button></div><label class="music-volume" for="music-volume">صدا <input id="music-volume" type="range" min="0" max="1" step=".05" aria-label="میزان صدا"></label><p class="music-error" id="music-error" role="status"></p></section>';
  document.body.append(dock);
  const $=id=>document.getElementById(id);
  const panel=$('music-player-panel'), opener=dock.querySelector('.music-dock-toggle'), select=$('music-select'), range=$('music-progress'), volumeRange=$('music-volume');
  TRACKS.forEach((track,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=track.title+' — '+track.artist;select.append(option)});
  volumeRange.value=String(volume);
  const format=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'–:–';
  function paintTime(){
    const t=loaded===selected?(audio.currentTime||0):resumeAt,d=loaded===selected?audio.duration:NaN;
    range.disabled=!Number.isFinite(d)||d<=0;
    range.max=range.disabled?'1':String(d);
    if(!seeking)range.value=range.disabled?'0':String(Math.min(t,d));
    $('music-current').textContent=format(t);$('music-duration').textContent=format(d);
  }
  function render(){
    const playing=loaded===selected&&!audio.paused&&!audio.ended;
    document.querySelectorAll('[data-music-toggle]').forEach(el=>{
      el.classList.toggle('is-playing',playing);el.setAttribute('aria-pressed',String(playing));
      el.setAttribute('aria-label',playing?'توقف آهنگ پس‌زمینه':'پخش آهنگ پس‌زمینه');
      el.querySelectorAll('.ml').forEach(l=>{l.textContent=playing?l.dataset.pause:l.dataset.play});
    });
    dock.classList.toggle('is-playing',playing);
    $('music-main-play').textContent=playing?'Ⅱ':'▶';
    $('music-title').textContent=TRACKS[selected].title;$('music-artist').textContent=TRACKS[selected].artist;select.value=String(selected);
    paintTime();
  }
  function load(){
    if(loaded===selected)return;
    const seek=resumeAt;loaded=selected;audio.src=TRACKS[selected].src;audio.preload='metadata';
    const target=selected;
    audio.addEventListener('loadedmetadata',()=>{if(loaded!==target||selected!==target)return;if(seek>0&&Number.isFinite(audio.duration))audio.currentTime=Math.min(seek,Math.max(0,audio.duration-.1));paintTime()},{once:true});
    audio.load();
  }
  async function play(){
    const token=++generation;wanted=true;$('music-error').textContent='';
    load();
    try{await audio.play();if(token!==generation&&!wanted)audio.pause()}
    catch(e){if(token===generation){wanted=false;$('music-error').textContent='پخش آهنگ ممکن نشد. دوباره تلاش کن.';setPanel(true)}}
    if(token===generation){render();save()}
  }
  function pause(){generation++;wanted=false;audio.pause();render();save()}
  function toggle(){if(wanted||!audio.paused)pause();else play()}
  function switchTo(index){
    if(index===selected)return;
    const continuePlaying=wanted||!audio.paused;
    pause();selected=(index+TRACKS.length)%TRACKS.length;resumeAt=0;loaded=-1;
    audio.removeAttribute('src');audio.load();$('music-error').textContent='';render();save();
    if(continuePlaying)play();else load();
  }
  function setPanel(open){
    panel.hidden=!open;opener.setAttribute('aria-expanded',String(open));
    if(open){load();render()}else opener.focus();
  }
  opener.addEventListener('click',()=>setPanel(panel.hidden));dock.querySelector('.music-close').addEventListener('click',()=>setPanel(false));
  dock.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)setPanel(false)});
  $('music-prev').addEventListener('click',()=>switchTo(selected-1));$('music-next').addEventListener('click',()=>switchTo(selected+1));select.addEventListener('change',()=>switchTo(Number(select.value)));
  document.addEventListener('click',e=>{
    const el=e.target.closest?.('[data-music-toggle]');if(!el)return;e.preventDefault();e.stopPropagation();toggle();
    if(wanted&&typeof window.heartBurst==='function'){const r=el.getBoundingClientRect();window.heartBurst(r.left+r.width/2,r.top+r.height/2,8)}
  });
  range.addEventListener('input',()=>{seeking=true;$('music-current').textContent=format(Number(range.value))});
  range.addEventListener('change',()=>{if(!range.disabled)audio.currentTime=Number(range.value);seeking=false;paintTime();save()});
  volumeRange.addEventListener('input',()=>{volume=Number(volumeRange.value);try{audio.volume=volume}catch{}audio.muted=volume===0;save()});
  ['play','pause','ended','loadedmetadata','durationchange'].forEach(event=>audio.addEventListener(event,render));
  audio.addEventListener('error',()=>{if(loaded!==selected)return;wanted=false;render();$('music-error').textContent='فایل آهنگ در دسترس نیست یا پخش آن پشتیبانی نمی‌شود.'});
  let lastSave=0;
  audio.addEventListener('timeupdate',()=>{paintTime();if(Date.now()-lastSave>1000){lastSave=Date.now();save()}});
  addEventListener('pagehide',()=>{save();wanted=false;generation++;audio.pause()});
  // No resume/autoplay on page load or general page interactions. Position and track are restored only on Play.
  render();
})();
