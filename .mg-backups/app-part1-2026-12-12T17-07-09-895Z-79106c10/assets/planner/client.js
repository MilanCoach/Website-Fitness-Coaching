import {createTrainingClient} from '../training/client.js';
import {tabNavigation,tabSwipes} from './navigation.js';
import {icon} from './icons.js';
import {makeApiError} from './errors.js';
import {modifiedPlan,copyMeal,importPlanMeals} from './content.js';
import {mealReordering} from './reorder.js';
import {createPWA} from '../pwa/app.js';
import {mealPlanDifferences} from './changes.js';
import {e,button,p,field,selectField,panel,safe,showError,analysis,ringSummary,nutrientStrip,nutrientValue,askText,askQuantity,confirm,downloadBlob,validateFields} from './ui.js';
import {mealCard,newMeal} from './meals.js';
import {clone,uid,normalisePlan,quantity,portionMeal,foodName,planChanges,emptyPlan,nutrition} from './model.js';
import {shopping} from './shopping.js';
import {translate} from './locale.js';
const root=document.querySelector('#portal');
const messages={offline_setup_required:'Offline access is not configured on this environment yet. Contact Milan.',offline_passkey_unsupported:'This passkey cannot unlock encrypted data offline here. Online sign-in remains available.',sign_in_again_for_devices:'Sign out and sign in again before managing devices.',installation_revoked:'This installation was revoked. Contact Milan to restore access.',installation_recovery_required:'Contact Milan to restore access to this installation. Your encrypted local data is preserved.',installation_proof_invalid:'This installation could not be verified. Connect and sign in again.',offline_test_required:'Complete the offline unlock test before synchronizing.',sync_operation_reused:'This saved change needs review. Your local copy is preserved.',verified_whatsapp_required:'Confirm your WhatsApp number using the separate link Milan sent there before requesting a setup code.',setup_code_expired:'Your setup code expired. Request a new code.',verification_rate_limited:'Please wait a minute before requesting another code.',service_unavailable:'The portal is temporarily unavailable. Try again, or contact Milan at info@milangrubor.com.',client_portal_setup_required:'Your portal is not ready yet. Please contact Milan at info@milangrubor.com.',portal_origin_mismatch:'Sign-in is configured for another website address. Contact Milan for the correct portal link.',setup_code_invalid:'That setup code is incorrect. Check the code Milan sent separately and try again.',client_downloads_only:'Your coaching has ended. Your portal remains available for downloads during the seven-day access window.',keep_at_least_one_passkey:'Keep at least one passkey so you can still sign in.',client_sign_in_required:'Sign in with your passkey to continue.',passkey_challenge_expired:'This sign-in attempt expired. Please try again.',passkey_verification_failed:'The passkey could not be verified.',setup_invitation_unavailable:'This setup invitation has expired or has already been used. Ask your coach for a new one.',planner_conflict:'This copy changed in another tab. Keep this page open and contact your coach before replacing your changes.',sign_in_again_to_add_passkey:'Sign out and sign in again before adding another passkey.',checkin_not_available:'This check-in is no longer available. Return to Check-ins to see its current status.'};
let trainingController=null;
let pwa=null,mutationEpoch=0,mutationCount=0;
const mutationActions=new Set(['personal-save','personal-delete','personal-restore','day-save','profile','review','save-template','workout-import','workout-notes','training-save']);
export const api=async(action,body={})=>{const mutation=mutationActions.has(action);if(mutation){mutationEpoch++;mutationCount++;}try{return await(pwa?pwa.request(action,body):rawApi(action,body));}finally{if(mutation){mutationEpoch++;mutationCount--;}}};
async function rawApi(action,body={}){
 if(body.response?.clientExtensionResults?.prf?.results){const {results,...prf}=body.response.clientExtensionResults.prf;body={...body,response:{...body.response,clientExtensionResults:{...body.response.clientExtensionResults,prf}}};}
 const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(pwa?.vault.meta?{'X-MG-Installation':pwa.vault.meta.id}:{})},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(action==='form'&&body.formAction==='submit'?60000:15000)});
 let result;try{result=await response.json();}catch{throw new Error('The service is temporarily unavailable. Please try again.');}
 if(!response.ok)throw makeApiError(result,{action:'client/'+action,messages,status:response.status});return result;
}
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
let lastRefresh=0,personalPlans=[],nutritionChoice='coach',nutritionDefaultSet=false;

