import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';

const source=async name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const home=await source('index.html'),faqHTML=await source('faq.html'),privacyHTML=await source('privacy-policy.html');
const dataSource=await source('assets/public/faq-data.js'),runtime=await source('assets/public/faq-daily.js');
const context={window:{},document:{querySelector:()=>null,getElementById:()=>null},Intl,Date};
vm.runInNewContext(dataSource+'\n'+runtime,context);
const pool=context.window.MGCoachingFAQ,api=context.window.MGCoachingFAQDaily;
const ids=items=>Array.from(items,item=>item.id);

test('all 16 complete FAQ answers and four categories match the shared approved pool',()=>{
  const dom=new JSDOM(faqHTML);try{
    const doc=dom.window.document,rows=[...doc.querySelectorAll('[data-faq-list]>.faq-question')];
    assert.equal(rows.length,16);
    for(const [index,row] of rows.entries()){
      assert.equal(row.dataset.questionId,pool[index].id);
      assert.equal(row.dataset.topic,pool[index].category);
      assert.equal(row.querySelector('summary').textContent,pool[index].question);
      assert.equal(row.querySelector('p').textContent,pool[index].answer);
    }
    assert.deepEqual([...doc.querySelectorAll('.faq-categories button')].map(button=>button.textContent),['All','Training','Nutrition','Progress and circumstances','Coaching arrangements']);
  }finally{dom.window.close();}
});

test('daily selection gives five unique, repeatable questions without changing the source pool',()=>{
  const before=JSON.stringify(pool),seen=new Set();
  for(let day=1;day<=90;day++){
    const key=api.dateKey(new Date(Date.UTC(2026,0,day,12))),first=api.choose(key),again=api.choose(key);
    assert.equal(first.length,5);assert.equal(new Set(ids(first)).size,5);
    assert.deepEqual(ids(first),ids(again));
    first.forEach(item=>{assert.ok(pool.includes(item));seen.add(item.id);});
  }
  assert.equal(seen.size,16);assert.equal(JSON.stringify(pool),before);
  assert.notDeepEqual(ids(api.choose('2026-12-21')),ids(api.choose('2026-12-22')));
});

test('the date changes at Berlin midnight in winter and summer',()=>{
  for(const [timestamp,expected] of [
    ['2026-12-21T22:59:59.000Z','2026-12-21'],['2026-12-21T23:00:00.000Z','2026-12-22'],
    ['2026-07-14T21:59:59.000Z','2026-07-14'],['2026-07-14T22:00:00.000Z','2026-07-15'],
    ['2026-03-28T23:00:00.000Z','2026-03-29'],['2026-10-25T23:00:00.000Z','2026-10-26']
  ])assert.equal(api.dateKey(new Date(timestamp)),expected);
});

test('desktop, mobile, clicking answers and an already-open page share the same daily selection',async()=>{
  const dom=new JSDOM(home,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://coaching.example/'});
  try{
    const w=dom.window,doc=w.document;let timestamp=Date.parse('2026-12-21T12:00:00Z'),scheduled;
    const NativeDate=w.Date;
    w.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[timestamp]));}static now(){return timestamp;}};
    w.setTimeout=callback=>{scheduled=callback;return 1;};w.clearTimeout=()=>{};
    w.matchMedia=()=>({matches:false,addEventListener(){}});
    w.eval(await source('assets/public/approved-layouts.js'));
    w.eval(dataSource);w.eval(runtime);doc.dispatchEvent(new w.Event('DOMContentLoaded'));
    function verify(){
      const buttons=[...doc.querySelectorAll('.snippet-questions button')],mobile=[...doc.querySelectorAll('.snippet-mobile-questions details')];
      assert.equal(buttons.length,5);assert.equal(mobile.length,5);
      for(const [index,button] of buttons.entries()){
        const item=pool.find(question=>question.id===button.dataset.snippetQuestion);
        assert.ok(item);assert.equal(button.textContent,item.question);
        assert.equal(mobile[index].querySelector('summary').textContent,item.question);
        assert.equal(mobile[index].querySelector('p').textContent,item.answer);
        button.click();assert.equal(doc.getElementById('snippet-answer').textContent,item.answer);
        assert.equal(button.getAttribute('aria-pressed'),'true');
      }
      return buttons.map(button=>button.dataset.snippetQuestion);
    }
    const first=verify();assert.equal(doc.querySelectorAll('.snippet-mobile-questions').length,1);
    timestamp=Date.parse('2026-12-21T23:00:01Z');scheduled();
    assert.equal(doc.querySelector('.snippet-questions').dataset.faqDay,'2026-12-22');
    assert.notDeepEqual(verify(),first);
    const today=verify();w.dispatchEvent(new w.Event('pageshow'));assert.deepEqual(verify(),today);
  }finally{dom.window.close();}
});

test('privacy at a glance contains the five supplied promises verbatim',()=>{
  const dom=new JSDOM(privacyHTML);try{
    const bullets=[...dom.window.document.querySelectorAll('[data-question-id=glance] li')].map(item=>item.textContent);
    assert.deepEqual(bullets,[
      "I don't ask for information I don't need.",
      "I put a lot of care into how your data is handled and kept safe.",
      "Nobody besides me and the service providers who need access to your data can see it, unless I'm legally required to share it.",
      "I don't sell your data or share it for advertising.",
      "If you ever want to know what information I have about you, just ask. You can also ask me to change or delete it."
    ]);
  }finally{dom.window.close();}
});

test('the deployment pages contain production forms and no editor-only markup',async()=>{
  for(const name of ['index.html','faq.html','application.html','legal-notice.html','privacy-policy.html']){
    const html=await source(name);
    assert.doesNotMatch(html,/<mg-copy\b|data-copy-id=|data-copy-field=|id="mg-editor-page"|contenteditable="true"/);
    assert.match(html,/assets\/public\/shell\.js/);
  }
  const app=new JSDOM(await source('application.html'));try{
    assert.equal(app.window.document.querySelector('#introduction-email').type,'email');
    assert.ok(app.window.document.querySelector('[data-form=booking]'));
    assert.match(await source('application.html'),/assets\/public\/introduction\.js/);
  }finally{app.window.close();}
});
