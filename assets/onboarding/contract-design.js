import {dateOfBirthControl} from './date-input.js';
import {applyContractExemption} from './payment-exemption.js';
import {getLanguage,localeFor} from '../i18n/core.js';
import {bindOnboardingLanguage,onboardingText} from './i18n.js';
import {normaliseOffer,feeForPeriod,firstInvoiceParts,offerText} from '../coaching/billing-rules.js';
import {loadDocumentStyle,prepareDocumentHost,createDocumentLifecycle} from './document-chrome.js';
export async function mountContract(ctx){
 const lifecycle=createDocumentLifecycle(),{listen,raf,observeMutation,observeResize}=lifecycle;
 await loadDocumentStyle('/assets/onboarding/contract-design.css');prepareDocumentHost(ctx.app,'contract');const response=await fetch('/assets/onboarding/contract-layout.html',{cache:'no-cache'});if(!response.ok)throw new Error('Contract layout unavailable');ctx.app.innerHTML=await response.text();


const controls=(function(){
"use strict";
const root=document.getElementById("mgcontract"),$=s=>root.querySelector(s),$$=s=>Array.from(root.querySelectorAll(s));
const source={...ctx.view.snapshot,explanations:{...ctx.hints}},state=ctx.state,provider=ctx.view.snapshot.provider;state.startDate=source.startDate;
let docFiles=null,infoCount=0,saveTimer=null;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
function dateLabel(s){if(!s)return"[Not provided]";return new Date(s+"T12:00:00").toLocaleDateString(localeFor(getLanguage()),{day:"numeric",month:"long",year:"numeric"})}
function age(){const b=state.identity.birthDate;if(!b)return null;const dob=new Date(b+"T00:00:00"),now=new Date();let a=now.getFullYear()-dob.getFullYear();if(now.getMonth()<dob.getMonth()||(now.getMonth()===dob.getMonth()&&now.getDate()<dob.getDate()))a--;return a}
function substitute(text){return ctx.contractText(text,source,state.identity);}
function persist(){ctx.onChange();}
const infoFlights=new WeakMap();
function toggleInfo(panel,button){
 const opening=button.getAttribute('aria-expanded')!=='true',active=infoFlights.get(panel),wasHidden=panel.hidden;
 const oldStyle=getComputedStyle(panel),snapshot={height:panel.getBoundingClientRect().height+'px',opacity:oldStyle.opacity,paddingTop:oldStyle.paddingTop,paddingBottom:oldStyle.paddingBottom,marginTop:oldStyle.marginTop,marginBottom:oldStyle.marginBottom,transform:oldStyle.transform==='none'?'translateY(0)':oldStyle.transform};
 if(active)active.animation.cancel();
 button.setAttribute('aria-expanded',String(opening));
 const originalOverflow=active?active.originalOverflow:panel.style.overflow;
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||typeof panel.animate!=='function'){
  panel.hidden=!opening;panel.style.overflow=originalOverflow;infoFlights.delete(panel);return;
 }
 panel.hidden=false;
 const natural=getComputedStyle(panel),expanded={height:panel.getBoundingClientRect().height+'px',opacity:1,paddingTop:natural.paddingTop,paddingBottom:natural.paddingBottom,marginTop:natural.marginTop,marginBottom:natural.marginBottom,transform:'translateY(0)'},collapsed={height:'0px',opacity:0,paddingTop:'0px',paddingBottom:'0px',marginTop:'0px',marginBottom:'0px',transform:'translateY(-3px)'};
 panel.style.overflow='hidden';
 const animation=panel.animate(opening?[wasHidden?collapsed:snapshot,expanded]:[snapshot,collapsed],{duration:160,easing:'cubic-bezier(.2,.7,.2,1)'});
 const record={animation,originalOverflow};infoFlights.set(panel,record);
 animation.onfinish=()=>{if(infoFlights.get(panel)!==record)return;panel.hidden=!opening;panel.style.overflow=originalOverflow;infoFlights.delete(panel)};
}
function addLanguagePill(box,input,label){
 label.removeAttribute('for');label.id='coaching-language-label';
 const pill=el('div','language-pills');pill.setAttribute('role','radiogroup');pill.setAttribute('aria-labelledby',label.id);
 for(const [value,text] of [['en','English'],['fr','Français'],['de','Deutsch'],['sr','Srpski']]){
  const choice=el('label'),radio=el('input');radio.type='radio';radio.name='coaching-language-choice';radio.value=value;radio.id='coaching-language-'+value;radio.checked=input.value===value;
  radio.addEventListener('input',()=>{input.value=value});
  choice.append(radio,el('span','',text));pill.append(choice);
 }
 box.append(pill);
}
function groupContactFields(){
 const phone=$('#phone').closest('.field'),language=$('#coachingLanguage').closest('.field'),row=el('div','contact-fields');
 phone.before(row);row.append(phone,language);
}

function addHelp(container,description,label){const id="mg-explanation-"+(++infoCount),button=el("button","info-button","i"),panel=el("div","info-panel",description);button.type="button";button.setAttribute("aria-expanded","false");button.setAttribute("aria-controls",id);button.setAttribute("aria-label",label||"Show explanation");panel.id=id;panel.hidden=true;button.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();toggleInfo(panel,button)});container.append(button);return panel}
function templateSpan(text,numbered){const span=el("span");span.dataset.contractTemplate=text;if(numbered)span.dataset.numbered="true";span.textContent=substitute(text);return span}
function paragraph(parent,text,explanation,continuation=false){
const wrap=el("div",explanation?"clause-with-help":""),row=el("div",explanation?"clause-row":""),p=el("p","clause"),match=text.match(/^(\d+\.\d+)\s+/);
if(continuation)p.classList.add("clause-continuation");
if(match){p.append(el("span","clause-number",match[1]),templateSpan(text.slice(match[0].length),true))}else p.append(templateSpan(text));
row.append(p);wrap.append(row);
if(explanation){const panel=addHelp(row,explanation,match?"Explain clause "+match[1]:"Explain this section");wrap.append(panel)}
parent.append(wrap);
}
function chapter(parent,section,open=true){
const details=el("details","chapter"),summary=el("summary"),body=el("div","chapter-body");details.open=open;summary.append(el("h3","",section.title.replace(/^0*(\d+)\s+/,"$1.\u00a0")));details.append(summary,body);
const sectionHint=source.explanations[section.title];
if(sectionHint){const panel=addHelp(summary,sectionHint,"Explain "+section.title);body.append(panel)}
let followsNumberedClause=false;for(const text of section.paragraphs){const number=text.match(/^(\d+\.\d+)\s+/)?.[1];if(number)followsNumberedClause=true;paragraph(body,text,source.explanations[number],followsNumberedClause&&!number)}
parent.append(details);
}
const fields=[
{id:"name",label:"Full legal name",auto:"name",wide:true},
{id:"birthDate",label:"Date of birth",type:"date",auto:"bday",hint:"Coaching is available from age 16. Clients under 18 need separate guardian approval.",wide:true},
{id:"street",label:"Street and house number",auto:"address-line1",wide:true},
{id:"postcode",label:"Postcode",auto:"postal-code",half:true},
{id:"city",label:"City",auto:"address-level2",half:true},
{id:"country",label:"Country of residence",auto:"country-name",wide:true},
{id:"email",label:"Email",type:"email",auto:"email",wide:true},
{id:"phone",label:"Telephone",type:"tel",auto:"tel",wide:true},
{id:"whatsappPhone",label:"WhatsApp number",type:"tel",auto:"tel",wide:true},
{id:"coachingLanguage",label:"Coaching language",type:"select",wide:true}
];
for(const id of ["identity-fields","terms-body","privacy-body","withdrawal-body","processing-choices","acceptance-choices"])$("#"+id).replaceChildren();
const fieldContainer=$("#identity-fields");
for(const f of fields){
 const box=el("div","field"+(f.wide?" wide":"")+(f.half?" half":"")),row=el("div","label-row"),label=el("label","field-label",f.label);label.htmlFor=f.id;row.append(label);box.append(row);
 let hintPanel=null;if(f.hint)hintPanel=addHelp(row,f.hint,"About "+f.label.toLowerCase());
 let input;if(f.type==="select"){input=el("input");input.type="hidden";input.hidden=true}else{input=el("input");input.type=f.type||"text";input.required=true}
 input.id=f.id;input.name=f.id;input.autocomplete=f.auto||"off";if(f.id==="name")input.minLength=2;
 if(f.id==="birthDate"){input.max=new Date().toISOString().slice(0,10);input.min="1900-01-01"}
 if(f.id==="country")input.setAttribute("list","country-options");
 if(f.type==="tel"){input.placeholder="+49 …";input.inputMode="tel"}
 input.value=state.identity[f.id]||(f.id==="coachingLanguage"?"en":"");box.append(input);if(f.id==="coachingLanguage")addLanguagePill(box,input,label);if(hintPanel)box.append(hintPanel);
 if(f.id==="phone"){const same=el("label","check-inline"),c=el("input");c.type="checkbox";c.id="whatsappSame";c.name="whatsappSame";c.checked=state.identity.whatsappSame!==false;same.append(c,el("span","","This is also my WhatsApp number"));box.append(same)}
 if(f.id==="whatsappPhone")box.id="separate-whatsapp";
 fieldContainer.append(box);
}
groupContactFields();
for(const id of ["guardianName","guardianEmail"])$("#"+id).value=state.identity[id]||"";
function dependentFields(){
const years=age(),minor=years!==null&&years>=16&&years<18;$("#birthDate").setCustomValidity(years!==null&&years<16?onboardingText("Coaching is available from age 16."):"");
$("#guardian-fields").hidden=!minor;
for(const id of ["guardianName","guardianEmail"]){$("#"+id).required=minor;$("#"+id).disabled=!minor}
const separate=!$("#whatsappSame").checked;$("#separate-whatsapp").hidden=!separate;$("#whatsappPhone").disabled=!separate;$("#whatsappPhone").required=separate;
}
function readIdentity(){for(const f of fields)state.identity[f.id]=$("#"+f.id).dataset.countryInput?$("#"+f.id).dataset.countryCode:$("#"+f.id).value;state.identity.whatsappSame=$("#whatsappSame").checked;for(const id of ["guardianName","guardianEmail"])state.identity[id]=$("#"+id).value}
function updateText(){$$("[data-contract-template]").forEach(n=>{n.textContent=substitute(n.dataset.contractTemplate)});$$("[data-start-date]").forEach(n=>n.textContent=dateLabel(state.startDate))}
function addChoice(parent,consent){
 const label=el("label","choice"),input=el("input"),copy=el("span","choice-text"),text=el("span","choice-label",consent.label);input.type="checkbox";input.name="consent-"+consent.id;input.id="consent-"+consent.id;input.checked=state.consents[consent.id]===true;input.required=!!consent.required;label.htmlFor=input.id;
 if(!consent.required)copy.append(el("span","choice-meta",({media:"Optional media",earlyStart:"Optional early start",whatsappHealth:"Optional · health information in WhatsApp"}[consent.id]||"Optional")));copy.append(text);label.append(input,copy);parent.append(label);
}
for(const c of source.consents)addChoice(["accept","privacy","earlyStart"].includes(c.id)?$("#acceptance-choices"):$("#processing-choices"),c);
for(const s of source.sections.slice(0,1)){for(const p of s.paragraphs)paragraph($("#terms-body"),p)}
const quick=el("div","quick-points");for(let i=0;i<source.sections[1].paragraphs.length;i+=2){const n=el("div");n.append(el("h3","",source.sections[1].paragraphs[i].replace(/^\d+\s+/,"")),el("p","",substitute(source.sections[1].paragraphs[i+1])));quick.append(n)}$("#quick-summary").append(quick);
for(const p of source.sections[2].paragraphs)paragraph($("#terms-body"),p);
for(const section of source.sections.slice(3,11))chapter($("#terms-body"),section);
for(const p of source.sections[11].paragraphs)paragraph($("#privacy-body"),p);
for(const section of source.sections.slice(12,22))chapter($("#privacy-body"),section);
for(const section of source.sections.slice(22))chapter($("#withdrawal-body"),section,section.title!=="Model withdrawal form");
$$("[data-header-hint]").forEach(row=>{const panel=addHelp(row,row.dataset.headerHint,"About "+row.querySelector("h2").textContent);row.after(panel)});
$("#info-demo-button").addEventListener("click",()=>toggleInfo($("#info-demo"),$("#info-demo-button")));
function showReferral(){}
const openForPrint=[];let restoreEditorHidden=false;
listen(window,"beforeprint",()=>{if($("#editor").hidden){restoreEditorHidden=true;$("#editor").hidden=false}$("details").forEach(d=>{if(!d.open){openForPrint.push(d);d.open=true}})});
listen(window,"afterprint",()=>{openForPrint.splice(0).forEach(d=>d.open=false);if(restoreEditorHidden){$("#editor").hidden=true;restoreEditorHidden=false}});
$("#print-review").addEventListener("click",()=>window.print());
function scrollState(){
const ids=["overview","client-details","coaching-terms","privacy","processing","withdrawal","acceptance"];let current=ids[0];for(const id of ids){if($("#"+id).getBoundingClientRect().top<=200)current=id}
$$(".contents a").forEach(a=>{const active=a.getAttribute("href")==="#"+current;a.classList.toggle("active",active);if(active)a.setAttribute("aria-current","location");else a.removeAttribute("aria-current")});
const max=document.documentElement.scrollHeight-window.innerHeight;$("#read-progress-fill").style.width=(max>0?Math.min(100,Math.max(0,window.scrollY/max*100)):0)+"%";
}
let ticking=false;listen(window,"scroll",()=>{if(!ticking){raf(()=>{scrollState();ticking=false});ticking=true}},{passive:true});listen(window,"resize",scrollState);
readIdentity();dependentFields();updateText();showReferral();scrollState();
return {form:$('#document-form'),submit:$('#accept-button'),errors:$('#form-error'),submitBlock:$('#acceptance'),refresh:()=>{readIdentity();dependentFields();updateText();}};
})();


