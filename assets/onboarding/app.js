import {normaliseQuestionnaireAnswers} from './questionnaire-state.js';
import {renderConfirmation} from './confirmation.js';
import {isAdministratorPage,administratorPath} from '../admin/address.js';
import {paymentExemptionCopy} from '../coaching/payment-exemption.js';
import {getLanguage,setLanguage,localeFor,languageHref} from '../i18n/core.js';
import {installOnboardingI18n,bindOnboardingLanguage,onboardingText as t} from './i18n.js';
import {restoreDocumentHost} from './document-chrome.js';
import {mountQuestionnaire} from './questionnaire-design.js';
import {mountContract} from './contract-design.js';
import {referralEntry,referralShare} from './referral.js';
import {makeApiError,isAdminSessionEnded} from '../planner/errors.js';
import {normaliseOffer,feeForPeriod,firstInvoiceParts,offerText} from '../coaching/billing-rules.js';
import {euros} from '../coaching/ui.js';
import {exampleFor} from './examples.js';
import { CLIENT_FIELDS, CONSENTS, QUESTIONNAIRE_SECTIONS, CLAUSE_HINTS, SEPA_COUNTRIES, MAX_FILES, MAX_FILE_BYTES, FILE_TYPES, ageOn, birthDateBounds, monthlyPeriod } from './schema.js';
import {countries,countryMatches,exactCountry,countryLabel} from './countries.js';
import {identityProblem,NO_POSTCODE,questionnaireCompletion} from './validation.js';
import { contractText,pricedClauseHint } from './text.js';
import { draftStore, invitationHash, clearDraft, sweepExpired } from './drafts.js';

