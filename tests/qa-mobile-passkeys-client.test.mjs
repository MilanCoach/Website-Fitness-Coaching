import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,stat,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {prepareQAClient,qaTargets} from '../scripts/qa/mobile-passkeys/supervised-client.mjs';
import {createQATabs} from '../scripts/qa/mobile-passkeys/supervised-browser.mjs';

const browserTest=process.env.QA_BROWSER_TESTS==='1'?test:test.skip;

test('sandbox QA uses the dedicated app and administrator hosts',()=>{
 assert.deepEqual(qaTargets('https://sandbox.milangrubor.com'),{public:'https://sandbox.milangrubor.com',admin:'https://sandbox.admin.milangrubor.com/',client:'https://sandbox.app.milangrubor.com/'});
 assert.deepEqual(qaTargets('http://127.0.0.1:8888'),{public:'http://127.0.0.1:8888',admin:'http://127.0.0.1:8888/admin',client:'http://127.0.0.1:8888/app/'});
 assert.throws(()=>qaTargets('https://milangrubor.com'));
 assert.throws(()=>qaTargets('https://sandbox.milangrubor.com.example.invalid'));
});

test('native desktop mode leaves authenticators and emulation alone',async()=>{
 const calls=[];
 const client=await prepareQAClient({newCDPSession:async()=>({send:async name=>{calls.push(name);},detach:async()=>calls.push('detach')})},{},{mobile:false});
 assert.deepEqual(await client.status(),{mobile:false,virtualPasskeys:false,credentialCount:null,events:[]});
 await client.restore();assert.deepEqual(calls,['detach']);
});

test('virtual mode refuses to start without a persistent private credential file',async()=>{
 await assert.rejects(prepareQAClient({newCDPSession:async()=>assert.fail('Validation must run before attaching')},{},{virtualPasskeys:true}),/private QA credential file/);
});

const fixture=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local WebAuthn QA fixture</title><button id="register">Create test key</button><button id="login">Sign in</button><output id="result"></output><script>
const out=document.querySelector('#result');
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
document.querySelector('#register').onclick=async()=>{try{
 const credential=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rp:{name:'MG QA fixture'},user:{id:new Uint8Array([1,2,3]),name:'qa@example.invalid',displayName:'QA fixture'},pubKeyCredParams:[{type:'public-key',alg:-7}],authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'},timeout:5000,attestation:'none'}});
 localStorage.setItem('qaCredentialId',encode(credential.rawId));out.textContent='registered';
}catch(error){out.textContent=error.name+': '+error.message;}};
document.querySelector('#login').onclick=async()=>{try{
 const credential=await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),userVerification:'required',timeout:5000}});
 if(encode(credential.rawId)!==localStorage.getItem('qaCredentialId'))throw Error('Different credential');
 if(!(new Uint8Array(credential.response.authenticatorData)[32]&4))throw Error('User verification missing');
 out.textContent='signed in';
}catch(error){out.textContent=error.name+': '+error.message;}};
</script>`;

browserTest('client phone emulation supports real WebAuthn registration, reload and a new QA target with the saved key',async t=>{
 const {chromium}=await import('playwright-core');
 const directory=await mkdtemp(path.join(os.tmpdir(),'mg-qa-passkeys-'));
 const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');res.end(fixture);});
 let browser,device,nextDevice;
 t.after(async()=>{await device?.restore().catch(()=>{});await nextDevice?.restore().catch(()=>{});await browser?.close();await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true});});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://localhost:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'})});
 const {context,tabs,setWidth,restore}=await createQATabs(browser,{clientMobile:true});
 await tabs.admin.goto(base);
 const originalAgent=await tabs.admin.evaluate(()=>navigator.userAgent);
 const originalAuthenticator=await tabs.admin.evaluate(()=>PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
 const credentialFile=path.join(directory,'private','virtual-passkeys.json');
 device=await prepareQAClient(context,tabs.client,{virtualPasskeys:true,credentialFile});
 await tabs.client.goto(base);
 assert.equal(await tabs.client.evaluate(()=>navigator.userAgentData.mobile),true,'Mobile Client Hints must agree with the phone user agent');
 assert.match(await tabs.client.evaluate(()=>navigator.userAgent),/Android.*Mobile/);
 assert.equal(await tabs.client.evaluate(()=>navigator.maxTouchPoints),5);
 assert.equal(await tabs.client.evaluate(()=>innerWidth),390);
 assert.equal(await tabs.admin.evaluate(()=>navigator.userAgent),originalAgent);
 assert.equal(await tabs.admin.evaluate(()=>PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()),originalAuthenticator);
 await setWidth(tabs.client,320);assert.equal(await tabs.client.evaluate(()=>innerWidth),320);
 const clickAndWait=async(page,id,expected)=>{
  await page.locator('#'+id).click();
  await page.waitForFunction(()=>document.querySelector('#result').textContent!=='',{timeout:10000});
  assert.equal(await page.locator('#result').textContent(),expected);
 };
 await clickAndWait(tabs.client,'register','registered');
 await device.flush();
 let state=await device.status();assert.equal(state.credentialCount,1);assert.ok(state.events.some(event=>event.type==='credentialAdded'));
 assert.doesNotMatch(JSON.stringify(state),/privateKey|credentialId|userHandle/,'Diagnostics must not contain credential secrets');
 await tabs.client.reload();await clickAndWait(tabs.client,'login','signed in');
 await device.flush();
 state=await device.status();assert.ok(state.events.some(event=>event.type==='credentialAsserted'));
 const stored=JSON.parse(await readFile(credentialFile,'utf8'));
 assert.equal(stored.credentials.length,1);assert.ok(stored.credentials[0].privateKey);
 assert.equal((await stat(credentialFile)).mode&0o777,0o600);
 await device.restore();device=undefined;
 assert.equal(await tabs.client.evaluate(()=>navigator.userAgent),originalAgent,'Stopping the recorder must clear its user-agent override');
 const next=await context.newPage();
 nextDevice=await prepareQAClient(context,next,{virtualPasskeys:true,credentialFile});
 assert.equal((await nextDevice.status()).credentialCount,1,'A newly opened target must import the saved QA key');
 await next.goto(base);await clickAndWait(next,'login','signed in');
 await nextDevice.flush();
 const reused=JSON.parse(await readFile(credentialFile,'utf8'));
 assert.equal(reused.credentials[0].credentialId,stored.credentials[0].credentialId);
 assert.ok(reused.credentials[0].signCount>stored.credentials[0].signCount);
 await nextDevice.restore();nextDevice=undefined;
 const corrupt=path.join(directory,'private','corrupt.json');await writeFile(corrupt,'invalid private store');
 await assert.rejects(prepareQAClient(context,next,{mobile:false,virtualPasskeys:true,credentialFile:corrupt}),/has not been overwritten/);
 assert.equal(await readFile(corrupt,'utf8'),'invalid private store');
 await restore();
});
