import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {connectQABrowser,createQATabs} from '../scripts/qa/mobile-passkeys/supervised-browser.mjs';

const browserTest=process.env.QA_BROWSER_TESTS==='1'?test:test.skip;

test('default connection preserves Chrome settings and never launches a fresh profile',async()=>{
 const calls=[];const attachedBrowser={};
 const chromium={
  async connectOverCDP(endpoint,options){calls.push({kind:'attach',endpoint,options});return attachedBrowser;},
  async launch(){assert.fail('The default command must not launch another Chrome profile');},
 };
 const result=await connectQABrowser(chromium);
 assert.equal(result.browser,attachedBrowser);assert.equal(result.attached,true);
 assert.equal(calls.length,1);assert.equal(calls[0].endpoint,'chrome');
 assert.equal(calls[0].options.noDefaults,true,'Attaching must preserve existing download and media settings');
 assert.equal(calls[0].options.timeout,60000,'Connection approval needs time without silently launching a substitute');
});

test('a fresh profile is launched only with the explicit freshProfile option',async()=>{
 let launches=0;const freshBrowser={};
 const chromium={
  async connectOverCDP(){assert.fail('Explicit fresh-profile mode must not attach to personal Chrome');},
  async launch(options){launches++;assert.equal(options.headless,true);assert.equal(options.executablePath,'/fixture/chrome');return freshBrowser;},
 };
 const result=await connectQABrowser(chromium,{freshProfile:true,headless:true,executablePath:'/fixture/chrome'});
 assert.equal(launches,1);assert.equal(result.browser,freshBrowser);assert.equal(result.attached,false);
});

