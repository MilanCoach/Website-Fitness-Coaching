import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root=fileURLToPath(new URL('../dist/',import.meta.url));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
 if(!file.startsWith(root+path.sep)){res.writeHead(404);res.end();return;}
 try{const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes);}catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
const languages=['de','fr','sr','en'];let checks=0;
try{
 for(const name of ['index.html','application.html','faq.html','privacy-policy.html','legal-notice.html']){
  await page.goto(origin+'/'+name+'?lang=en');
  await page.waitForFunction(()=>window.MGPublicI18n?.language==='en');
  const original=await page.locator('main h1').first().textContent();
  await page.locator('#contact-name').evaluate(field=>field.value='Training');
  await page.locator('#contact-message').evaluate(field=>field.value='Save my own words: Breakfast, Training, Settings.');
  if(name==='application.html')await page.locator('#introduction-name').fill('Settings');
  for(const language of languages){
   await page.locator('.mg-language select').selectOption(language);
   await page.waitForFunction(language=>window.MGPublicI18n?.language===language,language);
   assert.equal(await page.locator('html').getAttribute('lang'),language==='sr'?'sr-Latn':language);
   assert.equal(await page.locator('.mg-language select option:disabled').count(),0);
   assert.equal(await page.locator('#contact-name').inputValue(),'Training');
   assert.equal(await page.locator('#contact-message').inputValue(),'Save my own words: Breakfast, Training, Settings.');
   if(name==='application.html')assert.equal(await page.locator('#introduction-name').inputValue(),'Settings');
   await page.setViewportSize({width:390,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${name} ${language}: page fits phone`);
   await page.setViewportSize({width:1440,height:1000});checks++;
  }
  assert.equal(await page.locator('main h1').first().textContent(),original,`${name}: English restored`);
  await page.reload();await page.waitForFunction(()=>window.MGPublicI18n?.language==='en');
 }
 await page.goto(origin+'/?lang=sr');await page.waitForFunction(()=>window.MGPublicI18n?.language==='sr');
 await page.locator('#offer-app').scrollIntoViewIfNeeded();
 const frame=page.frameLocator('#offer-app');
 await frame.locator('html').getAttribute('lang');
 await page.waitForFunction(()=>document.querySelector('#offer-app')?.contentDocument?.documentElement.lang==='sr-Latn');
 await page.locator('.mg-language select').selectOption('fr');
 await page.waitForFunction(()=>document.querySelector('#offer-app')?.contentDocument?.documentElement.lang==='fr');checks++;
 await page.goto(origin+'/faq.html?lang=de');await page.waitForFunction(()=>window.MGPublicI18n?.language==='de');
 await page.locator('input[type=search]').fill('Fitnessstudio');
 await page.waitForFunction(()=>[...document.querySelectorAll('.faq-question')].some(row=>!row.hidden&&row.textContent.includes('Fitnessstudio')));checks++;
 assert.deepEqual(errors,[],'No browser script errors');
 console.log(JSON.stringify({passed:true,languagePageChecks:checks,checks:['four selectors enabled','five public routes','visitor input preservation','Serbian Latin document tags','phone layouts','English round trip','reload persistence','iframe language synchronization','translated FAQ search']},null,2));
}finally{await context.close();await browser.close();await new Promise(resolve=>server.close(resolve));}
