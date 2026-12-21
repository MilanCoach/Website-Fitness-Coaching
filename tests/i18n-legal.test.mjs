import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {legalCopy} from '../assets/public/legal-copy.js';
import {translatePublicText} from '../assets/public/i18n.js';

// Check the complete published paragraphs, including mixed-content links: an
// English copy edit should make this test fail until its translations are updated.
test('current public privacy and imprint articles have complete display translations',async()=>{
 const identifiers=/^(info@|cloudflare\.com|\.|ULD Schleswig-Holstein|MG Coaching|Milan Grubor|c\/o |Europaring |53757 |\+49 |DE466|GVO |GVO-Platz|26160 |EFM Ensure|Willy-Brandt|20457 |040 )/;
 for(const name of ['privacy-policy.html','legal-notice.html']){
  const dom=new JSDOM(await readFile(new URL('../'+name,import.meta.url),'utf8'));
  const main=dom.window.document.querySelector('main'),walker=dom.window.document.createTreeWalker(main,4);let node;
  while((node=walker.nextNode())){
   const source=node.textContent.replace(/\s+/gu,' ').trim();
   if(!source||identifiers.test(source))continue;
   assert.ok(legalCopy[source],`Missing legal copy translation: ${source}`);
   for(const [index,language] of ['de','fr','sr'].entries()){
    const translated=translatePublicText(source,language);
    assert.ok(translated.length,language+': '+source);
    assert.equal(translated,legalCopy[source][index],language+': '+source);
   }
  }
  dom.window.close();
 }
});
test('privacy translations retain technical providers, retention periods and legal references',()=>{
 const source=Object.keys(legalCopy).find(text=>text.startsWith('Questionnaire, check-in and coaching health records'));
 for(const language of ['de','fr','sr']){
  const translated=translatePublicText(source,language);
  assert.match(translated,/90/);assert.match(translated,/30/);assert.match(translated,/D1/);
 }
 const legalBasis=Object.keys(legalCopy).find(text=>text.startsWith('Records are retained for longer'));
 for(const language of ['de','fr','sr'])assert.match(translatePublicText(legalBasis,language),/6.*1.*c.*6.*1.*f/);
});
