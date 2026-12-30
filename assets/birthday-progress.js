/* Client-side discovery state; the gate's seven requirements are the seven prior worlds. */
(() => {
  'use strict';
  const KEY='mahdieh-surprise-progress-v1';
  const required=Object.freeze([
    {id:'golden-letter',title:'نامه‌ی طلایی',href:'/luxury-birthday-site/golden-letter'},
    {id:'mahdieh-sky',title:'آسمانی فقط برای مهدیه',href:'/luxury-birthday-site/mahdieh-sky'},
    {id:'golden-heart',title:'قلب طلایی پنهان',href:'/luxury-birthday-site/golden-heart'},
    {id:'memory-album',title:'آلبوم خاطره‌ها',href:'/luxury-birthday-site/memory-album'},
    {id:'birthday-candle',title:'شمع آرزو',href:'/luxury-birthday-site/birthday-candle'},
    {id:'mystery-gift',title:'جعبه‌ی هدیه‌ی مرموز',href:'/luxury-birthday-site/mystery-gift'},
    {id:'butterfly-garden',title:'باغ پروانه‌های طلایی',href:'/luxury-birthday-site/butterfly-garden'}
  ].map(Object.freeze));
  const other=['heart-home','seven-secrets','time-machine','mood-letters','moon-wishes','living-memories','mahdieh-constellation','special-moment','final-surprise'];
  const allowed=new Set([...required.map(x=>x.id),...other]);
  let memory=new Set(), storageOK=true;
  function refresh(){
    if(!storageOK)return memory;
    try{
      const data=JSON.parse(localStorage.getItem(KEY)||'[]');
      if(!Array.isArray(data))throw new Error('invalid progress');
      memory=new Set(data.filter(x=>allowed.has(x)));
    }catch{storageOK=false}
    return memory;
  }
  function notify(){window.dispatchEvent(new CustomEvent('birthday-progress-change'))}
  function complete(id){
    if(!allowed.has(id))return false;
    refresh();
    if(memory.has(id))return false;
    memory.add(id);
    try{localStorage.setItem(KEY,JSON.stringify([...memory]))}catch{storageOK=false}
    notify();return true;
  }
  function isComplete(id){return refresh().has(id)}
  function count(){const found=refresh();return required.filter(x=>found.has(x.id)).length}
  function unlocked(){return count()===required.length}
  refresh();
  window.BirthdayProgress=Object.freeze({required,complete,isComplete,count,unlocked,storageAvailable:()=>storageOK});
  window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null){refresh();notify()}});
  function homeCard(){
    const card=document.getElementById('secret-final-card');
    if(card)card.hidden=!unlocked();
    document.querySelectorAll('[data-journey-done]').forEach(node=>{
      node.hidden=!isComplete(node.dataset.journeyDone);
    });
  }
  window.addEventListener('birthday-progress-change',homeCard);
  homeCard();
})();