(()=>{'use strict';
 const root=document.getElementById('mgcontract'),button=document.getElementById('contract-menu-button'),menu=document.getElementById('contract-menu'),select=document.getElementById('contract-theme'),system=matchMedia('(prefers-color-scheme: dark)');let choice='light';
 try{const saved=sessionStorage.getItem('mg-contract-menu-theme');if(['light','dark','oled','system'].includes(saved))choice=saved;}catch{}
 function apply(value){choice=value;select.value=value;const dark=value==='dark'||value==='oled'||value==='system'&&system.matches;root.dataset.theme=dark?'dark':'light';root.dataset.contrast=value==='oled'?'oled':'';document.documentElement.dataset.theme=dark?(value==='oled'?'oled':'dark'):'light';document.documentElement.style.colorScheme=dark?'dark':'light';document.body.style.background=dark?(value==='oled'?'#000':'#1e1916'):'#e9dfd4';try{sessionStorage.setItem('mg-contract-menu-theme',value);}catch{}}
 function close(focus=false){menu.hidden=true;button.setAttribute('aria-expanded','false');if(focus)button.focus();}
 button.addEventListener('click',()=>{const open=menu.hidden;menu.hidden=!open;button.setAttribute('aria-expanded',String(open));});select.addEventListener('change',()=>apply(select.value));system.addEventListener('change',()=>{if(choice==='system')apply(choice);});listen(document,'click',e=>{if(!e.target.closest('.header-actions'))close();});listen(document,'keydown',e=>{if(e.key==='Escape'&&!menu.hidden){close(true);e.preventDefault();}});
 const sections=['overview','client-details','coaching-terms','privacy','processing','withdrawal','acceptance'],names=['Overview','Your details','Coaching terms','Privacy','Your choices','Withdrawal','Your order'];let pending=0;
 function progress(){pending=0;let current=0;const top=document.querySelector('.masthead').getBoundingClientRect().bottom+70;sections.forEach((id,i)=>{if(document.getElementById(id).getBoundingClientRect().top<=top)current=i;});document.getElementById('contract-progress-copy').textContent=(current+1)+' of 7 · '+names[current];}
 listen(window,'scroll',()=>{if(!pending)pending=raf(progress);},{passive:true});listen(window,'resize',progress);apply(choice);progress();
})();

