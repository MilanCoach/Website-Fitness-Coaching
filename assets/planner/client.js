import {createPWA} from '../pwa/app.js';
import {mealPlanDifferences} from './changes.js';
import {e,button,p,field,selectField,panel,safe,showError,analysis,ringSummary,nutrientStrip,askText,askQuantity,confirm,downloadBlob,validateFields} from './ui.js';
import {mealCard,newMeal,trainingView} from './meals.js';
import {clone,uid,normalisePlan,quantity,portionMeal,foodName,planChanges,emptyPlan} from './model.js';
import {shopping} from './shopping.js';
import {workoutImport} from './workouts.js';
import {translate} from './locale.js';
const root=document.querySelector('#portal');
const messages={offline_setup_required:'Offline access is not configured on this environment yet. Contact Milan.',offline_passkey_unsupported:'This passkey cannot unlock encrypted data offline here. Online sign-in remains available.',sign_in_again_for_devices:'Sign out and sign in again before managing devices.',installation_revoked:'This installation was revoked. Contact Milan to restore access.',installation_recovery_required:'Contact Milan to restore access to this installation. Your encrypted local data is preserved.',installation_proof_invalid:'This installation could not be verified. Connect and sign in again.',offline_test_required:'Complete the offline unlock test before synchronizing.',sync_operation_reused:'This saved change needs review. Your local copy is preserved.',verified_whatsapp_required:'Confirm your WhatsApp number using the separate link Milan sent there before requesting a setup code.',setup_code_expired:'Your setup code expired. Request a new code.',verification_rate_limited:'Please wait a minute before requesting another code.',service_unavailable:'The portal is temporarily unavailable. Try again, or contact Milan at info@milangrubor.com.',client_portal_setup_required:'Your portal is not ready yet. Please contact Milan at info@milangrubor.com.',portal_origin_mismatch:'Sign-in is configured for another website address. Contact Milan for the correct portal link.',setup_code_invalid:'That setup code is incorrect. Check the code Milan sent separately and try again.',client_downloads_only:'Your coaching has ended. Your portal remains available for downloads during the seven-day access window.',keep_at_least_one_passkey:'Keep at least one passkey so you can still sign in.',client_sign_in_required:'Sign in with your passkey to continue.',passkey_challenge_expired:'This sign-in attempt expired. Please try again.',passkey_verification_failed:'The passkey could not be verified.',setup_invitation_unavailable:'This setup invitation has expired or has already been used. Ask your coach for a new one.',planner_conflict:'This copy changed in another tab. Keep this page open and contact your coach before replacing your changes.',sign_in_again_to_add_passkey:'Sign out and sign in again before adding another passkey.',checkin_not_available:'This check-in is no longer available. Return to Check-ins to see its current status.'};
let pwa=null;
export const api=(action,body={})=>pwa?pwa.request(action,body):rawApi(action,body);
async function rawApi(action,body={}){
 if(body.response?.clientExtensionResults?.prf?.results){const {results,...prf}=body.response.clientExtensionResults.prf;body={...body,response:{...body.response,clientExtensionResults:{...body.response.clientExtensionResults,prf}}};}
 const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(pwa?.vault.meta?{'X-MG-Installation':pwa.vault.meta.id}:{})},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(action==='form'&&body.formAction==='submit'?60000:15000)});
 let result;try{result=await response.json();}catch{throw new Error('The service is temporarily unavailable. Please try again.');}
 if(!response.ok){const error=new Error(result.code==='planner_invalid_input'?result.field:messages[result.code]||'The request could not be completed. Please try again or contact Milan.');error.code=result.code;throw error;}return result;
}
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
let lastRefresh=0;
let data,view='home',selected={},daily=null,personal=null,ownPlan=null,editPlan=null,baseVersionId=null,editSource='adjustments',ownSelected=false,nutritionTab='plan',dayDate=today(),revision=0,dirty=false,saving=false,saveFailure=false,saveTimer,savePromise=null,saveStatus,refreshing=false,nutritionRender=0,loadGeneration=0,firstVisit=false,lastActivity=Date.now(),lastHeartbeat=0,signingOut=false;
const lang=()=>data?.profile.preferences.language||'en',t=key=>translate(lang(),key),foodLanguage=()=>data?.profile.preferences.foodLanguage||'en';
async function webauthn(){if(!window.PublicKeyCredential||!navigator.credentials)throw new Error('This browser does not support passkeys. Use a current browser or contact your coach.');return import('/assets/vendor/simplewebauthn/index.js');}
function brand(){return e('a',{href:'/client',class:'portal-wordmark'},e('span',{class:'monogram','aria-hidden':'true'}),pwa?'MG Coaching':'Milan Grubor');}
function headerControls({signedIn=false}={}){
 const theme=button('◐',()=>{},'quiet');theme.dataset.themeToggle='true';theme.setAttribute('aria-label','Change theme');
 const language=e('select',{'aria-label':'Portal language',class:'portal-language'},[['en','EN'],['de','DE'],['fr','FR'],['sr','SR']].map(([value,label])=>e('option',{value,disabled:!signedIn&&value!=='en'},label)));
 language.value=signedIn?lang():'en';language.disabled=!!data?.departure;
 if(signedIn)language.addEventListener('change',safe(async()=>{await flush();data.profile=await api('profile',{...data.profile,preferences:{...data.profile.preferences,language:language.value}});render();}));
 return e('div',{class:'portal-header-actions'},language,theme,signedIn?button(view==='settings'?t('home'):t('settings'),()=>setView(view==='settings'?'home':'settings'),'quiet'):null);
}
async function login({expired=false}={}){
 clearTimeout(saveTimer);root.replaceChildren();const setupToken=new URLSearchParams(location.hash.slice(1)).get('setup'),box=e('section',{class:'portal-login'},e('div',{class:'portal-header'},brand(),headerControls()),e('h1',{},setupToken?'Set up your passkey':pwa?'MG Coaching':'Your portal'),p(setupToken?'Create a passkey on your device. Enter the separate setup code Milan sent you, then use your device PIN, fingerprint, Face ID or security key.':'Use your device PIN, Face ID, fingerprint or security key to sign in.','muted'));
 if(expired)box.append(p('Logged out due to inactivity. Sign in again to continue.','notice'));
 let setupCode='';const code=setupToken?field('Setup code','',value=>setupCode=value,{placeholder:'e.g. 1A2B3-4C5D6',required:true}):null;
 let signingIn=false;
 const action=button(setupToken?'Create passkey':'Sign in with a passkey',safe(async()=>{
  if(signingIn)return;
  box.querySelector('[data-portal-error]')?.remove();
  if(setupToken&&!setupCode.trim())throw new Error('Enter the separate setup code Milan sent you.');
  signingIn=true;action.disabled=true;try{const client=await webauthn(),options=await api(setupToken?'register-options':'auth-options',setupToken?{setupToken,setupCode}:{}),response=setupToken?await client.startRegistration({optionsJSON:options.options}):await (pwa?pwa.onlineAuthentication(options.options):client.startAuthentication({optionsJSON:options.options}));const authenticated=await rawApi(setupToken?'register-verify':'auth-verify',{challengeId:options.challengeId,response,...(setupToken?{setupToken,setupCode,label:'My passkey'}:{})});if(pwa)await pwa.afterLogin(authenticated);history.replaceState(null,'',pwa?'/':'/client');lastActivity=Date.now();await open();if(pwa)void pwa.downloads();}catch(error){pwa?.discardAuthentication();if(error.name==='AbortError')return;if(error.name==='NotAllowedError'||error.code==='ERROR_PASSTHROUGH_SEE_CAUSE'&&error.cause?.name==='NotAllowedError')throw new Error('Sign-in was not completed. Tap Sign in to try again, or choose another device that has your passkey.');throw error;}finally{signingIn=false;action.disabled=false;}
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
 const generation=++loadGeneration,previous=data,editRevision=revision,next=await api('bootstrap');lastRefresh=Date.now();
 if(generation!==loadGeneration||background&&(dirty||saving||saveFailure||revision!==editRevision||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)))return false;
 for(const kind of ['nutrition','training'])if(initial||!selected[kind]||selected[kind].id===previous?.current[kind]?.id)selected[kind]=next.current[kind];
 if(initial)firstVisit=next.firstVisit;data=next;personal=data.personalPlan;ownPlan=data.ownPlan||null;if(initial)ownSelected=!!ownPlan;
 if(ownSelected&&!ownPlan)ownSelected=false;if(!background)daily=null;document.documentElement.lang=lang();return true;
}
async function open(){try{await loadData({initial:true});view='home';nutritionTab='plan';render();}catch(error){if(error.code==='client_sign_in_required'){await login();return;}showError(error);}}
async function setView(next){
 try{await flush();if(saveFailure)return;if(!await loadData())return;view=next;render();await markSeen(next);window.scrollTo({top:0,behavior:'instant'});}catch(error){showError(error);}
}
function hasUpdate(key){const state=data.portalState||{};if(key==='checkins')return data.checkins.some(row=>(row.created_at||0)>(state.seen_checkin_at||0))||(data.checkinSummary?.last?.reviewedAt||0)>(state.seen_checkin_at||0);return ['nutrition','training'].includes(key)&&data.current[key]&&data.current[key].id!==state['seen_'+key];}
function navLabel(key){return e('span',{},t(key),hasUpdate(key)?e('span',{class:'portal-ping','aria-label':'New update'}):null);}
function render(){
 if(!data)return;
 nutritionRender++;root.replaceChildren();
 const header=e('header',{class:'portal-header'},brand(),headerControls({signedIn:true})),content=e('div',{class:'portal-content'}),nav=e('nav',{class:'portal-nav','aria-label':'Client dashboard'}),shell=e('div',{class:'client-portal'},header,content);
 for(const key of ['home','nutrition','training','checkins'])nav.append(e('button',{type:'button','aria-current':view===key?'page':null,'aria-label':t(key),'aria-description':hasUpdate(key)?'New update available':null,onclick:safe(()=>setView(key))},navLabel(key)));
 nav.append(e('a',{href:'https://wa.me/4915204380224',target:'_blank',rel:'noopener noreferrer'},'WhatsApp'));root.append(shell,nav);
 if(data.departure)content.append(e('div',{class:'notice portal-departure'},p('Your portal access ends on '+new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(data.departure.accessUntil))+' (Europe/Berlin).'),p('You have seven days after departure to download your plans and submitted documents.'),button('Download your documents',()=>setView('documents'),'quiet')));
 if(view==='home')home(content);else if(view==='nutrition')safe(()=>nutritionPage(content))();else if(view==='training')training(content);else if(view==='checkins')checkins(content);else if(view==='documents')safe(()=>documentsPage(content))();else settings(content);
 if(pwa){if(view==='home')pwa.home(content);if(view==='settings')safe(()=>pwa.settings(content))();}
}
function checkinState(content){
 const summary=data.checkinSummary||{},last=summary.last,ready=data.checkins.length&&!data.departure,box=e('button',{type:'button',class:'planner-home-card portal-card',onclick:safe(()=>view==='checkins'&&ready?openCheckin():setView('checkins'))},e('h2',{},t('checkins')));
 if(ready)box.append(p('Your current check-in is ready.'));
 else if(last)box.append(p(last.reviewedAt?'Latest check-in reviewed.':'Latest check-in submitted · awaiting coach review.'),p('Period: '+last.periodStart+' – '+last.periodEnd,'muted'));
 else box.append(p('Your next check-in will appear here when it is ready.','muted'));
 if(summary.nextDue&&!data.departure)box.append(p('Next check-in: '+summary.nextDue+' · every '+summary.intervalDays+' days','muted'));
 if(last&&!last.reviewedAt)box.append(p('Feedback is due within 48 hours after a complete check-in.','muted'));content.append(box);
}
async function openCheckin(){if(pwa)return pwa.openCheckin();try{const result=await api('checkin-link');location.assign(result.url);}catch(error){if(error.code==='checkin_not_available'){await loadData();render();}showError(error);}}
function home(content){
 content.append(e('h1',{},(firstVisit?'Welcome, ':'Welcome back, ')+data.profile.name));checkinState(content);
 for(const key of ['nutrition','training']){const version=data.current[key];content.append(e('button',{type:'button',class:'planner-home-card portal-card',onclick:()=>setView(key)},e('h2',{},navLabel(key)),p(version?version.title:'Your coach has not issued a plan yet.','muted')));}
 content.append(e('button',{type:'button',class:'planner-home-card portal-card',onclick:()=>setView('documents')},e('h2',{},'Your documents'),p('Download your submitted contracts, questionnaires and check-ins.','muted')));
 for(const [key,label]of Object.entries({overview:t('notes'),sleep:'Sleep',hydration:'Hydration',activity:'Activity',supplements:t('supplements'),trainingSetup:'Training setup'}))if(data.profile.guides[key])content.append(e('section',{class:'planner-home-card'},e('h2',{},label),p(data.profile.guides[key],'planner-prose')));
}
function versionPicker(kind,onChange){
 const versions=data.versions.filter(version=>version.kind===kind),select=e('select',{'aria-label':'Plan version'},versions.map(version=>e('option',{value:version.id},version.title+' · v'+version.sequence+(kind==='nutrition'&&personal?.baseVersionId===version.id?' · Personal adjustments':''))));
 if(kind==='nutrition'&&!data.departure){if(ownPlan)select.append(e('option',{value:'__own'},'My own plan'));select.append(e('option',{value:'__create'},'Create your own plan'));}
 select.value=kind==='nutrition'&&ownSelected?'__own':selected[kind]?.id||'';
 select.addEventListener('change',safe(async()=>{
  const controls=[...select.closest('.portal-content').querySelectorAll('input,textarea,select,button')],disabled=controls.map(control=>control.disabled);
  try{await flush();for(const control of controls)control.disabled=true;if(select.value==='__create'){await createOwnPlan();}else if(select.value==='__own'){ownSelected=true;nutritionTab='plan';}else{const result=await api('version',{id:select.value});selected[kind]=result.version;if(kind==='nutrition')ownSelected=false;}await onChange();}catch(error){select.value=kind==='nutrition'&&ownSelected?'__own':selected[kind]?.id||'';throw error;}finally{controls.forEach((control,index)=>{if(control.isConnected)control.disabled=disabled[index];});}
 }));return e('div',{class:'portal-version'},select);
}
async function createOwnPlan(){
 if(ownPlan){ownSelected=true;nutritionTab='plan';return;}
 const start=await panel('Create your own plan',(body,close)=>body.append(p('Your own plan is separate from your coach-issued plan and your dated food diary.'),e('div',{class:'planner-actions'},button('Start from coach plan',()=>close('copy')),button('Start blank',()=>close('blank'),'quiet'))));if(!start)return;
 const base=selected.nutrition||data.current.nutrition,plan=start==='copy'?clone(base.plan):emptyPlan();plan.title='My own plan';plan.mode='meal-plan';
 ownPlan=await api('personal-save',{source:'own',baseVersionId:base.id,plan,revision:0});ownSelected=true;nutritionTab='plan';
}
async function nutritionPage(content){
 const renderId=++nutritionRender,date=dayDate;
 const active=selected.nutrition||data.current.nutrition;if(!active){content.replaceChildren(e('h1',{},t('nutrition')),p('Your coach has not issued nutrition targets or a meal plan yet.'));return;}
 const currentMode=data.current.nutrition.plan.mode;if(currentMode==='targets'&&!ownSelected)nutritionTab='diary';
 content.replaceChildren(e('h1',{},t('nutrition')),versionPicker('nutrition',()=>nutritionPage(content)));
 if(currentMode==='meal-plan'||ownSelected){const tabs=e('div',{class:'planner-tabs','aria-label':'Nutrition views'});for(const [id,label]of [['plan','Meal plan'],['diary','Food diary']]){const tab=button(label,safe(async()=>{await flush();nutritionTab=id;daily=null;await nutritionPage(content);}),nutritionTab===id?'selected':'quiet');tab.setAttribute('aria-pressed',String(nutritionTab===id));tabs.append(tab);}content.append(tabs);}
 const diary=nutritionTab==='diary',personalForVersion=personal?.baseVersionId===active.id?personal:null;
 if(diary){
  editSource='day';content.append(e('div',{class:'portal-date'},field('Date',dayDate,safe(async value=>{if(!value)return;await flush();dayDate=value;daily=null;await nutritionPage(content);}),{type:'date'}),button(t('today'),safe(async()=>{await flush();dayDate=today();daily=null;await nutritionPage(content);}),'quiet')));
  const loaded=!daily||daily.date!==date?await api('day',{date}):daily;
  if(renderId!==nutritionRender||!content.isConnected||date!==dayDate)return;daily=loaded;if(loaded.offlineDraft)content.append(p('No saved entries for this date were downloaded. This is a new local draft; synchronization will check the server copy.','notice'));editPlan={...clone(active.plan),meals:daily.meals,targets:daily.targets};baseVersionId=daily.planId||active.id;
  const source=data.versions.find(version=>version.id===daily.planId);content.append(p('Food actually logged for '+dayDate+'. Nothing is logged automatically from your plan.','muted'),p('Targets for this day: '+(source?'coach v'+source.sequence:'saved targets')+' · '+(daily.targets.kcal??'—')+' kcal'+(daily.revision?' · saved with this diary day':'')+'. Browsing another plan version does not change these targets.','planner-day-context'));
 }else{
  editSource=ownSelected?'own':'adjustments';const copy=ownSelected?ownPlan:personalForVersion;editPlan=clone(copy?.plan||active.plan);baseVersionId=copy?.baseVersionId||active.id;
  content.append(p(ownSelected?'My own plan · saved separately from your coach plan.':'Coach plan v'+active.sequence+(personalForVersion?' · Personal adjustments':''),'planner-source-context'));
  if(personalForVersion&&active.id!==data.current.nutrition.id)content.append(p('These adjustments belong to an earlier coach version. Your latest coach plan is v'+data.current.nutrition.sequence+'.','planner-warning'));
 }
 const editable=!data.departure&&(diary||ownSelected||active.id===data.current.nutrition.id||!!personalForVersion),summary=e('div'),meals=e('div'),changeNotes=e('section',{class:'client-change-notes'}),status=e('div',{class:'portal-status',role:'status'});saveStatus=status;
 const updateSummary=()=>{summary.replaceChildren(ringSummary(editPlan.meals,editPlan.targets,{onAnalysis:()=>analysis(editPlan)}),nutrientStrip(editPlan.meals,editPlan.displayNutrients,tab=>analysis(editPlan,editPlan.meals,{tab})));if(!diary&&!ownSelected&&planChanges(active.plan,editPlan).clientChanges)summary.append(p('Personal adjustments · your coach plan is kept separately.','planner-changes'));};
 const changed=(source)=>{dirty=true;saveFailure=false;revision++;if(diary)daily.meals=editPlan.meals;updateSummary();if(source!=='notes')renderChangeNotes();status.textContent=diary?'Saving food diary…':'Saving your personal changes…';clearTimeout(saveTimer);saveTimer=setTimeout(()=>safe(flush)(),700);};
 const renderChangeNotes=()=>{
  changeNotes.replaceChildren();if(!editable||diary)return;
  const changes=mealPlanDifferences(active.plan,editPlan);if(!changes.length)return;
  changeNotes.append(e('h2',{},'Notes for your changes'));
  for(const change of changes){const input=field('Note for '+change.meal+' · '+change.item,change.note,value=>{editPlan.changeNotes||={};editPlan.changeNotes[change.key]=value;changed('notes');},{multiline:true,placeholder:'Why would you like this change? (optional)'});input.querySelector('textarea').maxLength=2000;changeNotes.append(e('div',{class:'client-change-note'},e('strong',{},change.meal+' · '+change.item),p(change.before+' → '+change.after,'muted'),input));}
 };
 const renderMeals=()=>{meals.replaceChildren();for(const [index,meal]of editPlan.meals.entries())meals.append(mealCard(meal,{api,language:foodLanguage(),editable,preferredUnit:data.profile.preferences.massUnit,open:index===0,changed,remove:editable?()=>{editPlan.meals=editPlan.meals.filter(item=>item!==meal);changed();renderMeals();}:null,saveMeal:editable?saveMeal:null}));};
 content.append(summary);if(!diary&&editPlan.instructions)content.append(e('details',{class:'planner-note'},e('summary',{},t('instructions')),p(editPlan.instructions,'planner-prose')));content.append(status,meals);
 if(editable)content.append(e('div',{class:'planner-actions'},button('+ '+t('addMeal'),()=>{editPlan.meals.push(newMeal());changed();renderMeals();},'quiet'),button(t('saved'),safe(()=>useSavedMeal(changed,renderMeals)),'quiet'),...(diary?[button(t('copy'),()=>copyDay(changed,renderMeals),'quiet'),button('Log from meal plan',safe(()=>logFromPlan(changed,renderMeals)),'quiet')]:[])));
 if(!diary&&editPlan.supplements)content.append(e('section',{class:'planner-note'},e('h2',{},t('supplements')),p(editPlan.supplements,'planner-prose')));
 const actions=e('div',{class:'planner-actions'},button(t('shopping'),()=>shopping({plan:editPlan,api,mode:diary?'targets':'meal-plan',language:foodLanguage()}),'quiet'),button('Coach PDF',()=>downloadPlan(active,'document'),'quiet'),button('Coach Excel',()=>downloadPlan(active,'spreadsheet'),'quiet'));
 if(editable&&!diary&&!ownSelected){
  actions.prepend(button(t('review'),safe(async()=>{await flush();const note=await askText('Ask for a plan change','Note for your coach','',{multiline:true});if(note===null)return;await api('review',{baseVersionId,plan:normalisePlan(editPlan),note});status.textContent=pwa?.isPending()?'Request saved on this device · waiting to send':'Your coach can now review your changes.';})),button(t('restore'),safe(async()=>{if(!await confirm('Restore coach plan','Restore this coach version in your personal copy?'))return;await flush();await api('personal-restore');personal=null;await nutritionPage(content); }),'quiet'));
 }
 content.append(changeNotes,actions);updateSummary();renderMeals();renderChangeNotes();
}
async function flush(){
 clearTimeout(saveTimer);if(savePromise){await savePromise;if(dirty)return flush();return;}if(!dirty)return;
 validateFields(root);
 const savedRevision=revision,source=editSource,plan=normalisePlan(clone(editPlan)),day=daily?clone(daily):null,base=baseVersionId,copy=source==='own'?ownPlan:personal;
 saving=true;savePromise=(async()=>{
  try{if(source==='day'){const result=await api('day-save',{day:{...day,meals:plan.meals}});if(daily?.date===day.date)daily=result;}
  else{const result=await api('personal-save',{source,baseVersionId:base,plan,revision:copy?.revision||0});if(source==='own')ownPlan={...result,plan:editPlan};else personal={...result,plan:editPlan};}
  dirty=revision!==savedRevision;saveFailure=false;if(saveStatus?.isConnected)saveStatus.textContent=pwa?.isPending()?'Saved on this device · waiting to sync':source==='day'?'Saved to your food diary.':'Saved to your personal copy.';
  }catch(error){saveFailure=true;if(saveStatus?.isConnected)saveStatus.replaceChildren(p('Your changes have not saved. Keep this page open.'),button('Retry',safe(flush),'quiet'));throw error;}finally{saving=false;}
 })();try{await savePromise;}finally{savePromise=null;}if(dirty&&!saveFailure)return flush();
}
async function saveMeal(meal){
 const servings=await askQuantity('Save meal / recipe','Servings in the whole recipe',meal.servings||1,{hint:'Current ingredient quantities and nutrient totals describe the whole recipe.'});if(servings===null)return;await api('save-template',{kind:'meal',snapshot:{...clone(meal),servings}});data.templates=(await api('templates')).templates;
}
async function useSavedMeal(changed,renderMeals){
 data.templates=(await api('templates')).templates;return panel(t('saved'),(body,close)=>{
  const recipes=data.templates.filter(row=>row.kind==='meal');if(!recipes.length)body.append(p('Save a meal or recipe first.'));
  for(const recipe of recipes)body.append(e('div',{class:'saved-plan-row'},e('div',{},e('strong',{},recipe.title),p('Whole recipe: '+(recipe.snapshot.servings||1)+' servings','muted')),e('div',{class:'planner-actions'},button('Use meal / recipe',safe(async()=>{const servings=await askQuantity(recipe.title,'Servings to import',1,{hint:'Importing 1 serving uses 1/'+(recipe.snapshot.servings||1)+' of the whole recipe.'});if(servings===null)return;editPlan.meals.push(portionMeal(recipe.snapshot,servings));changed();renderMeals();close(true);}),'quiet'),button('Edit saved recipe',safe(async()=>{const copy=clone(recipe.snapshot);await panel('Edit saved recipe',(box,finish)=>box.append(mealCard(copy,{api,language:foodLanguage(),open:true,editable:true}),field('Recipe servings',copy.servings,value=>copy.servings=quantity(value),{type:'number',min:0.000001,step:'any'}),button('Save recipe',safe(async()=>{validateFields(box);await api('save-template',{id:recipe.id,revision:recipe.revision,kind:'meal',snapshot:copy});finish(true);close(true);}),'') ),{wide:true});}),'quiet'))));
 });
}
async function logFromPlan(changed,renderMeals){
 return panel('Log from meal plan',(body,close)=>{
  body.append(p('Choose a meal you actually ate. This adds a copy to '+dayDate+'; it does not change your plan.','muted'));
  const choices=[['Coach plan',data.current.nutrition.plan],...(personal?[['Coach plan with personal adjustments',personal.plan]]:[]),...(ownPlan?[['My own plan',ownPlan.plan]]:[])];
  for(const [label,plan]of choices){body.append(e('h3',{},label));if(!plan.meals.length)body.append(p('No meals in this plan.','muted'));for(const meal of plan.meals)body.append(button('Log '+meal.name,safe(async()=>{const servings=await askQuantity(meal.name,'Servings eaten',meal.servings||1,{hint:'This meal contains '+(meal.servings||1)+' servings in total.'});if(servings===null)return;editPlan.meals.push(portionMeal(meal,servings));changed();renderMeals();close(true);}),'quiet'));}
 });
}
async function copyDay(changed,renderMeals){
 let sourceDate=new Date(Date.parse(dayDate+'T12:00Z')-86400000).toISOString().slice(0,10);
 return panel(t('copy'),(body,close)=>{const results=e('div');body.append(field('Copy from date',sourceDate,value=>sourceDate=value,{type:'date'}),button('Load meals',safe(async()=>{
  const source=await api('day',{date:sourceDate});results.replaceChildren();if(!source.meals.length){results.append(p('No food entries on that date.'));return;}
  results.append(button('Copy whole day',safe(async()=>{if(!await confirm('Copy whole day','Replace the foods on '+dayDate+' with a copy of '+sourceDate+'?'))return;editPlan.meals=clone(source.meals).map(meal=>({...meal,id:uid()}));changed();renderMeals();close(true);})));for(const meal of source.meals){const row=e('details',{},e('summary',{},meal.name),button('Copy meal',()=>{editPlan.meals.push({...clone(meal),id:uid()});changed();renderMeals();close(true);},'quiet'));for(const ingredient of meal.ingredients)row.append(button('Copy '+foodName(ingredient.food,foodLanguage()),()=>{let target=editPlan.meals.at(-1);if(!target){target=newMeal();target.name='Copied foods';editPlan.meals.push(target);}target.ingredients.push({...clone(ingredient),id:uid()});changed();renderMeals();close(true);},'quiet'));results.append(row);}
 })),results);});
}
function importWorkouts(content){const last=data.checkinSummary?.last;return workoutImport({api,start:last?.periodEnd,end:today(),weightUnit:data.profile.preferences.weightUnit||'kg',onSaved:async result=>{await loadData();render();const area=root.querySelector('.portal-content');area?.prepend(p('Imported '+result.added+' new sets. '+(result.duplicates||0)+' duplicates were skipped.','notice'));}});}
function training(content){const active=selected.training;content.append(e('h1',{},t('training')));if(active)content.append(versionPicker('training',()=>render()),trainingView(active.plan,{language:lang()}),e('div',{class:'planner-actions'},!data.departure?button('Import workout log',()=>importWorkouts(content)):null,button('Coach PDF',()=>downloadPlan(active,'document'),'quiet'),button('Coach Excel',()=>downloadPlan(active,'spreadsheet'),'quiet')));else content.append(p('Your coach has not issued a training plan yet.'),!data.departure?button('Import workout log',()=>importWorkouts(content)):null);}
function checkins(content){content.append(e('h1',{},t('checkins')),p('Your coach can see your logged nutrition entries and imported training logs with your check-in.','muted'));checkinState(content);content.append(e('div',{class:'planner-actions'},!data.departure?button('Import workout log',()=>importWorkouts(content),'quiet'):null,button('Past submissions and documents',()=>setView('documents'),'quiet')));}
async function documentsPage(content){
 content.append(e('h1',{},'Your documents'),p('Your submitted documents and attachments. Plan versions can be downloaded from Nutrition and Training.','muted'));
 const list=e('div'),loadMore=button('Load more documents',safe(()=>load()),'quiet');content.append(list,loadMore);let cursor=null;
 async function load(){loadMore.disabled=true;try{const result=await api('documents',cursor?{cursor}:{});for(const row of result.documents){const kind={contract:'Coaching contract',guardian:'Guardian approval',questionnaire:'Onboarding questionnaire',checkin:'Check-in'}[row.kind]||'Document',card=e('section',{class:'planner-home-card'},e('h2',{},kind),p(new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:'Europe/Berlin'}).format(new Date(row.createdAt)),'muted'));if(row.archived)card.append(p('Archived. Contact Milan for a copy.','muted'));for(const file of row.files)card.append(button(file.name,safe(()=>downloadDocument(row.id,file)),'quiet'));list.append(card);}if(!result.documents.length&&!cursor)list.append(p('No documents have been submitted yet.','muted'));cursor=result.nextCursor;loadMore.hidden=!cursor;}finally{loadMore.disabled=false;}}
 await load();
}
async function downloadDocument(id,file){if(pwa){const saved=await pwa.file('document-file',{id,file:file.id});downloadBlob(saved.blob,file.name);return;}const response=await fetch('/api/onboarding/client/document-file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,file:file.id}),cache:'no-store'});if(!response.ok)throw new Error('This document could not be downloaded. Try again or contact Milan.');downloadBlob(await response.blob(),file.name);}
async function downloadPlan(version,file){if(pwa){try{const saved=await pwa.file('file',{id:version.id,file});downloadBlob(saved.blob,saved.name);}catch(error){showError(error);}return;}const response=await fetch('/api/onboarding/client/file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:version.id,file})});if(!response.ok){showError(new Error('The plan download is unavailable.'));return;}downloadBlob(await response.blob(),response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'plan');}
function settings(content){
 if(data.departure){content.append(e('h1',{},t('settings')),button('Your documents',()=>setView('documents'),'quiet'),button(t('signOut'),()=>signOut(false),'quiet'));return;}
 const profile=clone(data.profile);content.append(e('h1',{},t('settings')),e('div',{class:'planner-grid'},selectField('Interface language',profile.preferences.language,[['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']],value=>profile.preferences.language=value),selectField('Food database language',profile.preferences.foodLanguage||'en',[['en','English'],['fr','Français']],value=>profile.preferences.foodLanguage=value),selectField('Food units',profile.preferences.massUnit,[['g','Grams'],['oz','Ounces'],['lb','Pounds']],value=>profile.preferences.massUnit=value),selectField('Training weight units',profile.preferences.weightUnit,[['kg','Kilograms'],['lb','Pounds']],value=>profile.preferences.weightUnit=value)),button('Save preferences',safe(async()=>{data.profile=await api('profile',{...profile});render();})),e('h2',{class:'planner-note'},'Passkeys'),button('Add another passkey',safe(async()=>{const client=await webauthn(),options=await api('register-options'),label=await askText('Passkey label','Name this passkey','Additional passkey');if(label===null)return;const response=await client.startRegistration({optionsJSON:options.options});await api('register-verify',{challengeId:options.challengeId,response,label});render();}),'quiet'));
 const keys=e('div');content.append(keys);safe(async()=>{const result=await api('passkeys');for(const key of result.passkeys)keys.append(e('div',{class:'saved-plan-row'},e('span',{},key.label),button('Remove',safe(async()=>{if(await confirm('Remove passkey','Remove this passkey from your coaching account?')){await api('revoke-passkey',{id:key.id});render();}}),'quiet')));})();
 content.append(e('section',{class:'planner-home-card'},e('h2',{},'Account help'),button('Your submitted documents',()=>setView('documents'),'quiet'),p('For payment questions or changes to your coaching, contact Milan through WhatsApp or info@milangrubor.com.','muted')),e('hr'),button(t('signOut'),safe(()=>signOut(false)),'quiet'));
}
async function refreshOnReturn(){
 if(data&&Date.now()-lastActivity>=3600000){await signOut(true);return;}
 if(!data||document.hidden||refreshing||Date.now()-lastRefresh<30000||dirty||saving||saveFailure||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
 refreshing=true;try{const before=JSON.stringify([data.current,data.personalPlan,data.ownPlan,data.checkins,data.checkinSummary]);if(!await loadData({background:true}))return;if(before!==JSON.stringify([data.current,data.personalPlan,data.ownPlan,data.checkins,data.checkinSummary])){daily=null;render();}}catch(error){if(error.code==='client_sign_in_required'&&!dirty&&!saving&&!saveFailure){data=null;await login();}else showError(error);}finally{refreshing=false;}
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
 try{try{await flush();}catch{}await rawApi('logout').catch(()=>{});if(pwa)await pwa.signOut();data=null;dirty=false;saving=false;saveFailure=false;personal=null;ownPlan=null;daily=null;editPlan=null;selected={};for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();await login({expired});}finally{signingOut=false;}
}
const activity=event=>{if(!event.isTrusted||!data||signingOut)return;if(Date.now()-lastActivity>=3600000){void signOut(true);return;}lastActivity=Date.now();if(Date.now()-lastHeartbeat>15000){lastHeartbeat=Date.now();api('activity').catch(error=>{if(error.code==='client_sign_in_required')void signOut(true);});}};
for(const type of ['pointerdown','pointermove','keydown','input','wheel','touchstart'])document.addEventListener(type,activity,{passive:true});
const idleInterval=setInterval(()=>{if(data&&Date.now()-lastActivity>=3600000)void signOut(true);},1000);idleInterval.unref?.();
window.addEventListener('focus',()=>{if(data&&Date.now()-lastActivity>=3600000)void signOut(true);else void refreshOnReturn();});document.addEventListener('visibilitychange',refreshOnReturn);
window.addEventListener('beforeunload',event=>{if(dirty||saving||saveFailure){event.preventDefault();event.returnValue='';}});
if(document.documentElement.dataset.mgApp==='true')pwa=createPWA({root,transport:rawApi,getBootstrap:()=>data,clearPrivate:()=>{clearTimeout(saveTimer);loadGeneration++;nutritionRender++;data=null;personal=null;ownPlan=null;daily=null;editPlan=null;selected={};dirty=false;saveFailure=false;saving=false;saveStatus=null;signingOut=false;for(const dialog of document.querySelectorAll('dialog')){if(dialog.open)dialog.close();else dialog.remove();}root.replaceChildren();},onOpen:open,onLogin:login,onRefresh:async()=>{await loadData();render();}});
if(pwa)await pwa.start();else if(new URLSearchParams(location.hash.slice(1)).has('setup'))await login();else await open();
