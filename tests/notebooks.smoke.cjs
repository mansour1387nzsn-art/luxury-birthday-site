// Run against a locally served public/ folder with pretty URLs:
// NB_URL=http://127.0.0.1:8765 node tests/notebooks.smoke.cjs
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox']});
 try {
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const page=await context.newPage();
 await page.route('**/*',route=>route.request().url().startsWith(process.env.NB_URL||'http://127.0.0.1:8765') && !route.request().url().endsWith('.mp3')?route.continue():route.abort());
 const errors=[];const missing=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('favicon.ico'))missing.push(r.url())});
 page.on('dialog',d=>d.accept());
 const go=async path=>{await page.goto((process.env.NB_URL||'http://127.0.0.1:8765')+path);if(path!=='/' && ['/memories','/daily-notes','/shared-wishes'].includes(path))await page.locator('#save-entry:not([disabled])').waitFor()};
 const text=async t=>page.locator('#entry-text').fill(t);
 const save=async()=>{await page.locator('#save-entry').click();await page.getByText('با موفقیت ذخیره شد.',{exact:true}).waitFor()};
 const layout=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),'mobile overflow');
 await go('/'); assert.equal(await page.locator('#notebooks a').count(),3); await page.locator('#notebooks').scrollIntoViewIfNeeded();await layout();
 for(const path of ['/snow','/hearts','/rose']){await go(path);assert.equal(await page.locator('canvas').count()>0,true);}
 await go('/memories'); await layout();
 await page.locator('#entry-title').fill('خاطره اول');await page.locator('#entry-date').fill('2025-01-02');await text('متن خاطره اول');
 await page.locator('#entry-photos').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0e0AAAAASUVORK5CYII=','base64')});
 await page.locator('#photo-preview img').waitFor();await save();
 await page.locator('#entry-title').fill('خاطره دوم');await page.locator('#entry-date').fill('2026-02-03');await text('متن خاطره دوم');await save();
 await go('/memories');
 assert.match(await page.locator('#entries article').first().innerText(),/خاطره دوم/);
 assert.equal(await page.locator('#entries article img').count(),1);
 await page.locator('#entries article').first().getByRole('button',{name:'ویرایش'}).click();await text('متن ویرایش شده');await save();
 await page.locator('#entries article').last().getByRole('button',{name:'حذف'}).click();await page.getByText('حذف شد.',{exact:true}).waitFor();
 assert.equal(await page.locator('#entries article').count(),1);
 await go('/daily-notes');await layout();await text('پیش نویس خیلی مهم');await page.getByText('پیش‌نویس ذخیره شد.',{exact:true}).waitFor();
 await go('/daily-notes');assert.equal(await page.locator('#entry-text').inputValue(),'پیش نویس خیلی مهم');
 await save();await text('نوشته دوم');await save();assert.equal(await page.locator('#entries article').count(),2);
 await page.locator('#entries article').first().getByRole('button',{name:'ویرایش'}).click();await text('ویرایش پیش نویس');await page.getByText('پیش‌نویس ذخیره شد.',{exact:true}).waitFor();await go('/daily-notes');assert.equal(await page.locator('#entry-text').inputValue(),'ویرایش پیش نویس');await save();
 assert.equal(await page.locator('#entries article').count(),2);await page.locator('#entries article').first().getByRole('button',{name:'حذف'}).click();await page.getByText('حذف شد.',{exact:true}).waitFor();assert.equal(await page.locator('#entries article').count(),1);
 await go('/shared-wishes');await layout();await text('سفر با هم');await save();await text('دیدن ستاره ها');await save();await page.locator('#entries input').first().check();await page.locator('#completed input:checked').waitFor();assert.equal(await page.locator('#wish-total').innerText(),'۲');assert.equal(await page.locator('#wish-done').innerText(),'۱');
 await go('/shared-wishes');assert.equal(await page.locator('#completed article').count(),1);await page.locator('#completed input').uncheck();await page.locator('#completed .nb-empty').waitFor();assert.equal(await page.locator('#wish-done').innerText(),'۰');
 await page.locator('#entries article').first().getByRole('button',{name:'ویرایش'}).click();await text('آرزوی ویرایش شده');await save();await page.locator('#entries article').first().getByRole('button',{name:'حذف'}).click();await page.getByText('حذف شد.',{exact:true}).waitFor();assert.equal(await page.locator('#wish-total').innerText(),'۱');
 await page.setViewportSize({width:1440,height:900});await go('/memories');await layout();await page.screenshot({path:'/tmp/nb-desktop.png'});
 await page.setViewportSize({width:390,height:844});await go('/shared-wishes');await page.screenshot({path:'/tmp/nb-mobile.png'});
 assert.deepEqual(missing,[]);assert.deepEqual(errors.filter(e=>!e.includes('supabase')) ,[]);
 console.log('PASS: navigation, previous experiences, responsive layout, photo persistence, ordering, CRUD, draft recovery, wish completion and counters');
 } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