(()=>{'use strict';
 const trigger=document.getElementById('contract-progress-copy'),menu=document.getElementById('contract-progress-menu'),links=[...menu.querySelectorAll('a')],burger=document.getElementById('contract-menu-button');
 function close(focus=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus();}
 function update(){const current=document.querySelector('.contents a[aria-current=location]')?.getAttribute('href')||'#overview';links.forEach(a=>{if(a.getAttribute('href')===current)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});}
 function open(focus=false){document.getElementById('contract-menu').hidden=true;burger.setAttribute('aria-expanded','false');update();menu.hidden=false;trigger.setAttribute('aria-expanded','true');if(focus)(menu.querySelector('[aria-current=location]')||links[0]).focus();}
 trigger.addEventListener('click',()=>menu.hidden?open():close());trigger.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();open(true);}if(e.key==='Escape'){e.preventDefault();close(true);}});
 menu.addEventListener('keydown',e=>{const i=links.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?links.length-1:(i+(e.key==='ArrowDown'?1:-1)+links.length)%links.length;links[n].focus();}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}});
 links.forEach(a=>a.addEventListener('click',e=>{e.preventDefault();close();const target=document.querySelector(a.getAttribute('href'));target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});const heading=target.querySelector('h2');heading.tabIndex=-1;heading.focus({preventScroll:true});}));
 listen(document,'click',e=>{if(!e.target.closest('#header-progress-slot'))close();});burger.addEventListener('click',()=>close());listen(window,'scroll',update,{passive:true});update();
})();


 const form=controls.form,offer=normaliseOffer(ctx.view.snapshot.offer||{}),parts=firstInvoiceParts(offer),money=value=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR',currencyDisplay:'code'}).format(value/100);
 for(const input of form.querySelectorAll('input[id]')){const id=input.id;if(['name','birthDate','street','postcode','city','country','email','phone','whatsappPhone','coachingLanguage','guardianName','guardianEmail','whatsappSame'].includes(id))input.dataset.path='identity.'+id;else if(id.startsWith('consent-'))input.dataset.path='consents.'+id.slice(8);}
 document.getElementById('email').readOnly=!ctx.example;
 const oldCountry=document.getElementById('country'),country=ctx.countryControl({required:true,label:'Country of residence'},'identity.country','country',ctx.state.identity.country);oldCountry.replaceWith(country.box);
 for(const [key,value]of Object.entries(ctx.birthDateBounds)){if(key==='min'||key==='max')document.getElementById('birthDate').setAttribute(key,value);}
 dateOfBirthControl(document.getElementById('birthDate'),ctx.birthDateBounds);
 document.getElementById('summary-price').textContent=money(feeForPeriod(offer,0));
 document.getElementById('summary-response').textContent=(ctx.view.snapshot.responseHours||48)+' hours';
 const cycle=offer.billingCycleDays===30?'30 days':'1 month';document.getElementById('summary-cycle').textContent=cycle;
 document.getElementById('order-price').textContent=money(feeForPeriod(offer,0));document.getElementById('order-cycle').textContent='Every '+cycle;
 document.getElementById('order-first-payment').textContent=money(parts.total);document.getElementById('order-first-parts').textContent=money(parts.support)+' coaching + '+money(parts.assessment)+' onboarding included';
 document.getElementById('order-continuation').textContent=offer.billingCycleDays===30?'Renews every 30 days':'Renews every month';
 document.querySelector('.provider-line').replaceChildren();const line=document.querySelector('.provider-line');for(const text of [ctx.view.snapshot.provider.name||'Milan Grubor — Igor Grubor',ctx.view.snapshot.provider.street,ctx.view.snapshot.provider.postcodeCity,'VAT ID: '+ctx.view.snapshot.provider.vatId,ctx.view.snapshot.provider.email+' · '+ctx.view.snapshot.provider.phone]){const p=document.createElement('span');p.textContent=text;line.append(p,document.createElement('br'));}
 const referral=document.getElementById('referral-details');referral.replaceWith(ctx.referral);const referralResult=document.getElementById('referral-result'),referralConfirmation=document.getElementById('referral-confirmation');referralResult.hidden=!ctx.view.referral?.saved;referralConfirmation.dataset.path='referralConfirmed';referralConfirmation.required=!!ctx.view.referral?.saved;referralConfirmation.disabled=!ctx.view.referral?.saved;referralConfirmation.checked=ctx.state.referralConfirmed??!!ctx.view.referral?.saved;ctx.state.referralConfirmed=referralConfirmation.checked;
 ctx.state.stripeRecurringConsent=false;ctx.state.paymentMethodPreference||='sepa_debit';
 controls.submit.textContent='Order with obligation to pay — '+offerText(offer);controls.submitText=controls.submit.textContent;
 document.getElementById('download-withdrawal').addEventListener('click',()=>ctx.downloadWithdrawal());
 for(const a of document.querySelectorAll('.contents a'))a.addEventListener('click',event=>{event.preventDefault();document.querySelector(a.getAttribute('href'))?.scrollIntoView({block:'start',behavior:'smooth'});});
 bindOnboardingLanguage(document.getElementById('document-language'),{lifecycle,onChange:()=>controls.refresh()});
 for(const body of document.querySelectorAll('.legal-body'))body.lang='en';
 listen(window,'mg:languagechange',()=>controls.refresh());
 applyContractExemption(ctx,controls);controls.cleanup=lifecycle.cleanup;controls.validate=()=>{controls.refresh();return true;};controls.refresh();return controls;
}
