import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {bookingManagementPage} from '../server/booking-page.js';
import {bookingVerificationPage} from '../server/booking-verification-page.js';

const root=fileURLToPath(new URL('../dist/',import.meta.url));
const output=process.env.QA_OUTPUT||fileURLToPath(new URL('../../public-design-qa/',import.meta.url));
await mkdir(output,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff':'font/woff','.webp':'image/webp','.json':'application/json'};
const requests=[],errors=[];
const start=new Date(Date.now()+86400000); start.setHours(12,0,0,0);
const slots=[start.toISOString(),new Date(start.getTime()+3600000).toISOString()];
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  let data={}; if(req.method==='POST'){let s='';for await(const chunk of req)s+=chunk;data=JSON.parse(s||'{}');requests.push({path:url.pathname,data,id:req.headers['idempotency-key']});}
  const json=(body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
  if(url.pathname==='/api/security-config')return json({siteKey:'fixture-site-key'});
  if(url.pathname==='/api/availability')return json({slots,timeZone:'Europe/Berlin',durationMinutes:25,windowStart:url.searchParams.get('start'),windowEnd:url.searchParams.get('end')});
  if(url.pathname==='/api/booking/hold')return json({ok:true,holdToken:data.holdToken,expiresAt:Date.now()+900000});
  if(url.pathname==='/api/book')return json({ok:true,emailVerificationRequired:true},202);
  if(url.pathname==='/api/booking/manage')return json({ok:true,state:'active',remaining:3,booking:{name:'Alex Example',email:'alex@example.com',start:slots[0],timeZone:'Europe/Berlin',contactMethod:'video'}});
  if(url.pathname==='/api/booking/preview')return json({ok:true,confirmed:false,summary:{name:'Alex Example',email:'alex@example.com',start:slots[0],timeZone:'Europe/Berlin',contactMethod:'video'}});
  if(url.pathname.startsWith('/api/'))return json({ok:true});
  if(url.pathname==='/call/reschedule'||url.pathname==='/call/verify'){
    const response=url.pathname==='/call/verify'?bookingVerificationPage():bookingManagementPage('guest');
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());return;
  }
  const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(root)){res.writeHead(404);res.end();return;}
  try{const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--use-gl=angle','--use-angle=swiftshader']});
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',timezoneId:'Europe/Berlin'});
await context.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'text/javascript',body:'window.__widgets=[];window.turnstile={render:(slot,opts)=>{window.__widgets.push(opts);return window.__widgets.length-1},execute:id=>queueMicrotask(()=>window.__widgets[id].callback("fixture-token-"+id)),remove:()=>{}};'}));
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const details=async()=>{await page.goto(origin+'/application.html');await page.locator('[name=name]').first().fill('Alex Example');await page.locator('[name=email]').first().fill('alex@example.com');await page.getByRole('button',{name:'Choose how we talk',exact:true}).click();};
try{
  await page.goto(origin);await page.locator('#offer').scrollIntoViewIfNeeded();
  assert.equal(await page.locator('#offer-app-title').textContent(),'Try out the app');
  assert.equal(await page.locator('.offer-app-invitation').count(),0);
  const folds=page.locator('.offer-service-details details');
  await folds.nth(0).locator('summary').click();await folds.nth(1).locator('summary').click();
  assert.equal(await page.locator('.offer-service-details details[open]').count(),1);
  assert.equal(await folds.nth(1).getAttribute('open'),'');
  await page.locator('[data-snippet-question=gym]').click();assert.match(await page.locator('#snippet-answer').textContent(),/equipment/);
  assert.equal(await page.locator('.reading-text .reading-lead').count(),2);
  await page.locator('.app-phone').scrollIntoViewIfNeeded();
  const app=page.frameLocator('#offer-app');await app.getByRole('button',{name:'Training',exact:true}).waitFor();
  assert.equal(await app.locator('body').evaluate(()=>innerWidth),390);
  assert.equal(await app.locator('body').evaluate(()=>innerHeight),844);
  const initialScroll=await app.locator('#portal').evaluate(e=>({content:e.scrollHeight,viewport:e.clientHeight}));
  assert.ok(initialScroll.content<=initialScroll.viewport+2,'Training overview has no unnecessary inner scroll');
  await app.getByRole('button',{name:'Nutrition',exact:true}).click();await app.locator('.nut-home').waitFor();
  await app.getByRole('button',{name:'Training',exact:true}).click();await app.getByText('Full body A',{exact:true}).click();
  assert.ok(await app.getByText('Chest press (machine)',{exact:true}).count()>0);
  await page.locator('[data-reset-offer-app]').click();await app.getByText('Full body B',{exact:true}).waitFor();
  await page.locator('#offer').screenshot({path:output+'/offer-desktop.png'});
  await page.locator('#begin').click();await page.locator('#sample-weight').waitFor();await page.locator('#sample-weight button').click();assert.equal(await page.locator('body').getAttribute('data-side'),'coach');
  for(const width of [1440,1024,820,760,390,320]){
    await page.setViewportSize({width,height:900});await frame();assert.ok(await fits(),'Homepage fits at '+width);
    const phone=await page.locator('.app-phone').boundingBox();assert.ok(phone.height<800,'Complete phone fits the available screen height');
  }
  await page.locator('#offer').screenshot({path:output+'/offer-mobile.png'});
  await page.locator('#start').screenshot({path:output+'/getting-started-mobile.png'});
  await page.locator('#footer').screenshot({path:output+'/footer-mobile.png'});
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('.mg-theme-trigger').click();await page.locator('[data-theme-choice=light]').click();assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await page.reload();assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await page.locator('.mg-theme-trigger').click();await page.locator('[data-theme-choice=dark]').click();
  await page.locator('[data-contact-preview]').first().click();
  await page.locator('#contact-name').fill('Alex Example');await page.locator('#contact-email').fill('alex@example.com');await page.locator('#contact-message').fill('A test question about coaching.');await page.locator('#contact-form [type=submit]').click();
  await page.getByText('Message sent. I’ll reply to alex@example.com.').waitFor();await page.locator('[data-close-contact]').click();
  assert.equal(requests.filter(r=>r.path==='/api/contact').length,1);
  await page.locator('#newsletter-email').fill('alex@example.com');await page.locator('#newsletter-submit').click();await page.locator('#newsletter-form[data-state=success]').waitFor();
  assert.equal(requests.filter(r=>r.path==='/api/newsletter').length,1);
  for(const file of ['faq.html','privacy-policy.html','legal-notice.html']){
    await page.goto(origin+'/'+file);await page.screenshot({path:output+'/'+file+'.png'});
    for(const width of [1440,390,320]){await page.setViewportSize({width,height:900});await frame();assert.ok(await fits(),file+' fits at '+width);}
  }
  await page.goto(origin+'/privacy-policy.html');assert.equal(await page.locator('.privacy-overview').getAttribute('open'),'');assert.match(await page.locator('#privacy-rights').textContent(),/Right to object/);assert.match(await page.locator('#coaching-document-privacy').textContent(),/90 days after coaching ends/);await page.locator('input[type=search]').fill('newsletter');assert.ok(await page.locator('.faq-question:visible').count()>0);
  await page.goto(origin+'/faq.html');await page.locator('input[type=search]').fill('zznonexistent');assert.ok(await page.locator('.faq-empty').isVisible());await page.locator('[data-action=reset-search]').click();assert.equal(await page.locator('.faq-question:visible').count(),16);
  await page.setViewportSize({width:1440,height:1000});
  await details();await page.locator('[data-format-direct=video]').click();await page.locator('.calendar-time-button').first().click();await page.locator('[data-book-button]').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('[data-book-button]').disabled);await page.locator('[data-book-button]').click();await page.locator('#introduction-result-title').waitFor();
  assert.equal(await page.locator('#introduction-result-title').textContent(),'One more small step.');
  assert.ok(await page.locator('#introduction-result-note').textContent().then(s=>s.includes('within one hour')));
  const booked=requests.find(r=>r.path==='/api/book');assert.equal(booked.data.contactMethod,'video');assert.ok(booked.data.holdToken);assert.ok(booked.id);assert.equal(booked.data.turnstileToken.startsWith('fixture-token-'),true);
  await page.screenshot({path:output+'/booking-confirmation.png'});
  await details();await page.locator('[data-format-direct=audio]').click();await page.locator('#introduction-audio-phone').fill('+49 151 23456789');await page.locator('.calendar-time-button').first().click();await page.waitForFunction(()=>!document.querySelector('[data-book-button]').disabled);await page.locator('[data-book-button]').click();await page.locator('#introduction-result-title').waitFor();assert.equal(requests.filter(r=>r.path==='/api/book').at(-1).data.contactMethod,'whatsapp_audio');
  await details();await page.locator('[data-format-direct=messaging]').click();await page.locator('[data-form=messaging] [name=phone]').fill('+49 151 23456789');await page.locator('[data-form=messaging] [name=goals]').fill('A routine that fits around work.');await page.locator('[data-form=messaging] [type=submit]').click();await page.locator('#introduction-result-title').waitFor();assert.equal(await page.locator('#introduction-result-title').textContent(),'Your request is received.');
  assert.equal(requests.filter(r=>r.path==='/api/application').length,1);
  await page.goto(origin+'/application.html');await page.getByRole('button',{name:'Choose how we talk',exact:true}).click();assert.equal(await page.locator('[data-introduction-stage=details]').isVisible(),true);assert.ok(await page.locator('[aria-invalid=true]').count()>0);
  await page.goto(origin+'/call/reschedule#token='+'a'.repeat(64));await page.locator('#booking-editor').waitFor();assert.equal(await page.locator('#reschedule-editor').isVisible(),false);await page.getByRole('button',{name:'Change the time',exact:true}).click();assert.ok(await page.locator('#reschedule-editor').isVisible());
  await page.screenshot({path:output+'/manage.png'});
  await page.goto(origin+'/call/verify#token='+'a'.repeat(64));await page.locator('#verify-booking:not([disabled])').waitFor();await page.screenshot({path:output+'/verify.png'});
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,checks:['Phone viewport and natural scrolling','App training, nutrition and reset','Exclusive offer accordion','Requested copy and second text block','Hero interaction','Six responsive widths','Theme persistence','Real contact/newsletter endpoints','FAQ/privacy search','Video/audio/messaging with validation, holds and confirmation','Guest management and verification'],screenshots:output}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
