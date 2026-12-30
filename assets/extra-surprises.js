/* Vanilla interactions for the eight isolated surprise pages. */
(() => {
  'use strict';
  const page = document.body.dataset.experience;
  if (!page) return;
  const $ = id => document.getElementById(id);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fa = n => new Intl.NumberFormat('fa-IR').format(n);
  const complete=()=>window.BirthdayProgress?.complete(page);
  const trigger = $('object-trigger');
  const message = $('reveal-message');
  const reset = $('reset-object');
  let timer = 0, typing = 0;
  function burst(rect, count=18) {
    if (reduce.matches) return;
    const layer = $('gold-particles');
    const x = rect.left + rect.width/2, y = rect.top + rect.height/2;
    for (let i=0;i<count;i++) {
      const spark = document.createElement('span');
      spark.className='gold-particle';spark.textContent=i%4===0?'♡':'✦';
      const angle = 2*Math.PI*i/count, r=55+Math.random()*110;
      spark.style.left=x+'px';spark.style.top=y+'px';
      spark.style.setProperty('--dx',Math.cos(angle)*r+'px');
      spark.style.setProperty('--dy',Math.sin(angle)*r+'px');
      spark.style.setProperty('--rot',(i*43)+'deg');
      layer.append(spark);setTimeout(()=>spark.remove(),1000);
    }
  }
  function revealTyped(panel, value, duration=3600) {
    clearInterval(typing);
    panel.hidden=false;
    const p=panel.querySelector('p');
    if(reduce.matches){p.textContent=value;panel.removeAttribute('aria-busy');return}
    const chars=Array.from(value);
    const start=performance.now();p.textContent='';
    panel.setAttribute('aria-busy','true');
    typing=setInterval(()=>{
      const pos=Math.ceil((performance.now()-start)/duration*chars.length);
      p.textContent=chars.slice(0,pos).join('');
      if(pos>=chars.length){clearInterval(typing);panel.removeAttribute('aria-busy')}
    },35);
  }
  if(trigger && message && reset) {
    const content=message.querySelector('p').textContent;
    trigger.setAttribute('aria-expanded','false');
    trigger.addEventListener('click',()=>{
      if(trigger.classList.contains('is-open'))return;
      trigger.classList.add('is-open');
      trigger.setAttribute('aria-expanded','true');
      trigger.disabled=true;
      burst(trigger.getBoundingClientRect(),page==='birthday-candle'?30:18);
      timer=setTimeout(()=>{
        if(page==='golden-letter')revealTyped(message,content,5200);
        else{message.hidden=false;message.querySelector('p').textContent=content}
        reset.hidden=false;
        complete();
        message.focus({preventScroll:true});
        message.scrollIntoView({block:'nearest',behavior:reduce.matches?'auto':'smooth'});
      },reduce.matches?0:page==='birthday-candle'?420:660);
    });
    reset.addEventListener('click',()=>{
      clearTimeout(timer);clearInterval(typing);
      trigger.classList.remove('is-open');
      trigger.disabled=false;trigger.setAttribute('aria-expanded','false');
      message.hidden=true;message.removeAttribute('aria-busy');message.querySelector('p').textContent=content;
      reset.hidden=true;trigger.focus();
    });
  }
  const skyMessages=[
    'کاش تمام آرزوهای قشنگت راه رسیدن به تو رو بلد باشن.',
    'بعضی حضورها حتی از فاصله‌های دور هم نزدیک قلب آدم می‌مونن.',
    'امیدوارم هیچ‌وقت دلیلی برای خاموش شدن لبخندت نداشته باشی.',
    'امیدوارم آسمون زندگی‌ات همیشه پر از ستاره‌های امید باشه.'
  ];
  const butterflyMessages=[
    'امیدوارم همیشه دلت به قشنگی بهار باشه.',
    'برای تمام روزهایی که منتظر اتفاق‌های خوبی، امیدوار بمون.',
    'کاش فاصله‌ها هیچ‌وقت مانع رسیدن حس‌های قشنگ نشن.',
    'تو لایق آرامشی هستی که هیچ اتفاقی نتونه ازت بگیره.'
  ];
  if(page==='mahdieh-sky'||page==='butterfly-garden') {
    const discovered=new Set(), messages=page==='mahdieh-sky'?skyMessages:butterflyMessages;
    document.querySelectorAll('[data-discover]').forEach(button=>{
      button.setAttribute('aria-pressed','false');
      button.addEventListener('click',()=>{
        const i=Number(button.dataset.discover);
        discovered.add(i);button.classList.add('is-found');button.setAttribute('aria-pressed','true');
        const panel=$('discovery-message');panel.querySelector('p').textContent=messages[i];
        if(!reduce.matches)panel.animate([{opacity:.3,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:380,easing:'ease-out'});
        $('discover-count').textContent=fa(discovered.size)+' از '+fa(messages.length)+' '+(page==='mahdieh-sky'?'ستاره':'پروانه')+' کشف شده';
        burst(button.getBoundingClientRect(),9);
        if(discovered.size===messages.length)complete();
      });
    });
  }
  if(page==='mystery-gift'){
    const gifts=[
      'یه آرزوی قشنگ برای تمام روزهای آینده‌ات.',
      'یه عالمه لبخند برای وقت‌هایی که دنیا خسته‌ات می‌کنه.',
      'و یک یادآوری: تو لایق بهترین اتفاق‌های دنیایی.'
    ];
    let i=0;const next=$('gift-next'), panel=$('gift-reveal');
    function showGift(){
      panel.hidden=false;panel.className='extra-message gift-message gift-anim-'+i;
      $('gift-icon').textContent=['✦','☼','♡'][i];
      $('gift-text').textContent=gifts[i];$('gift-count').textContent='هدیه '+fa(i+1)+' از '+fa(gifts.length);
      if(i===gifts.length-1)complete();
      next.hidden=false;next.textContent=i===gifts.length-1?'دوباره باز کردن جعبه':'باز کردن هدیه بعدی';
      burst(trigger.getBoundingClientRect(),14);
    }
    trigger.addEventListener('click',()=>{
      if(trigger.disabled)return;
      trigger.disabled=true;trigger.classList.add('is-open');i=0;
      timer=setTimeout(showGift,reduce.matches?0:650);
    });
    next.addEventListener('click',()=>{
      if(i<gifts.length-1){i++;showGift()}
      else{panel.hidden=true;next.hidden=true;$('gift-count').textContent='';trigger.classList.remove('is-open');trigger.disabled=false;trigger.focus()}
    });
  }
  if(page==='memory-album'){
    const captions=[
      'بعضی لحظه‌ها تموم می‌شن، اما حسشون نه.',
      'گاهی یک تصویر، هزار تا حرف نگفته رو توی خودش جا می‌ده.',
      'قشنگ‌ترین خاطره‌ها همیشه با جزئیات کوچیکشون موندگار می‌شن.',
      'همین جزئیات کوچیک، دنیا رو قشنگ‌تر می‌کنن.',
      'حرف‌هایی که دوست دارم دوباره بخونمشون.',
      'از اون لحظه‌هایی که همیشه توی دل می‌مونن.',
      'یادگاری از لبخندها و حرف‌های قشنگ.',
      'بعضی خاطره‌ها هر بار که مرور می‌شن، دوباره زنده می‌شن.',
      'چه خوب که این لحظه‌ها رو برای خودمون نگه داشتیم.',
      'دست‌هایی که کنار هم، معنای آرامش رو پیدا می‌کنن.'
    ];
    let current=0, db=null, url=null, generation=0, busy=false;
    const viewed=new Set();
    const memory=new Map(), img=$('album-image'), status=$('album-status'), upload=$('album-upload'), enlarge=$('album-enlarge');
    const openDb=()=>new Promise((resolve,reject)=>{
      const r=indexedDB.open('mahdieh-photo-album',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('photos');
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('blocked'));
    });
    const load=k=>!db?Promise.resolve(memory.get(k)):new Promise((resolve,reject)=>{
      const r=db.transaction('photos','readonly').objectStore('photos').get(k);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    const store=(k,v)=>!db?Promise.resolve(v?memory.set(k,v):memory.delete(k)):new Promise((resolve,reject)=>{
      const tx=db.transaction('photos','readwrite');if(v)tx.objectStore('photos').put(v,k);else tx.objectStore('photos').delete(k);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
    function photo(blob){
      if(url){URL.revokeObjectURL(url);url=null}
      $('album-remove').hidden=!blob;
      const original='/luxury-birthday-site/img/memory-'+String(current+1).padStart(2,'0')+'.webp';
      if(blob)url=URL.createObjectURL(blob);
      enlarge.href=url||original;enlarge.hidden=false;img.hidden=false;
      $('album-photo').classList.add('has-photo');
      img.alt='خاطره '+fa(current+1);
      const cdn=/(^|\.)netlify\.app$/.test(location.hostname||'');
      img.onerror=()=>{img.onerror=null;if(!blob&&cdn)img.src=original};
      img.src=url||(cdn?'/.netlify/images?url='+encodeURIComponent(original)+'&w=1000&fm=webp':original);
    }
    async function render(animate=true){
      const token=++generation;
      viewed.add(current);if(viewed.size===captions.length)complete();
      $('album-caption').textContent=captions[current];$('album-page-number').textContent=fa(current+1)+' از '+fa(captions.length);
      $('album-prev').disabled=current===0||busy;$('album-next').disabled=current===captions.length-1||busy;
      photo(null);
      if(animate){const p=$('album-page');p.classList.remove('page-flip');void p.offsetWidth;p.classList.add('page-flip')}
      try{const blob=await load(current);if(token===generation)photo(blob)}catch{status.textContent='بازیابی عکس ممکن نبود.'}
    }
    function setBusy(v){busy=v;upload.disabled=v;$('album-remove').disabled=v;$('album-close').disabled=v;$('album-prev').disabled=v||current===0;$('album-next').disabled=v||current===captions.length-1;$('album-upload-label').disabled=v}
    $('album-open').disabled=true;
    openDb().then(d=>db=d).catch(()=>{status.textContent='ذخیره دائمی در این مرورگر در دسترس نیست؛ عکس‌ها فقط تا بستن صفحه می‌مانند.'}).finally(()=>$('album-open').disabled=false);
    $('album-open').addEventListener('click',()=>{$('album-cover').hidden=true;$('album-page').hidden=false;$('album-nav').hidden=false;render();$('album-upload-label').focus()});
    $('album-close').addEventListener('click',()=>{generation++;if(url){URL.revokeObjectURL(url);url=null}img.removeAttribute('src');enlarge.removeAttribute('href');$('album-page').hidden=true;$('album-nav').hidden=true;$('album-cover').hidden=false;$('album-open').focus()});
    $('album-prev').addEventListener('click',()=>{if(current>0&&!busy){current--;render()}});
    $('album-next').addEventListener('click',()=>{if(current<captions.length-1&&!busy){current++;render()}});
    $('album-upload-label').addEventListener('click',()=>{if(!busy)upload.click()});
    upload.addEventListener('change',async()=>{
      const f=upload.files[0];upload.value='';if(!f||busy)return;
      if(!/^image\/(jpeg|png|webp|gif|avif|bmp|heic|heif)$/i.test(f.type)){status.textContent='لطفاً یک عکس JPG، PNG یا WebP انتخاب کن.';return}
      setBusy(true);
      try{
        const testUrl=URL.createObjectURL(f);
        try{const test=new Image();test.src=testUrl;await test.decode()}finally{URL.revokeObjectURL(testUrl)}
        await store(current,f);await render(false);
        status.textContent=db?'عکس در این مرورگر ذخیره شد.':'عکس برای همین جلسه نمایش داده شد.';
      }catch{status.textContent='عکس ذخیره نشد؛ قالب یا فضای خالی دستگاه را بررسی کن.'}
      finally{setBusy(false)}
    });
    $('album-remove').addEventListener('click',async()=>{if(busy||!confirm('عکس جایگزین حذف و عکس اصلی برگردانده شود؟'))return;setBusy(true);try{await store(current,null);await render(false);status.textContent='عکس اصلی این صفحه برگشت.'}catch{status.textContent='حذف انجام نشد.'}finally{setBusy(false)}});
    addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url)});
  }
  if(page==='heart-home'){
    const lines=[
      ['comment','# a home is more than a place'],
      ['keyword','from heart import warmth, light'],
      ['',''],
      ['value','background = "#000000"'],
      ['value','palette = ["#ffd1e1", "#b5a2f6"]'],
      ['',''],
      ['keyword','def draw_home(canvas):'],
      ['','    canvas.stroke(palette)'],
      ['','    canvas.draw(roof)'],
      ['','    canvas.draw(two_hearts)'],
      ['','    canvas.glow(embrace)'],
      ['','    return warmth'],
      ['',''],
      ['comment','# wherever our hearts are calm'],
      ['keyword','home = draw_home(our_world)']
    ];
    let codeTimer=0,finishTimer=0;
    function run(){
      clearTimeout(finishTimer);clearInterval(codeTimer);
      document.body.classList.remove('is-drawn');
      message.hidden=true;$('home-replay').hidden=true;
      const paths=[...document.querySelectorAll('.draw-path')];
      paths.forEach(p=>{p.style.animation='none'});void document.body.offsetWidth;
      paths.forEach(p=>{p.style.removeProperty('animation')});
      const code=$('home-code-lines');code.replaceChildren();let index=0, char=0, row=null;
      function step(){
        if(index>=lines.length){clearInterval(codeTimer);return}
        if(!row){row=document.createElement('span');row.className='code-line '+lines[index][0];row.dataset.line=String(index+1);code.append(row)}
        const line=lines[index][1];
        char=reduce.matches?line.length:char+3;row.textContent=line.slice(0,char);
        if(char>=line.length){index++;char=0;row=null}
      }
      if(reduce.matches){while(index<lines.length)step()}else codeTimer=setInterval(step,45);
      finishTimer=setTimeout(()=>{document.body.classList.add('is-drawn');message.hidden=false;$('home-replay').hidden=false;complete()},reduce.matches?0:Math.ceil((paths.length-1)*370+1150));
    }
    $('home-replay').addEventListener('click',run);
    run();
  }
  document.querySelector('.extra-back')?.addEventListener('click',event=>{
    if(reduce.matches||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();const url=event.currentTarget.href;
    document.body.classList.add('is-exiting');
    setTimeout(()=>location.assign(url),220);
  });
})();
