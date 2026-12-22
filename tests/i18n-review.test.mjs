import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {publicCopy} from '../assets/public/copy.js';
import {faqCopy} from '../assets/public/faq-copy.js';
import {EMAIL_TRANSLATIONS,localizedEmailSpec} from '../server/email-locale.js';
import {REVIEWED_EMAILS} from '../server/email-copy.js';

test('all ten author-reviewed passages retain the accepted wording, including intentional grammar',async()=>{
 const approved=JSON.parse(await readFile(new URL('./fixtures/translation-review-approved.json',import.meta.url),'utf8'));
 const rows=[...publicCopy,...faqCopy,...EMAIL_TRANSLATIONS];
 assert.equal(approved.length,10);
 for(const passage of approved){
  if(passage.id==='payment'){
   for(const language of ['en','de','sr']){
    const dom=new JSDOM(localizedEmailSpec(REVIEWED_EMAILS.paymentAction,language).body);
    try{
     const paragraphs=[...dom.window.document.querySelectorAll('p')].map(p=>p.textContent.trim());
     for(const paragraph of passage[language].split('\n\n'))assert.ok(paragraphs.includes(paragraph),'payment '+language+' retains its linked paragraph');
    } finally {dom.window.close();}
   }
   continue;
  }
  const english=passage.en.split('\n\n');
  for(let i=0;i<english.length;i++){
   const matches=rows.filter(row=>row[0]===english[i]);
   assert.ok(matches.length,passage.id+' has its approved English source');
   for(const row of matches){
    assert.equal(row[1],passage.de.split('\n\n')[i],passage.id+' German');
    assert.equal(row[3],passage.sr.split('\n\n')[i],passage.id+' Serbian');
   }
  }
 }
});
