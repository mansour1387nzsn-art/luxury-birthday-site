const assert=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('public/assets/extra-surprises.js','utf8');
class Element{
 constructor(){this.hidden=false;this.disabled=false;this.textContent='';this.value='';this.dataset={};this.handlers={};this.children=[];this.attrs={};const classes=new Set();this.classList={add:(x)=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle:(x,v)=>v?classes.add(x):classes.delete(x)};this.style={setProperty(){},removeProperty(){}}}
 addEventListener(name,fn){this.handlers[name]=fn}
 fire(name='click'){return this.handlers[name]?.({preventDefault(){},currentTarget:this})}
 setAttribute(k,v){this.attrs[k]=v} removeAttribute(k){delete this.attrs[k]}
 querySelector(){return this.p||(this.p=new Element())}
 append(x){this.children.push(x)} replaceChildren(){this.children=[]}
 getBoundingClientRect(){return{left:10,top:10,width:20,height:20}}
 scrollIntoView(){} focus(){} animate(){} click(){this.fire()} remove(){}
}
function mount(page){
 const completions=new Set();
 const map=new Map(), get=id=>{if(!map.has(id))map.set(id,new Element());return map.get(id)};
 const body=new Element();body.dataset.experience=page;
 const discovers=Array.from({length:4},(_,i)=>{let b=new Element();b.dataset.discover=String(i);return b});
 const paths=Array.from({length:13},()=>new Element());
 const ids=new Set(['gold-particles','reveal-message','reset-object','object-trigger','discovery-message','discover-count','gift-next','gift-reveal','gift-icon','gift-text','gift-count','album-cover','album-page','album-nav','album-open','album-image','album-enlarge','album-photo','album-remove','album-status','album-upload','album-upload-label','album-caption','album-page-number','album-prev','album-next','album-close','home-code-lines','home-replay']);
 if(!['golden-letter','golden-heart','birthday-candle','mystery-gift'].includes(page))ids.delete('object-trigger');
 if(!['golden-letter','golden-heart','birthday-candle','heart-home'].includes(page))ids.delete('reveal-message');
 if(!['golden-letter','golden-heart','birthday-candle'].includes(page))ids.delete('reset-object');
 get('reveal-message').querySelector().textContent='Test message';get('reveal-message').hidden=true;
 get('gift-reveal').hidden=true;get('album-page').hidden=true;get('album-nav').hidden=true;
 const doc={body,getElementById:id=>ids.has(id)?get(id):null,createElement:()=>new Element(),querySelector:()=>null,querySelectorAll:s=>s==='[data-discover]'?discovers:paths};
 const context={window:{BirthdayProgress:{complete(id){completions.add(id)}}},document:doc,matchMedia:()=>({matches:true}),Intl,Math,performance, setTimeout:(f)=>{f();return 1},clearTimeout(){},setInterval:()=>1,clearInterval(){},addEventListener(){},confirm:()=>true,indexedDB:{open(){throw Error('mock storage unavailable')}},URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},Image:class{decode(){return Promise.resolve()}},location:{}};
 vm.runInNewContext(source,context);return{get,discovers,body,completions};
}
(async()=>{
 for(const page of ['golden-letter','golden-heart','birthday-candle']){
  const {get,completions}=mount(page);get('object-trigger').fire();assert(completions.has(page));assert.equal(get('reveal-message').hidden,false);assert.equal(get('object-trigger').disabled,true);get('reset-object').fire();assert.equal(get('reveal-message').hidden,true);assert.equal(get('object-trigger').disabled,false);
 }
 for(const page of ['mahdieh-sky','butterfly-garden']){
  const{get,discovers,completions}=mount(page);const seen=new Set();discovers.forEach(b=>{b.fire();seen.add(get('discovery-message').querySelector().textContent)});assert.equal(seen.size,4);assert.match(get('discover-count').textContent,/۴ از ۴/);assert(completions.has(page));
 }
 const giftState=mount('mystery-gift'),gift=giftState.get;gift('object-trigger').fire();const values=[gift('gift-text').textContent];gift('gift-next').fire();values.push(gift('gift-text').textContent);gift('gift-next').fire();values.push(gift('gift-text').textContent);assert.equal(new Set(values).size,3);assert(giftState.completions.has('mystery-gift'));gift('gift-next').fire();assert.equal(gift('gift-reveal').hidden,true);
 const albumState=mount('memory-album'),album=albumState.get;const tick=()=>new Promise(r=>setImmediate(r));await tick();
 album('album-open').fire();await tick();assert.equal(album('album-page').hidden,false);assert.match(album('album-page-number').textContent,/۱ از ۱۰/);
 assert.equal(album('album-image').src,'/img/memory-01.webp');assert.equal(album('album-enlarge').href,'/img/memory-01.webp');
 album('album-upload').files=[{type:'image/png'}];await album('album-upload').fire('change');assert.equal(album('album-image').src,'blob:test');
 for(let i=2;i<=10;i++){album('album-next').fire();await tick();assert.equal(album('album-image').src,'/img/memory-'+String(i).padStart(2,'0')+'.webp');assert.equal(albumState.completions.has('memory-album'),i===10)}
 assert(album('album-next').disabled);for(let i=0;i<9;i++){album('album-prev').fire();await tick()}
 assert.equal(album('album-image').src,'blob:test');await album('album-remove').fire();assert.equal(album('album-image').src,'/img/memory-01.webp');assert(album('album-remove').hidden);album('album-close').fire();assert.equal(album('album-cover').hidden,false);
 const home=mount('heart-home');assert.equal(home.get('reveal-message').hidden,false);assert.equal(home.body.classList.contains('is-drawn'),true);home.get('home-replay').fire();assert.equal(home.get('home-code-lines').children.length,15);
 console.log('PASS: all eight interaction state flows (mock DOM, reduced motion; album temporary-storage fallback).');
})().catch(e=>{console.error(e);process.exit(1)});
