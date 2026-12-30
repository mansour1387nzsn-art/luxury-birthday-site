/* State-machine coverage with a reduced-motion DOM stub; actual device layout requires browser smoke tests. */
const assert=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs');
const progressSource=fs.readFileSync('public/assets/birthday-progress.js','utf8'), source=fs.readFileSync('public/assets/journey.js','utf8');
class Element{
 constructor(){this.hidden=false;this.disabled=false;this.textContent='';this.value='';this.dataset={};this.handlers={};this.children=[];this.attrs={};const classes=new Set();this.classList={add:(x)=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle:(x,v)=>v?classes.add(x):classes.delete(x)};this.style={setProperty(){},removeProperty(){}}}
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn)}
 fire(name='click'){return Promise.all((this.handlers[name]||[]).map(fn=>fn({preventDefault(){},currentTarget:this,key:''})))}
 setAttribute(k,v){this.attrs[k]=v} removeAttribute(k){delete this.attrs[k]}
 querySelector(){return this.p||(this.p=new Element())}
 append(...nodes){this.children.push(...nodes)} replaceChildren(){this.children=[]}
 getBoundingClientRect(){return{left:10,top:10,width:20,height:20}}
 scrollIntoView(){} focus(){} animate(){} click(){this.fire()} remove(){}
 showModal(){this.open=true}close(){this.open=false;this.fire('close')}
}
const saved={};let now=Date.parse('2026-12-29T12:00:00Z');
class MockDate extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}}
function mount(page){
 const map=new Map(), get=id=>{if(!map.has(id))map.set(id,new Element());return map.get(id)};
 const body=new Element();body.dataset.journey=page;
 const selectors={};
 for(const [key,n] of [['portal',3],['mood',4],['wish',4],['constellation',4],['frame',3]])selectors['[data-'+key+']']=Array.from({length:n},(_,i)=>{let b=new Element();b.dataset[key]=String(i);return b});
 const window=new Element();window.dispatchEvent=e=>window.fire(e.type);
 const doc=new Element();doc.body=body;doc.getElementById=get;doc.createElement=()=>new Element();doc.querySelectorAll=s=>selectors[s]||[];
 const hidden=['final-stage','final-message','final-replay','time-portals','clock-close','portal-message','mood-message','moment-finish'];hidden.forEach(id=>get(id).hidden=true);
 const localStorage={getItem:k=>saved[k]??null,setItem:(k,v)=>saved[k]=String(v),removeItem:k=>delete saved[k]};
 const context={window,document:doc,localStorage,CustomEvent:class{constructor(type){this.type=type}},matchMedia:()=>({matches:true}),Intl,Math,Date:MockDate,performance, setTimeout:(f)=>{f();return 1},clearTimeout(){},setInterval:()=>1,clearInterval(){},confirm:()=>true,indexedDB:{open(){throw Error('mock storage unavailable')}},URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},Image:class{decode(){return Promise.resolve()}}};
 vm.runInNewContext(progressSource,context);if(page)vm.runInNewContext(source,context);return{get,selectors,body,progress:window.BirthdayProgress};
}
(async()=>{
 // Independent progress persistence and hard gate threshold.
 let state=mount(null);
 assert.equal(state.progress.count(),0);assert.equal(state.progress.unlocked(),false);
 assert.equal(state.progress.complete('random-click'),false);
 const gate=mount('seven-secrets');assert.equal(gate.get('gate-locks').children.length,7);assert.equal(gate.get('gate-enter').hidden,true);
 const direct=mount('final-surprise');assert.equal(direct.get('final-stage').hidden,true);assert.equal(direct.get('final-message').querySelector().textContent,'');
 await direct.get('final-open').fire();assert.equal(direct.get('final-message').hidden,true);
 const time=mount('time-machine');await time.get('clock-open').fire();assert.equal(time.get('time-portals').hidden,false);
 for(const b of time.selectors['[data-portal]'])await b.fire();
 assert(time.progress.isComplete('time-machine'));await time.get('clock-close').fire();assert.equal(time.get('time-portals').hidden,true);
 const mood=mount('mood-letters');for(const b of mood.selectors['[data-mood]']){await b.fire();assert(mood.get('mood-text').textContent);await mood.get('mood-close').fire();assert.equal(mood.get('mood-message').hidden,true)}
 assert(mood.progress.isComplete('mood-letters'));
 for(const key of ['moon-wishes','mahdieh-constellation']){
  const a=mount(key),seen=new Set(),moon=key==='moon-wishes';
  for(let i=0;i<4;i++){if(moon)await a.get('moon-next').fire();else await a.selectors['[data-constellation]'][i].fire();seen.add(a.get(moon?'moon-message':'constellation-message').textContent)}
  assert.equal(seen.size,4);assert(a.progress.isComplete(key));
 }
 const gallery=mount('living-memories');await new Promise(r=>setImmediate(r));await gallery.get('living-next').fire();await gallery.get('living-next').fire();assert(gallery.progress.isComplete('living-memories'));
 gallery.get('living-upload').files=[{type:'image/png'}];await gallery.get('living-upload').fire('change');assert.equal(gallery.selectors['[data-frame]'][2].querySelector('img').hidden,false);await gallery.get('living-zoom').fire();assert.equal(gallery.get('living-dialog').open,true);await gallery.get('living-dialog-close').fire();assert.equal(gallery.get('living-dialog').open,false);await gallery.get('living-remove').fire();assert.equal(gallery.selectors['[data-frame]'][2].querySelector('img').hidden,true);
 const moment=mount('special-moment');assert.equal(moment.get('moment-target').value,'2026-10-26T00:00');assert.equal(moment.get('moment-finish').hidden,false);assert.equal(moment.get('moment-final-link').href,'/seven-secrets');
 moment.get('moment-target').value='2099-01-01T00:00';await moment.get('moment-form').fire('submit');assert.equal(moment.get('moment-finish').hidden,true);
 await moment.get('moment-clear').fire();assert.equal(mount('special-moment').get('moment-target').value,'');
 assert.equal(state.progress.count(),0,'other journeys must not unlock previous seven');
 for(const item of state.progress.required.slice(0,6))state.progress.complete(item.id);
 assert.equal(state.progress.count(),6);assert.equal(mount('seven-secrets').get('gate-enter').hidden,true);assert.equal(mount('final-surprise').get('final-stage').hidden,true);
 state.progress.complete(state.progress.required[0].id);assert.equal(state.progress.count(),6);
 state.progress.complete(state.progress.required[6].id);assert.equal(state.progress.count(),7);assert.equal(mount(null).progress.unlocked(),true);
 const unlocked=mount('seven-secrets');assert.equal(unlocked.get('gate-enter').hidden,false);
 const final=mount('final-surprise');assert.equal(final.get('final-stage').hidden,false);await final.get('final-open').fire();assert.equal(final.get('final-message').hidden,false);assert.match(final.get('final-message').querySelector().textContent,/مهدیه/);assert(final.progress.isComplete('final-surprise'));await final.get('final-replay').fire();assert.equal(final.get('final-message').hidden,true);
 console.log('PASS: all eight added experiences, date-only local target, 0/7→6/7→7/7, refresh persistence, direct final access guard, no countdown bypass, final replay (mock DOM).');
})().catch(e=>{console.error(e);process.exit(1)});