browserTest('attachment reuses profile state and leaves personal tabs and Chrome alive on disconnect',async t=>{
 const {chromium}=await import('playwright-core');
 const folder=await mkdtemp(path.join(os.tmpdir(),'mg-qa-existing-profile-'));
 const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.end('<!doctype html><title>Local Chrome attachment fixture</title><p style="font-family:Arial,sans-serif">Private fixture</p>');
 });
 let fixture,connection,runner,runnerDone;
 t.after(async()=>{
  if(runner&&runner.exitCode===null&&runner.signalCode===null){runner.kill('SIGTERM');await runnerDone;}
  await connection?.close().catch(()=>{});
  await fixture?.close().catch(()=>{});
  await new Promise(resolve=>server.close(resolve));
  await rm(folder,{recursive:true,force:true});
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const base='http://127.0.0.1:'+server.address().port;
 fixture=await chromium.launchPersistentContext(folder,{
  headless:true,
  handleSIGINT:false,
  handleSIGTERM:false,
  args:['--remote-debugging-port=0'],
  ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'}),
 });
 const personal=fixture.pages()[0]||await fixture.newPage();
 await personal.goto(base+'/personal-tab');
 await personal.evaluate(()=>{localStorage.setItem('personal-sentinel','keep-existing-profile');document.cookie='qa_sentinel=keep-existing-cookie; Path=/; SameSite=Lax';});
 const ownerBrowser=fixture.browser();const originalPages=fixture.pages().length;
 const [port,debuggerPath]=(await readFile(path.join(folder,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);
 assert.match(port,/^\d+$/);assert.match(debuggerPath,/^\/devtools\/browser\//);
 const endpoint='ws://127.0.0.1:'+port+debuggerPath;
 const connected=await connectQABrowser(chromium,{endpoint});
 connection=connected.browser;assert.equal(connected.attached,true);
 assert.equal(connection.contexts().length,1);
 const existing=connection.contexts()[0];
 const sentinel=existing.pages().find(page=>page.url()===base+'/personal-tab');
 assert.ok(sentinel,'The attachment must see the existing default profile, not a new isolated context');
 const {context,tabs,clientOffline,setWidth,restore}=await createQATabs(connection,{existing:true});
 assert.equal(context,existing);assert.equal(connection.contexts().length,1);
 assert.equal(context.pages().length,originalPages+4);
 await Promise.all(Object.entries(tabs).map(([name,page])=>page.goto(base+'/qa-'+name)));
 assert.equal(await tabs.admin.evaluate(()=>localStorage.getItem('personal-sentinel')),'keep-existing-profile');
 assert.match(await tabs.admin.evaluate(()=>document.cookie),/qa_sentinel=keep-existing-cookie/);
 const originalWidth=await tabs.client.evaluate(()=>innerWidth);
 await setWidth(tabs.client,390);
 assert.equal(await tabs.client.evaluate(()=>innerWidth),390);
 const fetchResult=page=>page.evaluate(async()=>{try{return (await fetch('/probe?at='+Date.now(),{cache:'no-store'})).ok;}catch{return false;}});
 await clientOffline(true);assert.equal(await fetchResult(tabs.client),false);
 assert.equal(await fetchResult(personal),true,'Taking the QA client offline must leave personal tabs online');
 assert.equal(await fetchResult(tabs.control),true,'QA controls must stay online');
 await restore();assert.equal(await fetchResult(tabs.client),true,'Disconnect cleanup must restore client networking');
 assert.equal(await tabs.client.evaluate(()=>innerWidth),originalWidth,'Disconnect cleanup must clear QA viewport emulation');
 await connection.close();connection=null;
 assert.equal(ownerBrowser.isConnected(),true,'Disconnecting the QA client must not terminate the user-owned Chrome');
 assert.equal(personal.isClosed(),false);assert.equal(personal.url(),base+'/personal-tab');
 assert.equal(await personal.evaluate(()=>localStorage.getItem('personal-sentinel')),'keep-existing-profile');
 assert.match(await personal.evaluate(()=>document.cookie),/qa_sentinel=keep-existing-cookie/);
 assert.equal(await fetchResult(personal),true);

 // Start the actual recorder after disconnecting a previous QA client. Old QA
 // tabs remain open, so this also detects accidental reuse of old named tabs.
 const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
 const controlPort=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
 const output=path.join(folder,'runner-artifacts');let logs='';
 runner=spawn(process.execPath,[path.join(root,'scripts/qa/mobile-passkeys/supervised.mjs'),'--no-open-sites','--out='+output],{
  cwd:root,env:{...process.env,QA_CDP_ENDPOINT:endpoint,QA_CONTROL_PORT:String(controlPort)},stdio:['ignore','pipe','pipe'],
 });
 runner.stdout.on('data',data=>logs+=data);runner.stderr.on('data',data=>logs+=data);
 runnerDone=new Promise(resolve=>runner.once('close',(code,signal)=>resolve({code,signal})));
 const controls='http://127.0.0.1:'+controlPort;let state;
 for(let attempt=0;attempt<100;attempt++){
  if(runner.exitCode!==null||runner.signalCode!==null)throw new Error('Attached runner exited: '+logs);
  try{const response=await fetch(controls+'/api/session');state=await response.json();if(state.ready)break;}catch{}
  await delay(100);
 }
 assert.equal(state?.ready,true,'Attached recorder must become ready even with previous QA tabs open: '+logs);
 assert.equal(state.attached,true);assert.equal(state.contextCount,1);
 assert.equal(state.tabCount,4,'The recorder counts its QA tabs, not personal or previous QA tabs');
 assert.equal(personal.isClosed(),false);assert.equal(await fetchResult(personal),true);
 runner.kill('SIGINT');const ended=await runnerDone;assert.equal(ended.code,0,logs);
 assert.equal(ownerBrowser.isConnected(),true,'Stopping the terminal command must leave the existing Chrome running');
 assert.equal(personal.isClosed(),false);
 assert.equal(await personal.evaluate(()=>localStorage.getItem('personal-sentinel')),'keep-existing-profile');
 const recorded=JSON.parse(await readFile(path.join(output,'session.json'),'utf8'));
 assert.ok(recorded.cases.every(row=>row.status==='not-run'),'Attaching is not proof of live application workflows');
});
