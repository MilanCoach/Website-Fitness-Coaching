import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
test('offline cache contains the full module dependency graph and never intercepts private API data',async()=>{
 execFileSync(process.execPath,[new URL('../scripts/build.mjs',import.meta.url).pathname],{cwd:root,stdio:'pipe'});
 const events=new Map(),requests=[];class BrowserRequest extends Request{constructor(input,options){super(typeof input==='string'?new URL(input,'https://app.example/'):input,options);}};
 const source=await readFile(new URL('../dist/assets/pwa/sw.js',import.meta.url),'utf8');
 vm.runInNewContext(source,{self:{location:{origin:'https://app.example'},addEventListener:(name,callback)=>events.set(name,callback),clients:{claim:async()=>{}}},Request:BrowserRequest,URL,Set,caches:{open:async()=>({addAll:async items=>requests.push(...items),match:async()=>new Response('Public app shell'),put:async()=>{}}),keys:async()=>[]},fetch:async()=>{throw new Error('Unexpected network request');}});
 let installing;events.get('install')({waitUntil:promise=>installing=promise});await installing;
 const paths=new Set(requests.map(request=>new URL(request.url).pathname));assert.ok(paths.has('/'));assert.ok(paths.has('/client'));assert.ok(paths.has('/assets/planner/ciqual-2025.json'));
 assert.ok([...paths].every(name=>!name.startsWith('/api/')&&!name.startsWith('/admin')&&!name.startsWith('/onboarding/')));
 const visited=new Set();
 async function visit(file){if(visited.has(file))return;visited.add(file);assert.ok(paths.has('/'+file),'Missing offline dependency '+file);const text=await readFile(new URL('../'+file,import.meta.url),'utf8');const imports=[...text.matchAll(/^import\s+.*?from\s+['"]([^'"]+)['"]/gm),...text.matchAll(/import\(['"]([^'"]+)['"]\)/g)];for(const match of imports)if(match[1].startsWith('.'))await visit(path.posix.normalize(path.posix.join(path.posix.dirname(file),match[1])));}
 await visit('assets/planner/client.js');await visit('assets/check-in/app.js');
 for(const [method,url]of [['POST','https://app.example/api/onboarding/client/bootstrap'],['GET','https://app.example/api/onboarding/client/file'],['GET','https://app.example/admin']]){let intercepted=false;events.get('fetch')({request:new Request(url,{method}),respondWith:()=>intercepted=true});assert.equal(intercepted,false);}
});