const app=document.querySelector('#app');
if(!isAdministratorPage(document,location)){setLanguage(getLanguage(),{notify:false});bindOnboardingLanguage(document.querySelector('#language'));if(!/^\/check-in(?:\/|$)/.test(location.pathname))installOnboardingI18n(document.body);}
const EXAMPLE=location.pathname.startsWith('/onboarding/example/');
let exampleSession=null;
const intakePath=name=>languageHref('/onboarding/'+(EXAMPLE?'example/':'')+name);
const e=(tag,attrs={},...children)=>{const node=document.createElement(tag);for(const [key,value] of Object.entries(attrs)){if(key==='class')node.className=value;else if(key.startsWith('on'))node.addEventListener(key.slice(2),value);else if(value!==undefined&&value!==null&&value!==false)node.setAttribute(key,value===true?'':value);}for(const child of children.flat(Infinity))if(child!==null&&child!==undefined&&child!==false)node.append(child instanceof Node?child:document.createTextNode(String(child)));return node;};
const button=(text,action,style='secondary')=>e('button',{type:'button',class:'button '+style,onclick:action},text);
const p=(text,cls)=>e('p',{class:cls},text);
const notice=(text,cls='')=>e('div',{class:'notice '+cls},text);
const dateText=value=>new Intl.DateTimeFormat(localeFor(getLanguage()),{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Berlin'}).format(new Date(value));
const errorText={provider_approval_required:'Confirm provider acceptance before sending the contract.',offer_no_longer_available:'This offer has expired, been withdrawn or already been accepted. Refresh its status.',new_start_agreement_required:'The proposed start has passed. Agree a new date with the client and send a new offer; billing will not be backdated.',new_start_or_early_request_required:'This start is now inside the withdrawal period without an early-start request. Agree a new date or obtain a new express request from the client.',guardian_authority_verification_required:'Check every required guardian approval and authority before accepting.',referral_code_invalid:'That referral code could not be verified. Check it and try again.',referral_already_confirmed:'A referral is already confirmed. Contact Milan if it needs correcting.',referral_self_not_allowed:'You cannot use your own referral code.',referral_claim_too_late:'The 30-day claim period has ended. Contact Milan if you need help.',deletion_safety_switch_required:'Enable the safety switch before removing a client.',deletion_email_mismatch:'Type the client’s full email address to confirm.',deletion_preview_expired:'This confirmation expired. Open a fresh deletion preview.',deletion_preview_changed:'This client’s records changed. Open a fresh deletion preview.',deletion_billing_or_submission_active:'Resolve the active billing or document submission before removing this client.',bank_transfer_not_available:'New coaching payments use Stripe. Choose SEPA or card / wallet.',service_unavailable:'The service is temporarily unavailable. Please try again; your entries are kept on this page.',existing_client_use_profile:'This email already belongs to a client. Open their client profile to send another invitation.',test_recipient_not_allowed:'This test environment cannot send to that email. Use an allowed test address or update the test recipient settings.',invalid_email:'Enter a valid email address.',name_required:'Enter the client’s full name.',invalid_start_date:'Choose a valid coaching start date.',invitation_already_active:'An invitation already exists. Open the client’s profile to resend or revoke it.',invalid_checkin_period:'Choose a valid date and a period of 1–90 days.',checkin_period_in_future:'Choose a check-in period that has already started.',invalid_checkin_interval:'Choose a whole number from 1 to 90 days.',invalid_checkin_schedule:'Choose today or a later date, a valid time and a delivery method.',checkin_schedule_changed:'This schedule changed while it was being processed. Refresh and try again.',new_contract_invitation_required:'This invitation uses earlier payment terms. Ask Milan Grubor Coaching for a new contract invitation to choose Bank Transfer.',payment_method_required:'Choose SEPA Direct Debit or card / wallet.',manual_bank_payment_required:'This contract uses a manually confirmed bank transfer.',stripe_recurring_consent_required:'Confirm the recurring payment authorisation.',turnstile_configuration_invalid:'The security service needs a configuration repair. Your draft is saved. Please contact Milan Grubor Coaching with the reference below.',turnstile_hostname_mismatch:'The security check is configured for a different website address. Your draft is saved. Please contact Milan Grubor Coaching.',turnstile_action_mismatch:'The security service returned an unexpected check. Please try again or contact Milan Grubor Coaching.',invalid_birth_date:'Enter a valid date of birth between '+birthDateBounds().min+' and '+birthDateBounds().max+'.',file_sanitization_required:'This file needs secure processing before it can be downloaded.',turnstile_required:'Complete the security check and try again.',turnstile_verification_failed:'The security check expired or failed. Please try again.',turnstile_unavailable:'Cloudflare could not complete the security check after retrying. Your draft is still saved on this device. Try again, or send the reference below to Milan Grubor Coaching.',turnstile_setup_required:'Security verification is not ready yet. Please contact Milan Grubor Coaching.',file_mime_mismatch:'This file does not match its stated format.',invalid_text_file:'Choose a UTF-8 text file without binary content.',invalid_csv:'This CSV could not be read. Export it again as UTF-8 CSV.',malformed_image:'This image is damaged or unsupported. Export a fresh JPG or PNG.',image_dimensions_exceeded:'This image is too large to process safely. Export a smaller image.',heic_conversion_required:'Export this HEIC photo as JPG or PNG on your device before uploading.',total_upload_limit:'Use up to ten files and 50 MB in total.',upload_in_progress:'A file is still being processed. Please try again in a moment.',invalid_address_or_name:'Please check your name, address and postcode for the selected country.',unsafe_pdf:'Use an unencrypted PDF without scripts, embedded files or automatic actions.',unsafe_attachment:'This file did not pass the security check.',attachment_scan_required:'An attachment needs a security check before it can be downloaded.',scanner_unavailable:'The file security check is temporarily unavailable. Please try again.',whatsapp_setup_required:'WhatsApp delivery is not ready yet. Please contact Milan Grubor Coaching.',whatsapp_delivery_failed:'The WhatsApp code could not be sent. Please try again or contact Milan Grubor Coaching.',verification_code_invalid:'That code is incorrect or has expired. Check it or request another code.',verification_rate_limited:'Please wait before requesting another code.',verification_phone_missing:'Please contact Milan Grubor Coaching to confirm your WhatsApp number.',stripe_request_conflict:'The previous payment setup could not be resumed. Please try again.',stripe_setup_failed:'Payment setup needs attention. Please contact Milan Grubor Coaching.',stripe_key_invalid:'Payment setup needs attention. Please contact Milan Grubor Coaching.',stripe_permissions_required:'Payment setup needs attention. Please contact Milan Grubor Coaching.',stripe_resource_missing:'Card payment settings could not be found. Please contact Milan Grubor Coaching.',stripe_environment_mismatch:'This test record belongs to a different Stripe environment. Ask Milan Grubor Coaching for a fresh invitation.',invalid_phone:'Enter a valid telephone number including its country code.',required_field:'Please complete this field.',invalid_field:'Please check this value.',invitation_unavailable:'This invitation is no longer available. It may have expired, been withdrawn or already been submitted. Reply to the invitation email if you need a new link.',download_unavailable:'This download link has expired. Contact Milan for a new copy.',unauthorised:'Sign in with the administrator account.',onboarding_setup_required:'Private document storage has not been configured yet. Contact Milan.',minimum_age_16:'Coaching is available from age 16. Check your date of birth.',guardian_details_required:'Enter a guardian’s full name and a different, valid email address.',invited_email_required:'Use the email address that received this invitation.',early_start_or_later_date_required:'Your agreed start is within the withdrawal period. Select the separate early-start request if you want to start on that date, or ask Milan to arrange a later start.',file_too_large:'Each attachment must be 10 MB or smaller.',file_type_not_supported:'Use JPG, PNG, HEIC, WebP, TXT or CSV files.',invalid_iban:'Check the IBAN for the SEPA account.',confirm_sepa_core:'Confirm that your account supports SEPA Core Direct Debit in euros.',sepa_account_check_required:'Confirm that you do not have an eligible SEPA account.',guardian_approval_pending:'The required guardian approvals are still pending.',second_guardian_required:'Enter the other required guardian’s name and a different, valid email address.',rate_limited:'Too many requests. Please wait a minute and try again.',start_date_passed:'The agreed start date has passed. Contact Milan for a new invitation.',payment_due_on_start_date:'Your first payment is due on your agreed coaching start date. Return to this download page on that date.',stripe_only_without_sepa:'Stripe is available only for clients without an eligible SEPA account.',media_consent_required:'Media consent is needed before uploading files. Contact Milan to arrange this.',accuracy_confirmation_required:'Please confirm your information is accurate.',submission_in_progress:'Your submission is still being processed. Please wait before trying again.',payment_preparing:'Your payment page is being prepared. Please try again in a moment.',setup_incomplete:'Finish the setup items shown above before sending invitations.'};
async function api(action,body={},admin=false){
 if(typeof exampleSession!=='undefined'&&exampleSession)return exampleSession.api(action,body);
 const response=await fetch('/api/onboarding/'+action,{method:'POST',headers:{'Content-Type':'application/json',},body:JSON.stringify({...body,language:body.language||getLanguage()}),credentials:'same-origin',cache:'no-store',referrerPolicy:'same-origin',redirect:action.startsWith('admin/')?'manual':'follow'});
 let result={};try{result=await response.json()||{};}catch{}if(isAdminSessionEnded(action,response,result)){throw makeApiError({code:'unauthorised'},{action,status:response.status});}
 if(!response.ok){if(result.code==='sneaky'){const popup=document.createElement('div');popup.className='public-notification';popup.setAttribute('role','alert');popup.textContent='Sneaky.';document.body.append(popup);setTimeout(()=>popup.remove(),4000);}throw makeApiError(result,{action,messages:{...errorText,sneaky:'Sneaky.'},status:response.status});}return result;
}
const opening=(title,lead)=>e('div',{class:'opening'},e('h1',{},title),lead?p(lead,'lead'):null);
function showError(error,target){
 const box=target||document.querySelector('#form-error');if(!box)return;
 box.textContent=t(error.message||String(error))+(error.requestId?' Reference: '+error.requestId:'');box.hidden=false;box.setAttribute('role','alert');
 if(error.field){const input=document.querySelector(`[data-path$=".${CSS.escape(error.field)}"]`);if(input){input.classList.add('invalid-field');documentDesign?.reveal?.(input);input.focus();return;}}
 box.scrollIntoView({block:'center',behavior:'smooth'});
}
let infoId=0;
function information(text,label='More information'){
 const id='info-'+(++infoId),panel=e('div',{id,class:'info-panel',hidden:true},text),toggle=e('button',{type:'button',class:'info-button','aria-label':label,'aria-expanded':'false','aria-controls':id},'i');
 toggle.addEventListener('click',()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));});return {toggle,panel};
}
function section(title,id,hint){
 const root=e('section',{class:'document-section',id}),heading=e('div',{class:'section-title'});
 if(hint){const info=information(hint,'Information about '+title);heading.append(e('h2',{},title),info.toggle);root.append(heading,info.panel);}else{heading.append(e('h2',{},title));root.append(heading);}return root;
}
let documentDesign=null;
let state={identity:{},answers:{},consents:{},mandate:{}},files=[],store=null,draftId=null,view=null,token=null,expiryTimer=null,pollTimer=null,saveTimer=null,saveRevision=0,saving=Promise.resolve(),finished=false,form=null,adminPassword='';
const get=(path)=>path.split('.').reduce((obj,key)=>obj?.[key],state);
const set=(path,value)=>{const keys=path.split('.');let obj=state;for(const key of keys.slice(0,-1))obj=obj[key]||(obj[key]={});obj[keys.at(-1)]=value;};
function countryControl(def,path,id,value){
 const box=e('div',{class:'country-combobox'}),input=e('input',{id,type:'text','data-path':path,'data-country-input':'true',required:def.required,autocomplete:'off',role:'combobox','aria-expanded':'false','aria-autocomplete':'list','aria-controls':id+'-options',placeholder:'Start typing a country',value:countryLabel(value,getLanguage())||''});input.dataset.countryCode=value||'';
 const list=e('div',{id:id+'-options',class:'country-options',role:'listbox','aria-label':def.label,hidden:true});let active=-1,matches=[];
 const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;};
 const choose=country=>{input.value=countryLabel(country.code,getLanguage());input.dataset.countryCode=country.code;input.setCustomValidity('');close();input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));close();};
 const show=()=>{matches=countryMatches(input.value,getLanguage());list.replaceChildren();active=-1;for(const [index,country]of matches.entries())list.append(e('button',{id:id+'-option-'+index,type:'button',role:'option',tabindex:'-1','aria-selected':'false',onclick:()=>choose(country)},country.name+(country.matchedName?' ('+country.matchedName+')':'')));list.hidden=!matches.length;input.setAttribute('aria-expanded',String(!!matches.length));};
 input.addEventListener('focus',show);input.addEventListener('input',()=>{const found=exactCountry(input.value);input.dataset.countryCode=found?.code||'';input.setCustomValidity(input.value&&!found?t('Select a country from the suggestions.'):'');show();});
 input.addEventListener('keydown',event=>{if(event.key==='Escape'){close();return;}if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();if(list.hidden)show();active=Math.max(0,Math.min(matches.length-1,active+(event.key==='ArrowDown'?1:-1)));for(const [index,option]of [...list.children].entries())option.setAttribute('aria-selected',String(index===active));if(active>=0)input.setAttribute('aria-activedescendant',id+'-option-'+active);}if(event.key==='Enter'&&!list.hidden&&active>=0){event.preventDefault();choose(matches[active]);}});
 box.addEventListener('focusout',event=>{if(!box.contains(event.relatedTarget)){const found=exactCountry(input.value);if(found)choose(found);else if(input.required||input.value)input.setCustomValidity(t('Select a country from the suggestions.'));close();}});
 box.append(input,list);return {box,input};
}
function modal(title,text,fields=[],submitLabel='Continue',adminDialog=false){
 return new Promise(resolve=>{
  const dialog=e('dialog',{class:'document-dialog','data-admin-dialog':adminDialog?'true':null}),form=e('form'),heading=e('h2',{},title),description=p(text,'dialog-description');form.append(heading);if(text)form.append(description);
  for(const field of fields){const id='dialog-'+field.name;form.append(e('div',{class:'field'},e('label',{for:id},field.label),e('input',{id,name:field.name,type:field.type||'text',value:field.value||'',required:field.required!==false,min:field.min,max:field.max,step:field.step,autocomplete:field.auto||'off'})));}
  const cancel=button('Return',()=>dialog.close('cancel'));
  form.append(e('div',{class:'dialog-actions'},cancel,e('button',{type:'submit',class:'button'},submitLabel)));dialog.append(form);document.body.append(dialog);
  form.addEventListener('submit',event=>{event.preventDefault();if(form.reportValidity())dialog.close('continue');});
  dialog.addEventListener('close',()=>{const result=dialog.returnValue==='continue'?Object.fromEntries(new FormData(form)):null;dialog.remove();resolve(result);},{once:true});dialog.showModal();cancel.focus();
 });
}
function validateClientFields(){
 if(!form)return;const country=state.identity.country;
 const postcode=form.querySelector('[data-path="identity.postcode"]');if(postcode)postcode.required=!NO_POSTCODE.has(country);
 const problem=identityProblem(state.identity);
 for(const field of ['name','street','city','postcode']){const input=form.querySelector('[data-path="identity.'+field+'"]');if(input){input.setCustomValidity(problem?.field===field?t(problem.message):'');if(!input.validationMessage){input.classList.remove('invalid-field');input.removeAttribute('aria-invalid');}}}
 for(const field of ['phone','whatsappPhone']){const input=form.querySelector('[data-path="identity.'+field+'"]');if(!input||input.disabled)continue;const parsed=window.libphonenumber?.parsePhoneNumberFromString(input.value,{extract:false});input.setCustomValidity(input.value&&!parsed?.isValid()?t('Enter a valid telephone number with its country code.'):'');}
 for(const input of form.querySelectorAll('[data-validation-error]'))if(input.validity.valid){
  const id=input.dataset.validationError;document.getElementById(id)?.remove();delete input.dataset.validationError;
  input.classList.remove('invalid-field');input.removeAttribute('aria-invalid');
  const descriptions=(input.getAttribute('aria-describedby')||'').split(/\s+/).filter(value=>value&&value!==id);
  if(descriptions.length)input.setAttribute('aria-describedby',descriptions.join(' '));else input.removeAttribute('aria-describedby');
 }
}
function fieldHeading(root,label,def){
 const row=e('div',{class:'field-label-row'},label);root.append(row);
 if(def.hint){const info=information(def.hint,'Information about '+def.label);row.append(info.toggle);root.append(info.panel);}
 if(def.subtext)root.append(p(def.subtext,'field-note field-subtext'));
 return row;
}
function choice(path,label,checked=false){
 const input=e('input',{type:'checkbox','data-path':path});input.checked=checked;
 return e('label',{class:'choice compact'},input,e('span',{},label));
}
function numberControl(def){
 const path='answers.'+def.id,id='answers-'+def.id;
 const root=e('div',{class:'field compact-field','data-field':def.id});
 const line=e('div',{class:'compact-number-row'}),label=e('label',{for:id},def.label);
 line.append(label);
 const box=e('div',{class:'number-control'});
 const input=e('input',{id,type:'text',inputmode:'numeric',pattern:'[0-9]{1,3}',maxlength:3,placeholder:exampleFor(def.id,'number'),'data-path':path,value:get(path)??'',role:'combobox','aria-expanded':'false','aria-controls':id+'-options','aria-haspopup':'listbox',autocomplete:'off','data-min':def.min,'data-max':def.max});
 const menu=e('div',{id:id+'-options',class:'number-options',role:'listbox','aria-label':def.label,hidden:true});
 const close=()=>{menu.hidden=true;input.setAttribute('aria-expanded','false');};
 const choose=value=>{input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));close();input.focus();};
 for(const value of def.options)menu.append(e('button',{type:'button',role:'option','aria-selected':String(String(value)===input.value),onclick:()=>choose(value)},String(value)));
 input.addEventListener('click',()=>{menu.hidden=!menu.hidden;input.setAttribute('aria-expanded',String(!menu.hidden));});
 const step=direction=>{if(!input.value){choose(def.options[0]);return;}const current=Number(input.value);choose(Math.min(def.max,Math.max(def.min,current+def.step*direction)));};
 input.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();close();}
  if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();step(event.key==='ArrowUp'?1:-1);}
  if(event.key==='Enter'&&!menu.hidden){event.preventDefault();close();}
 });
 input.addEventListener('input',()=>{const value=Number(input.value);input.setCustomValidity(input.value&&(!Number.isInteger(value)||value<def.min||value>def.max)?t(`Enter a whole number from ${def.min} to ${def.max}.`):'');for(const option of menu.children)option.setAttribute('aria-selected',String(option.textContent===input.value));});
 box.addEventListener('focusout',event=>{if(!box.contains(event.relatedTarget))close();});
 const arrows=e('div',{class:'number-arrows'},e('button',{type:'button',class:'step-up','aria-label':'Increase '+def.label,onclick:()=>step(1)}),e('button',{type:'button',class:'step-down','aria-label':'Decrease '+def.label,onclick:()=>step(-1)}));
 box.append(input,arrows,menu);line.append(box);if(def.unit)line.append(e('span',{class:'number-unit'},def.unit));root.append(line);
 const unlimited=choice('answers.'+def.unlimited,def.unlimitedLabel,get('answers.'+def.unlimited)===true);unlimited.classList.add('limit-choice');root.append(unlimited);
 const update=()=>{const checked=unlimited.querySelector('input').checked;input.disabled=checked;for(const arrow of arrows.children)arrow.disabled=checked;if(checked){close();input.setCustomValidity('');}else input.dispatchEvent(new Event('input'));};unlimited.addEventListener('change',update);update();
 return root;
}
function measurementField(def){
 const height=def.measurement==='height'||def.conversion==='height',unitPath='answers.'+(height?'heightUnit':'weightUnit');
 const metric=height?'cm':'kg',imperial=height?'ft-in':'lb';if(!get(unitPath))set(unitPath,metric);
 let canonical=null,lastRepresentation=null;
 const root=e('div',{class:'field measurement-field','data-field':def.id});
 const label=e('label',{for:'answers-'+def.id},height?'Height':'Current weight'),row=e('div',{class:'measurement-heading'},label);
 const pill=e('div',{class:'unit-pill',role:'group','aria-label':height?'Height units':'Weight units'}),buttons=[];
 const metricInput=e('input',{type:'number',id:'answers-'+def.id,'data-path':'answers.'+def.id,value:get('answers.'+def.id)??'',min:def.min,max:def.max,step:'any',placeholder:exampleFor(def.id,'number'),'aria-label':height?'Height in centimetres':'Weight in kilograms'});
 const metricBox=e('div',{class:'measurement-inputs'},metricInput);
 const imperialBox=e('div',{class:'measurement-inputs imperial-inputs'});
 if(height){for(const [id,unit,max]of [['heightFeet','ft',8],['heightInches','in',11.9]])imperialBox.append(e('label',{class:'measurement-part'},e('span',{class:'sr-only'},id==='heightFeet'?'Height in feet':'Additional inches'),e('input',{type:'number',id:'answers-'+id,'data-path':'answers.'+id,'aria-label':id==='heightFeet'?'Height in feet':'Additional inches',value:get('answers.'+id)??'',min:0,max,placeholder:exampleFor(id,'number'),step:id==='heightFeet'?'1':'0.1'}),e('span',{},unit)));}
 else imperialBox.append(e('input',{type:'number',id:'answers-weightLb','data-path':'answers.weightLb',value:get('answers.weightLb')??'',min:33,max:1102,step:'any',placeholder:'177.5','aria-label':'Weight in pounds'}));
 const update=()=>{const selected=get(unitPath);metricBox.hidden=selected!==metric;imperialBox.hidden=selected!==imperial;metricInput.disabled=selected!==metric;for(const input of imperialBox.querySelectorAll('input'))input.disabled=selected!==imperial;for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.unit===selected));label.htmlFor=selected===metric?metricInput.id:imperialBox.querySelector('input').id;};
 for(const [unit,name]of [[imperial,height?'ft & in':'lb'],[metric,metric]]){
  const button=e('button',{type:'button','data-unit':unit,'aria-pressed':'false',onclick:()=>{
   if(get(unitPath)===unit)return;
   const source=get(unitPath),inputs=source===metric?[metricInput]:[...imperialBox.querySelectorAll('input')],signature=source+':'+inputs.map(input=>input.value).join(':');
   if(signature!==lastRepresentation){
    const values=inputs.map(input=>input.value===''?NaN:Number(input.value));
    canonical=values.every(Number.isFinite)?source===metric?values[0]:height?values[0]*30.48+values[1]*2.54:values[0]*0.45359237:null;
   }
   if(canonical!==null){
    metricInput.value=Number(canonical.toFixed(3));set('answers.'+def.id,metricInput.value);
    const imperialInputs=[...imperialBox.querySelectorAll('input')];
    if(height){const totalInches=canonical/2.54,rounded=Math.round(totalInches*10)/10;imperialInputs[0].value=Math.floor(rounded/12);imperialInputs[1].value=Number((rounded%12).toFixed(1));set('answers.heightFeet',imperialInputs[0].value);set('answers.heightInches',imperialInputs[1].value);}
    else{imperialInputs[0].value=Number((canonical/0.45359237).toFixed(3));set('answers.weightLb',imperialInputs[0].value);}
   }
   set(unitPath,unit);lastRepresentation=unit+':'+(unit===metric?[metricInput]:[...imperialBox.querySelectorAll('input')]).map(input=>input.value).join(':');update();saveDraft();
  }},name);buttons.push(button);pill.append(button);
 }
 row.append(pill);root.append(row,metricBox,imperialBox);update();return root;
}
function field(def,prefix='answers',inline=false){
 if(prefix==='answers'&&def.type==='stepper')return numberControl(def);
 if(prefix==='answers'&&(def.type==='measurement'||def.conversion))return measurementField(def);
 const path=prefix+'.'+def.id,id=prefix+'-'+def.id,value=get(path),type=def.type||'text';
 const root=e(['radio','checks'].includes(type)?'fieldset':'div',{class:'field'+(inline?' inline-field':''),'data-field':def.id});
 let input;
 if(type==='radio'||type==='checks'){
  const legend=e('legend'),title=e('span',{},def.label);legend.append(title);
  if(def.hint){const info=information(def.hint,'Information about '+def.label);legend.append(info.toggle);root.append(legend,info.panel);}else root.append(legend);
  if(def.weekdays)legend.append(choice('answers.unlimitedDays','No limitation',get('answers.unlimitedDays')===true));
  const options=e('div',{class:'options'+(def.vertical?' options-vertical':'')+(def.scale?' rating-scale':'')+(def.weekdays?' weekday-grid':'')});
  for(const [index,option]of def.options.entries()){
   const optionValue=typeof option==='object'?option.value:option,optionLabel=typeof option==='object'?option.label:option;
   const check=e('input',{type:type==='checks'?'checkbox':'radio',name:path,value:optionValue,'data-path':path,'data-array':type==='checks'?'true':null,required:type==='radio'&&def.required});check.checked=type==='checks'?Array.isArray(value)&&value.includes(optionValue):value===optionValue;
   const item=e('label',{class:'choice compact'+(def.scale?' rating-option':'')});
   if(def.scale)item.append(e('span',{class:'rating-caption'},index===0?def.scale.low:index===def.options.length-1?def.scale.high:''));
   if(def.weekdays)item.append(e('span',{},optionLabel),check);else item.append(check,e('span',{},optionLabel));options.append(item);
  }root.append(options);
 }else if(type==='checkbox'){
  input=e('input',{type:'checkbox',id,'data-path':path,required:def.required});input.checked=value===true;root.append(e('label',{class:'choice',for:id},input,e('span',{},def.label)));
 }else{
  const inner=e('div',{class:'field-main'}),label=e('label',{for:id},def.label);root.append(inner);
  const heading=fieldHeading(inner,label,inline?{...def,hint:null}:def);
  if(type==='country'){const control=countryControl(def,path,id,value);input=control.input;inner.append(control.box);  }else if(type==='textarea')input=e('textarea',{id,'data-path':path,maxlength:8000,rows:4,placeholder:exampleFor(def.id,'textarea')},value||'');
  else input=e('input',{id,'data-path':path,type,value:value??'',required:def.required,autocomplete:def.auto||'off',min:def.id==='birthDate'?birthDateBounds(view?.serverNow).min:def.min,max:def.id==='birthDate'?birthDateBounds(view?.serverNow).max:def.max,step:def.step,maxlength:type==='number'?null:type==='tel'?25:254,readonly:def.readonly,placeholder:exampleFor(def.id,type)});
  if(type==='tel')root.classList.add('telephone-field');
  if(prefix==='identity'&&def.id==='phone'){
   const same=choice('identity.whatsappSame','This is also my WhatsApp Number',get('identity.whatsappSame')!==false);same.classList.add('same-number');const telephone=e('div',{class:'telephone-line'},input,same);inner.append(telephone);
  }
  if(type!=='country'&&!(prefix==='identity'&&def.id==='phone'))inner.append(input);
 }
 if(inline){if(def.hint)root.append(e('div',{class:'field-hint'},def.hint));const update=()=>root.classList.toggle('has-value',!!input?.value);input?.addEventListener('input',update);input?.addEventListener('change',update);update();}
 if(def.guardian)root.dataset.guardian='true';if(def.separateWhatsApp)root.dataset.separateWhatsapp='true';if(def.showIf){root.dataset.showIf=def.showIf;root.dataset.showValue=def.showValue||'Yes';}
 return root;
}
function collect(){
 const arrays=new Map();
 for(const input of form.querySelectorAll('[data-path]')){
  if(input.disabled)continue;const path=input.dataset.path;
  if(input.dataset.array){if(!arrays.has(path))arrays.set(path,[]);if(input.checked)arrays.get(path).push(input.value);}
  else if(input.type==='radio'){if(input.checked)set(path,input.value);}
  else set(path,input.dataset.countryInput?input.dataset.countryCode||'':input.type==='checkbox'?input.checked:input.value);
 }
 for(const [path,value]of arrays)set(path,value);
 if(view?.kind==='questionnaire')state.answers=normaliseQuestionnaireAnswers(state.answers);
 return {...state,attachments:files.map((f,slot)=>({slot,description:f.description})),files:files.map(f=>({id:f.id,group:f.group||'other',originalName:f.originalName,name:f.file.name,type:f.file.type,lastModified:f.file.lastModified,description:f.description}))};
}
function saveDraft(){
 if(finished||!store)return;
 const revision=++saveRevision;const status=document.querySelector('#save-status');if(status){status.textContent='';status.hidden=true;}
 clearTimeout(saveTimer);saveTimer=setTimeout(()=>{
  const data=collect();saving=saving.catch(()=>{}).then(()=>store.save(data));
  saving.then(()=>{if(!finished&&revision===saveRevision){const status=document.querySelector('#save-status');if(status){status.textContent='';status.hidden=true;}}}).catch(()=>{if(!finished&&revision===saveRevision){const status=document.querySelector('#save-status');if(status){status.hidden=false;status.textContent='This browser could not save the draft. Keep this page open until you submit.';}}});
 },450);
}
function updateConditional(){
 const second=form.querySelector('#second-guardian');if(second){second.hidden=state.guardian?.authority!=='joint';for(const input of second.querySelectorAll('input')){input.disabled=second.hidden;input.required=!second.hidden;}}
 const age=ageOn(state.identity.birthDate,Date.now()),minor=age>=16&&age<18;
 for(const node of form.querySelectorAll('[data-guardian]')){node.hidden=!minor;for(const input of node.querySelectorAll('input'))input.required=minor;}
 for(const node of form.querySelectorAll('[data-show-if]')){node.hidden=state.answers[node.dataset.showIf]!==node.dataset.showValue;for(const input of node.querySelectorAll('input,textarea,select'))input.disabled=node.hidden;}
 for(const node of form.querySelectorAll('[data-separate-whatsapp]')){node.hidden=state.identity.whatsappSame!==false;for(const input of node.querySelectorAll('input')){input.disabled=node.hidden;input.required=!node.hidden;}}
 const guardianNote=form.querySelector('#guardian-note');if(guardianNote)guardianNote.hidden=!minor;

}
function clientDetails(inline){
 const details=section('Client details','client-details');
 if(state.identity.whatsappSame===undefined)state.identity.whatsappSame=true;
 if(!state.identity.coachingLanguage)state.identity.coachingLanguage=document.querySelector('#language')?.value||document.documentElement.lang||'en';
 for(const def of CLIENT_FIELDS){const f={...def,hint:inline&&!['name','street','postcode','city','country','email','phone'].includes(def.id)?def.hint:null,readonly:(!EXAMPLE&&def.id==='email')||view.kind==='questionnaire'&&def.id==='birthDate'};details.append(field(f,'identity',inline&&def.type!=='radio'));}
 const guardianNote=notice('Because you are under 18, a separate approval link will be sent to your guardian. The contract remains pending until every required approval has been received and Milan has checked authority.');guardianNote.id='guardian-note';details.append(guardianNote);
 return details;
}
function contractSections(){
 const root=e('div');let group=null;
 const groups={'Privacy and confidentiality':'Privacy & confidentiality','Right of withdrawal':'Your right of withdrawal'};
 view.snapshot.sections.forEach((s,index)=>{
  const id=s.title==='Terms and conditions'?'terms-conditions':s.title==='Privacy and confidentiality'?'processing-information':s.title==='Model withdrawal form'?'withdrawal-form':'clause-section-'+index;
  const sec=section(s.title==='Terms and conditions'?'Terms and Conditions':s.title,id,CLAUSE_HINTS[s.title]);
  for(const raw of s.paragraphs){
   const number=raw.match(/^(\d+\.\d+)\s/),paragraph=p('','clause'+(number?' clause-numbered':''));
   if(s.title==='Model withdrawal form'&&raw.includes('Consumer signature')){paragraph.textContent='Consumer signature: [Only possible on paper]\nDate: [Only possible on paper]';sec.append(paragraph);continue;}
   const span=e('span',{'data-contract-text':raw},contractText(raw,view.snapshot,state.identity));
   if(number){const hint=pricedClauseHint(number[1],view.snapshot,CLAUSE_HINTS[number[1]]),gutter=e('span',{class:'clause-gutter'});if(hint){const info=information(hint,'Explanation of section '+number[1]);gutter.append(info.toggle);sec.append(paragraph,info.panel);}else sec.append(paragraph);paragraph.append(gutter,span);}else{paragraph.append(span);sec.append(paragraph);}
  }
  if(view.kind==='contract'){if(!group||groups[s.title]){group=e('details',{class:'contract-details'},e('summary',{},groups[s.title]||'Coaching terms'));root.append(group);}group.append(sec);}else root.append(sec);
 });return root;
}
function paymentSection(){
 if(view.snapshot.paymentExempt){state.stripeRecurringConsent=false;state.paymentMethodPreference='none';const copy=paymentExemptionCopy(getLanguage()),sec=section(copy.label,'payment');sec.append(p(copy.enabled,'field-note'));return sec;}
 state.paymentMethodPreference||='sepa_debit';
 const sec=section('Payment method','payment'),choices=e('fieldset',{class:'payment-methods'});choices.append(e('legend',{class:'sr-only'},'Choose your payment method'));
 for(const [value,label]of [['sepa_debit','SEPA Direct Debit — recommended'],['card','Use card or wallet instead']]){const input=e('input',{type:'radio',name:'payment-preference',value,'data-path':'paymentMethodPreference',required:true});input.checked=state.paymentMethodPreference===value;choices.append(e('label',{class:'choice'},input,e('span',{},label,value==='bank_transfer'?null:e('small',{class:'powered-by-stripe'},'— Powered by Stripe'))));}
 const consent=choice('stripeRecurringConsent','I agree to authorise recurring payments through Stripe Checkout at the agreed price and billing dates.',state.stripeRecurringConsent===true),bankNote=p('Milan will send the bank details and payment reference separately. Your payment is confirmed manually after it reaches the account.','field-note');
 const update=()=>{const stripe=['sepa_debit','card'].includes(state.paymentMethodPreference);consent.hidden=!stripe;consent.querySelector('input').disabled=!stripe;consent.querySelector('input').required=stripe;bankNote.hidden=state.paymentMethodPreference!=='bank_transfer';if(!stripe){state.stripeRecurringConsent=false;consent.querySelector('input').checked=false;}};choices.addEventListener('change',()=>{collect();update();});sec.append(choices,consent,bankNote);update();return sec;
}
function consentSection(){
 const root=e('div'),acceptance=section('Acceptance','acceptance','Ordinary cancellation and the initial 14-day withdrawal right are different. An express early-start request can lead to lawful compensation for services supplied before withdrawal, capped at €50. This is not an automatic €50 charge. Starting alone does not extinguish the withdrawal right.'),processing=section('Agreements to Processing','processing-agreements');
 for(const consent of view.snapshot.consents||CONSENTS){const c=e('input',{type:'checkbox','data-path':'consents.'+consent.id,required:consent.required,id:'consent-'+consent.id});c.checked=state.consents[consent.id]===true;(['accept','privacy','earlyStart'].includes(consent.id)?acceptance:processing).append(e('label',{class:'choice',for:'consent-'+consent.id},c,e('span',{},consent.label)));}
 processing.append(p('Health and media choices are separate from acceptance. If consent needed for your chosen coaching is missing, Milan will discuss the available arrangements with you. Photos are optional; nudity and sexualised content are excluded.','field-note'));root.append(acceptance,processing);return root;
}
function questionnaireSections(){
 const root=e('div');
 for(const def of view.snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS){
  const sec=section(def.title,def.id,def.hint);
  const content=def.id==='health'&&!view.permissions.health?e('fieldset',{disabled:true}):sec;
  if(content!==sec){sec.append(notice('Health-data consent was not given with your contract. Contact Milan before sharing health information.'),content);}
  const handled=new Set(['unlimitedDays','unlimitedTime','noSessionPreference']);
  for(const f of def.fields){
   if(handled.has(f.id))continue;
   if(def.id==='health'&&f.id==='heightCm'){
    const weight=def.fields.find(item=>item.id==='weightKg');content.append(e('div',{class:'field-row measurements-row'},field(f),field(weight)));continue;
   }
   if(def.id==='health'&&f.id==='weightKg')continue;
   if(def.id==='health'&&f.id==='sex'){
    const calories=def.fields.find(item=>item.id==='calories');content.append(e('div',{class:'field-row calories-sex-row'},field(calories),field(f)));continue;
   }
   if(def.id==='health'&&f.id==='calories')continue;
   content.append(field(f));
  }
  root.append(sec);
 }
 const attachments=section('Attachments and progress photos','attachments','You can upload anything else you’d like for me to know, such as progress photos, training plan, training history, etc.');
 if(!view.permissions.media)attachments.append(notice('Media consent was not given with your contract. Contact Milan to arrange consent before uploading files.'));
 const picker=e('input',{type:'file',multiple:true,accept:Object.keys(FILE_TYPES).map(x=>'.'+x).join(','),'aria-label':'Choose up to 10 attachments',disabled:!view.permissions.media});
 const addFiles=async candidates=>{
  try{
   if(files.length+candidates.length>MAX_FILES)throw new Error('You can attach up to 10 files in total.');
   for(const file of candidates){if(file.size>MAX_FILE_BYTES)throw new Error(file.name+' exceeds 10 MB.');if(!file.size)throw new Error(file.name+' is empty.');if(!FILE_TYPES[file.name.split('.').at(-1).toLowerCase()])throw new Error(errorText.file_type_not_supported);}
   if(files.reduce((sum,item)=>sum+item.file.size,0)+candidates.reduce((sum,file)=>sum+file.size,0)>50*1024*1024)throw new Error('You can upload up to 50 MB in total.');
   for(const source of candidates){const file=await window.CoachingFiles.prepare(source),item={id:crypto.randomUUID(),file,originalName:source.name,description:''};files.push(item);if(store)try{await store.saveFile(item.id,file);}catch{{const status=document.querySelector('#save-status');if(status){status.hidden=false;status.textContent='An attachment could not be saved in this browser. Keep this page open.';}}}}
   renderFiles();saveDraft();
  }catch(error){showError(error);}
 };
 picker.addEventListener('change',()=>{const candidates=[...picker.files];picker.value='';addFiles(candidates);});
 const drop=e('div',{class:'upload-area',tabindex:'0','aria-label':'Attachment upload area'},p('Drop files here or choose files','upload-title'),picker,p('Optional · JPG, PNG, HEIC, WebP, TXT or CSV · 10 files · 10 MB each · 50 MB total','field-note'));
 for(const name of ['dragenter','dragover'])drop.addEventListener(name,event=>{event.preventDefault();if(view.permissions.media)drop.classList.add('is-dragging');});
 for(const name of ['dragleave','drop'])drop.addEventListener(name,event=>{event.preventDefault();drop.classList.remove('is-dragging');});
 drop.addEventListener('drop',event=>{if(view.permissions.media)addFiles([...event.dataTransfer.files]);});attachments.append(drop,e('div',{id:'attachment-list'}));root.append(attachments);
 const share=referralShare(view.referral?.share);if(share)root.append(share);
 const confirm=section('Confirmation','confirmation');const check=e('input',{type:'checkbox',required:true,'data-path':'accurate'});check.checked=state.accurate===true;
 confirm.append(p('If any information is missing or I need it, don’t worry, I will reach out.','confirmation-intro'),e('label',{class:'choice'},check,e('span',{},'I confirm this information is accurate to the best of my knowledge.')));root.append(confirm);return root;
}
function mountQuestionnaireUploads(intake){
 const groups=['trainingFiles','otherFiles'];
 const render=()=>{for(const origin of groups){const list=document.getElementById(origin+'-list');list.replaceChildren();for(const item of files.filter(f=>(f.group||'otherFiles')===origin)){
  const li=e('li'),extension=item.file.name.includes('.')?item.file.name.slice(item.file.name.lastIndexOf('.')):'',name=e('input',{type:'text',value:item.file.name.slice(0,item.file.name.length-extension.length),maxlength:100,'aria-label':'Rename attachment '+item.file.name}),description=e('textarea',{rows:2,maxlength:1000,placeholder:'Description (optional)','aria-label':'Description for '+item.file.name},item.description||'');
  name.addEventListener('change',async()=>{const base=name.value.trim().replace(/[\\/<>:"|?*\x00-\x1f]/g,'_')||'Attachment';item.file=new File([item.file],base+extension,{type:item.file.type,lastModified:item.file.lastModified});if(store)await store.saveFile(item.id,item.file);saveDraft();});description.addEventListener('input',()=>{item.description=description.value;saveDraft();});
  li.append(name,e('span',{class:'file-extension'},extension),button('Remove',async()=>{files=files.filter(f=>f.id!==item.id);if(store)await store.removeFile(item.id);render();saveDraft();},'remove-file'),description);list.append(li);
 }}};
 for(const origin of groups){const picker=document.getElementById(origin),error=document.getElementById(origin+'-error'),trigger=intake.querySelector('[data-file-picker="'+origin+'"]');picker.disabled=!view.permissions.media;trigger.disabled=!view.permissions.media;
  if(!view.permissions.media){error.hidden=false;error.textContent='File sharing needs your separate media permission. Contact Milan if you would like to enable it.';}
  trigger.addEventListener('click',()=>picker.click());picker.addEventListener('change',async()=>{const candidates=[...picker.files];picker.value='';error.hidden=true;trigger.disabled=true;try{
   if(files.length+candidates.length>MAX_FILES||files.reduce((sum,f)=>sum+f.file.size,0)+candidates.reduce((sum,f)=>sum+f.size,0)>50*1024*1024)throw new Error('Use up to 10 files and 50 MB overall.');
   for(const source of candidates){if(!source.size||source.size>MAX_FILE_BYTES)throw new Error(source.name+' must be between 1 byte and 10 MB.');if(!FILE_TYPES[source.name.split('.').at(-1).toLowerCase()])throw new Error('Use an image, PDF, DOCX or TXT file.');}
   for(const source of candidates){const file=await window.CoachingFiles.prepare(source),item={id:crypto.randomUUID(),file,group:origin,originalName:source.name,description:''};files.push(item);if(store)await store.saveFile(item.id,file);}
   render();saveDraft();
  }catch(problem){error.textContent=problem.message;error.hidden=false;}finally{trigger.disabled=!view.permissions.media;}});
 }
 render();
}
function renderFiles(){
 const root=document.querySelector('#attachment-list');if(!root)return;root.replaceChildren();
 files.forEach(item=>{
  const description=e('textarea',{'aria-label':'Optional description for '+item.file.name,maxlength:1000,placeholder:'Description (optional)',rows:2},item.description);
  description.addEventListener('input',()=>{item.description=description.value;saveDraft();});
  const remove=e('button',{type:'button','aria-label':'Remove '+item.file.name,onclick:async()=>{files=files.filter(f=>f.id!==item.id);if(store)await store.removeFile(item.id);renderFiles();saveDraft();}},'Remove');
  root.append(e('div',{class:'attachment'},e('div',{class:'attachment-title'},e('span',{},item.file.name,e('small',{class:'field-note'},' — '+(item.file.size/1024/1024).toFixed(2)+' MB')),remove),description));
 });
}
function guardianSections(){
 const root=e('div'),details=section('Approval details','guardian-details');
 details.append(p('Client: '+view.client.name,'clause'),p('Date of birth: '+dateText(view.client.birthDate),'clause'),p('Guardian invitation: '+view.email,'clause'));
 details.append(field({id:'name',label:'Your full legal name',required:true},'guardian'),field({id:'phone',label:'Your WhatsApp number',type:'tel',required:true},'guardian'));
 if(!view.second){details.append(field({id:'authority',label:'How are you authorised to approve?',type:'radio',options:['sole','joint'],required:true},'guardian'));
  details.append(p('“Sole” means you have legal authority to approve alone. “Joint” means another representative must also approve separately.','field-note'));
  const second=e('div',{id:'second-guardian'});second.append(field({id:'secondName',label:'Other representative’s full legal name'},'guardian'),field({id:'secondEmail',label:'Other representative’s email',type:'email'},'guardian'));details.append(second);
 }
 root.append(details);
 const acceptance=section('Guardian approval','guardian-acceptance');
 for(const [id,text]of [['approve','I approve this exact coaching contract and the client’s participation. Approval alone does not make me the client or personally liable for payment. I have reviewed the client’s separate consent choices.'],['authorityConfirmed','I confirm that I hold the authority stated above. I understand Milan must verify authority before coaching begins.']])acceptance.append(field({id,label:text,type:'checkbox',required:true},'guardian'));
 acceptance.append(p('Client’s recorded choices','field-note'));for(const consent of (view.snapshot.consents||CONSENTS).filter(c=>!c.required))acceptance.append(p((view.consents[consent.id]?'Selected: ':'Not selected: ')+consent.label,'clause'));
 root.append(acceptance);return root;
}
function agreementSummary(){
 const offer=view.snapshot.offer||{},parts=firstInvoiceParts(offer),root=e('section',{class:'order-summary','aria-label':'Your agreement summary'});
 root.append(e('h3',{},'Your agreement'),p('Individual training and nutrition plans, weekly check-ins, adjustments and technique feedback.','intake-services'));
 for(const [label,value]of [['Agreed price',offerText(offer)],['First monthly total',euros(parts.total)],['Included onboarding',euros(parts.assessment)],['Starts',dateText(view.snapshot.startDate)],['Initial commitment','One paid month'],['Afterwards','Renews monthly until cancelled']])root.append(e('div',{class:'intake-fact'},e('span',{},label),e('span',{},value)));
 root.append(p('Cancel in text form to the end of your paid month under section 5. Referral credit changes the amount collected; your agreed price stays the same.','field-note'));return root;
}
async function renderForm(){
 let startedRecorded=false;
 const kind=view.kind;let design=null,errors,submitText,submit,submitBlock;
 const modern=kind==='contract'&&view.snapshot.formation==='provider_acceptance_v1'||kind==='questionnaire'&&view.snapshot.questionnaireSections?.some(section=>section.id==='starting');
 if(modern){
  if(kind==='contract'&&!EXAMPLE){const attribution=await window.MGReferral?.ready||window.MGReferral?.read();if(attribution){try{view.referral=await api('invitation-referral',{token,attribution});}catch{}}}
  const ctx={app,state,view,example:EXAMPLE,hints:Object.fromEntries(Object.entries(CLAUSE_HINTS).map(([key,value])=>[key,pricedClauseHint(key,view.snapshot,value)])),contractText,countryControl,birthDateBounds:birthDateBounds(view.serverNow),onChange:()=>saveDraft(),mountUploads:mountQuestionnaireUploads,downloadWithdrawal:()=>downloadFile('withdrawal-form',{token},'MG-Withdrawal-Form.pdf'),referral:referralEntry({...view.referral,apply:code=>api('invitation-referral',{token,code}),onChange:result=>{view.referral=result;const block=document.getElementById('referral-result'),input=document.getElementById('referral-confirmation');if(block&&input){block.hidden=!result.saved;input.required=!!result.saved;input.disabled=!result.saved;input.checked=!!result.saved;state.referralConfirmed=!!result.saved;saveDraft();}}})};
  design=await(kind==='contract'?mountContract(ctx):mountQuestionnaire(ctx));
  ({form,errors,submitText,submit,submitBlock}=design);documentDesign=design;
  document.title=(kind==='contract'?'Your coaching contract':'Your onboarding questionnaire')+' | Milan Grubor Coaching';
 }else{

 const title=kind==='contract'?'Your coaching contract':kind==='guardian'?'Guardian approval':'Your onboarding questionnaire';
 document.title=title+' | Milan Grubor Coaching';
 app.replaceChildren(opening(title,kind==='contract'?'Your coaching, clearly agreed. Check the details below, then accept when you’re ready.':kind==='guardian'?`${view.client.name}, who is under 18, has provided your email address as their legal guardian. Please review their coaching contract and confirm your authority and approval below.`:'Tell me about your goals, training and nutrition. Leave questions blank if they do not apply.'));
 app.querySelector('.opening').append(p('Your completed PDF is available after submission.','download-promise'));
 if(kind==='questionnaire'){const info=information('This is what it looks like. If you have any questions still, please message me on WhatsApp at +49 1520 4380224.','Example tooltip');app.querySelector('.opening').append(e('p',{class:'tooltip-introduction'},'Throughout, you will see tooltips marked by ',info.toggle,' to help you. Simply click on them to reveal or close the tooltip.'),info.panel);}
 app.append(p('Your draft stays in this browser on this device. Your completed PDF is available after submission.','field-note'));
 const nav=e('nav',{class:'document-nav','aria-label':'Document sections'}),paper=e('div',{class:'paper'});form=e('form',{id:'document-form'});form.append(paper);
 if(kind==='contract'){
  const summary=section('Your coaching agreement','overview');summary.append(e('div',{class:'summary'},e('div',{},e('strong',{},euros(feeForPeriod(view.snapshot.offer||{},0))),e('span',{},'per month · VAT exempt')),e('div',{},e('strong',{},'Monthly'),e('span',{},'continues monthly until cancelled')),e('div',{},e('strong',{},(view.snapshot.responseHours||48)+' hours'),e('span',{},'response deadline'))),p('Agreed start: '+dateText(view.snapshot.startDate),'clause'));
  summary.append(p('Agreed price: '+offerText(view.snapshot.offer||{}),'clause'),p('Provider: Igor Grubor, trading as Milan Grubor Coaching','clause'),p([view.snapshot.provider.street,view.snapshot.provider.postcodeCity,'Germany'].filter(Boolean).join(', '),'field-note'),p(view.snapshot.provider.email+' · '+view.snapshot.provider.phone,'field-note'));
  const saved=view.referral||{};
  const referral=referralEntry({...saved,apply:code=>api('invitation-referral',{token,code}),onChange:result=>{view.referral=result;}});
  paper.append(summary,referral,clientDetails(true),contractSections(),paymentSection(),consentSection());
  if(!EXAMPLE){const attribution=await window.MGReferral?.ready||window.MGReferral?.read();if(attribution){try{const result=await api('invitation-referral',{token,attribution});if(result.saved&&!saved.saved){referral.replaceWith(referralEntry({...result,apply:code=>api('invitation-referral',{token,code})}));view.referral=result;}}catch{}}}
 }else if(kind==='questionnaire')paper.append(clientDetails(false),questionnaireSections());
 else{state.identity=view.client;paper.append(contractSections(),guardianSections());}
 errors=e('div',{id:'form-error',class:'notice error',hidden:true,tabindex:'-1'}),status=p('','saved-status');status.id='save-status';
 submitText=kind==='contract'?(view.snapshot.paymentExempt?paymentExemptionCopy(getLanguage()).submit:'Accept contract — obligation to pay '+offerText(view.snapshot.offer||{})):kind==='guardian'?'Submit guardian approval':'Submit questionnaire';
 submit=e('button',{class:'button',type:'submit'},submitText);
 submitBlock=e('div',{class:'submit-section'},errors,status,kind==='contract'?agreementSummary():null,submit,p(kind==='contract'?'Download your completed contract after submission. Your questionnaire invitation follows separately.':'Your completed PDF will be available to download immediately after submitting.','field-note'));paper.append(submitBlock);
 const navItems=kind==='contract'?[['Overview','overview'],['Client details','client-details'],['Terms and Conditions','terms-conditions'],['Agreements to Processing','processing-agreements'],['Withdrawal form','withdrawal-form'],['Payment','payment'],['Acceptance','acceptance']]:kind==='questionnaire'?[['Client details','client-details'],...(view.snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS).map(s=>[s.title,s.id]),['Attachments','attachments'],['Confirmation','confirmation']]:[['Contract','clause-section-0'],['Your details','guardian-details'],['Approval','guardian-acceptance']];
 for(const [label,id]of navItems)nav.append(e('a',{href:'#'+new URLSearchParams({token,section:id}),onclick:event=>{event.preventDefault();history.replaceState(null,'',languageHref(location.pathname+'#'+new URLSearchParams({token,section:id}))); const target=document.getElementById(id);const disclosure=target?.closest('details');if(disclosure)disclosure.open=true;target?.scrollIntoView({block:'start',behavior:'smooth'});}},label));
 if(!EXAMPLE)nav.append(p('Invitation expires '+dateText(view.expiresAt)+'.','expiry'));
 app.append(e('div',{class:'layout'},nav,form));renderFiles();updateConditional();

 }
 form.addEventListener('input',()=>{if(!startedRecorded){startedRecorded=true;api('started',{token}).catch(()=>{});}collect();updateConditional();design?.refresh();validateClientFields();for(const paragraph of form.querySelectorAll('.clause')){if(paragraph._refreshClause)paragraph._refreshClause();else for(const node of paragraph.querySelectorAll('[data-contract-text]'))node.textContent=contractText(node.dataset.contractText,view.snapshot,state.identity);}const second=document.querySelector('#second-guardian');if(second)second.hidden=state.guardian?.authority!=='joint';saveDraft();});
 form.addEventListener('change',event=>{if(event.target.dataset.path==='answers.unlimitedDays'){for(const input of form.querySelectorAll('[data-path="answers.availableDays"]'))input.checked=event.target.checked;}else if(event.target.dataset.path==='answers.availableDays'){const unlimited=form.querySelector('[data-path="answers.unlimitedDays"]');if(unlimited)unlimited.checked=[...form.querySelectorAll('[data-path="answers.availableDays"]')].every(input=>input.checked);}collect();updateConditional();design?.refresh();validateClientFields();saveDraft();});
 form.addEventListener('invalid',event=>{
  const input=form.querySelector('input:invalid,select:invalid,textarea:invalid');if(event.target!==input)return;
  errors.textContent=t(input.validationMessage);errors.hidden=false;
  input.classList.add('invalid-field');input.setAttribute('aria-invalid','true');
  const id=input.dataset.validationError||'validation-'+(input.id||++infoId);input.dataset.validationError=id;
  let message=document.getElementById(id);if(!message){message=e('p',{id,class:'form-error field-note',role:'alert'});input.after(message);}
  message.textContent=errors.textContent;
  input.setAttribute('aria-describedby',[...new Set((input.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean).concat(id))].join(' '));
  for(let parent=input.parentElement;parent&&parent!==form;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  design?.reveal?.(input);input.scrollIntoView({block:'center',behavior:'smooth'});input.focus();
 },true);
 collect();validateClientFields();
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(finished)return;
  errors.hidden=true;if(design&&!design.validate())return;collect();validateClientFields();if(!form.reportValidity())return;
  collect();if(kind==='questionnaire'&&!design){const progress=questionnaireCompletion(state.answers,view.snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS,view.permissions);if(progress.ratio<0.5&&!await modal('Are you sure you want to submit?','Fewer than half of the questions have answers. You can continue if the rest do not apply. If I need more information, I will reach out.',[],'Continue'))return;}submit.disabled=true;submit.textContent='Submitting…';
  const attempt=crypto.getRandomValues(new Uint8Array(32));const attemptKey=Array.from(attempt,b=>b.toString(16).padStart(2,'0')).join('');
  try{
   submit.textContent='Preparing your document…';const turnstileToken=EXAMPLE?'':await window.CoachingTurnstile.challenge('onboarding',submitBlock),verification=await api('begin-submission',{token,attempt:attemptKey,turnstileToken});
   if(kind==='questionnaire'&&!EXAMPLE){
    for(let i=0;i<files.length;i++){
     submit.textContent=`Uploading file ${i+1} of ${files.length}…`;
     const response=await fetch('/api/onboarding/upload',{method:'POST',headers:{'Content-Type':files[i].file.type,'X-Upload-Proof':verification.proof,'X-Invitation-Token':token,'X-Submission-Key':attemptKey,'X-File-Slot':String(i),'X-File-Name':encodeURIComponent(files[i].file.name),'X-Original-File-Name':encodeURIComponent(files[i].originalName||files[i].file.name)},body:files[i].file,cache:'no-store',referrerPolicy:'same-origin',redirect:'follow'});
     if(!response.ok){const problem=await response.json().catch(()=>({}));throw makeApiError(problem,{action:'upload',messages:errorText,status:response.status});}
    }
   }
   submit.textContent='Creating your PDF…';
   const payload={...collect(),paymentExemptionVersion:view.paymentExemption?.version||0,token,attempt:attemptKey,proof:verification.proof,...(kind==='guardian'?state.guardian:{})};delete payload.files;
   if(EXAMPLE)exampleSession.setFiles(files);
   let result;try{result=await api('submit',payload);}catch(error){try{result=await api('recover',{token,attempt:attemptKey});}catch{throw error;}}
   finished=true;clearTimeout(saveTimer);clearInterval(pollTimer);clearTimeout(expiryTimer);
   await saving.catch(()=>{});
   if(store)await store.clear().catch(()=>{});else if(draftId)await clearDraft(draftId).catch(()=>{});files=[];state={};token=null;view=null;store=null;documentDesign?.cleanup();documentDesign=null;form.replaceChildren();form=null;history.replaceState(null,'',intakePath('download')+'#receipt='+result.receipt);
   try{await renderReceipt(result.receipt,true);}catch(error){
    app.replaceChildren(opening('Your submission was received','Your draft has been cleared. Your documents are saved; reload this page to retry the downloads.'),notice(error.message,'error'),button('Retry downloads',()=>location.reload()));
   }
  }catch(error){showError(error);submit.disabled=false;submit.textContent=submitText;}
 });
}
async function renderReceipt(receipt,justSubmitted=false){
 restoreDocumentHost(app);
 const result=await api('receipt',{receipt});
 if(['contract','questionnaire'].includes(result.kind)&&!['offer_withdrawn','offer_expired'].includes(result.contractState))return renderConfirmation({app,result,payment:()=>{history.replaceState(null,'',intakePath('payment')+'#payment='+result.paymentToken);return renderPayment(result.paymentToken);},download:()=>{const file=result.files.find(file=>file.id==='contract-final')||result.files.find(file=>/\.pdf$/i.test(file.name));return result.singleUse||!file?downloadFile('bundle',{receipt},result.kind+'-documents.zip'):downloadFile('file',{receipt,file:file.id},file.name);}});
 const heading=e('div',{class:'result-heading'},e('h2',{},justSubmitted?'Your document has been received!':'Your documents'),e('span',{class:'success-icon','aria-hidden':'true'},'✓'));
 const card=e('div',{class:'result-card'},heading,p(result.portalOnly?'Your answers are saved. Download your questionnaire from the app after signing in.':'Download your copy below. Keep it somewhere safe.','lead')),errors=e('div',{class:'notice error',hidden:true});
 if(['provider_pending','provider_acceptance_sending'].includes(result.contractState)){heading.querySelector('h2').textContent='Your offer is awaiting approval';card.append(notice('I’ll accept by email within seven calendar days of receipt, or your offer expires without charge. The completed contract follows as an email attachment.'));}
 if(['provider_pending','provider_acceptance_sending','guardian_pending'].includes(result.contractState)&&result.offerExpiresAt)card.append(button('Withdraw my offer',async()=>{await api('withdraw-offer',{receipt});await renderReceipt(receipt);},'secondary'));
 if(['offer_withdrawn','offer_expired'].includes(result.contractState)){heading.querySelector('h2').textContent=result.contractState==='offer_withdrawn'?'Your offer has been withdrawn':'Your offer has expired';card.append(p('No contract or payment was created. Contact Milan if you would like to begin again.'));}
 if(result.contractState==='guardian_pending')card.append(notice('Required guardian approval is pending. A separate approval email has been sent to the guardian.'));
 if(result.kind==='contract')card.append(p('Milan will send your questionnaire invitation separately after approving it.','field-note'));
 if(result.referralShare)card.append(referralShare(result.referralShare));
 if(result.kind==='questionnaire')card.append(e('section',{class:'submission-next'},e('h3',{},'What happens next'),p('Milan will review your questionnaire and prepare your initial assessment and plan. These are due within 72 hours after the agreed start, first payment and complete necessary onboarding information have all been received.'),p('Your private dashboard setup invitation is shared separately after your identity has been verified. Questions in the meantime? Message Milan on WhatsApp.','field-note')));
 if(result.kind==='checkin')card.append(e('section',{class:'submission-next'},e('h3',{},'What happens next'),p('Milan will review your check-in and respond within 48 hours. If further assessment is needed, the response will explain the next steps and expected follow-up time.')));
 if(result.portalAvailable)card.append(e('a',{href:'/client',class:'button secondary'},'Return to your dashboard'));
 const receiptButtons=[];
 for(const file of result.files){
  const row=e('div',{class:'download-row'},e('span',{},file.name,e('small',{},file.description||'')));
  if(!result.singleUse){const download=button('Download',async()=>{download.disabled=true;try{await downloadFile('file',{receipt,file:file.id},file.name);}catch(error){showError(error,errors);}finally{download.disabled=false;}});receiptButtons.push(download);row.append(download);}card.append(row);
 }
 const bundle=button('Download all documents as ZIP',async()=>{bundle.disabled=true;try{await downloadFile('bundle',{receipt},result.kind+'-documents.zip');for(const button of receiptButtons)button.disabled=true;bundle.textContent='Downloaded';card.append(p('This download link has been used. Contact Milan Grubor Coaching if you need another copy.','field-note'));}catch(error){showError(error,errors);bundle.disabled=false;}},'');receiptButtons.push(bundle);if(!result.portalOnly)card.append(e('div',{class:'actions'},bundle));else card.append(e('a',{href:'/client',class:'button secondary'},'Open the app'));
 if(!result.paymentExemption?.blocked&&result.paymentRoute==='bank_transfer'){card.append(notice(result.paymentStatus==='paid'?'Your bank transfer has been confirmed.':'Milan will send you the bank details and payment reference. Your payment will be confirmed after it reaches the account.'),p('Payment method: Bank Transfer','field-note'));}
 if(result.paymentExemption?.blocked){const copy=paymentExemptionCopy(getLanguage());card.append(notice(result.paymentExemption.pending?copy.pending:copy.enabled),e('a',{href:'/client',class:'button secondary'},copy.openApp));}
 if(!result.paymentExemption?.blocked&&result.paymentRoute==='stripe'){
  card.append(button('Open payment setup',()=>{history.replaceState(null,'',intakePath('payment')+'#payment='+result.paymentToken);renderPayment(result.paymentToken);},''),p('Agreed price: '+offerText(result.offer||{})+'. First collection on '+dateText(result.startDate)+'.','field-note'),p('Payment status: '+result.paymentStatus.replace(/_/g,' '),'field-note'));
 }
 card.append(errors);app.replaceChildren(opening('Your copy, ready to keep',result.singleUse?'Your verified email link allows one ZIP download.':'Your completed invitation is closed. You can download your documents below.'),card);
}
const currency=value=>new Intl.NumberFormat(localeFor(getLanguage()),{style:'currency',currency:'EUR'}).format(value/100);
let paymentRefresh=null;
async function renderPayment(paymentToken){
 clearTimeout(paymentRefresh);
 const result=await api('payment-status',{paymentToken}),errors=e('div',{class:'notice error',hidden:true}),main=e('div',{class:'payment-main'}),summary=e('aside',{class:'payment-summary'}),card=e('div',{class:'result-card payment-layout'},main,summary),parts=firstInvoiceParts(result.offer||{});
 if(result.paymentExemption?.blocked){const copy=paymentExemptionCopy(getLanguage());app.replaceChildren(opening(copy.label,result.paymentExemption.pending?copy.pending:copy.enabled),e('a',{href:'/client',class:'button'},copy.openApp));return;}
 const labels={not_started:'Payment setup',checkout_open:'Setup in progress',checkout_abandoned:'Setup unfinished',authorisation_failed:'Setup unfinished',scheduled:'Payment method saved',paid:'Payment received',pending:'Collection processing',authorisation_pending:'Authorisation processing',payment_failed:'Payment needs attention',authentication_required:'Confirmation needed',setup_needs_review:'Setup needs attention',disputed:'Payment under review',cancelled:'Payments ended',refunded:'Payment refunded',active:'Automatic payments active',outstanding:'Outstanding payment',uncollectible:'Payment needs attention'};
 main.append(e('span',{class:'payment-status-pill'},labels[result.paymentStatus]||result.paymentStatus.replaceAll('_',' ')),e('h2',{},'Set up your payments'),p('Choose how you’d like to pay. Renewals follow your agreed billing cycle automatically.','lead'));
 let referral=null;
 if(result.paymentRoute==='stripe'){
  try{referral=await api('payment-referral',{paymentToken,...(!EXAMPLE?{attribution:await window.MGReferral?.ready||window.MGReferral?.read()}: {})});}catch(error){main.append(p('Your referral could not be loaded. Retry before continuing.','field-note'),button('Retry',()=>renderPayment(paymentToken)));showError(error,errors);main.append(errors);app.replaceChildren(opening('Your payment'),card);return;}
  const saved=!!(referral.claim||referral.pendingAttribution);
  main.append(referralEntry({saved,confirmed:!!referral.claim,apply:async code=>{const response=await api('payment-referral',{paymentToken,code,requestId:crypto.randomUUID().replaceAll('-','')});await renderPayment(paymentToken);return response;}}));
 }
 const credit=Math.min(referral?.balance||0,parts.support),fact=(label,value,total=false)=>e('div',{class:'intake-fact'+(total?' total':'')},e('span',{},label),e('span',{},value));
 summary.append(e('h2',{},'Your coaching'),p('Training · Nutrition · Weekly check-ins','field-note'),fact('Agreed monthly price',offerText(result.offer||{})),fact('First monthly total',currency(parts.total)),fact('Included onboarding',currency(parts.assessment)));
 if(credit)summary.append(fact('Available referral credit','−'+currency(credit)));
 if(referral?.pendingAttribution)summary.append(p('Referral saved. Eligible credit becomes available after payment setup.','field-note'));
 if(Number.isSafeInteger(result.nextPaymentAmount)&&result.nextPaymentAt)summary.append(fact('Next scheduled collection',currency(result.nextPaymentAmount),true),p(dateText(result.nextPaymentAt),'field-note'));
 else if(['not_started','checkout_open','checkout_abandoned','authorisation_failed'].includes(result.paymentStatus))summary.append(fact('First collection before pending credits',currency(parts.total-credit),true),p('Due on '+dateText(result.startDate)+'. Your agreed monthly price is unchanged by referral credit.','field-note'));
 summary.append(p('Monthly renewal from your agreed start date. Cancel under the terms of your contract.','field-note'));
 if(result.paymentRoute==='bank_transfer')main.append(p(result.paymentStatus==='paid'?'Your bank transfer has been confirmed.':'Use the bank details and reference previously supplied by Milan.','field-note'));
 else if(['not_started','checkout_open','checkout_abandoned','authorisation_failed'].includes(result.paymentStatus)){
  const methods=e('fieldset',{class:'payment-methods'},e('legend',{class:'sr-only'},'Choose your payment method'));
  for(const [value,label,note]of [['sepa_debit','SEPA Direct Debit','Recommended · automatic collection in euros'],['card','Use card or wallet instead','Credit / debit card · Apple Pay or Google Pay on supported devices']]){
   const input=e('input',{type:'radio',name:'payment-method',value});input.checked=value===(result.paymentMethod||'sepa_debit');methods.append(e('label',{class:'choice'},input,e('span',{},label,e('small',{class:'powered-by-stripe'},note))));
  }
  const setup=button('Continue to secure payment setup',async()=>{setup.disabled=true;setup.textContent='Opening payment setup…';try{const method=methods.querySelector('input:checked').value,pay=await api('checkout',{paymentToken,method});if(pay.url)location.assign(pay.url);else await renderPayment(paymentToken);}catch(error){showError(error,errors);setup.disabled=false;setup.textContent='Continue to secure payment setup';}},'');
  main.append(methods,setup,p('Stripe securely handles your payment details and any SEPA mandate.','field-note'));
 }else if(['payment_failed','authentication_required','setup_needs_review','disputed','outstanding','uncollectible'].includes(result.paymentStatus)){
  main.append(p('Update your details or switch payment methods to resolve this payment.','field-note'));
  for(const [method,label]of [['sepa_debit','Update payment details — SEPA'],['card','Use card or wallet instead']])main.append(button(label,async()=>{try{const updated=await api('payment-update',{paymentToken,method});if(updated.url)location.assign(updated.url);else await renderPayment(paymentToken);}catch(error){showError(error,errors);}}));
 }else if(['scheduled','active'].includes(result.paymentStatus))main.append(p('Your payment method is saved. Collections follow the dates in your agreement.','field-note'));
 else if(result.paymentStatus==='paid')main.append(p('Your payment is confirmed. Your monthly renewals will be collected automatically.','field-note'));
 else if(['pending','authorisation_pending'].includes(result.paymentStatus))main.append(p('Stripe is processing your authorisation or collection. This page updates when the status is confirmed.','field-note'));
 else main.append(p(labels[result.paymentStatus]||'Your current payment status is shown above.','field-note'));
 main.append(errors);app.replaceChildren(opening('Your payment','One setup. Your coaching continues month by month.'),card);
 if(!EXAMPLE&&['pending','authorisation_pending','checkout_open','scheduled'].includes(result.paymentStatus))paymentRefresh=setTimeout(()=>{if(location.pathname.endsWith('/payment')&&!document.hidden)renderPayment(paymentToken).catch(()=>{});},10000);
}

async function downloadFile(action,body,name,admin=false){
 if(EXAMPLE&&exampleSession){const blob=await exampleSession.download(action,body);const href=URL.createObjectURL(blob),link=e('a',{href,download:name});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);return;}
 const response=await fetch('/api/onboarding/'+action,{method:'POST',headers:{'Content-Type':'application/json',},body:JSON.stringify({...body,language:body.language||getLanguage()}),cache:'no-store',redirect:action.startsWith('admin/')?'manual':'follow'});
 if(!response.ok||response.type==='opaqueredirect'){const problem=await response.json().catch(()=>({}));if(isAdminSessionEnded(action,response,problem))throw makeApiError({code:'unauthorised'},{action,status:response.status});throw makeApiError(problem,{action,messages:errorText,status:response.status});}
 const objectURL=URL.createObjectURL(await response.blob()),link=e('a',{href:objectURL,download:name});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectURL),60000);
}
async function admin(){return (await import('../admin/app.js')).startAdmin({app,api,downloadFile});}
async function expire(message){
 finished=true;clearInterval(pollTimer);clearTimeout(expiryTimer);clearTimeout(saveTimer);
 await saving.catch(()=>{});
 if(store)await store.clear().catch(()=>{});else if(draftId)await clearDraft(draftId).catch(()=>{});files=[];state={};token=null;form=null;
 app.replaceChildren(opening('Invitation unavailable',message),notice('Contact Milan for a new invitation. Any draft this site could access on this browser has been cleared.'));
 history.replaceState(null,'',languageHref(location.pathname));
}
async function init(){

 await sweepExpired().catch(()=>{});
 let path=location.pathname.replace(/\/$/,'');
 if(EXAMPLE){const {createExampleSession}=await import('./example-session.js');exampleSession=createExampleSession(path.split('/').at(-1));path=path.replace('/example','');}
 if(path==='/onboarding/signed-out'){document.body.classList.add('management-body');const reason=new URLSearchParams(location.search).get('reason');app.replaceChildren(e('div',{class:'admin-login-screen'},e('h1',{},'Administrator sign in'),p(reason==='inactivity'?'Logged out due to inactivity.':'You are logged out.','session-information'),e('a',{href:administratorPath(location,document)+'?sign_in='+Date.now(),class:'button'},'Sign in')));return;}
 if(isAdministratorPage(document,location))return admin();
 if(path==='/terms')return (await import('../coaching/terms.js')).startTerms({app,api});
 if(path==='/cancel')return (await import('../coaching/cancellation.js')).startCancellation({app,api});
 if(path==='/billing')return (await import('../coaching/billing-portal.js')).startPortal({app,api});
 if(path==='/check-in')return (await import('../check-in/app.js')).startCheckin({app,api,renderReceipt});
 const params=new URLSearchParams(location.hash.slice(1));
 if(path==='/onboarding/verify-whatsapp')return (await import('./verify-whatsapp.js')).startWhatsAppVerification({app,api,token:params.get('token')});
 if(path==='/onboarding/payment')return renderPayment(params.get('payment'));
 if(path==='/onboarding/download'){const receipt=params.get('receipt');if(!receipt)throw new Error(errorText.download_unavailable);return renderReceipt(receipt);}
 token=params.get('token')||(EXAMPLE?(path.endsWith('questionnaire')?'f':'e').repeat(64):null);if(!token)throw new Error(errorText.invitation_unavailable);
 draftId=await invitationHash(token);
 try{view=await api('view',{token});}catch(error){await clearDraft(draftId).catch(()=>{});throw error;}
 if(!path.endsWith('/'+view.kind))throw new Error('Use the exact invitation link from your email.');
 try{
  store=await draftStore(draftId,view.draftKey,view.expiresAt);
  const saved=await store.load();if(saved){state={...state,...saved};for(const meta of saved.files||[]){const file=await store.loadFile(meta);if(file)files.push({id:meta.id,file,originalName:meta.originalName||meta.name,description:meta.description||''});}}
 }catch{store=null;}
 state.identity={name:view.name,...(view.identity||{}),...state.identity,email:EXAMPLE?(state.identity.email||view.email):view.email};
 if(view.kind==='guardian')state.guardian={name:view.name,...state.guardian};
 await renderForm();
 const requestedSection=params.get('section');if(requestedSection&&/^[a-z0-9-]+$/.test(requestedSection))document.getElementById(requestedSection)?.scrollIntoView({block:'start'});
 if(EXAMPLE)return;
 expiryTimer=setTimeout(()=>expire(errorText.invitation_unavailable),Math.max(1,view.expiresAt-view.serverNow));
 const check=async()=>{if(finished)return;if(Date.now()>=view.expiresAt){await expire(errorText.invitation_unavailable);return;}try{await api('view',{token});}catch(error){if(error.code==='invitation_unavailable')await expire(error.message);}};
 pollTimer=setInterval(check,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});window.addEventListener('pageshow',check);
}
export async function startInterface(){await init().catch(error=>{app.replaceChildren(opening('Document unavailable',error.message),notice('Contact Milan at milan@milangrubor.com if you need help.','error'));});}
if(document.documentElement.dataset.mgInterfaceManaged!=='true')void startInterface();
