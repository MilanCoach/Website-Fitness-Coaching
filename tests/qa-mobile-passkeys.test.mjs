import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {newSession,updateCase,reportHTML,escape} from '../scripts/qa/mobile-passkeys/supervised-model.mjs';
test('supervised cases start unexecuted and a recorded result does not pass other cases',()=>{const s=newSession();assert.ok(s.cases.length>20);assert.ok(s.cases.every(c=>c.status==='not-run'));updateCase(s,'contract-mail','passed','Received and opened a synthetic PDF');assert.equal(s.cases.filter(c=>c.status==='passed').length,1);assert.equal(s.cases.find(c=>c.id==='portal').status,'not-run');assert.equal(s.cases[0].verification,'operator-confirmed');});
test('invalid outcomes and unknown cases are refused',()=>{const s=newSession();assert.throws(()=>updateCase(s,'contract','automatic-pass'));assert.throws(()=>updateCase(s,'missing','passed'));});
test('HTML report escapes notes and includes section images next to their case',()=>{const s=newSession();const c=updateCase(s,'contract-mail','failed','<script>bad()</script>');c.images.push({file:'shots/contract-mail-a.png',label:'PDF receipt'});const html=reportHTML(s);assert.ok(html.includes('&lt;script&gt;bad()&lt;/script&gt;'));assert.ok(!html.includes('<script>bad()'));const section=html.split('<section id="contract-mail">')[1].split('</section>')[0];assert.ok(section.includes('shots/contract-mail-a.png'));assert.ok(html.includes('not run'));});

// Parse the exact browser script produced by the real HTML template without
// starting the recorder, opening Chrome or connecting to any external service.
test('generated control panel contains valid browser JavaScript',async()=>{
 const source=await readFile(new URL('../scripts/qa/mobile-passkeys/supervised.mjs',import.meta.url),'utf8');
 const start=source.indexOf('const panel=()=>');
 const end=source.indexOf('\nconst types=',start);
 assert.ok(start>=0&&end>start,'The actual panel template must be found');
 const html=new Script(source.slice(start,end)+'\npanel();').runInNewContext({session:newSession(),nonce:'panel-syntax-fixture',escape});
 const embedded=html.match(/<script>([\s\S]*?)<\/script>/);
 assert.ok(embedded,'The panel must include its browser behavior');
 assert.doesNotThrow(()=>new Script(embedded[1]),'Generated panel JavaScript must parse before controls can work');
});
