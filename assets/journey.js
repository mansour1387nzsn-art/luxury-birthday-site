/* The additional eight experiences use the original design system. No dependencies or autoplay. */
(() => {
  'use strict';
  const page=document.body.dataset.journey;if(!page)return;
  const $=id=>document.getElementById(id);
  const progress=window.BirthdayProgress;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const fa=n=>new Intl.NumberFormat('fa-IR',{useGrouping:false}).format(n);
  const complete=()=>progress?.complete(page);
  function burst(rect,n=18){
    if(reduce.matches)return;
    const layer=$('journey-particles');
    for(let i=0;i<n;i++){
      const spark=document.createElement('span');spark.className='journey-particle';spark.textContent=i%4===0?'♡':'✦';
      const a=i*2*Math.PI/n,r=45+Math.random()*110;spark.style.left=rect.left+rect.width/2+'px';spark.style.top=rect.top+rect.height/2+'px';
      spark.style.setProperty('--dx',Math.cos(a)*r+'px');spark.style.setProperty('--dy',Math.sin(a)*r+'px');
      spark.style.setProperty('--r',i*35+'deg');spark.style.setProperty('--spark',['var(--pink)','var(--purple)','var(--blue-soft)'][i%3]);
      layer.append(spark);setTimeout(()=>spark.remove(),950);
    }
  }
  let typing=0;
  function typeInto(element,text,duration=2000,done=()=>{}){
    clearInterval(typing);
    if(reduce.matches){element.textContent=text;done();return}
    const chars=Array.from(text),start=performance.now();element.textContent='';element.setAttribute('aria-busy','true');
    typing=setInterval(()=>{const n=Math.min(chars.length,Math.ceil((performance.now()-start)/duration*chars.length));element.textContent=chars.slice(0,n).join('');
      if(n===chars.length){clearInterval(typing);element.removeAttribute('aria-busy');done()}
    },35);
  }
  function showMessage(element,text){
    element.hidden=false;element.textContent=text;
    if(!reduce.matches)element.animate([{opacity:.25,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:380,easing:'ease-out'});
  }
  if(page==='time-machine'){
    const messages=['بعضی لحظه‌ها هیچ‌وقت قدیمی نمی‌شن.','امروز، روزیه که باید تمام دنیا بهونه‌ای برای لبخند تو باشه.','امیدوارم قشنگ‌ترین اتفاق‌های زندگیت هنوز در راه باشن.'];
    const seen=new Set(),clock=$('clock-open'),portals=$('time-portals'),close=$('clock-close'),output=$('portal-message');
    function hands(){
      const now=new Date(),s=now.getSeconds(),m=now.getMinutes()+s/60,h=now.getHours()%12+m/60;
      $('clock-hour').setAttribute('transform','rotate('+(h*30)+' 160 160)');
      $('clock-minute').setAttribute('transform','rotate('+(m*6)+' 160 160)');
      $('clock-second').setAttribute('transform','rotate('+(s*6)+' 160 160)');
    }
    hands();setInterval(hands,1000);
    clock.addEventListener('click',()=>{portals.hidden=false;close.hidden=false;clock.classList.add('is-open');clock.setAttribute('aria-expanded','true');portals.querySelector('button').focus({preventScroll:true});burst(clock.getBoundingClientRect(),12)});
    document.querySelectorAll('[data-portal]').forEach(button=>button.addEventListener('click',()=>{
      const index=Number(button.dataset.portal);seen.add(index);
      document.querySelectorAll('[data-portal]').forEach(x=>x.setAttribute('aria-pressed',String(x===button)));
      showMessage(output,messages[index]);if(seen.size===messages.length)complete();
    }));
    close.addEventListener('click',()=>{portals.hidden=true;close.hidden=true;output.hidden=true;clock.classList.remove('is-open');clock.setAttribute('aria-expanded','false');clock.focus()});
  }
  if(page==='mood-letters'){
    const titles=['وقتی ناراحتی','وقتی دلتنگی','وقتی خوشحالی','وقتی انگیزه می‌خوای'];
    const messages=[
      'قرار نیست همیشه همه‌چیز خوب پیش بره؛ فقط یادت باشه روزهای سخت هم می‌گذرن و دوباره روزهای روشن از راه می‌رسن.',
      'فاصله همیشه به معنی دور بودن نیست؛ بعضی آدم‌ها حتی از دور هم در قشنگ‌ترین گوشه قلب آدم جا دارن.',
      'امیدوارم این لبخند هیچ‌وقت از روی صورتت کنار نره و شادی همیشه مهمون روزهات باشه.',
      'به خودت و توانایی‌هات ایمان داشته باش؛ هنوز اتفاق‌های قشنگ زیادی منتظر تو هستن.'
    ];
    const seen=new Set(), panel=$('mood-message'), text=$('mood-text');let active=null,closeTimer=0;
    function open(button){
      clearTimeout(closeTimer);clearInterval(typing);panel.classList.remove('is-closing');
      if(active)active.setAttribute('aria-expanded','false');
      active=button;active.setAttribute('aria-expanded','true');const i=Number(button.dataset.mood);
      panel.hidden=false;$('mood-title').textContent=titles[i];text.removeAttribute('aria-busy');
      typeInto(text,messages[i],2200,()=>{seen.add(i);if(seen.size===messages.length)complete()});burst(button.getBoundingClientRect(),9);
      panel.scrollIntoView({block:'nearest',behavior:reduce.matches?'auto':'smooth'});
    }
    function close(){
      if(!active)return;clearInterval(typing);text.removeAttribute('aria-busy');active.setAttribute('aria-expanded','false');active.focus();
      active=null;panel.classList.add('is-closing');closeTimer=setTimeout(()=>{panel.hidden=true;panel.classList.remove('is-closing')},reduce.matches?0:250);
    }
    document.querySelectorAll('[data-mood]').forEach(b=>b.addEventListener('click',()=>active===b?close():open(b)));
    $('mood-close').addEventListener('click',close);document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
  }
  if(page==='seven-secrets'){
    const locks=$('gate-locks'),button=$('gate-enter');
    function render(){
      const count=progress?.count()||0, unlocked=progress?.unlocked()||false;
      locks.replaceChildren();
      (progress?.required||[]).forEach((item,index)=>{
        const done=progress.isComplete(item.id), a=document.createElement('a');a.href=item.href;a.className='gate-lock'+(done?' is-open':'');a.style.setProperty('--delay',index*.07+'s');
        const icon=document.createElement('span');icon.className='lock-icon';icon.setAttribute('aria-hidden','true');icon.textContent=done?'🔓':'🔒';
        const copy=document.createElement('span'),title=document.createElement('strong'),description=document.createElement('small');title.textContent=item.title;description.textContent=done?'کشف شده':'هنوز کشف نشده';copy.append(title,description);a.append(icon,copy);locks.append(a);
      });
      $('gate-count').textContent=fa(count)+' / '+fa(7);$('gate-bar').value=count;
      $('gate-scene').classList.toggle('is-unlocked',unlocked);button.hidden=!unlocked;
      if(unlocked&&!progress.isComplete(page))complete();
      $('gate-status').textContent=progress?.storageAvailable()===false?'ذخیره پیشرفت در این مرورگر در دسترس نیست.':unlocked?'همه‌ی قفل‌ها باز شدن!':'هر قفل با کامل کردن سورپرایز مربوطه باز می‌شه.';
    }
    render();window.addEventListener('birthday-progress-change',render);window.addEventListener('pageshow',render);
  }
  if(page==='final-surprise'){
    const intro='به آخرین راز رسیدی... اما چیزی که اینجا منتظرته، فقط یک سورپرایز نیست.';
    const message='مهدیه...\nشاید نتونم تمام زیبایی‌هایی رو که برات آرزو دارم توی کلمات جا بدم.\nاما امیدوارم وقتی این روز رو به یاد میاری، بدونی که یک نفر تمام تلاشش رو کرده تا لبخند قشنگی روی صورتت بشینه.\nامیدوارم زندگی برات پر از آرامش، عشق، موفقیت و لحظه‌هایی باشه که دلت بخواد بارها و بارها تکرار بشن.\nتولدت مبارک؛ امیدوارم قشنگ‌ترین فصل زندگیت از همین امروز شروع بشه.';
    const stage=$('final-stage'),locked=$('final-locked'),door=$('final-door'),output=$('final-message'),open=$('final-open'),replay=$('final-replay');let revealTimer=0;
    function reset(){
      clearTimeout(revealTimer);clearInterval(typing);door.classList.remove('is-open');output.hidden=true;output.querySelector('p').textContent='';output.querySelector('p').removeAttribute('aria-busy');open.hidden=false;replay.hidden=true;
    }
    function guard(){
      const allowed=progress?.unlocked()||false;
      stage.hidden=!allowed;locked.hidden=allowed;
      if(!allowed){reset();$('final-intro').textContent=''}
      else $('final-intro').textContent=intro;
      return allowed;
    }
    open.addEventListener('click',()=>{
      if(!guard())return;
      open.hidden=true;door.classList.add('is-open');burst(door.getBoundingClientRect(),28);
      revealTimer=setTimeout(()=>{
        if(!guard())return;
        output.hidden=false;typeInto(output.querySelector('p'),message,4400,()=>{complete();replay.hidden=false});
        output.focus({preventScroll:true});output.scrollIntoView({block:'nearest',behavior:reduce.matches?'auto':'smooth'});
      },reduce.matches?0:1100);
    });
    replay.addEventListener('click',()=>{if(!guard())return;reset();open.focus()});
    guard();window.addEventListener('birthday-progress-change',guard);window.addEventListener('pageshow',guard);
  }
  if(page==='moon-wishes'||page==='mahdieh-constellation'){
    const moon=page==='moon-wishes';
    const messages=moon?[
      'آرزو می‌کنم هیچ‌وقت از رسیدن به رؤیاهای بزرگت دست نکشی.',
      'آرزو می‌کنم هر صبح با امید و هر شب با آرامش بخوابی.',
      'آرزو می‌کنم آدم‌های خوب همیشه سهم قلب مهربونت باشن.',
      'آرزو می‌کنم زندگی بیشتر از چیزی که تصور می‌کنی غافلگیرت کنه.'
    ]:[
      'تو یکی از قشنگ‌ترین اتفاق‌های این قصه‌ای.',
      'امیدوارم همیشه مسیرت روشن باشه.',
      'هر ستاره، یک آرزوی خوب برای تو.',
      'امشب تمام نورها برای توئه.'
    ];
    const buttons=[...document.querySelectorAll(moon?'[data-wish]':'[data-constellation]')],seen=new Set();let cycle=0;
    function reveal(i){
      seen.add(i);buttons[i].setAttribute('aria-pressed','true');showMessage($(moon?'moon-message':'constellation-message'),messages[i]);
      $(moon?'moon-count':'constellation-count').textContent=fa(seen.size)+' از '+fa(messages.length)+' '+(moon?'آرزو':'ستاره');
      burst(buttons[i].getBoundingClientRect(),9);if(seen.size===messages.length)complete();
    }
    buttons.forEach((b,i)=>b.addEventListener('click',()=>reveal(i)));
    if(moon)$('moon-next').addEventListener('click',()=>{const next=messages.findIndex((_,i)=>!seen.has(i));reveal(next>=0?next:cycle++%messages.length)});
  }
  if(page==='living-memories'){
    const captions=['این لحظه رو نگه دار؛ بعضی چیزها تکرار نمی‌شن.','خاطره‌ها قشنگ‌ترین راه سفر در زمان هستن.','بعضی تصویرها حتی بدون کلمه هم حرف می‌زنن.'];
    const frames=[...document.querySelectorAll('[data-frame]')], photos=[null,null,null],urls=[null,null,null],seen=new Set();
    let current=0,db=null,busy=true,dialogUrl=null;
    const upload=$('living-upload'),status=$('living-status'),dialog=$('living-dialog');
    function openDb(){return new Promise((resolve,reject)=>{
      const r=indexedDB.open('mahdieh-living-memories',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos');
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('blocked'));
    })}
    function getPhoto(i){return new Promise((resolve,reject)=>{const r=db.transaction('photos','readonly').objectStore('photos').get(i);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)})}
    function write(i,file){if(!db)return Promise.resolve();return new Promise((resolve,reject)=>{const tx=db.transaction('photos','readwrite');if(file)tx.objectStore('photos').put(file,i);else tx.objectStore('photos').delete(i);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
    function setPhoto(i,file){
      photos[i]=file||null;if(urls[i])URL.revokeObjectURL(urls[i]);urls[i]=null;
      const frame=frames[i],img=frame.querySelector('img');img.hidden=!file;frame.classList.toggle('has-photo',!!file);
      if(file){urls[i]=URL.createObjectURL(file);img.src=urls[i]}else img.removeAttribute('src');
    }
    function render(){
      frames.forEach((frame,i)=>{frame.classList.toggle('is-active',i===current);frame.setAttribute('aria-pressed',String(i===current));frame.disabled=busy});
      $('living-caption').textContent=captions[current];$('living-count').textContent='قاب '+fa(current+1)+' از '+fa(captions.length);
      $('living-prev').disabled=busy||current===0;$('living-next').disabled=busy||current===2;$('living-upload-btn').disabled=busy;
      $('living-zoom').disabled=busy||!photos[current];$('living-remove').disabled=busy||!photos[current];
    }
    function choose(i){if(busy||i<0||i>2)return;current=i;seen.add(i);if(seen.size===3)complete();render()}
    function enlarge(){
      if(busy||!photos[current])return;dialogUrl=URL.createObjectURL(photos[current]);$('living-full-photo').src=dialogUrl;$('living-full-caption').textContent=captions[current];
      if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
    }
    function clearDialog(){if(dialogUrl)URL.revokeObjectURL(dialogUrl);dialogUrl=null;$('living-full-photo').removeAttribute('src')}
    frames.forEach((frame,i)=>frame.addEventListener('click',()=>{if(current===i&&photos[i])enlarge();else choose(i)}));
    $('living-prev').addEventListener('click',()=>choose(current-1));$('living-next').addEventListener('click',()=>choose(current+1));$('living-zoom').addEventListener('click',enlarge);
    $('living-dialog-close').addEventListener('click',()=>{if(typeof dialog.close==='function')dialog.close();else{dialog.removeAttribute('open');clearDialog()}});
    dialog.addEventListener('close',clearDialog);
    $('living-upload-btn').addEventListener('click',()=>{if(!busy)upload.click()});
    upload.addEventListener('change',async()=>{
      const file=upload.files[0];upload.value='';if(!file||busy)return;
      if(!/^image\/(jpeg|png|webp)$/i.test(file.type)){status.textContent='فقط فایل JPG، PNG یا WebP انتخاب کن.';return}
      busy=true;render();
      try{
        const u=URL.createObjectURL(file);
        try{const img=new Image();img.src=u;await img.decode()}finally{URL.revokeObjectURL(u)}
        await write(current,file);setPhoto(current,file);status.textContent=db?'عکس در این مرورگر ذخیره شد.':'عکس فقط تا بستن صفحه نمایش داده می‌شود.';
      }catch{status.textContent='عکس ذخیره نشد. قالب یا فضای خالی دستگاه را بررسی کن.'}
      finally{busy=false;render()}
    });
    $('living-remove').addEventListener('click',async()=>{
      if(busy||!photos[current]||!confirm('عکس این قاب حذف شود؟'))return;
      busy=true;render();try{await write(current,null);setPhoto(current,null);status.textContent='عکس حذف شد.'}
      catch{status.textContent='حذف انجام نشد.'}finally{busy=false;render()}
    });
    render();
    (async()=>{try{db=await openDb();const files=await Promise.all([0,1,2].map(getPhoto));files.forEach((f,i)=>setPhoto(i,f))}
    catch{db=null;status.textContent='ذخیره دائمی در دسترس نیست؛ عکس‌ها فقط در این جلسه می‌مانند.'}
    finally{busy=false;seen.add(0);render()}})();
    window.addEventListener('pagehide',()=>{urls.forEach(u=>{if(u)URL.revokeObjectURL(u)});clearDialog()});
    window.addEventListener('pageshow',e=>{if(e.persisted)photos.forEach((f,i)=>setPhoto(i,f))});
  }
  if(page==='special-moment'){
    const key='mahdieh-special-moment-local-v1', DEFAULT_TARGET='2026-10-26T00:00', input=$('moment-target'),status=$('moment-status'),finish=$('moment-finish');let target=null,remembered='',last={},storageOK=true,previousTarget=undefined,finished=false;
    const targetFormat=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    function parse(value){
      if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
      const date=new Date(value);
      if(!Number.isFinite(date.getTime()))return null;
      const pad=n=>String(n).padStart(2,'0'), local=date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
      return local===value?date:null;
    }
    function gateLink(){
      const ready=progress?.unlocked()||false;const link=$('moment-final-link');link.href=ready?'/luxury-birthday-site/final-surprise':'/luxury-birthday-site/seven-secrets';
      link.textContent=ready?'ورود به راز آخر':'رفتن به دروازه‌ی هفت راز';
      $('moment-gate-status').textContent=ready?'هر هفت راز کشف شده‌اند.':'برای باز شدن راز آخر هنوز باید همه قفل‌ها رو باز کنی.';
    }
    function setDigits(values){
      ['days','hours','minutes','seconds'].forEach((key,i)=>{
        const value=typeof values[i]==='number'?fa(values[i]).padStart(2,'۰'):values[i],node=$('moment-'+key);
        if(last[key]===value)return;last[key]=value;node.textContent=value;
        node.classList.remove('changed');if(!reduce.matches){void node.offsetWidth;node.classList.add('changed')}
      })
    }
    function tick(){
      const stamp=target?.getTime()??null;if(stamp!==previousTarget){previousTarget=stamp;finished=false;$('moment-date').textContent=target?'تاریخ انتخاب‌شده: '+targetFormat.format(target):'تاریخی انتخاب نشده.';}
      if(!target){setDigits(['--','--','--','--']);finish.hidden=true;status.textContent='هنوز زمانی انتخاب نشده.';return}
      const ms=target.getTime()-Date.now(),seconds=Math.max(0,Math.ceil(ms/1000));
      setDigits([Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60]);
      if(ms<=0){if(!finished){finished=true;finish.hidden=false;status.textContent='لحظه‌ی خاص رسیده!';gateLink();complete()}}
      else{finish.hidden=true;status.textContent='زمان باقی‌مانده تا لحظه‌ی خاص'+(storageOK?'':' — فقط در این جلسه ذخیره شده است.')}
    }
    try{remembered=localStorage.getItem(key)??DEFAULT_TARGET}catch{storageOK=false;remembered=DEFAULT_TARGET}
    if(remembered&&parse(remembered)){input.value=remembered;target=parse(remembered)}else input.value=''
    $('moment-zone').textContent='منطقه زمانی دستگاه: '+(Intl.DateTimeFormat().resolvedOptions().timeZone||'محلی');
    $('moment-form').addEventListener('submit',e=>{e.preventDefault();const valid=parse(input.value);if(!valid){status.textContent='تاریخ و ساعت معتبر انتخاب کن.';return}
      target=valid;remembered=input.value;try{localStorage.setItem(key,remembered)}catch{storageOK=false}tick()
    });
    $('moment-clear').addEventListener('click',()=>{target=null;remembered='';input.value='';try{localStorage.setItem(key,'')}catch{}tick()});
    window.addEventListener('birthday-progress-change',gateLink);window.addEventListener('pageshow',tick);
    tick();setInterval(tick,250);
  }
})();
