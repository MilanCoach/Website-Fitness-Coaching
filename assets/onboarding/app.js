import { CONTENT_VERSION, CLIENT_FIELDS, CONSENTS, QUESTIONNAIRE_SECTIONS, CLAUSE_HINTS, SEPA_COUNTRIES, MAX_FILES, MAX_FILE_BYTES, FILE_TYPES, ageOn, monthlyPeriod } from './schema.js';
import { CONTRACT_SECTIONS } from './contract-content.js';
import { contractText } from './text.js';
import { draftStore, invitationHash, clearDraft, sweepExpired } from './drafts.js';

const app=document.querySelector('#app');
const e=(tag,attrs={},...children)=>{const node=document.createElement(tag);for(const [key,value] of Object.entries(attrs)){if(key==='class')node.className=value;else if(key.startsWith('on'))node.addEventListener(key.slice(2),value);else if(value!==undefined&&value!==null&&value!==false)node.setAttribute(key,value===true?'':value);}for(const child of children.flat(Infinity))if(child!==null&&child!==undefined&&child!==false)node.append(child instanceof Node?child:document.createTextNode(String(child)));return node;};
const button=(text,action,style='secondary')=>e('button',{type:'button',class:'button '+style,onclick:action},text);
const p=(text,cls)=>e('p',{class:cls},text);
const notice=(text,cls='')=>e('div',{class:'notice '+cls},text);
const dateText=value=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Berlin'}).format(new Date(value));
const errorText={invitation_unavailable:'This invitation has expired, been revoked or already been submitted. Contact Milan for a new invitation.',download_unavailable:'This download link has expired. Contact Milan for a new copy.',unauthorised:'Sign in with the administrator account or check your administrator password.',onboarding_setup_required:'Private document storage has not been configured yet. Contact Milan.',minimum_age_16:'Coaching is available from age 16. Check your date of birth.',guardian_details_required:'Enter a guardian’s full name and a different, valid email address.',invited_email_required:'Use the email address that received this invitation.',early_start_or_later_date_required:'Your agreed start is within the withdrawal period. Select the separate early-start request if you want to start on that date, or ask Milan to arrange a later start.',file_too_large:'Each attachment must be 10 MB or smaller.',file_type_not_supported:'Use PDF, DOCX, XLSX, TXT, JPG, PNG, WebP, HEIC or HEIF files.',invalid_iban:'Check the IBAN for the SEPA account.',confirm_sepa_core:'Confirm that your account supports SEPA Core Direct Debit in euros.',sepa_account_check_required:'Confirm that you do not have an eligible SEPA account.',guardian_approval_pending:'The required guardian approvals are still pending.',second_guardian_required:'Enter the other required guardian’s name and a different, valid email address.',rate_limited:'Too many requests. Please wait a minute and try again.',start_date_passed:'The agreed start date has passed. Contact Milan for a new invitation.',payment_due_on_start_date:'Your first payment is due on your agreed coaching start date. Return to this download page on that date.',stripe_only_without_sepa:'Stripe is available only for clients without an eligible SEPA account.',media_consent_required:'Media consent is needed before uploading files. Contact Milan to arrange this.',accuracy_confirmation_required:'Please confirm your information is accurate.',submission_in_progress:'Your submission is still being processed. Please wait before trying again.',payment_preparing:'Your payment page is being prepared. Please try again in a moment.',setup_incomplete:'Finish the setup items shown above before sending invitations.'};
async function api(action,body={},admin=false){
 const response=await fetch('/api/onboarding/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(admin&&adminPassword?{Authorization:'Bearer '+adminPassword}:{})},body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',referrerPolicy:'same-origin'});
 let result;try{result=await response.json();}catch{result={code:'service_unavailable'};}
 if(!response.ok){const error=new Error(errorText[result.code]||result.code?.replace(/_/g,' ')||'The request could not be completed. Please try again.');error.code=result.code;error.field=result.field;error.missing=result.missing;throw error;}return result;
}
const opening=(title,lead,eyebrow='PRIVATE CLIENT DOCUMENTS')=>e('div',{class:'opening'},p(eyebrow,'eyebrow'),e('h1',{},title),lead?p(lead,'lead'):null);
function showError(error,target){
 const box=target||document.querySelector('#form-error');if(!box)return;
 box.textContent=error.message||String(error);box.hidden=false;box.setAttribute('role','alert');
 if(error.field){const input=document.querySelector(`[data-path$=".${CSS.escape(error.field)}"]`);if(input){input.classList.add('invalid-field');input.focus();return;}}
 box.scrollIntoView({block:'center',behavior:'smooth'});
}
let infoId=0;
function information(text,label='More information'){
 const id='info-'+(++infoId),panel=e('div',{id,class:'info-panel',hidden:true},text),toggle=e('button',{type:'button',class:'info-button','aria-label':label,'aria-expanded':'false','aria-controls':id},'i');
 toggle.addEventListener('click',()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));});return {toggle,panel};
}
function section(title,id,hint){
 const root=e('section',{class:'document-section',id}),heading=e('div',{class:'section-title'});
 if(hint){const info=information(hint,'Information about '+title);heading.append(info.toggle,e('h2',{},title));root.append(heading,info.panel);}else{heading.append(e('h2',{},title));root.append(heading);}return root;
}
const countryCodes='AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
const countries=countryCodes.map(code=>({code,name:countryNames.of(code)})).sort((a,b)=>a.name.localeCompare(b.name));
let state={identity:{},answers:{},consents:{},mandate:{}},files=[],store=null,draftId=null,view=null,token=null,preview=false,expiryTimer=null,pollTimer=null,saveTimer=null,saving=Promise.resolve(),finished=false,form=null,adminPassword='';
const get=(path)=>path.split('.').reduce((obj,key)=>obj?.[key],state);
const set=(path,value)=>{const keys=path.split('.');let obj=state;for(const key of keys.slice(0,-1))obj=obj[key]||(obj[key]={});obj[keys.at(-1)]=value;};
function field(def,prefix='answers',inline=false){
 const path=prefix+'.'+def.id,id=prefix+'-'+def.id,value=get(path),type=def.type||'text';
 let root=e(['radio','checks'].includes(type)?'fieldset':'div',{class:'field'+(inline?' inline-field':'')});
 const inner=e('div');let input;
 const labelText=def.label+(def.required?' *':'');
 if(type==='radio'||type==='checks'){
  root.append(e('legend',{},labelText));const options=e('div',{class:'options'});
  for(const option of def.options){
   const check=e('input',{type:type==='checks'?'checkbox':'radio',name:path,value:option,'data-path':path,'data-array':type==='checks'?'true':null});check.checked=type==='checks'?Array.isArray(value)&&value.includes(option):value===option;
   options.append(e('label',{class:'choice compact'},check,e('span',{},option)));
  }root.append(options);
 }else if(type==='checkbox'){
  input=e('input',{type:'checkbox',id,'data-path':path});input.checked=value===true;root.append(e('label',{class:'choice',for:id},input,e('span',{},def.label)));
 }else{
  const label=e('label',{for:id},labelText);inner.append(label);
  if(type==='country'){
   input=e('select',{id,'data-path':path,required:def.required,autocomplete:def.auto||'off'},e('option',{value:''},'Select country'));
   for(const c of countries)input.append(e('option',{value:c.code},c.name));input.value=value||'';
  }else if(type==='textarea')input=e('textarea',{id,'data-path':path,maxlength:8000,rows:4},value||'');
  else input=e('input',{id,'data-path':path,type,value:value??'',required:def.required,autocomplete:def.auto||'off',min:def.min,max:def.max,step:def.step,maxlength:type==='number'?null:254,readonly:def.readonly});
  inner.append(input);
  if(def.conversion){const conversion=e('output',{class:'converted',for:id});const update=()=>{const n=Number(input.value);if(!input.value||!Number.isFinite(n)){conversion.textContent='';return;}if(def.conversion==='weight')conversion.textContent=`Weight*: ${(n*2.2046226218).toFixed(1)} lb`;else{const inches=n/2.54;conversion.textContent=`Height*: ${Math.floor(inches/12)} ft ${(inches%12).toFixed(1)} in`;}};input.addEventListener('input',update);update();inner.append(conversion);}
  root.append(inner);
 }
 if(def.hint){if(inline)root.append(e('div',{class:'field-hint'},def.hint));else{const info=information(def.hint,'Information about '+def.label);const label=root.querySelector('label,legend');if(label){if(label.tagName==='LEGEND')label.prepend(info.toggle,' ');else{const row=e('div',{class:'field-label-row'});label.replaceWith(row);row.append(info.toggle,label);}root.append(info.panel);}}}
 if(inline){const update=()=>root.classList.toggle('has-value',!!input?.value);input?.addEventListener('input',update);input?.addEventListener('change',update);update();}
 if(def.guardian)root.dataset.guardian='true';if(def.showIf)root.dataset.showIf=def.showIf;
 return root;
}
function collect(){
 const arrays=new Map();
 for(const input of form.querySelectorAll('[data-path]')){
  const path=input.dataset.path;
  if(input.dataset.array){if(!arrays.has(path))arrays.set(path,[]);if(input.checked)arrays.get(path).push(input.value);}
  else if(input.type==='radio'){if(input.checked)set(path,input.value);}
  else set(path,input.type==='checkbox'?input.checked:input.value);
 }
 for(const [path,value]of arrays)set(path,value);
 return {...state,attachments:files.map((f,slot)=>({slot,description:f.description})),files:files.map(f=>({id:f.id,name:f.file.name,type:f.file.type,lastModified:f.file.lastModified,description:f.description}))};
}
function saveDraft(){
 if(preview||finished||!store)return;
 clearTimeout(saveTimer);saveTimer=setTimeout(()=>{
  const data=collect();saving=saving.catch(()=>{}).then(()=>store.save(data));
  saving.then(()=>{if(!finished)document.querySelector('#save-status').textContent='Draft saved in this browser on this device.';}).catch(()=>{if(!finished)document.querySelector('#save-status').textContent='This browser could not save the draft. Keep this page open until you submit.';});
 },450);
}
function updateConditional(){
 const minor=ageOn(state.identity.birthDate,Date.now())<18;
 for(const node of form.querySelectorAll('[data-guardian]')){node.hidden=!minor;for(const input of node.querySelectorAll('input'))input.required=minor;}
 for(const node of form.querySelectorAll('[data-show-if]'))node.hidden=state.answers[node.dataset.showIf]!=='Yes';
 const bank=state.bankCountry,sepa=SEPA_COUNTRIES.has(bank)&&!view.snapshot.sepaExceptionReason;
 const mandate=form.querySelector('#mandate-fields');if(mandate){mandate.hidden=!bank||!sepa;for(const input of mandate.querySelectorAll('input'))input.required=sepa&&['holder','street','address','bank','iban'].some(key=>input.dataset.path==='mandate.'+key);}
 const stripe=form.querySelector('#stripe-warning');if(stripe)stripe.hidden=!bank||sepa;
 const sepaConfirmation=form.querySelector('#sepa-confirmation');if(sepaConfirmation)sepaConfirmation.hidden=!bank||!sepa;
 const guardianNote=form.querySelector('#guardian-note');if(guardianNote)guardianNote.hidden=!minor;
 for(const input of form.querySelectorAll('[data-required-sepa]'))input.required=!!bank&&sepa;
 for(const input of form.querySelectorAll('[data-required-stripe]'))input.required=!!bank&&!sepa;
}
function clientDetails(inline){
 const details=section('Client details','client-details','Use your full legal details. Filled contract fields look like text when you leave them; click a value to edit it again.');
 for(const def of CLIENT_FIELDS){const f={...def,readonly:def.id==='email'||view.kind==='questionnaire'&&def.id==='birthDate'};details.append(field(f,'identity',inline));}
 if(view.kind==='questionnaire')details.append(p('Coaching language: English','field-note'));
 const guardianNote=notice('Because you are under 18, a separate approval link will be sent to your guardian. The contract remains pending until every required approval has been received and Milan has checked authority.');guardianNote.id='guardian-note';details.append(guardianNote);
 return details;
}
function contractSections(){
 const root=e('div');
 view.snapshot.sections.forEach((s,index)=>{
  const sec=section(s.title,'clause-section-'+index,CLAUSE_HINTS[s.title]);
  for(const raw of s.paragraphs){
   const paragraph=p('','clause'),number=raw.match(/^(\d+\.\d+)\s/);const hint=number&&CLAUSE_HINTS[number[1]];
   if(hint){const info=information(hint,'Explanation of section '+number[1]);paragraph.append(info.toggle,document.createTextNode(' '));sec.append(paragraph,info.panel);}else sec.append(paragraph);
   const span=e('span',{'data-contract-text':raw},contractText(raw,view.snapshot,state.identity));paragraph.append(span);
  }root.append(sec);
 });return root;
}
function paymentSection(){
 const sec=section('Payment method','payment','Use an eligible SEPA Core Direct Debit account whenever one is available. The mandate is signed separately in Skribble. Country membership alone does not prove a bank supports SEPA Core Direct Debit.');
 sec.append(field({id:'bankCountry',label:'Country of the bank account you will use',type:'country',required:true,hint:'This may be different from where you live.'},'payment'));

 const bank=sec.querySelector('select');bank.dataset.path='bankCountry';bank.value=state.bankCountry||'';
 const sepaConfirmation=e('div',{id:'sepa-confirmation'},e('label',{class:'choice'},e('input',{type:'checkbox','data-path':'sepaCoreConfirmed','data-required-sepa':true}),e('span',{},'I confirm this account supports SEPA Core Direct Debit in euros. If unsure, I will check with my bank or Milan before submitting.')));sec.append(sepaConfirmation);
 const mandate=e('div',{id:'mandate-fields'});mandate.append(p('Account details for your separate mandate','field-note'));
 for(const def of [{id:'holder',label:'Account holder — full legal name'},{id:'street',label:'Account holder street and house number'},{id:'address',label:'Account holder postcode, city and country'},{id:'bank',label:'Bank name'},{id:'iban',label:'IBAN'},{id:'bic',label:'BIC (only if required)'},{id:'email',label:'Account holder email (if different)',type:'email'}])mandate.append(field(def,'mandate',true));
 mandate.append(notice('This page creates an unsigned mandate PDF. Milan will send it separately through Skribble for an advanced electronic signature (AES). These checkboxes do not sign the direct-debit mandate.'));
 sec.append(mandate);
 const stripe=notice('Stripe recurring payments are available only for clients without an eligible SEPA account. The price remains €200 per month. Your first payment is due on the agreed coaching start date.','payment-warning');stripe.id='stripe-warning';
 if(view.snapshot.sepaExceptionReason)stripe.append(p('Verified SEPA exception: '+view.snapshot.sepaExceptionReason));
 stripe.append(e('label',{class:'choice'},e('input',{type:'checkbox','data-path':'noSepaAccount','data-required-stripe':true}),e('span',{},'I do not have an account I can use for SEPA Core Direct Debit.')));
 stripe.append(e('label',{class:'choice'},e('input',{type:'checkbox','data-path':'stripeRecurringConsent','data-required-stripe':true}),e('span',{},'I authorise my card to be saved securely by Stripe and charged €200 on the agreed coaching start date, then €200 monthly until cancelled under this contract. The first €200 includes €50 assessment and €150 support.')));sec.append(stripe);return sec;
}
function consentSection(){
 const sec=section('Acceptance and separate choices','acceptance','Ordinary cancellation and the initial 14-day withdrawal right are different. An express early-start request can lead to lawful compensation for services supplied before withdrawal, capped at €50. This is not an automatic €50 charge. Starting alone does not extinguish the withdrawal right.');
 for(const consent of view.snapshot.consents||CONSENTS){const c=e('input',{type:'checkbox','data-path':'consents.'+consent.id,required:consent.required,id:'consent-'+consent.id});c.checked=state.consents[consent.id]===true;sec.append(e('label',{class:'choice',for:'consent-'+consent.id},c,e('span',{},consent.label+(consent.required?' *':''))));}
 sec.append(p('Health and media choices are separate from acceptance. If consent needed for your chosen coaching is missing, Milan will discuss the available arrangements with you. Photos are optional; nudity and sexualised content are excluded.','field-note'));
 return sec;
}
function questionnaireSections(){
 const root=e('div');
 for(const def of view.snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS){
  const sec=section(def.title,def.id,def.hint);
  if(def.id==='health'&&!view.permissions.health){sec.append(notice('Health-data consent was not given with your contract. Contact Milan before sharing health information.'));
   const disabled=e('fieldset',{disabled:true});for(const f of def.fields)disabled.append(field(f));sec.append(disabled);
  }else for(const f of def.fields)sec.append(field(f));
  root.append(sec);
 }
 const attachments=section('Attachments and progress photos','attachments','Optional: attach your current training plan, relevant supporting documents or progress photos (front, side and back if useful). Photos are for coaching only; no advertising or publication is authorised. Maximum 10 files, 10 MB each. Each filename and optional description will appear on a separate page of your completed questionnaire.');
 if(!view.permissions.media)attachments.append(notice('Media consent was not given with your contract. Contact Milan to arrange consent before uploading files.'));
 const picker=e('input',{type:'file',multiple:true,accept:Object.keys(FILE_TYPES).map(x=>'.'+x).join(','),'aria-label':'Choose up to 10 attachments',disabled:!view.permissions.media});
 picker.addEventListener('change',async()=>{
  const candidates=[...picker.files];picker.value='';
  try{
   if(files.length+candidates.length>MAX_FILES)throw new Error('You can attach up to 10 files in total.');
   for(const file of candidates){if(file.size>MAX_FILE_BYTES)throw new Error(file.name+' exceeds 10 MB.');if(!file.size)throw new Error(file.name+' is empty.');if(!FILE_TYPES[file.name.split('.').at(-1).toLowerCase()])throw new Error(errorText.file_type_not_supported);}
   for(const file of candidates){const item={id:crypto.randomUUID(),file,description:''};files.push(item);if(store)try{await store.saveFile(item.id,file);}catch{document.querySelector('#save-status').textContent='An attachment could not be saved in this browser. Keep this page open.';}}
   renderFiles();saveDraft();
  }catch(error){showError(error);}
 });
 attachments.append(e('div',{class:'upload-area'},picker,p('Optional · 10 files maximum · 10 MB per file','field-note')),e('div',{id:'attachment-list'}));root.append(attachments);
 const confirm=section('Confirmation','confirmation');const check=e('input',{type:'checkbox',required:true,'data-path':'accurate'});check.checked=state.accurate===true;
 confirm.append(e('label',{class:'choice'},check,e('span',{},'I confirm this information is accurate to the best of my knowledge.')),p('If no files are attached, your downloaded questionnaire will explicitly say that no attachments were provided.','field-note'));root.append(confirm);return root;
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
 details.append(field({id:'name',label:'Your full legal name',required:true},'guardian'));
 if(!view.second){details.append(field({id:'authority',label:'How are you authorised to approve?',type:'radio',options:['sole','joint']},'guardian'));
  details.append(p('“Sole” means you have legal authority to approve alone. “Joint” means another representative must also approve separately.','field-note'));
  const second=e('div',{id:'second-guardian'});second.append(field({id:'secondName',label:'Other representative’s full legal name'},'guardian'),field({id:'secondEmail',label:'Other representative’s email',type:'email'},'guardian'));details.append(second);
 }
 root.append(details);
 const acceptance=section('Guardian approval','guardian-acceptance');
 for(const [id,text]of [['approve','I approve this exact coaching contract and the client’s participation. Approval alone does not make me the client or personally liable for payment. I have reviewed the client’s separate consent choices.'],['authorityConfirmed','I confirm that I hold the authority stated above. I understand Milan must verify authority before coaching begins.']])acceptance.append(field({id,label:text,type:'checkbox'},'guardian'));
 acceptance.append(p('Client’s recorded choices','field-note'));for(const consent of (view.snapshot.consents||CONSENTS).filter(c=>!c.required))acceptance.append(p((view.consents[consent.id]?'Selected: ':'Not selected: ')+consent.label,'clause'));
 root.append(acceptance);return root;
}
async function renderForm(){
 const kind=view.kind,title=kind==='contract'?'Your coaching contract':kind==='guardian'?'Guardian approval':'Your onboarding questionnaire';
 document.title=title+' | Milan Grubor Coaching';
 app.replaceChildren(opening(title,kind==='contract'?'Read at your own pace. Enter your details, then accept the contract below.':kind==='guardian'?'Review the contract, then confirm your authority and approval below.':'Tell me about your goals, training and nutrition. Leave questions blank if they do not apply.'));
 if(preview){const banner=notice('WORKING DRAFT — English preview. These documents are not final. Preview details stay on this page and cannot be submitted.','draft');banner.append(e('div',{class:'anchor-list'},e('a',{href:'/onboarding/preview?document=contract'},'Contract preview'),e('a',{href:'/onboarding/preview?document=questionnaire'},'Questionnaire preview'),e('a',{href:'/onboarding/preview?document=guardian'},'Guardian preview')));app.append(banner);}
 app.append(notice(e('div',{},p('Before submission, your answers and selected files are saved only in this browser on this device. Drafts do not sync across devices.'),p('After you submit, completed documents and attachments are sent securely to Milan and stored privately. This browser’s draft is then deleted. Invitations expire after seven days and stop working after successful submission.'),p('Expired or revoked invitations cannot unlock saved drafts. Local drafts are cleared when this page next opens; a closed or offline browser cannot be remotely erased.'))));
 const nav=e('nav',{class:'document-nav','aria-label':'Document sections'}),paper=e('div',{class:'paper'});form=e('form',{id:'document-form'});form.append(paper);
 if(kind==='contract'){
  const summary=section('Your coaching agreement','overview');summary.append(e('div',{class:'summary'},e('div',{},e('strong',{},'€200'),e('span',{},'per month · VAT exempt')),e('div',{},e('strong',{},'1 month'),e('span',{},'initial term')),e('div',{},e('strong',{},'48 hours'),e('span',{},'response deadline'))),p('Agreed start: '+dateText(view.snapshot.startDate),'clause'),p('Initial term ends: '+dateText(monthlyPeriod(view.snapshot.startDate).end),'clause'));
  summary.append(p('Provider: Igor Grubor, trading as Milan Grubor Coaching','clause'),p([view.snapshot.provider.street,view.snapshot.provider.postcodeCity,'Germany'].filter(Boolean).join(', '),'field-note'),p(view.snapshot.provider.email+' · '+view.snapshot.provider.phone,'field-note'));
  paper.append(summary,clientDetails(true),contractSections(),paymentSection(),consentSection());
 }else if(kind==='questionnaire')paper.append(clientDetails(false),questionnaireSections());
 else{state.identity=view.client;paper.append(contractSections(),guardianSections());}
 const errors=e('div',{id:'form-error',class:'notice error',hidden:true,tabindex:'-1'}),status=p('','saved-status');status.id='save-status';
 const submitText=kind==='contract'?'Accept contract — obligation to pay €200/month':kind==='guardian'?'Submit guardian approval':'Submit questionnaire';
 const submit=e('button',{class:'button',type:'submit',disabled:preview},preview?'Preview — submission disabled':submitText);
 const submitBlock=e('div',{class:'submit-section'},errors,status,submit,p(kind==='contract'?'Your provider has already approved this exact version and start date. You can download your acceptance copy immediately after submitting. The questionnaire invitation follows separately after Milan approves it.':'Your completed PDF will be available to download immediately after submitting.','field-note'));paper.append(submitBlock);
 const navItems=kind==='contract'?[['Overview','overview'],['Client details','client-details'],['Contract terms','clause-section-0'],['Payment','payment'],['Acceptance','acceptance']]:kind==='questionnaire'?[['Client details','client-details'],...(view.snapshot.questionnaireSections||QUESTIONNAIRE_SECTIONS).map(s=>[s.title,s.id]),['Attachments','attachments'],['Confirmation','confirmation']]:[['Contract','clause-section-0'],['Your details','guardian-details'],['Approval','guardian-acceptance']];
 for(const [label,id]of navItems)nav.append(e('a',{href:'#'+id},label));
 nav.append(p('Invitation expires '+dateText(view.expiresAt)+'.','expiry'));
 app.append(e('div',{class:'layout'},nav,form));renderFiles();updateConditional();
 form.addEventListener('input',()=>{collect();updateConditional();for(const node of form.querySelectorAll('[data-contract-text]'))node.textContent=contractText(node.dataset.contractText,view.snapshot,state.identity);const second=document.querySelector('#second-guardian');if(second)second.hidden=state.guardian?.authority!=='joint';saveDraft();});
 form.addEventListener('change',()=>{collect();updateConditional();saveDraft();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(preview||finished)return;
  errors.hidden=true;if(!form.reportValidity())return;
  collect();submit.disabled=true;submit.textContent='Submitting…';
  const attempt=crypto.getRandomValues(new Uint8Array(32));const attemptKey=Array.from(attempt,b=>b.toString(16).padStart(2,'0')).join('');
  try{
   if(kind==='questionnaire'){
    for(let i=0;i<files.length;i++){
     submit.textContent=`Uploading file ${i+1} of ${files.length}…`;
     const response=await fetch('/api/onboarding/upload',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Invitation-Token':token,'X-Submission-Key':attemptKey,'X-File-Slot':String(i),'X-File-Name':encodeURIComponent(files[i].file.name)},body:files[i].file,cache:'no-store',referrerPolicy:'same-origin'});
     if(!response.ok){const problem=await response.json();throw Object.assign(new Error(errorText[problem.code]||problem.code.replace(/_/g,' ')),{code:problem.code});}
    }
   }
   submit.textContent='Creating your PDF…';
   const payload={...collect(),token,attempt:attemptKey,...(kind==='guardian'?state.guardian:{})};delete payload.files;
   let result;try{result=await api('submit',payload);}catch(error){try{result=await api('recover',{token,attempt:attemptKey});}catch{throw error;}}
   finished=true;clearTimeout(saveTimer);clearInterval(pollTimer);clearTimeout(expiryTimer);
   if(store)await store.clear().catch(()=>{});else if(draftId)await clearDraft(draftId).catch(()=>{});files=[];state={};token=null;view=null;store=null;form.replaceChildren();form=null;history.replaceState(null,'','/onboarding/download#receipt='+result.receipt);
   try{await renderReceipt(result.receipt,true);}catch(error){
    app.replaceChildren(opening('Your submission was received','Your draft has been cleared. Your documents are saved; reload this page to retry the downloads.'),notice(error.message,'error'),button('Retry downloads',()=>location.reload()));
   }
  }catch(error){showError(error);submit.disabled=false;submit.textContent=submitText;}
 });
}
async function renderReceipt(receipt,justSubmitted=false){
 const result=await api('receipt',{receipt});
 const card=e('div',{class:'result-card'},e('span',{class:'success-icon','aria-hidden':'true'},'✓'),e('h2',{},justSubmitted?'Your document has been received':'Your documents'),p('Download your copy below. Keep it somewhere safe.','lead'));
 if(result.contractState==='guardian_pending')card.append(notice('Required guardian approval is pending. A separate approval email has been sent to the guardian.'));
 if(result.kind==='contract')card.append(p('Milan will send your questionnaire invitation separately after approving it.','field-note'));
 for(const file of result.files){
  const download=button('Download',async()=>{download.disabled=true;try{await downloadFile('file',{receipt,file:file.id},file.name);}catch(error){showError(error,card.querySelector('.error'));}finally{download.disabled=false;}});
  card.append(e('div',{class:'download-row'},e('span',{},file.name,e('small',{},file.description||'')),download));
 }
 if(result.paymentRoute==='stripe'){
  card.append(notice('Stripe is available only because you do not have an eligible SEPA account. First payment: €200 on '+dateText(result.startDate)+'. Later payments: €200 monthly.','payment-warning'));
  if(result.paymentStatus==='not_started')card.append(button('Set up recurring card payments with Stripe',async()=>{try{const pay=await api('checkout',{receipt});location.assign(pay.url);}catch(error){showError(error,card.querySelector('.error'));}},''));
  card.append(p('Save your card now. Stripe will charge on the agreed start date, then monthly.','field-note'));
  card.append(p('Payment status: '+result.paymentStatus.replace(/_/g,' '),'field-note'));
 }
 if(result.paymentRoute==='sepa')card.append(notice('Your unsigned SEPA mandate is separate from the contract. Milan will send it through Skribble for AES signing.'));
 card.append(e('div',{class:'notice error',hidden:true}));
 app.replaceChildren(opening('Your copy, ready to keep','Your completed invitation is closed. This separate download link lasts seven days.'),card);
}
async function downloadFile(action,body,name,admin=false){
 const response=await fetch('/api/onboarding/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(adminPassword&&admin?{Authorization:'Bearer '+adminPassword}:{})},body:JSON.stringify(body),cache:'no-store'});
 if(!response.ok){const problem=await response.json();throw new Error(errorText[problem.code]||'Download unavailable.');}
 const objectURL=URL.createObjectURL(await response.blob()),link=e('a',{href:objectURL,download:name});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectURL),60000);
}
async function admin(){
 app.replaceChildren(opening('Client invitations','Approve a contract after your introductory conversation, then send the questionnaire when you are ready.','PRIVATE ADMIN'));
 const errors=e('div',{id:'form-error',class:'notice error',hidden:true});app.append(errors);
 let status;
 try{status=await api('admin/status',{},true);}catch(error){
  const login=e('form',{class:'admin-panel'},e('h2',{},'Administrator sign-in'),p('Use Cloudflare Access if configured, or enter your separate administrator password.','field-note'));
  const password=e('input',{type:'password',required:true,autocomplete:'current-password','aria-label':'Administrator password'});login.append(password,e('button',{class:'button',type:'submit'},'Sign in'));login.addEventListener('submit',async event=>{event.preventDefault();adminPassword=password.value;try{await api('admin/status',{},true);await admin();}catch(error){showError(error,errors);}});app.append(login);if(error.code!=='unauthorised')showError(error,errors);return;
 }
 if(status.missing.length)app.append(notice('Setup still needed before live invitations: '+status.missing.join(', ')+'. The previews below are available now.','draft'));
 app.append(e('div',{class:'actions'},e('a',{class:'button secondary',href:'/onboarding/preview'},'Preview contract'),e('a',{class:'button secondary',href:'/onboarding/preview?document=questionnaire'},'Preview questionnaire'),button('Sign out',()=>{adminPassword='';location.reload();})));
 const invitePanel=e('section',{class:'admin-panel'},e('h2',{},'Approve and invite a client'));
 const inviteForm=e('form');
 for(const [name,label,type]of [['name','Client name','text'],['email','Client email','email'],['startDate','Agreed coaching start date','date']])inviteForm.append(e('div',{class:'field'},e('label',{for:'invite-'+name},label),e('input',{id:'invite-'+name,name,type,required:true})));
 inviteForm.append(e('div',{class:'field'},e('label',{for:'invite-sepa-exception'},'Verified SEPA exception (optional)'),e('input',{id:'invite-sepa-exception',name:'sepaExceptionReason',maxlength:500}),p('Leave blank to use SEPA whenever possible. Enter a reason only after verifying that this client has no usable SEPA Core account; this authorises Stripe even for a bank in a SEPA country.','field-note')));
 const approve=e('input',{type:'checkbox',name:'approve',required:true});inviteForm.append(e('label',{class:'choice'},approve,e('span',{},'I approve this exact contract version, €200 monthly price and start date as the service provider.')));
 const send=e('button',{class:'button',type:'submit',disabled:status.missing.length>0},'Approve and email invitation');inviteForm.append(send);invitePanel.append(inviteForm);
 const submissionsPanel=e('section',{class:'admin-panel'},e('h2',{},'Completed documents'));
 const list=await api('admin/list',{},true);
 const invitesPanel=e('section',{class:'admin-panel'},e('h2',{},'Invitation history'));
 if(!list.invites.length)invitesPanel.append(p('No invitations yet.','field-note'));
 for(const invite of list.invites){
  const expired=invite.status==='active'&&invite.expires_at<Date.now(),statusText=expired?'expired':invite.status;
  const item=e('div',{class:'admin-record'},e('strong',{},invite.name),p(invite.email),e('span',{class:'tag'},invite.kind),e('span',{class:'tag'},statusText),p('Expires '+dateText(invite.expires_at),'field-note'));
  if(invite.status==='active'&&!expired)item.append(button('Revoke invitation',async()=>{try{await api('admin/revoke',{id:invite.id},true);await admin();}catch(error){showError(error,errors);}},'danger'));
  if(invite.status!=='submitted')item.append(button('Approve and reissue invitation',async()=>{try{await api('admin/reissue',{id:invite.id},true);await admin();}catch(error){showError(error,errors);}}));
  invitesPanel.append(item);
 }
 for(const row of list.submissions){
  const item=e('div',{class:'admin-record'},e('strong',{},row.name),p(row.email),e('span',{class:'tag'},row.kind),e('span',{class:'tag'},row.contract_state.replace(/_/g,' ')),row.payment_route?e('span',{class:'tag'},row.payment_route+' · '+row.payment_status.replace(/_/g,' ')):null);
  const actions=e('div',{class:'actions'});
  actions.append(button('View downloads',async()=>{try{const manifest=await api('admin/manifest',{id:row.id},true);const existing=item.querySelector('.downloads');if(existing){existing.remove();return;}const root=e('div',{class:'downloads'});for(const file of manifest.files)root.append(button(file.name,()=>downloadFile('admin/file',{id:row.id,file:file.id},file.name,true).catch(error=>showError(error,errors))));item.append(root);}catch(error){showError(error,errors);}}));
  actions.append(button('Email a new download link',async()=>{try{await api('admin/renew-download',{id:row.id},true);}catch(error){showError(error,errors);}}));
  if(row.kind==='contract'){
   actions.append(button('Approve questionnaire invitation',async()=>{try{await api('admin/questionnaire',{clientId:row.client_id},true);await admin();}catch(error){showError(error,errors);}}));
   if(row.payment_route==='sepa'){
    const upload=e('input',{type:'file',accept:'.pdf',hidden:true});
    const verified=e('input',{type:'checkbox'}),verification=e('label',{class:'choice compact'},verified,e('span',{},'I verified the AES, signer authority, mandate details and evidence in Skribble.'));
    upload.addEventListener('change',async()=>{const file=upload.files[0];if(!file)return;try{if(file.size>MAX_FILE_BYTES)throw new Error(errorText.file_too_large);const response=await fetch('/api/onboarding/admin/signed-mandate',{method:'POST',headers:{...(adminPassword?{Authorization:'Bearer '+adminPassword}:{}),'Content-Type':'application/pdf','X-Submission-Id':row.id,'X-AES-Verified':String(verified.checked)},body:file});if(!response.ok){const error=await response.json();throw new Error(error.code.replace(/_/g,' '));}await admin();}catch(error){showError(error,errors);}});
    item.append(verification,upload);actions.append(button('Upload original AES-signed mandate',()=>{if(!verified.checked){showError(new Error('Confirm your AES verification before uploading.'),errors);return;}upload.click();}));
   }
   if(row.contract_state==='complete')actions.append(button('Record guardian authority check',async()=>{try{await api('admin/guardian-verified',{id:row.id,verified:true},true);await admin();}catch(error){showError(error,errors);}}));
  }item.append(actions);submissionsPanel.append(item);
 }
 if(!list.submissions.length)submissionsPanel.append(p('Submitted PDFs and attachments will appear here.','field-note'));
 inviteForm.addEventListener('submit',async event=>{event.preventDefault();if(!inviteForm.reportValidity())return;send.disabled=true;try{const body=Object.fromEntries(new FormData(inviteForm));await api('admin/invite',{...body,approve:approve.checked},true);await admin();}catch(error){showError(error,errors);send.disabled=false;}});
 app.append(e('div',{class:'admin-grid'},e('div',{},invitePanel,invitesPanel),submissionsPanel));
}
async function expire(message){
 finished=true;clearInterval(pollTimer);clearTimeout(expiryTimer);clearTimeout(saveTimer);
 if(store)await store.clear().catch(()=>{});else if(draftId)await clearDraft(draftId).catch(()=>{});files=[];state={};token=null;form=null;
 app.replaceChildren(opening('Invitation unavailable',message),notice('Contact Milan for a new invitation. Any draft this site could access on this browser has been cleared.'));
 history.replaceState(null,'',location.pathname);
}
async function init(){
 document.querySelector('#theme').addEventListener('click',()=>{document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';});
 await sweepExpired().catch(()=>{});
 const path=location.pathname.replace(/\/$/,'');
 if(path==='/onboarding/admin')return admin();
 const params=new URLSearchParams(location.hash.slice(1));
 if(path==='/onboarding/download'){const receipt=params.get('receipt');if(!receipt)throw new Error(errorText.download_unavailable);return renderReceipt(receipt);}
 preview=path==='/onboarding/preview';
 if(preview){
  const kind=new URLSearchParams(location.search).get('document')||'contract';
  view={kind:['contract','questionnaire','guardian'].includes(kind)?kind:'contract',name:'',email:'',expiresAt:Date.now()+7*864e5,permissions:{health:true,media:true},snapshot:{version:CONTENT_VERSION,startDate:new Date(Date.now()+20*864e5).toISOString().slice(0,10),provider:{email:'milan@milangrubor.com',phone:'+49 1520 4380224',street:'[Provider address to be completed]',postcodeCity:'[Postcode and city]',backups:'[Backup policy to be completed]'},sections:CONTRACT_SECTIONS,approvedBy:'Provider approval preview',approvedAt:Date.now()},client:{name:'Example client',birthDate:'2009-01-15',email:'client@example.com'},consents:{}};
  state.identity={};if(view.kind==='guardian')state.guardian={};await renderForm();return;
 }
 token=params.get('token');if(!token)throw new Error(errorText.invitation_unavailable);
 draftId=await invitationHash(token);
 try{view=await api('view',{token});}catch(error){await clearDraft(draftId).catch(()=>{});throw error;}
 if(!path.endsWith('/'+view.kind))throw new Error('Use the exact invitation link from your email.');
 try{
  store=await draftStore(draftId,view.draftKey,view.expiresAt);
  const saved=await store.load();if(saved){state={...state,...saved};for(const meta of saved.files||[]){const file=await store.loadFile(meta);if(file)files.push({id:meta.id,file,description:meta.description||''});}}
 }catch{store=null;}
 state.identity={...(view.identity||{}),...state.identity,email:view.email};
 if(view.kind==='guardian')state.guardian={name:view.name,...state.guardian};
 await renderForm();
 expiryTimer=setTimeout(()=>expire(errorText.invitation_unavailable),Math.max(1,view.expiresAt-view.serverNow));
 const check=async()=>{if(finished)return;if(Date.now()>=view.expiresAt){await expire(errorText.invitation_unavailable);return;}try{await api('view',{token});}catch(error){if(error.code==='invitation_unavailable')await expire(error.message);}};
 pollTimer=setInterval(check,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});window.addEventListener('pageshow',check);
}
init().catch(error=>{app.replaceChildren(opening('Document unavailable',error.message),notice('Contact Milan at milan@milangrubor.com if you need help.','error'));});
