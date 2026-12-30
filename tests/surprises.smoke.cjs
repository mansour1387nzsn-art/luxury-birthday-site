/* Browser end-to-end checks; serve public with Netlify clean URLs, then set NB_URL. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const page=await context.newPage();
 const base=process.env.NB_URL||'http://127.0.0.1:8888';
 const errors=[],bad=[];
 await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith(base))return route.continue();if(url.includes('@supabase/supabase-js'))return route.fulfill({contentType:'application/javascript',body:'window.supabase={createClient:()=>({})}'});return route.abort()});
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))bad.push(r.url())});
 page.on('dialog',d=>d.accept());
 const go=async path=>{await page.goto(base+path);await page.locator('body').waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' overflow')};
 const click=async selector=>page.locator(selector).click();
 const visible=async selector=>page.locator(selector).waitFor({state:'visible'});
 await go('/');assert.equal(await page.locator('#surprises a.card').count(),3);assert.equal(await page.locator('#hidden-worlds a').count(),8);assert.equal(await page.locator('#notebooks a').count(),3);
 for(const path of ['/snow','/hearts','/rose']){await go(path);assert(await page.locator('canvas').count()>0)}
 for(const path of ['/golden-letter','/golden-heart','/birthday-candle']){
   await go(path);await click('#object-trigger');await visible('#reveal-message');assert(await page.locator('#reveal-message p').innerText());await click('#reset-object');assert(!(await page.locator('#reveal-message').isVisible()));
 }
 for(const path of ['/mahdieh-sky','/butterfly-garden']){
   await go(path);const texts=new Set();
   for(let i=0;i<4;i++){await click('[data-discover="'+i+'"]');texts.add(await page.locator('#discovery-message p').innerText())}
   assert.equal(texts.size,4);assert.equal(await page.locator('[aria-pressed=true][data-discover]').count(),4);
 }
 await go('/mystery-gift');await click('#object-trigger');await visible('#gift-reveal');
 const gifts=[await page.locator('#gift-text').innerText()];for(let i=0;i<2;i++){await click('#gift-next');gifts.push(await page.locator('#gift-text').innerText())}assert.equal(new Set(gifts).size,3);
 await click('#gift-next');assert(!(await page.locator('#gift-reveal').isVisible()));
 await go('/memory-album');await click('#album-open');await visible('#album-page');await page.locator('#album-upload').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0e0AAAAASUVORK5CYII=','base64')});await visible('#album-image');
 for(let i=2;i<=10;i++){await click('#album-next');await page.waitForFunction(()=>{const img=document.getElementById('album-image');return img.complete&&img.naturalWidth>0});assert.equal(await page.locator('#album-enlarge').getAttribute('href'),'/img/memory-'+String(i).padStart(2,'0')+'.webp')}assert(await page.locator('#album-next').isDisabled());for(let i=0;i<9;i++)await click('#album-prev');await visible('#album-image');
 await go('/memory-album');await click('#album-open');await visible('#album-image');await click('#album-remove');await page.locator('#album-remove').waitFor({state:'hidden'});assert.equal(await page.locator('#album-enlarge').getAttribute('href'),'/img/memory-01.webp');
 await go('/heart-home');await visible('#reveal-message');assert.equal(await page.locator('.draw-path').count(),13);await click('#home-replay');await visible('#reveal-message');
 await click('.music-dock-toggle');await visible('#music-player-panel');assert.equal(await page.locator('#music-select option').count(),3);
 for(const index of ['1','2']){await page.locator('#music-select').selectOption(index);await page.waitForFunction(()=>!document.getElementById('music-progress').disabled);await click('#music-main-play');await page.locator('.music-dock.is-playing').waitFor();await click('#music-main-play');}
 await click('.music-close');await page.setViewportSize({width:1440,height:900});await go('/heart-home');
 assert.deepEqual(bad,[]);assert.deepEqual(errors.filter(e=>!e.includes('supabase')),[]);console.log('PASS: all 8 new experiences, earlier links, album persistence, drawing and music controls; mobile/desktop layout checks.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
