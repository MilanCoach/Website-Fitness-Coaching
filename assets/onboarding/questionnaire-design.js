import {getLanguage,setLanguage as rememberLanguage} from '../i18n/core.js';
import {questionnaireRows} from './questionnaire-copy.js';
import {updateOnboardingLinks} from './i18n.js';
import {documentChrome,loadDocumentStyle,prepareDocumentHost,createDocumentLifecycle} from './document-chrome.js';
import {ageOn} from './schema.js';
export async function mountQuestionnaire(ctx){
 const lifecycle=createDocumentLifecycle(),{listen,raf,observeMutation,observeResize}=lifecycle;
 await loadDocumentStyle('/assets/onboarding/questionnaire-design.css');prepareDocumentHost(ctx.app,'questionnaire');
 const response=await fetch('/assets/onboarding/questionnaire-layout.html',{cache:'no-cache'});if(!response.ok)throw new Error('Questionnaire layout unavailable');ctx.app.innerHTML=await response.text();
 const aliases={goalsText:'goals',height:'heightCm',weight:'weightKg',privateHealth:'discussHealth',injury:'conditionsYes',injuryNotes:'conditions',allergies:'allergiesYes',allergiesNotes:'allergies',medication:'medicationsYes',medicationNotes:'medications',gymName:'gym',equipment:'trainingEquipment',sessionsFlexible:'noSessionPreference',minutes:'sessionMinutes',minutesFlexible:'unlimitedTime',dietOther:'otherDiet',kitchen:'equipment',budget:'foodBudget'};
 const answers=ctx.state.answers;for(const [id,value]of [['sessions',3],['sessionMinutes',60]])if(answers[id]===undefined)answers[id]=value;
 const intake=document.getElementById('intake');
 for(const input of intake.querySelectorAll('[name]')){if(input.type==='file')continue;const key=aliases[input.name]||input.name;if(key!=='accurate')input.dataset.path='answers.'+key;if(input.type==='checkbox'&&['trainingLocation','mealPlan','kitchen'].includes(input.name))input.dataset.array='true';const value=key==='accurate'?ctx.state.accurate:answers[key];if(['checkbox','radio'].includes(input.type))input.checked=input.type==='radio'?value===input.value:input.dataset.array?Array.isArray(value)&&value.includes(input.value):value===true;else if(value!==undefined)input.value=value;}
 document.getElementById('derived-age').value=ageOn(ctx.state.identity.birthDate,ctx.view.serverNow||Date.now());
 if(!ctx.view.permissions.health){document.getElementById('health-questions').disabled=true;for(const id of ['height','weight'])document.getElementById(id).disabled=true;}
 ctx.mountUploads(intake);

(()=>{'use strict';
 const rows=questionnaireRows,index={en:0,de:1,fr:2,sr:3},lookup=new Map(rows.map(row=>[row[0],row])),reverse=new Map();for(const row of rows)for(const text of row)if(!reverse.has(text))reverse.set(text,row[0]);
 const textMemory=new WeakMap(),attrMemory=new WeakMap();let language=getLanguage(),pending=0;
 if(index[language]===undefined)language='en';
 function t(text){const canonical=reverse.get(text)||text,row=lookup.get(canonical);if(row)return row[index[language]];
  const count=canonical.match(/^(\d+) of 5(?: · (.+))?$/);if(count){const of={en:'of',de:'von',fr:'sur',sr:'od'}[language];return count[1]+' '+of+' 5'+(count[2]?' · '+t(count[2]):'');}
  const progress=canonical.match(/^(.+), (\d+) of 5$/);if(progress)return t(progress[1])+', '+t(progress[2]+' of 5');
  const next=canonical.match(/^Next: (.+)$/);if(next)return{en:'Next: ',de:'Weiter: ',fr:'Ensuite : ',sr:'Sledeće: '}[language]+t(next[1]);
  const kicker=canonical.match(/^Review & share · 5 of 5$/);if(kicker)return t('Review & share')+' · '+t('5 of 5');
  return canonical;
 }
 function skip(element){return !element||element.closest('script,style,noscript,textarea,[data-reviewer-ui],[data-preserve-language],.referral-full-terms p,[data-language-choice],#review-answers dd');}
 function refresh(){pending=0;updateOnboardingLinks(document.body,language);const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){if(skip(node.parentElement)||!node.nodeValue.trim())continue;const raw=node.nodeValue;let meta=textMemory.get(node);if(!meta||raw!==meta.last&&raw!==meta.original)meta={original:raw,last:raw};const match=meta.original.match(/^(\s*)([\s\S]*?)(\s*)$/),out=match[1]+t(match[2])+match[3];meta.last=out;textMemory.set(node,meta);if(node.nodeValue!==out)node.nodeValue=out;}
  for(const element of document.querySelectorAll('[aria-label],[aria-valuetext],[title],[placeholder]')){if(skip(element))continue;let map=attrMemory.get(element);if(!map){map={};attrMemory.set(element,map);}for(const attr of ['aria-label','aria-valuetext','title','placeholder']){if(!element.hasAttribute(attr))continue;const raw=element.getAttribute(attr);let meta=map[attr];if(!meta||raw!==meta.last&&raw!==meta.original)meta={original:raw,last:raw};const out=t(meta.original);meta.last=out;map[attr]=meta;if(raw!==out)element.setAttribute(attr,out);}}
  document.querySelectorAll('[data-language-choice]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.languageChoice===language)));window.updateQuestionnaireSelectionCaps?.();window.fitQuestionnaireFood?.();
 }
 function schedule(){if(!pending)pending=raf(refresh);}
 function set(value){if(index[value]===undefined)return;language=value;rememberLanguage(value);document.documentElement.dataset.language=value;refresh();}
 listen(window,'mg:languagechange',event=>{const value=event.detail?.language;if(index[value]===undefined)return;language=value;document.documentElement.dataset.language=value;const selector=document.getElementById('document-language');if(selector)selector.value=value;refresh();});
 window.MGQuestionnaireI18n={set,refresh,text:t,get language(){return language;}};
 observeMutation(schedule).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','aria-valuetext','placeholder','title']});
 set(language);
})();


(() => {
 'use strict';
 const $=id=>document.getElementById(id),form=$('intake'),health=$('health-questions'),privateHealth=$('privateHealth'),review=$('review'),answers=$('review-answers'),error=$('form-error');
 const checked=name=>[...form.querySelectorAll('[name="'+name+'"]:checked')].map(i=>i.value);
 const reveal=(element,open)=>{element.dataset.open=String(open);element.inert=!open;};
 function invalidate(){review.hidden=true;answers.replaceChildren();$('review-status').textContent='';error.hidden=true;form.querySelectorAll('[data-invalid]').forEach(q=>q.removeAttribute('data-invalid'));form.querySelectorAll('.field-error').forEach(e=>e.remove());form.querySelectorAll('[aria-invalid]').forEach(e=>e.removeAttribute('aria-invalid'));document.body.classList.remove('print-review');}
 function sync(){
  health.disabled=privateHealth.checked;
  for(const name of ['injury','allergies','medication']){const field=$(name+'-notes'),yes=checked(name).includes('yes');field.disabled=privateHealth.checked||!yes;field.required=!field.disabled;if(!yes)field.value='';reveal(field.closest('.health-reveal'),yes&&!privateHealth.checked);}
  const other=checked('diet').includes('other');$('dietOther').disabled=!other;if(!other)$('dietOther').value='';
  for(const name of ['sessions','minutes'])$(name).disabled=$(name+'-flexible').checked;
  const places=checked('trainingLocation'),gym=places.includes('gym');$('gymName').disabled=!gym;$('gymName').required=gym;reveal(document.querySelector('.gym-reveal'),gym);const elsewhere=places.includes('other');$('elsewhere').disabled=!elsewhere;$('elsewhere').required=elsewhere;reveal(document.querySelector('.elsewhere-reveal'),elsewhere);const needsEquipment=places.includes('home')||places.includes('other');$('equipment').required=needsEquipment;$('equipment').disabled=!needsEquipment;const equipmentQuestion=$('equipment').closest('.question')||$('equipment').closest('label')||$('equipment').parentElement;equipmentQuestion.hidden=!needsEquipment;reveal(equipmentQuestion,needsEquipment);
 }
 function clearHealth(){health.querySelectorAll('input,textarea,select').forEach(i=>{if(['checkbox','radio'].includes(i.type))i.checked=false;else i.value='';i.setCustomValidity('');});}
 form.addEventListener('submit',e=>e.preventDefault());form.addEventListener('input',invalidate);
 form.addEventListener('change',e=>{const t=e.target;if(t===privateHealth&&t.checked)clearHealth();if(t.dataset.flexibleFor&&t.checked)$(t.dataset.flexibleFor).value='';if(t.name==='mealPlan'&&t.checked){if(t.value==='unsure')form.querySelectorAll('[name=mealPlan]').forEach(i=>{if(i!==t)i.checked=false;});else form.querySelector('[name=mealPlan][value=unsure]').checked=false;}invalidate();sync();});
 form.querySelectorAll('[data-number]').forEach(button=>button.addEventListener('click',()=>{const input=$(button.dataset.number);if(input.disabled)return;const base=input.value===''?Number(input.placeholder)||Number(input.min):Number(input.value),value=base+Number(button.dataset.change);input.value=String(Math.min(Number(input.max),Math.max(Number(input.min),value)));input.dispatchEvent(new Event('input',{bubbles:true}));}));
 function showError(message,input){error.textContent=message;error.hidden=false;if(input){window.revealQuestion?.(input);const q=input.closest('.question');q?.setAttribute('data-invalid','true');if(q){q.querySelector('.field-error')?.remove();const p=document.createElement('p');p.className='field-error';p.textContent=message;q.append(p);}input.setAttribute('aria-invalid','true');input.focus();input.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}}
 function validate(scope=form){
  
  for(const input of scope.querySelectorAll('input,textarea,select')){if(input.matches(':disabled')||input.type==='file')continue;if(input.required&&input.type!=='radio'&&!input.value.trim()){showError('Please add an answer to this question.',input);return false;}if(!input.checkValidity()){let message=input.type==='radio'?'Please answer this question.':'Please check this value.';if(input.id==='height')message='Please check your height in cm (120–240).';if(input.id==='weight')message='Please check your weight in kg (30–350).';showError(message,input);return false;}}
  if(scope.querySelector('#training-location')&&!checked('trainingLocation').length){showError('Where will you train? You can choose more than one place.',form.querySelector('[name=trainingLocation]'));return false;}
  return true;
 }
 window.validateQuestionnaire=validate;
 function human(input){if(['radio','checkbox'].includes(input.type))return input.closest('label')?.querySelector('span')?.textContent.trim()||input.value;const suffix={height:' cm',weight:' kg',sessions:' sessions',minutes:' minutes',calories:' kcal/day'}[input.name]||'';return input.value.trim()+suffix;}
 $('review-button').addEventListener('click',()=>{if(!validate())return;if(document.body.dataset.editableReview!=='true'){window.beginEditableReview();return;}form.requestSubmit();});
 $('back-to-edit').addEventListener('click',()=>{review.hidden=true;window.leaveReview?.();});$('print-review').addEventListener('click',()=>{document.body.classList.add('print-review');window.print();});listen(window,'afterprint',()=>document.body.classList.remove('print-review'));
 function selectionCaps(){for(const q of form.querySelectorAll('.food-choice-pair .question')){const legend=q.querySelector('legend');if(!legend||!legend.getClientRects().length)continue;const range=document.createRange();range.selectNodeContents(legend);const widths=[...range.getClientRects()].map(r=>r.width);if(!widths.length)continue;const value=Math.ceil(Math.min(q.clientWidth,Math.max(...widths)))+'px';if(q.style.getPropertyValue('--selection-width')!==value)q.style.setProperty('--selection-width',value);}}
 observeResize(selectionCaps).observe($('food'));window.updateQuestionnaireSelectionCaps=selectionCaps;
 sync();
})();

(()=>{'use strict';
const body=document.body,ids=['goals','health','training','food','finish'],names=['Your starting point','Health & restrictions','Training & your week','Food & everyday life','Review & share'];let current=0,mode='steps',frame=0,editableReview=false;
const intro=document.getElementById('editable-review-intro'),button=document.getElementById('review-button');
function modeState(){body.dataset.mode=mode;document.querySelectorAll('[data-mode-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.modeChoice===mode)));}
function position(){const step=current+1;document.getElementById('current-section').textContent=names[current];document.getElementById('section-count').textContent=step+' of 5 · '+names[current];const progress=document.getElementById('step-progress');progress.setAttribute('aria-valuenow',String(step));progress.setAttribute('aria-valuetext',names[current]+', '+step+' of 5');[...progress.children].forEach((el,i)=>el.className=i===current?'current':i<current?'previous':'');document.querySelectorAll('[data-section]').forEach(b=>{if(b.dataset.section===ids[current])b.setAttribute('aria-current',mode==='all'?'location':'step');else b.removeAttribute('aria-current');});document.getElementById('step-back').disabled=current===0;document.getElementById('step-next').hidden=current===4;document.getElementById('next-name').textContent=current===4?'':'Next: '+names[current+1];document.getElementById('step-footer').hidden=current===4||editableReview;body.dataset.editableReview=String(editableReview);intro.hidden=!editableReview;button.textContent=editableReview?'Submit questionnaire':'Review all sections';}
function offset(){return document.querySelector('.compare-strip').getBoundingClientRect().bottom+18;}
function show(index,move=true){current=Math.max(0,Math.min(4,index));body.dataset.reviewOpen='false';document.getElementById('review').hidden=true;ids.forEach((id,i)=>document.getElementById(id).classList.toggle('active',i===current));position();window.updateQuestionnaireSelectionCaps?.();if(move){const target=document.getElementById(ids[current]);const y=mode==='steps'?document.getElementById('questionnaire-main').getBoundingClientRect().top+scrollY-offset():target.getBoundingClientRect().top+scrollY-offset();scrollTo({top:Math.max(0,y),behavior:'instant'});const h=target.querySelector('h2');h.tabIndex=-1;h.focus({preventScroll:true});}}
window.beginEditableReview=()=>{if(editableReview)return false;editableReview=true;mode='all';current=0;modeState();body.dataset.reviewOpen='false';document.getElementById('review').hidden=true;position();scrollTo({top:Math.max(0,intro.getBoundingClientRect().top+scrollY-offset()),behavior:'instant'});intro.querySelector('h2').tabIndex=-1;intro.querySelector('h2').focus({preventScroll:true});return true;};
window.revealQuestion=input=>{const i=ids.indexOf(input.closest('.form-section')?.id);if(i>=0)show(i,false);};window.enterReview=()=>{current=4;position();body.dataset.reviewOpen='true';intro.hidden=true;};window.exitReview=()=>body.dataset.reviewOpen='false';window.leaveReview=()=>{editableReview=true;mode='all';modeState();show(0);};
document.querySelectorAll('[data-section]').forEach(b=>b.addEventListener('click',()=>show(ids.indexOf(b.dataset.section))));document.getElementById('step-back').addEventListener('click',()=>show(current-1));document.getElementById('step-next').addEventListener('click',()=>{if(window.validateQuestionnaire(document.getElementById(ids[current])))show(current+1);});
document.querySelectorAll('[data-mode-choice]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.modeChoice;if(mode==='steps')editableReview=false;modeState();show(current);}));
function follow(){frame=0;if(mode!=='all'||body.dataset.reviewOpen==='true')return;let next=0;const line=document.querySelector('.compare-strip').getBoundingClientRect().bottom+65;for(let i=0;i<ids.length;i++)if(document.getElementById(ids[i]).getBoundingClientRect().top<=line)next=i;if(scrollY+innerHeight>=document.documentElement.scrollHeight-4)next=4;if(next!==current){current=next;position();}}
listen(window,'scroll',()=>{if(!frame)frame=raf(follow);},{passive:true});listen(window,'resize',()=>{if(!frame)frame=raf(follow);});observeResize(entries=>{document.documentElement.style.setProperty('--header-height',entries[0].target.getBoundingClientRect().height+'px');}).observe(document.querySelector('.site-header'));modeState();show(0,false);
})();

(()=>{'use strict';
 const $=id=>document.getElementById(id),card=$('questionnaire-referral'),create=$('referral-create'),area=$('referral-link-area'),input=$('referral-link'),copyButton=$('referral-copy'),status=$('referral-status'),termsButton=$('referral-terms-toggle'),eligible=$('referral-eligible'),terms=$('referral-terms');let personal=null,shown=false;
 const normalize=v=>String(v||'').toUpperCase().replace(/^MG[-\s]*/,'').replace(/[-\s]/g,'');
 function valid(v){if(!v||typeof v.url!=='string'||typeof v.code!=='string')throw new Error('A server-provided personal referral link is required.');const url=new URL(v.url);if(url.protocol!=='https:'||!/^[A-Z2-9]{12}$/.test(normalize(v.code))||normalize(url.searchParams.get('ref'))!==normalize(v.code))throw new Error('The personal referral link is invalid.');return{code:v.code,url:url.href};}
 function render(){if(!shown)return;if(!personal){status.textContent='Your referral link is unavailable. Try again or open Referrals in the app.';return;}input.value=personal.url;$('referral-create-row').hidden=true;area.hidden=false;$('referral-link-label').textContent=personal?'Your referral link':'Example referral link';$('referral-link-note').textContent=personal?'This is the same personal link you can find in the app.':'Example link for this preview. It is not a live referral and is not saved to the app.';}
 // Supply the existing authenticated view.referral.share or receipt.referralShare object.
 window.MGQuestionnaireReferrals={setPersonalLink(v){personal=valid(v);status.textContent='';render();}};create.disabled=!ctx.view.referral?.share;create.addEventListener('click',()=>{shown=true;status.textContent='';render();});if(ctx.view.referral?.share)window.MGQuestionnaireReferrals.setPersonalLink(ctx.view.referral.share);
 async function copy(){if(!shown){shown=true;render();}try{if(!navigator.clipboard?.writeText)throw new Error();await navigator.clipboard.writeText(input.value);status.textContent=personal?'Link copied.':'Example link copied.';copyButton.querySelector('[data-copy-label]').textContent='Copied';copyButton.dataset.copied='true';}catch{input.focus();input.select();input.setSelectionRange(0,input.value.length);status.textContent='Select and copy the link above.';}}
 copyButton.addEventListener('click',()=>void copy());$('referral-share').addEventListener('click',async()=>{if(!shown){shown=true;render();}if(!navigator.share){await copy();return;}try{await navigator.share({title:'Milan Grubor Coaching',text:'Personal training and nutrition coaching. Eligible referrals give us both €25 coaching credit.',url:input.value});status.textContent=personal?'Link shared.':'Example link shared.';}catch(e){if(e.name!=='AbortError'){input.focus();input.select();status.textContent='You can copy the link above instead.';}}});
 function setTerms(open){terms.dataset.open=String(open);terms.inert=!open;terms.setAttribute('aria-hidden',String(!open));for(const b of [termsButton,eligible])b.setAttribute('aria-expanded',String(open));}
 termsButton.addEventListener('click',()=>setTerms(terms.dataset.open!=='true'));eligible.addEventListener('click',()=>setTerms(terms.dataset.open!=='true'));card.addEventListener('keydown',e=>{if(e.key==='Escape'&&terms.dataset.open==='true'){setTerms(false);termsButton.focus();}});
 function place(){const destination=document.body.dataset.reviewOpen==='true'?$('receipt-referral-slot'):$('questionnaire-referral-slot');if(card.parentElement!==destination)destination.append(card);}
 observeMutation(place).observe(document.body,{attributes:true,attributeFilter:['data-review-open']});place();
})();


 intake.addEventListener('change',event=>{if(event.target.id==='privateHealth'&&event.target.checked)for(const key of ['conditionsYes','conditions','allergiesYes','allergies','medicationsYes','medications'])ctx.state.answers[key]='';for(const [id,key]of [['injury-notes','conditions'],['allergies-notes','allergies'],['medication-notes','medications']])if(document.getElementById(id).disabled)ctx.state.answers[key]='';});
 documentChrome({lifecycle,themeButton:'document-menu-button',menu:'document-menu',themeSelect:'document-theme',languageSelect:'document-language',setLanguage:value=>window.MGQuestionnaireI18n.set(value)});
 function fitEating(){const food=document.getElementById('food'),eating=document.getElementById('eating'),kitchen=food.querySelector('.kitchen-options'),last=[...kitchen.querySelectorAll('input[name=kitchen]')].at(-1);if(!food.getClientRects().length)return;const a=eating.getBoundingClientRect(),b=kitchen.getBoundingClientRect();if(b.left>a.left+a.width-2)eating.style.height=Math.max(76,last.getBoundingClientRect().bottom-a.top)+'px';else eating.style.removeProperty('height');}
 window.fitQuestionnaireFood=fitEating;observeResize(fitEating).observe(document.querySelector('#food .kitchen-options'));listen(window,'resize',fitEating);observeMutation(fitEating).observe(document.body,{attributes:true,attributeFilter:['data-mode']});raf(fitEating);
 return {cleanup:lifecycle.cleanup,form:intake,submit:document.getElementById('review-button'),submitText:'Submit questionnaire',submitBlock:document.getElementById('finish'),errors:document.getElementById('form-error'),validate:()=>window.validateQuestionnaire(intake),refresh:()=>{},reveal:input=>window.revealQuestion(input)};
}
