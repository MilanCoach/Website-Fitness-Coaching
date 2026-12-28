import {clearSessionDrafts} from '../session-drafts.js';
import {setPWAUpdateGuard} from '../pwa/update.js';
import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {createReadSession,clientReads,syncMessage,transientReadError} from '../read-session.js';
import {captureView,restoreView} from '../view-state.js';
import {claimSession} from '../session-owner.js';
import {localeFor,normalizeLanguage} from '../i18n/core.js';
import {openHomeMenu,dismissHomeMenu} from './home-menu.js';
import {createAppGuides} from './guides.js';
import {guideText} from './guide-model.js';
import {createClientNotifications} from './notifications.js';
import {notificationLabel} from '../coaching/notification-model.js';
import {referralsPage} from './referrals.js';
import {referralCopy} from '../coaching/referral-copy.js';
import {createCheckinsClient} from '../check-in/client.js';
import {homeHeading,homePage} from './home.js';
import {createSettings} from './settings.js';
import {documentsPage} from './documents.js';
import {openClientDocument} from './document-viewer.js';
import {loginScreen,unlockMenu,contractActions,contactSelector,unlockLanguage,rememberLanguage,installKeyboardLayout} from './app-controls.js';
import {appText} from './app-locale.js';
import {createTrainingClient} from '../training/client.js';
import {createNutritionClient} from './nutrition/client.js';
import {localDay} from './home-model.js';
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
let clientOwner=null;
let trainingController=null,nutritionController=null,checkinsController=null;
let pwa=null,mutationEpoch=0,mutationCount=0;
const mutationActions=new Set(['personal-save','personal-delete','personal-restore','day-save','profile','review','save-template','workout-import','workout-notes','training-save','nutrition-review','nutrition-upload','nutrition-request-withdraw','nutrition-food-delete','nutrition-shopping-save','schedule-apply','referral-claim','notification-state','notification-read-all','notification-preferences-save','push-subscribe','push-unsubscribe','push-test']);
const isClientRead=(action,body={})=>clientReads.has(action)||action==='form'&&['view','checkin-records'].includes(body.formAction);
const readSession=createReadSession({transport:async(action,body)=>{const value=await(pwa?(action==='form'?pwa.checkinRequest(body.formAction,body.formBody):pwa.request(action,body)):rawApi(action,body));if(pwa?.dataUnavailable()&&isClientRead(action,body)){readSession.seed(action,body,value);throw new TypeError('Connection unavailable');}return value;},isRead:isClientRead,onStatus:()=>updateSyncNotice(),onRecovered:({action})=>{invalidateScreens(action);if(['form','checkin-submission'].includes(action))void checkinsController?.recover().catch(()=>{});if(!data&&action==='bootstrap')void open();else void refreshOnReturn({force:true}).catch(()=>{});}});
export const api=async(action,body={})=>{const mutation=mutationActions.has(action)||action==='form'&&!isClientRead(action,body);if(mutation){mutationEpoch++;mutationCount++;}try{const result=await readSession.request(action,body);if(mutation){readSession.invalidate();invalidateScreens(action);}return result;}catch(error){if(isClientRead(action,body)&&transientReadError(error))error.syncReadFailure=true;throw error;}finally{if(mutation){mutationEpoch++;mutationCount--;}}};
async function rawApi(action,body={}){
 if(clientOwner&&!clientOwner.active&&!['authentication-options','authentication-verify','registration-options','registration-verify','setup-context','setup-code'].includes(action))throw Object.assign(new Error(_mgText("Your account was opened in another tab or window.")),{code:'session_replaced'});
 if(body.response?.clientExtensionResults?.prf?.results){const {results,...prf}=body.response.clientExtensionResults.prf;body={...body,response:{...body.response,clientExtensionResults:{...body.response.clientExtensionResults,prf}}};}
 const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(pwa?.vault.meta?{'X-MG-Installation':pwa.vault.meta.id}:{})},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout((action==='nutrition-upload'||action==='form'&&body.formAction==='checkin-upload')?90000:action==='form'&&['submit','view','checkin-records'].includes(body.formAction)?60000:15000)});
 let result;try{result=await response.json();}catch{throw new Error(_mgText("The service is temporarily unavailable. Please try again."));}
 if(!response.ok)throw makeApiError(result,{action:'client/'+action,messages,status:response.status});return result;
}
const today=()=>localDay();
const launchHash=new URLSearchParams(location.hash.slice(1));let requestedStartView=launchHash.get('view'),requestedNotification=launchHash.get('notification'),requestedSettings=launchHash.get('screen'),notificationDetail=null;
let lastRefresh=0,personalPlans=[],nutritionChoice='coach',nutritionDefaultSet=false;

