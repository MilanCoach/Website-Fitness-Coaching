import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,access,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createQATabs} from '../scripts/qa/supervised-browser.mjs';

const browserTest=process.env.QA_BROWSER_TESTS==='1'?test:test.skip;
const launchOptions={headless:process.env.QA_HEADED_TEST!=='1',...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'})};
async function listen(server){await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return server.address().port;}

browserTest('four QA tabs share one context and offline affects only the client',async t=>{
 const {chromium}=await import('playwright-core');const browser=await chromium.launch(launchOptions);t.after(()=>browser.close());
 const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');res.end('<title>QA local fixture</title><p>Local fixture</p>');});
 const port=await listen(server);t.after(()=>new Promise(resolve=>server.close(resolve)));const base='http://127.0.0.1:'+port;
 const {context,tabs,clientOffline}=await createQATabs(browser);
 await Promise.all(Object.values(tabs).map(page=>page.goto(base)));
 assert.equal(browser.contexts().length,1);assert.equal(context.pages().length,4);
 for(const page of Object.values(tabs))assert.equal(page.context(),context);
 // A headless shell has virtual windows per target; check physical window IDs only in a headed run.
 if(process.env.QA_HEADED_TEST==='1'){const ids=[];for(const page of Object.values(tabs)){const cdp=await context.newCDPSession(page);ids.push((await cdp.send('Browser.getWindowForTarget')).windowId);await cdp.detach();}assert.equal(new Set(ids).size,1);}
 await clientOffline(true);
 const fetchResult=page=>page.evaluate(async()=>{try{return (await fetch('/probe?at='+Date.now(),{cache:'no-store'})).ok;}catch{return false;}});
 assert.equal(await fetchResult(tabs.client),false);
 for(const name of ['admin','mail','control'])assert.equal(await fetchResult(tabs[name]),true,name+' must stay online');
 await clientOffline(false);assert.equal(await fetchResult(tabs.client),true);
});

browserTest('real runner reuses an active session and the report tab',async t=>{
 const folder=await mkdtemp(path.join(os.tmpdir(),'mg-qa-single-window-'));t.after(()=>rm(folder,{recursive:true,force:true}));
 const probe=createServer();const port=await listen(probe);await new Promise(resolve=>probe.close(resolve));
 const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
 const script=path.join(root,'scripts/qa/supervised.mjs');const firstOut=path.join(folder,'first'),secondOut=path.join(folder,'second');
 const env={...process.env,QA_CONTROL_PORT:String(port)};let logs='';
 const first=spawn(process.execPath,[script,'--fresh-profile','--headless','--no-open-sites','--out='+firstOut],{cwd:root,env,stdio:['ignore','pipe','pipe']});
 first.stdout.on('data',data=>logs+=data);first.stderr.on('data',data=>logs+=data);
 const finished=new Promise(resolve=>first.on('close',code=>resolve(code)));
 t.after(async()=>{if(first.exitCode===null){first.kill('SIGINT');await finished;}});
 const base='http://127.0.0.1:'+port;let state;
 for(let attempt=0;attempt<100;attempt++){
  if(first.exitCode!==null)throw new Error('Runner exited: '+logs);
  try{const response=await fetch(base+'/api/session');state=await response.json();if(state.ready)break;}catch{}
  await delay(100);
 }
 assert.equal(state?.ready,true,'Runner must become ready: '+logs);assert.equal(state.contextCount,1);assert.equal(state.tabCount,4);
 const {chromium}=await import('playwright-core'),controlBrowser=await chromium.launch(launchOptions);t.after(()=>controlBrowser.close());
 const controls=await controlBrowser.newPage(),pageErrors=[];controls.on('pageerror',error=>pageErrors.push(error.message));await controls.goto(base);
 await controls.waitForFunction(()=>document.querySelector('#steps').textContent.length>0&&document.querySelector('#expected').textContent.includes('Pass requires:'));
 await controls.locator('#case').selectOption('training');await controls.locator('#notes').fill('Local recorder controls fixture.');
 await controls.locator('[data-action=result][data-status=failed]').click();await controls.waitForFunction(()=>document.querySelector('#result').textContent.includes('Recorded: failed'));
 assert.equal((await(await fetch(base+'/api/session')).json()).ready,true);
 await controls.locator('[data-action=result][data-status=not-run]').click();await controls.waitForFunction(()=>document.querySelector('#result').textContent.includes('Recorded: not-run'));
 await controls.locator('#target').selectOption('client');await controls.locator('[data-action=width][data-width="390"]').click();
 await controls.waitForFunction(()=>document.querySelector('#result').textContent.includes('client viewport verified at 390px'));
 assert.deepEqual(pageErrors,[],'The rendered recorder controls must execute without browser script errors');
 const action=async body=>{const response=await fetch(base+'/action',{method:'POST',headers:{Origin:base,'Content-Type':'application/json','X-QA-Control':state.nonce},body:JSON.stringify(body)});assert.equal(response.status,200,await response.text());};
 await action({action:'report'});await action({action:'report'});
 state=await(await fetch(base+'/api/session')).json();assert.equal(state.tabCount,5,'Repeated report opens reuse its tab');
 await action({action:'offline'});assert.equal((await fetch(base+'/')).status,200,'Control page stays online');await action({action:'online'});
 const second=spawn(process.execPath,[script,'--fresh-profile','--headless','--no-open-sites','--out='+secondOut],{cwd:root,env,stdio:['ignore','pipe','pipe']});let secondLogs='';second.stdout.on('data',data=>secondLogs+=data);second.stderr.on('data',data=>secondLogs+=data);
 assert.equal(await new Promise(resolve=>second.on('close',resolve)),0,secondLogs);assert.match(secondLogs,/Reusing the existing QA window/);
 await assert.rejects(access(secondOut),'A repeat launch must not create another run directory');
 first.kill('SIGINT');assert.equal(await finished,0,logs);
 const result=JSON.parse(await readFile(path.join(firstOut,'session.json'),'utf8'));assert.ok(result.cases.every(row=>row.status==='not-run'),'A runner smoke test must not pass live app cases');
});
