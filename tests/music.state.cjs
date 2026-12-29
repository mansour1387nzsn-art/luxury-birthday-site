const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
class E{
 constructor(){this.handlers={};this.hidden=false;this.attrs={};const s=new Set();this.classList={toggle:(k,v)=>v?s.add(k):s.delete(k),contains:k=>s.has(k)};this.children=[];this.value=''}
 addEventListener(k,f){(this.handlers[k]??=[]).push(f)} emit(k,e={}){return Promise.all((this.handlers[k]||[]).map(f=>f(e)))}
 setAttribute(k,v){this.attrs[k]=v} append(x){this.children.push(x)} querySelectorAll(){return[]} focus(){} closest(s){return this.attrs['data-music-toggle']!==undefined?this:null}
 querySelector(s){return this[s]??(this[s]=new E())} getBoundingClientRect(){return{left:0,top:0,width:0,height:0}}
}
(async()=>{
 const items=new Map(), get=id=>{if(!items.has(id))items.set(id,new E());return items.get(id)};
 let instance,created=0;class A extends E{
 constructor(){super();created++;instance=this;this.paused=true;this.currentTime=0;this.duration=NaN;this.src='';this.plays=0}
 load(){this.currentTime=0;this.duration=this.src?100:NaN;this.emit('loadedmetadata');this.emit('durationchange')}
 play(){this.paused=false;this.plays++;this.emit('play');return Promise.resolve()}
 pause(){this.paused=true;this.emit('pause')}
 removeAttribute(k){if(k==='src')this.src=''}
 }
 const doc=new E();doc.body=new E();doc.head=new E();doc.querySelector=()=>null;doc.createElement=()=>new E();doc.getElementById=get;doc.querySelectorAll=()=>[get('music-main-play')];get('music-main-play').setAttribute('data-music-toggle','');get('music-player-panel').hidden=true;
 const state={};const context={document:doc,Audio:A,sessionStorage:{getItem:k=>state[k],setItem:(k,v)=>state[k]=v},addEventListener(){},Date,Number,Math,window:{}};
 vm.runInNewContext(fs.readFileSync('public/assets/music.js','utf8'),context);
 assert.equal(created,1);assert.equal(instance.plays,0);assert.equal(get('music-select').children.length,3);
 get('music-select').value='1';await get('music-select').emit('change');assert.equal(instance.plays,0);assert.equal(instance.src,'/audio/ta-betoonam.m4a');
 const e={target:get('music-main-play'),preventDefault(){},stopPropagation(){}};await doc.emit('click',e);await Promise.resolve();assert.equal(instance.paused,false);
 get('music-select').value='2';await get('music-select').emit('change');await Promise.resolve();assert.equal(instance.src,'/audio/giso-parsihan.m4a');assert.equal(instance.paused,false);assert.equal(created,1);
 await doc.emit('click',e);assert.equal(instance.paused,true);
 get('music-volume').value='.3';await get('music-volume').emit('input');assert.equal(instance.volume,.3);
 console.log('PASS: no autoplay, single audio element, both uploaded tracks, selection/switch/pause/volume (mock media element).')
})().catch(e=>{console.error(e);process.exit(1)});