let data,view='home',selected={},daily=null,personal=null,ownPlan=null,editPlan=null,baseVersionId=null,editSource='adjustments',ownSelected=false,nutritionTab='plan',dayDate=today(),revision=0,dirty=false,saving=false,saveFailure=false,saveTimer,savePromise=null,saveStatus,refreshing=false,nutritionRender=0,loadGeneration=0,firstVisit=false,lastActivity=Date.now(),lastHeartbeat=0,signingOut=false;
const lang=()=>normalizeLanguage(data?.profile.preferences.language||unlockLanguage()),t=key=>translate(lang(),key),foodLanguage=()=>lang();
async function webauthn(){if(!window.PublicKeyCredential||!navigator.credentials)throw new Error(_mgText("This browser does not support passkeys. Use a current browser or contact your coach."));return import('/assets/vendor/simplewebauthn/index.js');}
async function login({expired=false,auto=false,quiet=false}={}){
 clearTimeout(saveTimer);root.replaceChildren();const setupToken=new URLSearchParams(location.hash.slice(1)).get('setup');
 if(pwa&&!setupToken){pwa.lock(expired?'Logged out due to inactivity. Sign in again to continue.':null);if(auto)return pwa.unlock();return;}
 const standard=setupToken?null:loginScreen({onUnlock:()=>authenticate(),onRefresh:()=>login({expired}),message:expired?_mgText("Logged out due to inactivity. Sign in again to continue."):''}),box=standard?.screen||e('section',{class:'portal-login'},unlockMenu(()=>login({expired})),e('h1',{},_mgText("Set up your passkey")),p(_mgText("Create a passkey on your device. Enter the separate setup code Milan sent you, then use your device PIN, fingerprint, Face ID or security key."),'muted'));
 let setupCode='';const code=setupToken?field(_mgText("Setup code"),'',value=>setupCode=value,{placeholder:'e.g. 1A2B3-4C5D6',required:true}):null;
 let signingIn=false;
 let action=standard?.action;const authenticate=async()=>{
  if(signingIn)return;
  box.querySelector('[data-portal-error]')?.remove();
  if(setupToken&&!setupCode.trim())throw new Error(_mgText("Enter the separate setup code Milan sent you."));
  signingIn=true;action.disabled=true;try{const client=await webauthn(),options=await rawApi(setupToken?'register-options':'auth-options',setupToken?{setupToken,setupCode}:{}),response=setupToken?await client.startRegistration({optionsJSON:options.options}):await (pwa?pwa.onlineAuthentication(options.options):client.startAuthentication({optionsJSON:options.options}));const authenticated=await rawApi(setupToken?'register-verify':'auth-verify',{challengeId:options.challengeId,response,...(setupToken?{setupToken,setupCode,label:_mgText("My passkey")}:{})});if(pwa)await pwa.afterLogin(authenticated);history.replaceState(null,'',pwa?'/':'/client');lastActivity=Date.now();await open();if(pwa)void pwa.downloads();return !!data;}catch(error){pwa?.discardAuthentication();if(!setupToken||quiet)return false;if(error.name==='AbortError')return;if(error.name==='NotAllowedError'||error.code==='ERROR_PASSTHROUGH_SEE_CAUSE'&&error.cause?.name==='NotAllowedError')throw new Error(_mgText("Passkey creation was not completed. Tap Create passkey to try again."));throw error;}finally{signingIn=false;action.disabled=false;}
 };if(setupToken)action=button(_mgText("Create passkey"),safe(authenticate),'');
 if(code){box.append(code);code.querySelector('input').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();action.click();}});}
 if(setupToken)box.append(action,button(appText(unlockLanguage(),'cantSignIn'),()=>contactSelector(unlockLanguage()),'quiet'),contractActions(unlockLanguage()));root.append(box);
 if(setupToken){
  action.disabled=true;
  const status=p('','portal-recovery-note'),requestCode=button(_mgText("Request WhatsApp code"),safe(async()=>{
    requestCode.disabled=true;
    try{const result=await api('request-setup-code',{setupToken});status.textContent=result.deliveryMode==='manual'?_mgText("Milan has been notified. He will send your setup code on your verified WhatsApp number."):_mgText("Your setup code has been sent to your verified WhatsApp number.");action.disabled=false;}
    finally{setTimeout(()=>{if(requestCode.isConnected)requestCode.disabled=false;},60000);}
  }),'secondary');
  const refresh=async()=>{
    const context=await api('setup-context',{setupToken});
    status.textContent=context.whatsappVerified?(context.codeRequested?_mgText("Enter the setup code Milan sent on WhatsApp, or request a new one."):_mgText("Your WhatsApp number is verified. Request your separate setup code.")):_mgText("First confirm your WhatsApp number using the link Milan sends there. Then check verification here.");
    requestCode.disabled=!context.whatsappVerified;action.disabled=!context.whatsappVerified||!context.codeRequested;
    return context;
  };
  try{const context=await refresh();code.before(e('div',{class:'portal-account-context'},e('strong',{},context.name),p(context.emailHint,'muted'),context.recovery?p(_mgText("This replaces your previous passkeys and signs out your older sessions."),'muted'):null),status,e('div',{class:'planner-actions'},requestCode,button(_mgText("Check number verification"),safe(refresh),'quiet')));}
  catch(error){action.before(p(error.message,'notice error'));}
 }
 if(auto)return authenticate();
}
async function loadData({initial=false,background=false}={}){
 const generation=++loadGeneration,previous=data,editRevision=revision,editEpoch=mutationEpoch,next=await(background?readSession.refresh('bootstrap'):api('bootstrap'));lastRefresh=Date.now();
 if(generation!==loadGeneration||background&&(guides.active||navigation.busy()||dirty||saving||saveFailure||mutationCount||editEpoch!==mutationEpoch||revision!==editRevision||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)))return false;
 for(const kind of ['nutrition','training'])if(initial||!selected[kind]||selected[kind].id===previous?.current[kind]?.id)selected[kind]=next.current[kind];
 if(previous&&JSON.stringify([previous.current,previous.personalPlans,previous.checkinSummary,previous.profile.preferences])!==JSON.stringify([next.current,next.personalPlans,next.checkinSummary,next.profile.preferences])){readSession.invalidate(['training-state','schedule-state','day','week','notifications','notification-preferences','documents','account']);invalidateScreens('bootstrap');}
 if(initial)firstVisit=next.firstVisit;data=next;personal=data.personalPlan;ownPlan=data.ownPlan||null;personalPlans=data.personalPlans||data.ownPlan&&[data.ownPlan]||[];if(initial||!nutritionDefaultSet){const preferred=data.profile.preferences.nutritionDefault||'auto';nutritionChoice=preferred==='auto'?(data.current.nutrition?.plan.mode==='targets'?'diary':'coach'):preferred;if(nutritionChoice.startsWith('personal:')&&!personalPlans.some(row=>'personal:'+row.id===nutritionChoice))nutritionChoice=data.current.nutrition?.plan.mode==='targets'?'diary':'coach';nutritionDefaultSet=true;}
 if(ownSelected&&!ownPlan)ownSelected=false;if(!background)daily=null;document.documentElement.lang=lang()==='sr'?'sr-Latn':lang();rememberLanguage(lang());return true;
}
const appTabs=['home','nutrition','training','checkins'];
const screenCache=new Map(),screenStates=new Map(),staleScreens=new Set();let preloaded=false,restoringHistory=false;
function updateSyncNotice(){const node=root.querySelector('[data-sync-notice]');if(node){node.textContent=syncMessage(lang());node.hidden=!readSession.failed();}}
function invalidateScreens(action){for(const key of ['home','nutrition','training','checkins','updates','documents','referrals','settings'])staleScreens.add(key);if(action==='bootstrap'||action==='profile'||action.startsWith('nutrition')||action==='personal-save')nutritionController?.invalidate?.();}
function rememberScreen(){const shell=root.querySelector('.client-portal');if(shell){const key=shell.dataset.view;screenStates.set(key,{...captureView(root),windowScroll:window.scrollY});screenCache.set(key,[...root.childNodes]);}}
function restoreScreen(){const state=screenStates.get(view);restoreView(root,state,{fields:false});window.scrollTo({top:state?.windowScroll||0,behavior:'instant'});if(view==='checkins')checkinsController?.restoreScroll();}
function recordNavigation(){if(restoringHistory)return;history.pushState({mgView:view},'',location.pathname+location.search+'#'+new URLSearchParams({view}));}
function preloadSections(){if(preloaded)return;preloaded=true;const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';void Promise.allSettled([api('day',{date:today(),timeZone}),api('documents'),api('referrals'),api('account'),api('nutrition-foods')]);}
const transitionCover=e('div',{class:'portal-transition',hidden:true,'aria-hidden':'true'},e('span',{class:'monogram'}));document.body.append(transitionCover);
const navigation=tabNavigation({cover:transitionCover,current:()=>view,onError:showError,show:async next=>{
 if(!data)return;await flush();if(saveFailure||!data)return;
 dismissHomeMenu();const previous=view;if(previous==='checkins'&&next!=='checkins')await checkinsController?.leave();rememberScreen();if(next!=='home')manualSchedule=false;view=next;
 try{await render({reuse:true,preserveTraining:true});}catch(error){view=previous;await render({reuse:true,preserveTraining:true});throw error;}
 restoreScreen();recordNavigation();void markSeen(next).catch(()=>{});
}});
tabSwipes({tabs:appTabs,current:navigation.destination,navigate:setView,enabled:()=>!!data&&!guides.active});
for(const href of ['/assets/planner/guides.css','/assets/planner/documents.css','/assets/planner/notifications.css','/assets/coaching/referrals.css'])if(![...document.querySelectorAll('link[href]')].some(link=>new URL(link.href,document.baseURI).pathname===href))document.head.append(e('link',{rel:'stylesheet',href}));
const settingsController=createSettings({getData:()=>data,api,navigate:setView,renderApp:render,setProfile:profile=>{if(data)data.profile=profile;},signOut:()=>signOut(false),webauthn,getPWA:()=>pwa,renderNotifications:content=>notificationController.preferences(content),onPreferencesChanged:async patch=>{if(!data)return;document.documentElement.lang=lang()==='sr'?'sr-Latn':lang();if(patch.nutritionDefault){nutritionChoice=patch.nutritionDefault==='auto'?(data.current.nutrition?.plan.mode==='targets'?'diary':'coach'):patch.nutritionDefault;nutritionDefaultSet=true;}if(patch.language||view==='settings'||patch.exerciseLanguage&&view==='training'){await flush();await render({preserveTraining:view==='training'});}}});
const guides=createAppGuides({root,getData:()=>data,api,navigate:setView,getView:()=>view,beforeStart:async()=>{dismissHomeMenu();await flush();}});
export {guides as appGuides};
function openGuide(area=null){return guides.open(area);}
installKeyboardLayout();
async function open(){
 clientOwner?.dispose();clientOwner=claimSession('client',()=>{if(pwa){pwa.lock(_mgText('Your account was opened in another tab or window.'));}else{data=null;root.replaceChildren(e('section',{class:'portal-login'},e('h1',{},_mgText("Signed out")),p(_mgText("Your account was opened in another tab or window.")),button(_mgText("Sign in here"),()=>location.reload())));}});
try{const direct=!!requestedNotification||!!requestedSettings;await loadData({initial:true});lastActivity=Date.now();lastHeartbeat=0;view='home';requestedStartView=null;nutritionTab='plan';screenCache.clear();screenStates.clear();await Promise.allSettled([api('training-state'),api('schedule-state',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}),api('notifications'),api('notification-preferences')]);await render();history.replaceState({mgView:'home'},'',location.pathname+location.search);preloadSections();if(requestedSettings==='notifications'){requestedSettings=null;await showNotificationSettings();}if(requestedNotification){const id=requestedNotification;await notificationController.open(id);if(requestedNotification===id)requestedNotification=null;}if(!direct)guides.showWelcome();}catch(error){if(error.code==='client_sign_in_required'){await login();return;}if(readSession.failed()){root.replaceChildren(e('section',{class:'portal-content'},e('h1',{},t('home')),e('p',{'data-sync-notice':true,role:'status'},syncMessage(lang()))));}else showError(error);}}
async function setView(next,{documentGroup=null}={}){if(!data||next===navigation.destination())return;await settingsController.flush();if(next==='documents'&&documentGroup){documentCategory=documentGroup;staleScreens.add('documents');}await navigation.go(next);}
function hasUpdate(key){const state=data.portalState||{};if(key==='checkins')return data.checkins.some(row=>(row.created_at||0)>(state.seen_checkin_at||0))||(data.checkinSummary?.last?.reviewedAt||0)>(state.seen_checkin_at||0);return ['nutrition','training'].includes(key)&&data.current[key]&&data.current[key].id!==state['seen_'+key];}
function navLabel(key){return e('span',{},t(key),hasUpdate(key)?e('span',{class:'portal-ping','aria-label':_mgText("New update")}):null);}
let manualSchedule=false,homeRenderedDay='',homeRecordOpener=null,documentCategory=null;
async function showNotificationSettings(){await setView('settings');await settingsController.show('notifications');}
const notificationController=createClientNotifications({api,getData:()=>data,navigate:setView,openSettings:showNotificationSettings,backSettings:()=>settingsController.show('root'),openInvoices:async()=>{documentCategory='invoices';if(view==='documents')await render();else await setView('documents',{documentGroup:'invoices'});},openTarget:async item=>{
 await flush();const value=item.data||{};
 if(item.type==='invoice'){const result=await api('notification-target',{id:item.id}),invoice=result.target;await openDocument({action:'document-file',id:invoice.id,kind:'invoice',name:'Invoice-'+(invoice.number||invoice.id)+'.pdf',mime:'application/pdf'});return;}
 if(item.type==='plan'||item.type==='request'||item.type==='schedule'){notificationDetail=item;if(view==='notification-detail')await render();else await setView('notification-detail');return;}
 if(item.type==='feedback'){await setView('checkins');if(data.checkinSummary?.previous?.some(entry=>entry.id===item.entity_id))await checkinsController.openSubmission(item.entity_id);return;}
 if(item.type==='checkin'||item.type==='checkinFollowup'){await setView('checkins');const invitation=data.checkinSummary?.active?.find(row=>row.id===(value.inviteId||item.entity_id));if(invitation)await checkinsController.open(invitation.id);return;}
 if(item.action==='billing'){await setView('settings');await settingsController.show('billing');return;}
 if(item.type==='security'){await setView('settings');await settingsController.show('security');return;}
 if(item.type==='weightReminder'||item.type==='cardioReminder'){await setView('home');void homeRecordOpener?.(item.type==='weightReminder'?'weight':'cardio',value.date||today()).catch(showError);return;}
 if(item.type==='personalRecord'){await setView('training');void trainingController.openHistoryId(value.sessionId||item.entity_id).catch(showError);return;}
 if(item.type==='workoutReminder'){await setView('training');void trainingController.previewTemplate(value.templateId||item.entity_id).catch(showError);return;}
 if(item.type==='mealReminder'||item.type==='streak'){await setView('nutrition');if(item.type==='mealReminder')await nutritionController.openReminder(value);else await nutritionController.openDay(value.date||today(),{root:true});return;}
 await setView(['referrals','training','nutrition'].includes(item.action)?item.action:'updates');if(item.action==='referrals'){const history=root.querySelector('.referral-history');if(history){history.open=true;const entry=[...history.querySelectorAll('[data-referral-invoice]')].find(row=>row.dataset.referralInvoice===value.invoiceId);(entry||history).scrollIntoView({block:'start'});}}
}});
navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='MG_NOTIFICATION_OPEN'&&typeof event.data.notificationId==='string'&&event.data.notificationId.length<=200){requestedNotification=event.data.notificationId;if(data){const id=requestedNotification;void notificationController.open(id).then(()=>{if(requestedNotification===id)requestedNotification=null;}).catch(showError);}}});
window.addEventListener('online',()=>{if(data&&requestedNotification){const id=requestedNotification;void notificationController.open(id).then(()=>{if(requestedNotification===id)requestedNotification=null;}).catch(showError);}});
window.addEventListener('hashchange',()=>{const hash=new URLSearchParams(location.hash.slice(1)),id=hash.get('notification');if(id){requestedNotification=id;if(data){void notificationController.open(id).then(()=>{if(requestedNotification===id)requestedNotification=null;}).catch(showError);}}});
function homeMenu(){return openHomeMenu({anchor:root.querySelector('[data-guide=home-menu-button]'),items:[
 {id:'schedule',icon:'schedule',label:appText(lang(),'scheduleMenu'),onSelect:async()=>{manualSchedule=true;await render();}},
 {id:'referrals',icon:'gift',label:referralCopy(lang()).title,onSelect:()=>setView('referrals')},
 {id:'updates',icon:'bell',label:notificationLabel(lang(),'updates'),onSelect:()=>setView('updates')},{separator:true},
 {id:'settings',icon:'settings',label:appText(lang(),'settings'),onSelect:()=>setView('settings')},
 {id:'documents',icon:'document',label:appText(lang(),'documents'),onSelect:()=>setView('documents')},
 {id:'guide',icon:'guide',label:guideText(lang(),'guide'),onSelect:()=>openGuide()}
]});}
async function render({preserveTraining=true,reuse=false}={}){
 if(!data)return;
 if(reuse&&screenCache.has(view)&&!staleScreens.has(view)){root.replaceChildren(...screenCache.get(view));for(const node of root.querySelectorAll('.training-minimized,.training-workout-sheet'))node.remove();await trainingController?.attach(root,data);screenCache.set(view,[...root.childNodes]);updateSyncNotice();return;}
 const sameView=root.querySelector('.client-portal')?.dataset.view===view;
 if(sameView)rememberScreen();
 document.documentElement.lang=lang()==='sr'?'sr-Latn':lang();
 nutritionRender++;root.replaceChildren();
 const header=e('header',{class:'portal-header'+(view==='home'?' portal-home-header':'')},view==='home'?homeHeading(data.profile,()=>setView('settings'),new Date(),data.departure?null:homeMenu):null),content=e('div',{class:'portal-content','data-view':view}),nav=e('nav',{class:'portal-nav','aria-label':_mgText("Client dashboard")}),shell=e('div',{class:'client-portal','data-view':view},header,content);
 for(const key of appTabs)nav.append(e('button',{type:'button','aria-current':view===key?'page':null,'aria-label':t(key),'aria-description':hasUpdate(key)?'New update available':null,onclick:safe(()=>setView(key))},icon(key),navLabel(key)));
 nav.append(e('a',{href:'https://wa.me/4915204380224',class:'portal-whatsapp-tab','aria-label':'WhatsApp',target:'_blank',rel:'noopener noreferrer'},icon('whatsapp')));root.append(shell,nav);
 if(view==='home')content.append(e('p',{'data-sync-notice':true,role:'status',class:'notice',hidden:!readSession.failed()},syncMessage(lang())));
 if(data.departure)content.append(e('div',{class:'notice portal-departure'},p(_mgFormat("Your portal access ends on {value1} (Europe/Berlin).", {value1: new Intl.DateTimeFormat(localeFor(lang()),{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(data.departure.accessUntil))})),p(_mgText("You have seven days after departure to download your plans and submitted documents.")),button(_mgText("Download your documents"),()=>setView('documents'),'quiet')));
 try{
 if(view==='home'){await notificationController.home(content);await home(content);}else if(view==='updates')await notificationController.updates(content);else if(view==='notification-detail')await notificationController.details(content,notificationDetail);else if(view==='referrals')await referralsPage(content,{api,language:lang(),back:()=>setView('home'),refresh:()=>loadData()});else if(view==='nutrition')await nutritionPage(content);else if(view==='training')await training(content,{preserve:preserveTraining});else if(view==='checkins')await checkins(content);else if(view==='guides')guides.directory(content);else if(view==='documents')await documentsPage(content,{language:lang(),api,open:openDocument,download:downloadDocument,initialGroup:documentCategory,onGroupChange:key=>{documentCategory=key;},back:()=>setView('home')});else await settingsController.render(content);
 trainingController??=createTrainingClient({api,getPWA:()=>pwa,onGuide:openGuide,onChanged:async()=>{staleScreens.add('home');if(view==='home'&&!navigation.busy())await render();}});await trainingController.attach(root,data);
 }catch(error){if(!transientReadError(error))throw error;}
 staleScreens.delete(view);screenCache.set(view,[...root.childNodes]);updateSyncNotice();if(sameView)restoreScreen();
}
function checkinState(content){
 const summary=data.checkinSummary||{},last=summary.last,ready=data.checkins.length&&!data.departure,box=e('button',{type:'button',class:'planner-home-card portal-card',onclick:safe(()=>view==='checkins'&&ready?openCheckin():setView('checkins'))},view==='checkins'?null:e('h2',{},t('checkins')));
 if(ready)box.append(p(_mgText("Your current check-in is ready.")));
 else if(last)box.append(p(last.reviewedAt?_mgText("Latest check-in reviewed."):_mgText("Latest check-in submitted · awaiting coach review.")),p(_mgFormat("Period: {value1} – {value2}", {value1: last.periodStart, value2: last.periodEnd}),'muted'));
 else box.append(p(_mgText("Your next check-in will appear here when it is ready."),'muted'));
 if(summary.nextDue&&!data.departure)box.append(p(_mgFormat("Next check-in: {value1} · every {value2} days", {value1: summary.nextDue, value2: summary.intervalDays}),'muted'));
 if(last&&!last.reviewedAt)box.append(p(_mgFormat("Feedback is due within {value1} hours after a complete check-in.", {value1: data.profile.responseHours||48}),'muted'));content.append(box);
}
async function openCheckin(id){if(view!=='checkins')await setView('checkins');return checkinsController?.open(typeof id==='string'?id:data.checkinSummary?.active?.[0]?.id);}
async function home(content){homeRenderedDay=new Date().toLocaleDateString('sv-SE');await homePage(content,{data,api,navigate:setView,openCheckin,openCardio:async date=>{await setView('training');await trainingController.openCardio(date);},manualSchedule,beforeScheduleChange:flush,onRecordReady:fn=>homeRecordOpener=fn,openRetrospective:async notice=>{const target=await api('schedule-retrospective',{noticeId:notice.id,manual:notice.manual===true,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'});if(target.resolved){manualSchedule=false;await render();return;}await setView('training');if(view==='training')await trainingController?.retrospective(target.entry,target.date);},openTemplate:async id=>{await setView('training');if(view==='training')await trainingController?.previewTemplate(id);},refresh:async()=>{manualSchedule=false;await loadData();await render();}});}
async function nutritionPage(content){
 nutritionController??=createNutritionClient({api,getPWA:()=>pwa,getData:()=>data,onGuide:openGuide,download:async(action,body)=>{if(pwa){const saved=await pwa.file(action,body);downloadBlob(saved.blob,saved.name);return;}const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin'});if(!response.ok)throw new Error(_mgText("Unavailable"));downloadBlob(await response.blob(),response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'nutrition.pdf');}});return nutritionController.mount(content);
}
async function flush(){await checkinsController?.flush();await nutritionController?.flush();await trainingController?.flush();}
async function training(content,options){trainingController??=createTrainingClient({api,getPWA:()=>pwa,onGuide:openGuide,onChanged:async()=>{if(view==='home')await render();}});await trainingController.mount(content,data,options);}
async function checkins(content){checkinsController??=createCheckinsClient({api,getPWA:()=>pwa,getData:()=>data,onGuide:openGuide,navigate:setView,openNutrition:async date=>{await setView('nutrition');await nutritionController.openDay(date,{root:true});},onSubmitted:async()=>{readSession.invalidate();invalidateScreens('form');await loadData();}});await checkinsController.mount(content);}
async function documentBlob(file){
 const action=file.action||'document-file',body={id:file.id,...(file.file?{file:file.file}:{}),...(file.kind?{kind:file.kind}:{})};
 if(pwa)return (await pwa.file(action,body)).blob;
 const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 if(!response.ok)throw new Error(_mgText("This document could not be opened. Try again or contact Milan."));return response.blob();
}
async function openDocument(file){await openClientDocument(file,{load:documentBlob,language:lang()});if(file.planKind)await api('seen',{kind:file.planKind,id:file.id});}
async function downloadDocument(file){downloadBlob(await documentBlob(file),file.name);}

async function downloadPlan(version,file){if(pwa){try{const saved=await pwa.file('file',{id:version.id,file});downloadBlob(saved.blob,saved.name);}catch(error){showError(error);}return;}const response=await fetch('/api/onboarding/client/file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:version.id,file})});if(!response.ok){showError(new Error(_mgText("The plan download is unavailable.")));return;}downloadBlob(await response.blob(),response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'plan');}
async function refreshOnReturn({force=false}={}){
 if(data&&Date.now()-lastActivity>=3600000){await signOut(true);return;}
 if(!data||guides.active||view==='checkins'||document.hidden||refreshing||navigation.busy()||!force&&Date.now()-lastRefresh<30000||dirty||saving||saveFailure||trainingController?.pending()||nutritionController?.pending()||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
 refreshing=true;try{
  const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const snapshot=()=>JSON.stringify([data.profile,data.current,data.personalPlan,data.personalPlans,data.ownPlan,data.checkins,data.checkinSummary,data.reviews,readSession.peek('training-state'),readSession.peek('schedule-state',{timeZone}),readSession.peek('notifications')]);
  const before=snapshot();if(!await loadData({background:true}))return;
  await Promise.allSettled([readSession.refresh('training-state'),readSession.refresh('schedule-state',{timeZone}),readSession.refresh('notifications'),readSession.refresh('notification-preferences')]);
  if(before!==snapshot())invalidateScreens('bootstrap');
  if(staleScreens.has(view)&&!navigation.busy()&&!document.querySelector('dialog[open]')&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)){await render({preserveTraining:true});}
 }catch(error){if(error.code==='client_sign_in_required'&&!dirty&&!saving&&!saveFailure){data=null;await login();}else if(!transientReadError(error))showError(error);}finally{refreshing=false;}

}
async function markSeen(kind){
 if(!['nutrition','training','checkins'].includes(kind))return;
 const id=selected[kind]?.id;if(kind!=='checkins'&&!id)return;
 await api('seen',{kind,...(id?{id}:{})});data.portalState||={};if(kind==='checkins')data.portalState.seen_checkin_at=Date.now();else data.portalState['seen_'+kind]=id;
 for(const dot of root.querySelectorAll('.portal-nav .portal-ping'))if(dot.closest('button')?.getAttribute('aria-current')==='page'){dot.closest('button').removeAttribute('aria-description');dot.remove();}
}
async function signOut(expired=false){
 clientOwner?.dispose();clientOwner=null;readSession.reset();clearSessionDrafts();screenCache.clear();screenStates.clear();staleScreens.clear();preloaded=false;
 if(expired&&pwa){try{await flush();}catch{}pwa.lock('Logged out due to inactivity');return;}
 if(signingOut)return;signingOut=true;await settingsController.flush().catch(()=>{});guides.dispose();settingsController.cancel();
 try{try{await flush();}catch{}if(!expired){try{await notificationController.pause();}catch{}}await rawApi('logout').catch(()=>{});if(pwa)await pwa.signOut();trainingController?.dispose();trainingController=null;checkinsController?.dispose();checkinsController=null;nutritionController?.dispose();nutritionController=null;data=null;nutritionDefaultSet=false;personalPlans=[];dirty=false;saving=false;saveFailure=false;personal=null;ownPlan=null;daily=null;editPlan=null;selected={};for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();await login({expired});}finally{signingOut=false;}
}
const activity=event=>{if(!event.isTrusted||!data||signingOut)return;if(Date.now()-lastActivity>=3600000){void signOut(true);return;}lastActivity=Date.now();if(Date.now()-lastHeartbeat>15000){lastHeartbeat=Date.now();api('activity').catch(error=>{if(error.code==='client_sign_in_required')void signOut(true);});}};
for(const type of ['pointerdown','pointermove','keydown','input','wheel','touchstart'])document.addEventListener(type,activity,{passive:true});
const idleInterval=setInterval(()=>{if(data&&Date.now()-lastActivity>=3600000)void signOut(true);else if(data&&view==='home'&&homeRenderedDay!==new Date().toLocaleDateString('sv-SE')&&!document.hidden&&!navigation.busy()&&!document.querySelector('dialog[open]')){homeRenderedDay=new Date().toLocaleDateString('sv-SE');manualSchedule=false;void render().catch(showError);}},1000);idleInterval.unref?.();
window.addEventListener('focus',()=>{if(data&&Date.now()-lastActivity>=3600000)void signOut(true);else void refreshOnReturn();});document.addEventListener('visibilitychange',refreshOnReturn);
window.addEventListener('popstate',event=>{const next=event.state?.mgView;if(data&&typeof next==='string'){restoringHistory=true;void setView(next).finally(()=>{restoringHistory=false;});}});
const syncInterval=setInterval(()=>{if(!document.hidden)void refreshOnReturn();},30000);syncInterval.unref?.();
window.addEventListener('pagehide',()=>{if(dirty)void flush().catch(()=>{});});
window.addEventListener('beforeunload',event=>{if(dirty||saving||saveFailure||trainingController?.pending()||nutritionController?.pending()){event.preventDefault();event.returnValue='';}});
if(document.documentElement.dataset.mgApp==='true')pwa=createPWA({root,transport:rawApi,getBootstrap:()=>data,clearPrivate:()=>{readSession.reset();clearSessionDrafts();screenCache.clear();screenStates.clear();staleScreens.clear();preloaded=false;guides.dispose();settingsController.cancel();notificationController.dispose();notificationDetail=null;homeRecordOpener=null;trainingController?.dispose();trainingController=null;checkinsController?.dispose();checkinsController=null;nutritionController?.dispose();nutritionController=null;clearTimeout(saveTimer);loadGeneration++;nutritionRender++;data=null;personal=null;ownPlan=null;daily=null;editPlan=null;selected={};dirty=false;saveFailure=false;saving=false;saveStatus=null;signingOut=false;for(const dialog of document.querySelectorAll('dialog')){if(dialog.open)dialog.close();else dialog.remove();}root.replaceChildren();},onOpen:open,onLogin:login,onRefresh:async()=>{readSession.invalidate();invalidateScreens('bootstrap');await refreshOnReturn({force:true});}});
// Stay on this version throughout editing, check-ins and active workouts,
// including a workout minimized while another tab of the app is visible.
setPWAUpdateGuard(()=>!signingOut&&!refreshing&&!navigation.busy()&&!mutationCount&&!dirty&&!saving&&!saveFailure&&!guides.active&&!trainingController?.pending()&&trainingController?.canUpdate()!==false&&!nutritionController?.pending()&&!nutritionController?.failed()&&pwa?.canUpdate()!==false&&(!data||['home','updates','documents'].includes(view)));
export async function startClient(){if(pwa)await pwa.start();else if(new URLSearchParams(location.hash.slice(1)).has('setup'))await login();else await open();}