let data,view='home',selected={},daily=null,personal=null,ownPlan=null,editPlan=null,baseVersionId=null,editSource='adjustments',ownSelected=false,nutritionTab='plan',dayDate=today(),revision=0,dirty=false,saving=false,saveFailure=false,saveTimer,savePromise=null,saveStatus,refreshing=false,nutritionRender=0,loadGeneration=0,firstVisit=false,lastActivity=Date.now(),lastHeartbeat=0,signingOut=false;
const lang=()=>data?.profile.preferences.language||'en',t=key=>translate(lang(),key),foodLanguage=()=>data?.profile.preferences.foodLanguage||'en';
async function webauthn(){if(!window.PublicKeyCredential||!navigator.credentials)throw new Error('This browser does not support passkeys. Use a current browser or contact your coach.');return import('/assets/vendor/simplewebauthn/index.js');}
function brand(){return e('span',{class:'portal-wordmark','aria-label':'Milan Grubor'},e('span',{class:'monogram','aria-hidden':'true'}));}
function headerControls({signedIn=false}={}){
 if(!signedIn||view!=='home')return null;
 return e('div',{class:'portal-header-actions'},e('button',{type:'button',class:'portal-settings-button','aria-label':t('settings'),onclick:safe(()=>setView('settings'))},icon('settings')));
}
async function login({expired=false}={}){
 clearTimeout(saveTimer);root.replaceChildren();const setupToken=new URLSearchParams(location.hash.slice(1)).get('setup'),box=e('section',{class:'portal-login'},e('div',{class:'portal-header'},brand()),e('h1',{},setupToken?'Set up your passkey':'Your portal'),p(setupToken?'Create a passkey on your device. Enter the separate setup code Milan sent you, then use your device PIN, fingerprint, Face ID or security key.':'Use your device PIN, Face ID, fingerprint or security key to sign in.','muted'));
 if(expired)box.append(p('Logged out due to inactivity. Sign in again to continue.','notice'));
 let setupCode='';const code=setupToken?field('Setup code','',value=>setupCode=value,{placeholder:'e.g. 1A2B3-4C5D6',required:true}):null;
 let signingIn=false;
 const action=button(setupToken?'Create passkey':'Sign in with a passkey',safe(async()=>{
  if(signingIn)return;
  box.querySelector('[data-portal-error]')?.remove();
  if(setupToken&&!setupCode.trim())throw new Error('Enter the separate setup code Milan sent you.');
  signingIn=true;action.disabled=true;try{const client=await webauthn(),options=await rawApi(setupToken?'register-options':'auth-options',setupToken?{setupToken,setupCode}:{}),response=setupToken?await client.startRegistration({optionsJSON:options.options}):await (pwa?pwa.onlineAuthentication(options.options):client.startAuthentication({optionsJSON:options.options}));const authenticated=await rawApi(setupToken?'register-verify':'auth-verify',{challengeId:options.challengeId,response,...(setupToken?{setupToken,setupCode,label:'My passkey'}:{})});if(pwa)await pwa.afterLogin(authenticated);history.replaceState(null,'',pwa?'/':'/client');lastActivity=Date.now();await open();if(pwa)void pwa.downloads();}catch(error){pwa?.discardAuthentication();if(error.name==='AbortError')return;if(error.name==='NotAllowedError'||error.code==='ERROR_PASSTHROUGH_SEE_CAUSE'&&error.cause?.name==='NotAllowedError')throw new Error('Sign-in was not completed. Tap Sign in to try again, or choose another device that has your passkey.');throw error;}finally{signingIn=false;action.disabled=false;}
 }),'');
 if(code){box.append(code);code.querySelector('input').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();action.click();}});}
 box.append(action,p(e('span',{},'Lost access? ',e('a',{href:'mailto:info@milangrubor.com?subject=Portal%20access%20recovery'},'Contact me'),' to get back in.'),'muted'),e('nav',{class:'portal-login-footer','aria-label':'Contract options'},e('a',{href:'/cancel',class:'button secondary'},'Cancel contract'),e('a',{href:'/cancel#withdraw',class:'button secondary'},'Withdraw from contract')));root.append(box);
 if(setupToken){
  action.disabled=true;
  const status=p('','portal-recovery-note'),requestCode=button('Request WhatsApp code',safe(async()=>{
    requestCode.disabled=true;
    try{const result=await api('request-setup-code',{setupToken});status.textContent=result.deliveryMode==='manual'?'Milan has been notified. He will send your setup code on your verified WhatsApp number.':'Your setup code has been sent to your verified WhatsApp number.';action.disabled=false;}
    finally{setTimeout(()=>{if(requestCode.isConnected)requestCode.disabled=false;},60000);}
  }),'secondary');
  const refresh=async()=>{
    const context=await api('setup-context',{setupToken});
    status.textContent=context.whatsappVerified?(context.codeRequested?'Enter the setup code Milan sent on WhatsApp, or request a new one.':'Your WhatsApp number is verified. Request your separate setup code.'):'First confirm your WhatsApp number using the link Milan sends there. Then check verification here.';
    requestCode.disabled=!context.whatsappVerified;action.disabled=!context.whatsappVerified||!context.codeRequested;
    return context;
  };
  try{const context=await refresh();code.before(e('div',{class:'portal-account-context'},e('strong',{},context.name),p(context.emailHint,'muted'),context.recovery?p('This replaces your previous passkeys and signs out your older sessions.','muted'):null),status,e('div',{class:'planner-actions'},requestCode,button('Check number verification',safe(refresh),'quiet')));}
  catch(error){action.before(p(error.message,'notice error'));}
 }

}
async function loadData({initial=false,background=false}={}){
 const generation=++loadGeneration,previous=data,editRevision=revision,editEpoch=mutationEpoch,next=await api('bootstrap');lastRefresh=Date.now();
 if(generation!==loadGeneration||background&&(navigation.busy()||dirty||saving||saveFailure||mutationCount||editEpoch!==mutationEpoch||revision!==editRevision||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)))return false;
 for(const kind of ['nutrition','training'])if(initial||!selected[kind]||selected[kind].id===previous?.current[kind]?.id)selected[kind]=next.current[kind];
 if(initial)firstVisit=next.firstVisit;data=next;personal=data.personalPlan;ownPlan=data.ownPlan||null;personalPlans=data.personalPlans||data.ownPlan&&[data.ownPlan]||[];if(initial||!nutritionDefaultSet){const preferred=data.profile.preferences.nutritionDefault||'auto';nutritionChoice=preferred==='auto'?(data.current.nutrition?.plan.mode==='targets'?'diary':'coach'):preferred;if(nutritionChoice.startsWith('personal:')&&!personalPlans.some(row=>'personal:'+row.id===nutritionChoice))nutritionChoice=data.current.nutrition?.plan.mode==='targets'?'diary':'coach';nutritionDefaultSet=true;}
 if(ownSelected&&!ownPlan)ownSelected=false;if(!background)daily=null;document.documentElement.lang=lang();return true;
}
const appTabs=['home','nutrition','training','checkins'];
const transitionCover=e('div',{class:'portal-transition',hidden:true,'aria-hidden':'true'},e('span',{class:'monogram'}));document.body.append(transitionCover);
const navigation=tabNavigation({cover:transitionCover,current:()=>view,onError:showError,show:async next=>{
 if(!data)return;await flush();if(saveFailure||!data)return;
 const previous=view;view=next;
 try{await render();}catch(error){view=previous;await render();throw error;}
 window.scrollTo({top:0,behavior:'instant'});void markSeen(next).catch(()=>{});
}});
tabSwipes({tabs:appTabs,current:navigation.destination,navigate:setView,enabled:()=>!!data});
async function open(){try{await loadData({initial:true});view='home';nutritionTab='plan';await render();}catch(error){if(error.code==='client_sign_in_required'){await login();return;}showError(error);}}
async function setView(next){if(!data)return;await navigation.go(next);void refreshOnReturn({force:true});}
function hasUpdate(key){const state=data.portalState||{};if(key==='checkins')return data.checkins.some(row=>(row.created_at||0)>(state.seen_checkin_at||0))||(data.checkinSummary?.last?.reviewedAt||0)>(state.seen_checkin_at||0);return ['nutrition','training'].includes(key)&&data.current[key]&&data.current[key].id!==state['seen_'+key];}
function navLabel(key){return e('span',{},t(key),hasUpdate(key)?e('span',{class:'portal-ping','aria-label':'New update'}):null);}
async function render(){
 if(!data)return;
 document.documentElement.lang=lang();
 nutritionRender++;root.replaceChildren();
 const header=e('header',{class:'portal-header'+(view==='home'?' portal-home-header':'')},view==='home'?null:brand(),headerControls({signedIn:true})),content=e('div',{class:'portal-content','data-view':view}),nav=e('nav',{class:'portal-nav','aria-label':'Client dashboard'}),shell=e('div',{class:'client-portal','data-view':view},header,content);
 for(const key of appTabs)nav.append(e('button',{type:'button','aria-current':view===key?'page':null,'aria-label':t(key),'aria-description':hasUpdate(key)?'New update available':null,onclick:safe(()=>setView(key))},icon(key),navLabel(key)));
 nav.append(e('a',{href:'https://wa.me/4915204380224',class:'portal-whatsapp-tab','aria-label':'WhatsApp',target:'_blank',rel:'noopener noreferrer'},icon('whatsapp')));root.append(shell,nav);
 if(data.departure)content.append(e('div',{class:'notice portal-departure'},p('Your portal access ends on '+new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(data.departure.accessUntil))+' (Europe/Berlin).'),p('You have seven days after departure to download your plans and submitted documents.'),button('Download your documents',()=>setView('documents'),'quiet')));
 if(view==='home')home(content);else if(view==='nutrition')await nutritionPage(content);else if(view==='training')await training(content);else if(view==='checkins')checkins(content);else if(view==='documents')await documentsPage(content);else settings(content);
 if(pwa&&content.isConnected){if(view==='home')pwa.home(content);if(view==='settings')await pwa.settings(content);}
}
function checkinState(content){
 const summary=data.checkinSummary||{},last=summary.last,ready=data.checkins.length&&!data.departure,box=e('button',{type:'button',class:'planner-home-card portal-card',onclick:safe(()=>view==='checkins'&&ready?openCheckin():setView('checkins'))},view==='checkins'?null:e('h2',{},t('checkins')));
 if(ready)box.append(p('Your current check-in is ready.'));
 else if(last)box.append(p(last.reviewedAt?'Latest check-in reviewed.':'Latest check-in submitted · awaiting coach review.'),p('Period: '+last.periodStart+' – '+last.periodEnd,'muted'));
 else box.append(p('Your next check-in will appear here when it is ready.','muted'));
 if(summary.nextDue&&!data.departure)box.append(p('Next check-in: '+summary.nextDue+' · every '+summary.intervalDays+' days','muted'));
 if(last&&!last.reviewedAt)box.append(p('Feedback is due within 48 hours after a complete check-in.','muted'));content.append(box);
}
async function openCheckin(){if(pwa)return pwa.openCheckin();try{const result=await api('checkin-link');location.assign(result.url);}catch(error){if(error.code==='checkin_not_available'){await loadData();await render();}showError(error);}}
function home(content){
 content.append(e('h1',{},(firstVisit?'Welcome, ':'Welcome back, ')+data.profile.name));checkinState(content);
 for(const key of ['nutrition','training']){const version=data.current[key];content.append(e('button',{type:'button',class:'planner-home-card portal-card',onclick:()=>setView(key)},e('h2',{},navLabel(key)),p(version?version.title:'Your coach has not issued a plan yet.','muted')));}
 content.append(e('button',{type:'button',class:'planner-home-card portal-card',onclick:()=>setView('documents')},e('h2',{},'Your documents'),p('Download your submitted contracts, questionnaires and check-ins.','muted')));
 for(const [key,label]of Object.entries({overview:t('notes'),sleep:'Sleep',hydration:'Hydration',activity:'Activity',supplements:t('supplements'),trainingSetup:'Training setup'}))if(data.profile.guides[key])content.append(e('section',{class:'planner-home-card'},e('h2',{},label),p(data.profile.guides[key],'planner-prose')));
}
function versionPicker(kind,onChange){
 const versions=data.versions.filter(version=>version.kind===kind),select=e('select',{'aria-label':'Plan version'},versions.map(version=>e('option',{value:version.id},version.title+' · v'+version.sequence)));
 select.value=selected[kind]?.id||'';select.addEventListener('change',safe(async()=>{await flush();const result=await api('version',{id:select.value});selected[kind]=result.version;await onChange();}));return e('div',{class:'portal-version'},select);
}
function rememberPersonal(value){personalPlans=personalPlans.filter(row=>row.id!==value.id);personalPlans.push(value);data.personalPlans=personalPlans;if(value.id===ownPlan?.id){ownPlan=value;data.ownPlan=value;}}
async function saveAsPersonal(plan,{title,base=baseVersionId}={}){
 const name=title??await askText('Save as personal plan','Plan name',plan.title+' (personal)');if(name===null)return null;if(!name.trim())throw new Error('Enter a plan name.');
 const value=await api('personal-save',{id:uid(),source:'own',baseVersionId:base||data.current.nutrition.id,plan:{...clone(plan),title:name.trim(),mode:'meal-plan'},revision:0});rememberPersonal(value);return value;
}
async function createPersonal(content){
 const start=await panel('Create meal plan',(body,close)=>{
  let name='My meal plan',source='blank';const choices=[['blank','Start from scratch'],...(data.current.nutrition?.plan.mode==='meal-plan'?[['coach','Copy coach plan']]:[]),...personalPlans.map(row=>[row.id,'Copy '+row.plan.title])];
  body.append(field('Plan name',name,value=>name=value),selectField('Start with',source,choices,value=>source=value),button('Create meal plan',safe(async()=>{if(!name.trim())throw new Error('Enter a plan name.');close({name,source});})));
 });if(!start)return;
 const base=data.current.nutrition,plan=start.source==='blank'?emptyPlan():start.source==='coach'?base.plan:personalPlans.find(row=>row.id===start.source).plan,value=await saveAsPersonal(plan,{title:start.name,base:base.id});if(value){nutritionChoice='personal:'+value.id;await nutritionPage(content);}
}
function nutritionSelector(content){
 const coach=data.current.nutrition,selectedPlan=personalPlans.find(row=>'personal:'+row.id===nutritionChoice),label=nutritionChoice==='diary'?'Food diary':selectedPlan?.plan.title||'Coach meal plan',dropdown=e('details',{class:'nutrition-selector'}),options=e('div',{class:'nutrition-options'});dropdown.append(e('summary',{},label),options);
 const choose=value=>safe(async()=>{await flush();nutritionChoice=value;daily=null;await nutritionPage(content);});
 const row=(name,value,plan,source)=>{const entry=e('div',{class:'nutrition-option'}),select=button(name,choose(value),'nutrition-option-select quiet');select.setAttribute('aria-pressed',String(nutritionChoice===value));entry.append(select);
  if(plan){const menu=button('⋯',safe(async()=>{dropdown.open=false;await flush();if(source==='personal')plan=personalPlans.find(row=>row.id===plan.id)||plan;await panel('Plan actions',body=>{
   if(source==='personal'&&!data.departure){body.append(button('Rename',safe(async()=>{const name=await askText('Rename plan','Plan name',plan.plan.title);if(name===null)return;if(!name.trim())throw new Error('Enter a plan name.');const result=await api('personal-save',{id:plan.id,source:'own',baseVersionId:plan.baseVersionId,revision:plan.revision,plan:{...clone(plan.plan),title:name.trim()}});rememberPersonal(result);document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());await nutritionPage(content);}),'quiet'),button('Duplicate',safe(async()=>{const value=await saveAsPersonal(plan.plan,{base:plan.baseVersionId});if(value){nutritionChoice='personal:'+value.id;document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());await nutritionPage(content);}}),'quiet'),button('Delete',safe(async()=>{if(!await confirm('Delete personal plan','Permanently delete '+plan.plan.title+'?'))return;await api('personal-delete',{id:plan.id,revision:plan.revision});personalPlans=personalPlans.filter(row=>row.id!==plan.id);data.personalPlans=personalPlans;if(nutritionChoice==='personal:'+plan.id)nutritionChoice=coach.plan.mode==='targets'?'diary':'coach';document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());await nutritionPage(content);}),'quiet'));}
   body.append(button('Download PDF',safe(()=>downloadNutrition(plan,source)),'quiet'));
  });}),'plan-context-menu quiet');menu.setAttribute('aria-label','Actions for '+name);menu.setAttribute('aria-haspopup','dialog');entry.append(menu);}options.append(entry);
 };
 if(coach.plan.mode==='meal-plan')row('Coach meal plan','coach',coach,'coach');for(const plan of personalPlans)row(plan.plan.title,'personal:'+plan.id,plan,'personal');row('Food diary','diary');if(!data.departure)options.append(button('+ Create meal plan',safe(async()=>{await flush();dropdown.open=false;await createPersonal(content);}),'create-meal-plan quiet'));return dropdown;
}
async function downloadNutrition(plan,source){
 const body={id:plan.id,source,...(source==='personal'?{revision:plan.revision}:{})};if(pwa){const saved=await pwa.file('nutrition-pdf',body);downloadBlob(saved.blob,saved.name);return;}
 const response=await fetch('/api/onboarding/client/nutrition-pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});if(!response.ok)throw new Error('The PDF could not be downloaded. Try again when online.');downloadBlob(await response.blob(),response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'meal-plan.pdf');
}
async function importNutritionPlan(changed,renderMeals){
 const source=await panel('Import meal plan',(body,close)=>{const choices=[...(data.current.nutrition.plan.mode==='meal-plan'?[['Coach meal plan',data.current.nutrition.plan]]:[]),...personalPlans.map(row=>[row.plan.title,row.plan])];for(const [name,plan]of choices)body.append(button(name,()=>close(plan),'quiet'));if(!choices.length)body.append(p('Create a personal meal plan first.','muted'));});if(!source)return;
 let mode='replace';if(editPlan.meals.some(meal=>meal.ingredients.length))mode=await panel('Import into food diary',(body,close)=>body.append(button('Replace existing meals',()=>close('replace')),button('Add to existing meals',()=>close('add'),'quiet')));if(!mode)return;
 editPlan.meals=importPlanMeals(editPlan.meals,source,mode);changed();renderMeals();
}
async function nutritionPage(content){
 content.classList.add('nutrition-surface');
 const renderId=++nutritionRender,date=dayDate,active=data.current.nutrition;if(!active){content.replaceChildren(e('h1',{},t('nutrition')),p('Your coach has not issued nutrition targets or a meal plan yet.'));return;}
 if(nutritionChoice==='coach'&&active.plan.mode==='targets')nutritionChoice='diary';
 const own=personalPlans.find(row=>'personal:'+row.id===nutritionChoice);if(nutritionChoice.startsWith('personal:')&&!own)nutritionChoice=active.plan.mode==='targets'?'diary':'coach';
 const diary=nutritionChoice==='diary';ownSelected=!!own;ownPlan=own||null;
 content.replaceChildren(e('h1',{},t('nutrition')),nutritionSelector(content));
 let original=active.plan;
 if(diary){
  editSource='day';
  const changeDate=safe(async value=>{if(!value)return;await flush();dayDate=value;daily=null;await nutritionPage(content);}),shift=days=>new Date(Date.parse(dayDate+'T12:00Z')+days*86400000).toISOString().slice(0,10),previous=button('‹',()=>changeDate(shift(-1)),'quiet nutrition-date-arrow'),next=button('›',()=>changeDate(shift(1)),'quiet nutrition-date-arrow');previous.setAttribute('aria-label','Previous day');next.setAttribute('aria-label','Next day');
  const dateField=field('Date',dayDate,changeDate,{type:'date'}),dateTitle=e('span',{class:'nutrition-date-title'},dayDate===today()?t('today'):new Intl.DateTimeFormat(lang(),{weekday:'short',day:'numeric',month:'short'}).format(new Date(dayDate+'T12:00Z')));dateField.classList.add('nutrition-date-picker');dateField.prepend(dateTitle);
  content.append(e('div',{class:'portal-date nutrition-date'},previous,dateField,next));
  const loaded=!daily||daily.date!==date?await api('day',{date}):daily;if(renderId!==nutritionRender||!content.isConnected||date!==dayDate)return;daily=loaded;editPlan={...clone(active.plan),meals:daily.meals,targets:daily.targets};baseVersionId=daily.planId||active.id;
  // Empty slots make a new diary useful immediately; opening a day never saves it.
  if(!editPlan.meals.length&&!data.departure)editPlan.meals=['breakfast','lunch','dinner','snacks'].map(key=>({...newMeal(),name:t(key)}));
 }else{
  editSource=own?'own':'adjustments';editPlan=normalisePlan(clone((own||personal)?.plan||active.plan));editPlan.targets=clone(active.plan.targets);baseVersionId=(own||personal)?.baseVersionId||active.id;
  if(!own&&personal&&personal.baseVersionId!==active.id&&!data.departure){
   const previous=(await api('version',{id:personal.baseVersionId})).version;if(!modifiedPlan(previous.plan,personal.plan)){await api('personal-delete',{id:personal.id,revision:personal.revision});personal=null;data.personalPlan=null;await nutritionPage(content);return;}
   const warning=e('section',{class:'notice draft-new-plan'},e('h2',{},'Your coach issued a new meal plan'),p('Your previous draft is preserved. Save it as a personal plan or discard it to open the new coach plan.'));
   const openNew=async()=>{await flush();await api('personal-delete',{id:personal.id,revision:personal.revision});personal=null;data.personalPlan=null;await nutritionPage(content);};
   warning.append(button('Save draft as personal plan',safe(async()=>{await flush();const value=await saveAsPersonal(personal.plan,{base:personal.baseVersionId});if(value)await openNew();})),button('Discard draft and open new coach plan',safe(async()=>{if(await confirm('Discard previous draft','Discard this draft and open your new coach plan?'))await openNew();}),'quiet'));content.append(warning);return;
  }
 }
 const editable=!data.departure,summary=e('div',{class:'nutrition-overview'}),meals=e('div',{class:'nutrition-meals'}),draftStatus=p('','planner-source-context'),status=e('div',{class:'portal-status',role:'status'}),actions=e('div',{class:'planner-actions coach-draft-actions'});saveStatus=status;
 const reviewStatus=p('','requested-status'),updateActions=()=>{
  const modified=!diary&&!own&&modifiedPlan(original,editPlan);draftStatus.textContent=modified?'Modified coach plan · draft':'';actions.hidden=!modified;
  const request=(data.reviews||[]).find(row=>row.status==='pending'&&(row.base_version_id||row.baseVersionId)===active.id);reviewStatus.textContent=!diary&&!own&&request?'Changes requested':'';
 };
 const updateSummary=()=>{summary.replaceChildren();if(diary){const total=nutrition(editPlan.meals).kcal,target=editPlan.targets.kcal,budget=e('div',{class:'nutrition-calorie-budget','aria-label':'Daily calories'}),metric=(label,value)=>e('div',{},e('strong',{},value),e('small',{},label));if(target>0){budget.append(metric('Goal',Math.round(target)),e('span',{},'−'),metric('Food',nutrientValue(total)),e('span',{},'='),metric('Remaining',typeof total.value==='number'&&!total.partial?Math.round(target-total.value):'—'));}else budget.append(metric('Food',nutrientValue(total,'kcal')));summary.append(budget);}summary.append(ringSummary(editPlan.meals,editPlan.targets),nutrientStrip(editPlan.meals,editPlan.displayNutrients,tab=>analysis(editPlan,editPlan.meals,{tab})));updateActions();};
 const changed=()=>{dirty=true;saveFailure=false;revision++;if(diary)daily.meals=editPlan.meals;updateSummary();status.textContent=pwa?'':navigator.onLine===false?'Offline':'Saving…';pwa?.saving(true);const copy=editSource==='own'?ownPlan:personal;pwa?.stageNutrition({source:editSource,id:copy?.id,baseVersionId,plan:normalisePlan(clone(editPlan)),revision:copy?.revision||0,...(diary?{day:{...clone(daily),meals:clone(editPlan.meals)}}:{})},revision);clearTimeout(saveTimer);saveTimer=setTimeout(()=>safe(flush)(),0);};
 const renderMeals=(openedIds=null)=>{meals.replaceChildren();for(const meal of editPlan.meals)meals.append(mealCard(meal,{api,language:foodLanguage(),editable,compact:true,preferredUnit:data.profile.preferences.massUnit,open:openedIds?openedIds.includes(meal.id):true,changed,remove:editable?()=>{editPlan.meals=editPlan.meals.filter(item=>item!==meal);changed();renderMeals();}:null,duplicate:editable?()=>{const at=editPlan.meals.indexOf(meal);editPlan.meals.splice(at+1,0,copyMeal(meal));changed();renderMeals();}:null,move:editable?direction=>{const at=editPlan.meals.indexOf(meal),to=at+direction;if(to>=0&&to<editPlan.meals.length){editPlan.meals.splice(at,1);editPlan.meals.splice(to,0,meal);changed();renderMeals();}}:null}));};
 if(editable)mealReordering(meals,{meals:()=>editPlan.meals,changed,render:renderMeals});
 content.append(summary,draftStatus,reviewStatus,status);if(!diary&&editPlan.instructions)content.append(e('details',{class:'planner-note'},e('summary',{},t('instructions')),p(editPlan.instructions,'planner-prose')));content.append(meals);
 if(editable)content.append(button('+ Add meal',()=>{editPlan.meals.push(newMeal());changed();renderMeals();},'add-meal quiet'));
 if(editable&&!diary&&!own){actions.append(button('Request changes',safe(async()=>{await flush();const note=await askText('Request changes','Message for your coach (optional)','',{multiline:true});if(note===null)return;const request=await api('review',{baseVersionId,plan:normalisePlan(editPlan),note});data.reviews=(data.reviews||[]).filter(row=>row.status!=='pending');data.reviews.unshift({...request,baseVersionId,status:'pending'});updateActions();})),button('Save as personal plan',safe(async()=>{await flush();const value=await saveAsPersonal(editPlan);if(value){nutritionChoice='personal:'+value.id;await nutritionPage(content);}}),'quiet'),button('Restore original plan',safe(async()=>{if(!await confirm('Restore original plan','Discard your modifications and restore the current coach plan?'))return;await flush();if(personal)await api('personal-delete',{id:personal.id,revision:personal.revision});personal=null;data.personalPlan=null;await nutritionPage(content);}),'quiet'));content.append(actions);}
 if(editable&&diary)content.append(e('div',{class:'planner-actions diary-actions'},button('Import meal plan',safe(()=>importNutritionPlan(changed,renderMeals)),'quiet'),button('Save day as personal plan',safe(async()=>{await flush();const value=await saveAsPersonal(editPlan,{title:undefined,base:active.id});if(value)await nutritionPage(content);}),'quiet'),button(t('copy'),()=>copyDay(changed,renderMeals),'quiet')));
 if(!diary&&editPlan.supplements)content.append(e('section',{class:'planner-note'},e('h2',{},t('supplements')),p(editPlan.supplements,'planner-prose')));
 // Existing shopping list remains in place; its design is deferred.
 content.append(button(t('shopping'),()=>shopping({plan:editPlan,api,mode:diary?'targets':'meal-plan',language:foodLanguage()}),'quiet'));updateSummary();renderMeals();
}
async function flush(){
 await trainingController?.flush();
 clearTimeout(saveTimer);if(savePromise){await savePromise;if(dirty)return flush();return;}if(!dirty)return;
 validateFields(root);
 const savedRevision=revision,source=editSource,plan=normalisePlan(clone(editPlan)),day=daily?clone(daily):null,base=baseVersionId,copy=source==='own'?ownPlan:personal;
 saving=true;savePromise=(async()=>{
  try{if(source==='day'){const result=await api('day-save',{day:{...day,meals:plan.meals}});if(daily?.date===day.date)daily=result;}
  else{const result=await api('personal-save',{source,id:source==='own'?copy?.id:undefined,baseVersionId:base,plan,revision:copy?.revision||0});if(source==='own'){rememberPersonal(result);ownPlan={...result,plan:editPlan};}else{personal={...result,plan:editPlan};data.personalPlan=personal;}}
  await pwa?.unstageNutrition({source,id:copy?.id,...(day?{day}:{})},savedRevision);dirty=revision!==savedRevision;saveFailure=false;if(saveStatus?.isConnected)saveStatus.textContent=!pwa&&navigator.onLine===false?'Offline':'';
  }catch(error){saveFailure=true;if(saveStatus?.isConnected)saveStatus.replaceChildren(p('Your changes have not saved. Keep this page open.'),button('Retry',safe(flush),'quiet'));throw error;}finally{saving=false;pwa?.saving(false);}
 })();try{await savePromise;}finally{savePromise=null;}if(dirty&&!saveFailure)return flush();
}
async function copyDay(changed,renderMeals){
 let sourceDate=new Date(Date.parse(dayDate+'T12:00Z')-86400000).toISOString().slice(0,10);
 return panel(t('copy'),(body,close)=>{const results=e('div');body.append(field('Copy from date',sourceDate,value=>sourceDate=value,{type:'date'}),button('Load meals',safe(async()=>{
  const source=await api('day',{date:sourceDate});results.replaceChildren();if(!source.meals.length){results.append(p('No food entries on that date.'));return;}
  results.append(button('Copy whole day',safe(async()=>{if(!await confirm('Copy whole day','Replace the foods on '+dayDate+' with a copy of '+sourceDate+'?'))return;editPlan.meals=clone(source.meals).map(meal=>({...meal,id:uid()}));changed();renderMeals();close(true);})));for(const meal of source.meals){const row=e('details',{},e('summary',{},meal.name),button('Copy meal',()=>{editPlan.meals.push({...clone(meal),id:uid()});changed();renderMeals();close(true);},'quiet'));for(const ingredient of meal.ingredients)row.append(button('Copy '+foodName(ingredient.food,foodLanguage()),()=>{let target=editPlan.meals.at(-1);if(!target){target=newMeal();target.name='Copied foods';editPlan.meals.push(target);}target.ingredients.push({...clone(ingredient),id:uid()});changed();renderMeals();close(true);},'quiet'));results.append(row);}
 })),results);});
}
async function training(content){trainingController??=createTrainingClient({api,getPWA:()=>pwa});await trainingController.mount(content,data);}
function checkins(content){content.append(e('h1',{},t('checkins')),p('Your coach can see your logged nutrition and workouts for the check-in period.','muted'));checkinState(content);content.append(e('div',{class:'planner-actions'},button('Past submissions and documents',()=>setView('documents'),'quiet')));}
async function documentsPage(content){
 content.append(e('h1',{},'Your documents'),p('Your submitted documents and attachments. Plan versions can be downloaded from Nutrition and Training.','muted'));
 const list=e('div'),loadMore=button('Load more documents',safe(()=>load()),'quiet');content.append(list,loadMore);let cursor=null;
 async function load(){loadMore.disabled=true;try{const result=await api('documents',cursor?{cursor}:{});for(const row of result.documents){const kind={contract:'Coaching contract',guardian:'Guardian approval',questionnaire:'Onboarding questionnaire',checkin:'Check-in'}[row.kind]||'Document',card=e('section',{class:'planner-home-card'},e('h2',{},kind),p(new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:'Europe/Berlin'}).format(new Date(row.createdAt)),'muted'));if(row.archived)card.append(p('Archived. Contact Milan for a copy.','muted'));for(const file of row.files)card.append(button(file.name,safe(()=>downloadDocument(row.id,file)),'quiet'));list.append(card);}if(!result.documents.length&&!cursor)list.append(p('No documents have been submitted yet.','muted'));cursor=result.nextCursor;loadMore.hidden=!cursor;}finally{loadMore.disabled=false;}}
 await load();
}
async function downloadDocument(id,file){if(pwa){const saved=await pwa.file('document-file',{id,file:file.id});downloadBlob(saved.blob,file.name);return;}const response=await fetch('/api/onboarding/client/document-file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,file:file.id}),cache:'no-store'});if(!response.ok)throw new Error('This document could not be downloaded. Try again or contact Milan.');downloadBlob(await response.blob(),file.name);}
async function downloadPlan(version,file){if(pwa){try{const saved=await pwa.file('file',{id:version.id,file});downloadBlob(saved.blob,saved.name);}catch(error){showError(error);}return;}const response=await fetch('/api/onboarding/client/file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:version.id,file})});if(!response.ok){showError(new Error('The plan download is unavailable.'));return;}downloadBlob(await response.blob(),response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'plan');}
function settings(content){
 const back=button('‹ '+t('home'),()=>setView('home'),'quiet portal-back');content.append(back);
 content.append(e('section',{class:'portal-appearance'},selectField('Theme',document.documentElement.dataset.theme||'dark',[['dark','Dark'],['light','Light']],value=>{if(document.documentElement.dataset.theme!==value)window.CoachingTheme?.toggle();})));
 if(data.departure){content.append(e('h1',{},t('settings')),button('Your documents',()=>setView('documents'),'quiet'),button(t('signOut'),()=>signOut(false),'quiet'));return;}
 const profile=clone(data.profile);if(profile.preferences.nutritionDefault?.startsWith('personal:')&&!personalPlans.some(row=>'personal:'+row.id===profile.preferences.nutritionDefault))profile.preferences.nutritionDefault='auto';content.append(e('h1',{},t('settings')),e('div',{class:'planner-grid'},selectField('Interface language',profile.preferences.language,[['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']],value=>profile.preferences.language=value),selectField('Food database language',profile.preferences.foodLanguage||'en',[['en','English'],['fr','Français']],value=>profile.preferences.foodLanguage=value),selectField('Food units',profile.preferences.massUnit,[['g','Grams'],['oz','Ounces'],['lb','Pounds']],value=>profile.preferences.massUnit=value),selectField('Training weight units',profile.preferences.weightUnit,[['kg','Kilograms'],['lb','Pounds']],value=>profile.preferences.weightUnit=value)),selectField('Default nutrition view',profile.preferences.nutritionDefault||'auto',[['auto','Automatic'],['coach','Coach meal plan'],['diary','Food diary'],...personalPlans.map(row=>['personal:'+row.id,row.plan.title])],value=>profile.preferences.nutritionDefault=value),button('Save preferences',safe(async()=>{data.profile=await api('profile',{...profile});nutritionChoice=profile.preferences.nutritionDefault==='auto'?(data.current.nutrition?.plan.mode==='targets'?'diary':'coach'):profile.preferences.nutritionDefault;nutritionDefaultSet=true;await render();})),e('h2',{class:'planner-note'},'Passkeys'),button('Add another passkey',safe(async()=>{const client=await webauthn(),options=await api('register-options'),label=await askText('Passkey label','Name this passkey','Additional passkey');if(label===null)return;const response=await client.startRegistration({optionsJSON:options.options});await api('register-verify',{challengeId:options.challengeId,response,label});await render();}),'quiet'));
 const keys=e('div');content.append(keys);safe(async()=>{const result=await api('passkeys');for(const key of result.passkeys)keys.append(e('div',{class:'saved-plan-row'},e('span',{},key.label),button('Remove',safe(async()=>{if(await confirm('Remove passkey','Remove this passkey from your coaching account?')){await api('revoke-passkey',{id:key.id});await render();}}),'quiet')));})();
 content.append(e('section',{class:'planner-home-card'},e('h2',{},'Account help'),button('Your submitted documents',()=>setView('documents'),'quiet'),p('For payment questions or changes to your coaching, contact Milan through WhatsApp or info@milangrubor.com.','muted')),e('hr'),button(t('signOut'),safe(()=>signOut(false)),'quiet'));
}
async function refreshOnReturn({force=false}={}){
 if(data&&Date.now()-lastActivity>=3600000){await signOut(true);return;}
 if(!data||document.hidden||refreshing||navigation.busy()||!force&&Date.now()-lastRefresh<30000||dirty||saving||saveFailure||trainingController?.pending()||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
 refreshing=true;try{const before=JSON.stringify([data.current,data.personalPlan,data.personalPlans,data.ownPlan,data.checkins,data.checkinSummary]);if(!await loadData({background:true}))return;if(before!==JSON.stringify([data.current,data.personalPlan,data.personalPlans,data.ownPlan,data.checkins,data.checkinSummary])){daily=null;await render();}}catch(error){if(error.code==='client_sign_in_required'&&!dirty&&!saving&&!saveFailure){data=null;await login();}else showError(error);}finally{refreshing=false;}
}
async function markSeen(kind){
 if(!['nutrition','training','checkins'].includes(kind))return;
 const id=selected[kind]?.id;if(kind!=='checkins'&&!id)return;
 await api('seen',{kind,...(id?{id}:{})});data.portalState||={};if(kind==='checkins')data.portalState.seen_checkin_at=Date.now();else data.portalState['seen_'+kind]=id;
 for(const dot of root.querySelectorAll('.portal-nav .portal-ping'))if(dot.closest('button')?.getAttribute('aria-current')==='page'){dot.closest('button').removeAttribute('aria-description');dot.remove();}
}
async function signOut(expired=false){
 if(expired&&pwa){try{await flush();}catch{}pwa.lock('Logged out due to inactivity');return;}
 if(signingOut)return;signingOut=true;
 try{try{await flush();}catch{}await rawApi('logout').catch(()=>{});if(pwa)await pwa.signOut();trainingController?.dispose();trainingController=null;data=null;nutritionDefaultSet=false;personalPlans=[];dirty=false;saving=false;saveFailure=false;personal=null;ownPlan=null;daily=null;editPlan=null;selected={};for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();await login({expired});}finally{signingOut=false;}
}
const activity=event=>{if(!event.isTrusted||!data||signingOut)return;if(Date.now()-lastActivity>=3600000){void signOut(true);return;}lastActivity=Date.now();if(Date.now()-lastHeartbeat>15000){lastHeartbeat=Date.now();api('activity').catch(error=>{if(error.code==='client_sign_in_required')void signOut(true);});}};
for(const type of ['pointerdown','pointermove','keydown','input','wheel','touchstart'])document.addEventListener(type,activity,{passive:true});
const idleInterval=setInterval(()=>{if(data&&Date.now()-lastActivity>=3600000)void signOut(true);},1000);idleInterval.unref?.();
window.addEventListener('focus',()=>{if(data&&Date.now()-lastActivity>=3600000)void signOut(true);else void refreshOnReturn();});document.addEventListener('visibilitychange',refreshOnReturn);
window.addEventListener('pagehide',()=>{if(dirty)void flush().catch(()=>{});});
window.addEventListener('beforeunload',event=>{if(dirty||saving||saveFailure||trainingController?.pending()){event.preventDefault();event.returnValue='';}});
if(document.documentElement.dataset.mgApp==='true')pwa=createPWA({root,transport:rawApi,getBootstrap:()=>data,clearPrivate:()=>{trainingController?.dispose();trainingController=null;clearTimeout(saveTimer);loadGeneration++;nutritionRender++;data=null;personal=null;ownPlan=null;daily=null;editPlan=null;selected={};dirty=false;saveFailure=false;saving=false;saveStatus=null;signingOut=false;for(const dialog of document.querySelectorAll('dialog')){if(dialog.open)dialog.close();else dialog.remove();}root.replaceChildren();},onOpen:open,onLogin:login,onRefresh:async()=>{await loadData();await render();}});
if(pwa)await pwa.start();else if(new URLSearchParams(location.hash.slice(1)).has('setup'))await login();else await open();
