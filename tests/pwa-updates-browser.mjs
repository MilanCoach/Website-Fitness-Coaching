import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const worker=await readFile(new URL('../assets/pwa/sw.js',import.meta.url),'utf8'),updater=await readFile(new URL('../assets/pwa/update.js',import.meta.url),'utf8');
let version='one',broken=false,legacy=false;
const server=createServer((request,response)=>{
 const path=new URL(request.url,'http://localhost').pathname;
 const send=(type,body,status=200)=>{response.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});response.end(body);};
 if(path==='/sw.js')return send('text/javascript',worker.replace('__PWA_BUILD__',version).replace('__PWA_ASSETS__',JSON.stringify(['/','/client','/assets/update.js','/assets/style.css',...(broken?['/missing.js']:[])])));
 if(path==='/assets/update.js')return send('text/javascript',updater);
 if(path==='/assets/style.css')return send('text/css',':root{--release:'+version+'}');
 if(path==='/api/private')return send('application/json','{"private":true}');
 if(!['/','/client'].includes(path))return send('text/plain','Not found',404);
 send('text/html',`<!doctype html><html><head><link rel="stylesheet" href="/assets/style.css"></head><body><h1>${version}</h1><label>Draft<input id="draft"></label><script type="module">
 sessionStorage.loads=String(Number(sessionStorage.loads||0)+1);
 ${legacy?"navigator.serviceWorker.register('/sw.js');":`import {createPWAUpdater} from '/assets/update.js';window.busy=false;window.updates=createPWAUpdater({ready:true,canReload:()=>!window.busy,idleMs:250,checkMs:400,retryMs:100,minCheckMs:200});`}
 </script></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://localhost:'+server.address().port;
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']}),errors=[];
try{
 const context=await browser.newContext(),page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
 await context.addCookies([{name:'mg_client',value:'unchanged-session',url:origin,httpOnly:true}]);
 await page.goto(origin);await page.waitForFunction(()=>navigator.serviceWorker.controller);await page.waitForTimeout(600);
 assert.equal(await page.evaluate(()=>sessionStorage.loads),'1','First installation must not reload the app');
 await page.locator('#draft').fill('Keep this unfinished text');version='two';
 await page.evaluate(()=>window.updates.check({force:true}));await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
 await page.waitForTimeout(700);assert.equal(await page.locator('h1').textContent(),'one');assert.equal(await page.locator('#draft').inputValue(),'Keep this unfinished text');
 assert.ok((await page.evaluate(()=>caches.keys())).includes('mg-coaching-public-one'));
 await page.locator('#draft').blur();await page.waitForFunction(()=>document.querySelector('h1').textContent==='two');
 assert.equal(await page.evaluate(()=>sessionStorage.loads),'2');assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--release').trim()),'two');
 assert.deepEqual(await page.evaluate(()=>caches.keys()),['mg-coaching-public-two']);
 assert.equal((await context.cookies()).find(cookie=>cookie.name==='mg_client').value,'unchanged-session');

 const second=await context.newPage();second.on('pageerror',error=>errors.push(error.message));await second.goto(origin);await second.waitForFunction(()=>!!window.updates);await second.evaluate(()=>window.busy=true);await page.bringToFront();version='three';
 await page.evaluate(()=>window.updates.check({force:true}));await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
 await page.waitForTimeout(800);assert.equal(await page.locator('h1').textContent(),'two');assert.equal(await second.locator('h1').textContent(),'two');assert.equal(await page.evaluate(()=>document.documentElement.inert),false);
 await second.evaluate(()=>window.busy=false);await page.waitForFunction(()=>document.querySelector('h1').textContent==='three');await second.waitForFunction(()=>document.querySelector('h1').textContent==='three');
 assert.equal(await page.evaluate(()=>sessionStorage.loads),'3');await second.close();

 version='four';await context.setOffline(true);await page.waitForTimeout(600);assert.equal(await page.locator('h1').textContent(),'three');
 await context.setOffline(false);await page.waitForFunction(()=>document.querySelector('h1').textContent==='four');
 broken=true;version='broken';await page.evaluate(()=>window.updates.check({force:true}));await page.waitForTimeout(1600);
 assert.equal(await page.locator('h1').textContent(),'four');assert.ok((await page.evaluate(()=>caches.keys())).includes('mg-coaching-public-four'));assert.ok(!(await page.evaluate(()=>caches.keys())).includes('mg-coaching-public-broken'));
 await page.evaluate(()=>fetch('/api/private'));assert.ok(!(await page.evaluate(async()=>{const cache=await caches.open('mg-coaching-public-four');return (await cache.keys()).map(request=>new URL(request.url).pathname);})).includes('/api/private'));
 await context.setOffline(true);await page.reload();assert.equal(await page.locator('h1').textContent(),'four');await context.close();broken=false;

 // The first corrected release cannot inject an updater into an already open
 // legacy document. Closing the old window activates its prepared replacement.
 const old=await browser.newContext(),oldPage=await old.newPage();legacy=true;version='legacy';await oldPage.goto(origin);await oldPage.waitForFunction(()=>navigator.serviceWorker.controller);
 legacy=false;version='migrated';await oldPage.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update();});await oldPage.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
 await oldPage.close();const migrated=await old.newPage();await migrated.goto(origin);await migrated.waitForFunction(()=>document.querySelector('h1').textContent==='migrated');await old.close();
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({ok:true,scenarios:['initial installation without reload','focused draft waits','one automatic reload','matching HTML and CSS','session cookie retained','another window can defer activation','all safe windows update','update after reconnect','failed release preserves installed version','private API excluded','offline reload','one-time migration from legacy cache']},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
