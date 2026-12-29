/* Browser end-to-end checks for the add-on; run against Netlify dev or a Deploy Preview. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const page=await context.newPage(),base=process.env.NB_URL||'http://127.0.0.1:8888',errors=[],bad=[];
 await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith(base))return route.continue();if(url.includes('@supabase/supabase-js'))return route.fulfill({contentType:'application/javascript',body:'window.supabase={createClient:()=>({})}'});return route.abort()});
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))bad.push(r.url())});
 page.on('dialog',d=>d.accept());
 const go=async path=>{await page.goto(base+path);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+path)};
 const click=async selector=>page.locator(selector).click(), visible=async selector=>page.locator(selector).waitFor({state:'visible'});
 await go('/');assert.equal(await page.locator('#surprises a.card').count(),3);assert.equal(await page.locator('#hidden-worlds a').count(),8);assert.equal(await page.locator('#birthday-journey a:not([hidden])').count(),7);assert.equal(await page.locator('#notebooks a').count(),3);
 await go('/seven-secrets');assert.equal(await page.locator('#gate-locks a').count(),7);assert.equal(await page.locator('#gate-bar').getAttribute('value'),'0');
 await go('/final-surprise');await visible('#final-locked');assert(!(await page.locator('#final-stage').isVisible()));
 await go('/special-moment');assert.equal(await page.locator('#moment-target').inputValue(),'2026-10-26T00:00');if(await page.locator('#moment-finish').isVisible())assert.equal(await page.locator('#moment-final-link').getAttribute('href'),'/seven-secrets');
 await go('/time-machine');await click('#clock-open');await visible('#time-portals');for(let i=0;i<3;i++){await click('[data-portal="'+i+'"]');await visible('#portal-message')}await click('#clock-close');
 await go('/mood-letters');for(let i=0;i<4;i++){await click('[data-mood="'+i+'"]');await visible('#mood-message');assert(await page.locator('#mood-text').innerText());await click('#mood-close');await page.locator('#mood-message').waitFor({state:'hidden'})}
 for(const [route,selector,message] of [['/moon-wishes','#moon-next','#moon-message'],['/mahdieh-constellation','[data-constellation]','#constellation-message']]){await go(route);const values=new Set();for(let i=0;i<4;i++){await (route==='/moon-wishes'?page.locator(selector):page.locator(selector).nth(i)).click();values.add(await page.locator(message).innerText())}assert.equal(values.size,4)}
 await go('/living-memories');await page.locator('#living-upload-btn:not([disabled])').waitFor();await page.locator('#living-upload').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0e0AAAAASUVORK5CYII=','base64')});await page.locator('[data-frame="0"] img').waitFor();await click('#living-zoom');await visible('#living-dialog');await click('#living-dialog-close');await click('#living-next');await click('#living-next');
 await go('/living-memories');await page.locator('[data-frame="0"] img').waitFor();await click('#living-remove');await page.locator('[data-frame="0"] img').waitFor({state:'hidden'});
 for(const path of ['/golden-letter','/golden-heart','/birthday-candle']){await go(path);await click('#object-trigger');await visible('#reveal-message')}
 for(const path of ['/mahdieh-sky','/butterfly-garden']){await go(path);for(let i=0;i<4;i++)await click('[data-discover="'+i+'"]')}
 await go('/memory-album');await click('#album-open');await click('#album-next');await click('#album-next');await go('/seven-secrets');assert.equal(await page.locator('#gate-bar').getAttribute('value'),'6');assert(!(await page.locator('#gate-enter').isVisible()));
 await go('/mystery-gift');await click('#object-trigger');await visible('#gift-reveal');await click('#gift-next');await click('#gift-next');
 await go('/seven-secrets');assert.equal(await page.locator('#gate-bar').getAttribute('value'),'7');await visible('#gate-enter');await page.reload();await visible('#gate-enter');await click('#gate-enter');await click('#final-open');await visible('#final-message');await click('#final-replay');assert(!(await page.locator('#final-message').isVisible()));
 await page.setViewportSize({width:1440,height:900});await go('/mahdieh-constellation');await go('/seven-secrets');
 assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);console.log('PASS all eight added experiences, previous seven real completion interactions, direct route guard, date, photo persistence, mobile and desktop layout');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
