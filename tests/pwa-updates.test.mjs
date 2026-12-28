import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {MessageChannel} from 'node:worker_threads';

const origin='https://app.example',template=await readFile(new URL('../assets/pwa/sw.js',import.meta.url),'utf8');
function worker({clients=[],current=()=>clients,failInstall=false,network=async()=>{throw new Error('Unexpected fetch');}}={}){
 const events=new Map(),deleted=[],requests=[],messages=[],puts=[],names=new Set(['mg-coaching-public-old','private-other-cache']);let skipped=0,claimed=0;
 class PublicRequest extends Request{constructor(input,options){super(new URL(input,origin),options);}}
 const source=template.replace('__PWA_BUILD__','new').replace('__PWA_ASSETS__',JSON.stringify(['/','/assets/pwa/entry.js']));
 vm.runInNewContext(source,{URL,Request:PublicRequest,Set,Promise,MessageChannel,
  setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,30)),clearTimeout,
  self:{location:{origin},addEventListener:(type,fn)=>events.set(type,fn),skipWaiting:async()=>{skipped++;},clients:{matchAll:async()=>current(),claim:async()=>{claimed++;}}},
  caches:{open:async name=>{names.add(name);return {addAll:async list=>{requests.push(...list);if(failInstall)throw new Error('Missing asset');},match:async()=>new Response('Installed release'),put:async(...args)=>puts.push(args)};},keys:async()=>[...names],delete:async name=>{deleted.push(name);names.delete(name);}},fetch:network});
 const dispatch=async(type,extra={})=>{let work;events.get(type)({waitUntil:value=>work=value,...extra});await work;};
 return {events,deleted,requests,names,messages,puts,dispatch,get skipped(){return skipped;},get claimed(){return claimed;}};
}
function client(id,safe=true){return {id,url:origin+'/',messages:[],postMessage(message,ports){this.messages.push(message.type);if(ports){if(safe!==null)ports[0].postMessage({safe});ports[0].close();}}};}

test('a failed release leaves the active offline cache and unrelated storage intact',async()=>{
 const f=worker({failInstall:true});await assert.rejects(f.dispatch('install'),/Missing asset/);
 assert.deepEqual(f.deleted,['mg-coaching-public-new']);assert.ok(f.names.has('mg-coaching-public-old'));assert.ok(f.names.has('private-other-cache'));
 assert.ok(f.requests.every(request=>request.cache==='reload'&&request.credentials==='omit'));assert.equal(f.skipped,0);
});

test('an installed release waits for every window, then claims clients and removes only old public caches',async()=>{
 const a=client('a'),b=client('b'),f=worker({clients:[a,b]});await f.dispatch('install');assert.equal(f.skipped,0);
 await f.dispatch('message',{source:a,data:{type:'MG_ACTIVATE_UPDATE'}});assert.equal(f.skipped,1);
 await f.dispatch('activate');assert.equal(f.claimed,1);assert.deepEqual(f.deleted,['mg-coaching-public-old']);assert.ok(f.names.has('private-other-cache'));
});

for(const state of [false,null])test('an editing or older unresponsive window prevents activation: '+state,async()=>{
 const a=client('a'),b=client('b',state),f=worker({clients:[a,b]});await f.dispatch('message',{source:a,data:{type:'MG_ACTIVATE_UPDATE'}});
 assert.equal(f.skipped,0);assert.ok(a.messages.includes('MG_UPDATE_RELEASE'));assert.ok(b.messages.includes('MG_UPDATE_RELEASE'));assert.deepEqual(f.deleted,[]);
});

test('opening another window during preparation cancels the switch',async()=>{
 const a=client('a'),b=client('b');let scans=0;
 const f=worker({clients:[a],current:()=>++scans===1?[a]:[a,b]});await f.dispatch('message',{source:a,data:{type:'MG_ACTIVATE_UPDATE'}});assert.equal(f.skipped,0);
});

test('private APIs and foreign origins never enter the public cache',()=>{
 const f=worker();
 for(const [method,url]of [['GET',origin+'/api/onboarding/client/bootstrap'],['POST',origin+'/'],['GET','https://other.example/']]){
  let intercepted=false;f.events.get('fetch')({request:new Request(url,{method}),respondWith:()=>intercepted=true});assert.equal(intercepted,false);
 }
});

test('interface retries bypass HTTP caching without overwriting the installed release',async()=>{
 const network=[],f=worker({network:async(request,options)=>{network.push(options);return new Response('Fresh complete module');}});
 let result;f.events.get('fetch')({request:new Request(origin+'/assets/pwa/entry.js'),respondWith:promise=>result=promise});assert.equal(await (await result).text(),'Installed release');assert.equal(network.length,0);
 f.events.get('fetch')({request:new Request(origin+'/assets/pwa/entry.js?mg-interface=1'),respondWith:promise=>result=promise});assert.equal(await (await result).text(),'Fresh complete module');assert.equal(network[0].cache,'reload');assert.equal(f.puts.length,0);
});
