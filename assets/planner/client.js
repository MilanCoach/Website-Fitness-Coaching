import {e,button,p,field,selectField,panel,safe,showError,analysis,ringSummary,nutrientStrip,askText,askQuantity,confirm,downloadBlob,validateFields} from './ui.js';
import {mealCard,newMeal,trainingView} from './meals.js';
import {clone,uid,normalisePlan,quantity,portionMeal,foodName,planChanges,emptyPlan} from './model.js';
import {shopping} from './shopping.js';
import {workoutImport} from './workouts.js';
import {translate} from './locale.js';
const root=document.querySelector('#portal');
const messages={client_sign_in_required:'Sign in with your passkey to continue.',passkey_challenge_expired:'This sign-in attempt expired. Please try again.',passkey_verification_failed:'The passkey could not be verified.',setup_invitation_unavailable:'This setup invitation has expired or has already been used. Ask your coach for a new one.',planner_conflict:'This copy changed in another tab. Keep this page open and contact your coach before replacing your changes.',sign_in_again_to_add_passkey:'Sign out and sign in again before adding another passkey.',checkin_not_available:'This check-in is no longer available. Return to Check-ins to see its current status.'};
export async function api(action,body={}){
 const response=await fetch('/api/onboarding/client/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin'});
 let result;try{result=await response.json();}catch{throw new Error('The service is temporarily unavailable. Please try again.');}
 if(!response.ok){const error=new Error(result.code==='planner_invalid_input'?result.field:messages[result.code]||result.code?.replaceAll('_',' ')||'The request could not be completed.');error.code=result.code;throw error;}return result;
}
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
let data,view='home',selected={},daily=null,personal=null,ownPlan=null,editPlan=null,baseVersionId=null,editSource='adjustments',ownSelected=false,nutritionTab='plan',dayDate=today(),revision=0,dirty=false,saving=false,saveFailure=false,saveTimer,savePromise=null,saveStatus,refreshing=false,nutritionRender=0,loadGeneration=0;
const lang=()=>data?.profile.preferences.language||'en',t=key=>translate(lang(),key),foodLanguage=()=>data?.profile.preferences.foodLanguage||'en';
async function webauthn(){if(!window.PublicKeyCredential||!navigator.credentials)throw new Error('This browser does not support passkeys. Use a current browser or contact your coach.');return import('/assets/vendor/simplewebauthn/index.js');}
async function login(){
 clearTimeout(saveTimer);root.replaceChildren();const setupToken=new URLSearchParams(location.hash.slice(1)).get('setup'),box=e('section',{class:'portal-login'},e('a',{href:'/',class:'portal-wordmark'},'Milan Grubor'),e('h1',{},setupToken?'Set up your passkey':'Your coaching'),p(setupToken?'Create a passkey to access your private coaching dashboard. Use your device PIN, fingerprint, Face ID, or a security key.':'Use your device PIN, Face ID, fingerprint or security key to sign in.','muted'));
 const action=button(setupToken?'Create passkey':'Sign in with a passkey',safe(async()=>{
  action.disabled=true;try{const client=await webauthn(),options=await api(setupToken?'register-options':'auth-options',setupToken?{setupToken}:{}),response=setupToken?await client.startRegistration({optionsJSON:options.options}):await client.startAuthentication({optionsJSON:options.options});await api(setupToken?'register-verify':'auth-verify',{challengeId:options.challengeId,response,...(setupToken?{setupToken,label:'My passkey'}:{})});history.replaceState(null,'','/client');await open();}finally{action.disabled=false;}
 }),'');
 box.append(action,p('Lost access? Contact your coach to verify your identity and arrange recovery.','muted'));root.append(box);
 if(setupToken){action.disabled=true;try{const context=await api('setup-context',{setupToken});action.before(e('div',{class:'portal-account-context'},e('strong',{},context.name),p(context.emailHint,'muted'),context.recovery?p('This replaces your previous passkeys and signs out your older sessions.','muted'):null));action.disabled=false;}catch(error){action.before(p(error.message,'notice error'));}}
}
async function loadData({initial=false,background=false}={}){
 const generation=++loadGeneration,previous=data,editRevision=revision,next=await api('bootstrap');
 if(generation!==loadGeneration||background&&(dirty||saving||saveFailure||revision!==editRevision||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)))return false;
 for(const kind of ['nutrition','training'])if(initial||!selected[kind]||selected[kind].id===previous?.current[kind]?.id)selected[kind]=next.current[kind];
 data=next;personal=data.personalPlan;ownPlan=data.ownPlan||null;if(initial)ownSelected=!!ownPlan;
 if(ownSelected&&!ownPlan)ownSelected=false;if(!background)daily=null;document.documentElement.lang=lang();return true;
}
async function open(){try{await loadData({initial:true});view='home';nutritionTab='plan';render();}catch(error){if(error.code==='client_sign_in_required'){await login();return;}showError(error);}}
async function setView(next){
 try{await flush();if(saveFailure)return;if(!await loadData())return;view=next;render();window.scrollTo({top:0,behavior:'instant'});}catch(error){showError(error);}
}
function render(){
 nutritionRender++;root.replaceChildren();const theme=button('◐',()=>{},'quiet');theme.dataset.themeToggle='true';theme.setAttribute('aria-label','Change theme');
 const header=e('header',{class:'portal-header'},e('a',{href:'/client',class:'portal-wordmark'},'Milan Grubor'),e('div',{class:'portal-header-actions'},theme,button(t('settings'),()=>setView('settings'),'quiet'))),content=e('div',{class:'portal-content'}),nav=e('nav',{class:'portal-nav','aria-label':'Client dashboard'}),shell=e('div',{class:'client-portal'},header,content);
 for(const key of ['home','nutrition','training','checkins'])nav.append(e('button',{type:'button','aria-current':view===key?'page':null,onclick:safe(()=>setView(key))},t(key)));
 nav.append(e('a',{href:'https://wa.me/4915204380224',target:'_blank',rel:'noopener noreferrer'},'WhatsApp'));root.append(shell,nav);
 if(view==='home')home(content);else if(view==='nutrition')safe(()=>nutritionPage(content))();else if(view==='training')training(content);else if(view==='checkins')checkins(content);else settings(content);
}
function checkinState(content){
 const summary=data.checkinSummary||{},last=summary.last,box=e('section',{class:'planner-home-card'},e('h2',{},t('checkins')));
 if(data.checkins.length)box.append(p('Your current check-in is ready.'),button('Open current check-in',safe(openCheckin)));
 else if(last)box.append(p(last.reviewedAt?'Latest check-in reviewed.':'Latest check-in submitted · awaiting coach review.'),p('Period: '+last.periodStart+' – '+last.periodEnd,'muted'));
 else box.append(p('Your next check-in will appear here when it is ready.','muted'));
 if(summary.nextDue)box.append(p('Next check-in: '+summary.nextDue+' · every '+summary.intervalDays+' days','muted'));
 if(last&&!last.reviewedAt)box.append(p('Feedback is due within 48 hours after a complete check-in.','muted'));content.append(box);
}
async function openCheckin(){try{const result=await api('checkin-link');location.assign(result.url);}catch(error){if(error.code==='checkin_not_available'){await loadData();render();}showError(error);}}
function home(content){
 content.append(e('h1',{},t('home')),p(data.profile.name,'muted'));checkinState(content);
 for(const key of ['nutrition','training']){const version=data.current[key];content.append(e('section',{class:'planner-home-card'},e('h2',{},t(key)),p(version?version.title:'Your coach has not issued a plan yet.','muted'),version?button('Open '+t(key).toLowerCase(),()=>setView(key),'quiet'):null));}
 for(const [key,label]of Object.entries({overview:t('notes'),sleep:'Sleep',hydration:'Hydration',activity:'Activity',supplements:t('supplements'),trainingSetup:'Training setup'}))if(data.profile.guides[key])content.append(e('section',{class:'planner-home-card'},e('h2',{},label),p(data.profile.guides[key],'planner-prose')));
}
function versionPicker(kind,onChange){
 const versions=data.versions.filter(version=>version.kind===kind),select=e('select',{'aria-label':'Plan version'},versions.map(version=>e('option',{value:version.id},version.title+' · v'+version.sequence+(kind==='nutrition'&&personal?.baseVersionId===version.id?' · Personal adjustments':''))));
 if(kind==='nutrition'){if(ownPlan)select.append(e('option',{value:'__own'},'My own plan'));select.append(e('option',{value:'__create'},'Create your own plan'));}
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
  if(renderId!==nutritionRender||!content.isConnected||date!==dayDate)return;daily=loaded;editPlan={...clone(active.plan),meals:daily.meals,targets:daily.targets};baseVersionId=daily.planId||active.id;
  const source=data.versions.find(version=>version.id===daily.planId);content.append(p('Food actually logged for '+dayDate+'. Nothing is logged automatically from your plan.','muted'),p('Targets for this day: '+(source?'coach v'+source.sequence:'saved targets')+' · '+(daily.targets.kcal??'—')+' kcal'+(daily.revision?' · saved with this diary day':'')+'. Browsing another plan version does not change these targets.','planner-day-context'));
 }else{
  editSource=ownSelected?'own':'adjustments';const copy=ownSelected?ownPlan:personalForVersion;editPlan=clone(copy?.plan||active.plan);baseVersionId=copy?.baseVersionId||active.id;
  content.append(p(ownSelected?'My own plan · saved separately from your coach plan.':'Coach plan v'+active.sequence+(personalForVersion?' · Personal adjustments':''),'planner-source-context'));
  if(personalForVersion&&active.id!==data.current.nutrition.id)content.append(p('These adjustments belong to an earlier coach version. Your latest coach plan is v'+data.current.nutrition.sequence+'.','planner-warning'));
 }
 const editable=diary||ownSelected||active.id===data.current.nutrition.id||!!personalForVersion,summary=e('div'),meals=e('div'),status=e('div',{class:'portal-status',role:'status'});saveStatus=status;
 const updateSummary=()=>{summary.replaceChildren(ringSummary(editPlan.meals,editPlan.targets,{onAnalysis:()=>analysis(editPlan)}),nutrientStrip(editPlan.meals,editPlan.displayNutrients,tab=>analysis(editPlan,editPlan.meals,{tab})));if(!diary&&!ownSelected&&planChanges(active.plan,editPlan).clientChanges)summary.append(p('Personal adjustments · your coach plan is kept separately.','planner-changes'));};
 const changed=()=>{dirty=true;saveFailure=false;revision++;if(diary)daily.meals=editPlan.meals;updateSummary();status.textContent=diary?'Saving food diary…':'Saving your personal changes…';clearTimeout(saveTimer);saveTimer=setTimeout(()=>safe(flush)(),700);};
 const renderMeals=()=>{meals.replaceChildren();for(const [index,meal]of editPlan.meals.entries())meals.append(mealCard(meal,{api,language:foodLanguage(),editable,preferredUnit:data.profile.preferences.massUnit,open:index===0,changed,remove:editable?()=>{editPlan.meals=editPlan.meals.filter(item=>item!==meal);changed();renderMeals();}:null,saveMeal:editable?saveMeal:null}));};
 content.append(summary);if(!diary&&editPlan.instructions)content.append(e('details',{class:'planner-note'},e('summary',{},t('instructions')),p(editPlan.instructions,'planner-prose')));content.append(status,meals);
 if(editable)content.append(e('div',{class:'planner-actions'},button('+ '+t('addMeal'),()=>{editPlan.meals.push(newMeal());changed();renderMeals();},'quiet'),button(t('saved'),safe(()=>useSavedMeal(changed,renderMeals)),'quiet'),...(diary?[button(t('copy'),()=>copyDay(changed,renderMeals),'quiet'),button('Log from meal plan',safe(()=>logFromPlan(changed,renderMeals)),'quiet')]:[])));
 if(!diary&&editPlan.supplements)content.append(e('section',{class:'planner-note'},e('h2',{},t('supplements')),p(editPlan.supplements,'planner-prose')));
 const actions=e('div',{class:'planner-actions'},button(t('shopping'),()=>shopping({plan:editPlan,api,mode:diary?'targets':'meal-plan',language:foodLanguage()}),'quiet'),button('Coach PDF',()=>downloadPlan(active,'document'),'quiet'),button('Coach Excel',()=>downloadPlan(active,'spreadsheet'),'quiet'));
 if(editable&&!diary&&!ownSelected){
  actions.prepend(button(t('review'),safe(async()=>{await flush();const note=await askText('Ask for a plan change','Note for your coach','',{multiline:true});if(note===null)return;await api('review',{baseVersionId,plan:normalisePlan(editPlan),note});status.textContent='Your coach can now review your changes.';})),button(t('restore'),safe(async()=>{if(!await confirm('Restore coach plan','Restore this coach version in your personal copy?'))return;await flush();await api('personal-restore');personal=null;await nutritionPage(content); }),'quiet'));
 }
 content.append(actions);updateSummary();renderMeals();
}
async function flush(){
 clearTimeout(saveTimer);if(savePromise){await savePromise;if(dirty)return flush();return;}if(!dirty)return;
 validateFields(root);
 const savedRevision=revision,source=editSource,plan=normalisePlan(clone(editPlan)),day=daily?clone(daily):null,base=baseVersionId,copy=source==='own'?ownPlan:personal;
 saving=true;savePromise=(async()=>{
  try{if(source==='day'){const result=await api('day-save',{day:{...day,meals:plan.meals}});if(daily?.date===day.date)daily=result;}
  else{const result=await api('personal-save',{source,baseVersionId:base,plan,revision:copy?.revision||0});if(source==='own')ownPlan={...result,plan:editPlan};else personal={...result,plan:editPlan};}
  dirty=revision!==savedRevision;saveFailure=false;if(saveStatus?.isConnected)saveStatus.textContent=source==='day'?'Saved to your food diary.':'Saved to your personal copy.';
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
function training(content){const active=selected.training;content.append(e('h1',{},t('training')));if(!active){content.append(p('Your coach has not issued a training plan yet.'));return;}content.append(versionPicker('training',()=>render()),trainingView(active.plan,{language:lang()}),e('div',{class:'planner-actions'},button('Import / attach workout log',()=>workoutImport({api})),button('Coach PDF',()=>downloadPlan(active,'document'),'quiet'),button('Coach Excel',()=>downloadPlan(active,'spreadsheet'),'quiet')));}
function checkins(content){content.append(e('h1',{},t('checkins')),p('Your coach can see your logged nutrition entries and imported training logs with your check-in.','muted'));checkinState(content);content.append(button('Import / attach workout log',()=>workoutImport({api}),'quiet'));}
async function downloadPlan(version,file){const response=await fetch('/api/onboarding/client/file',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:version.id,file})});if(!response.ok){showError(new Error('The plan download is unavailable.'));return;}downloadBlob(await response.blob(),response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'plan');}
function settings(content){
 const profile=clone(data.profile);content.append(e('h1',{},t('settings')),e('div',{class:'planner-grid'},selectField('Interface language',profile.preferences.language,[['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']],value=>profile.preferences.language=value),selectField('Food database language',profile.preferences.foodLanguage||'en',[['en','English'],['fr','Français']],value=>profile.preferences.foodLanguage=value),selectField('Food units',profile.preferences.massUnit,[['g','Grams'],['oz','Ounces'],['lb','Pounds']],value=>profile.preferences.massUnit=value),selectField('Training weight units',profile.preferences.weightUnit,[['kg','Kilograms'],['lb','Pounds']],value=>profile.preferences.weightUnit=value)),button('Save preferences',safe(async()=>{data.profile=await api('profile',{...profile});render();})),e('h2',{class:'planner-note'},'Passkeys'),button('Add another passkey',safe(async()=>{const client=await webauthn(),options=await api('register-options'),label=await askText('Passkey label','Name this passkey','Additional passkey');if(label===null)return;const response=await client.startRegistration({optionsJSON:options.options});await api('register-verify',{challengeId:options.challengeId,response,label});render();}),'quiet'));
 const keys=e('div');content.append(keys);safe(async()=>{const result=await api('passkeys');for(const key of result.passkeys)keys.append(e('div',{class:'saved-plan-row'},e('span',{},key.label),button('Remove',safe(async()=>{if(await confirm('Remove passkey','Remove this passkey from your coaching account?')){await api('revoke-passkey',{id:key.id});render();}}),'quiet')));})();
 content.append(e('section',{class:'planner-home-card'},e('h2',{},'Account help'),p('For copies of your agreement or submitted documents, payment questions or changes to your coaching, contact Milan through WhatsApp or milan@milangrubor.com.','muted')),e('hr'),button(t('signOut'),safe(async()=>{await flush();await api('logout');data=null;dirty=false;await login();}),'quiet'));
}
async function refreshOnReturn(){
 if(!data||document.hidden||refreshing||dirty||saving||saveFailure||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
 refreshing=true;try{const before=JSON.stringify([data.current,data.personalPlan,data.ownPlan,data.checkins,data.checkinSummary]);if(!await loadData({background:true}))return;if(before!==JSON.stringify([data.current,data.personalPlan,data.ownPlan,data.checkins,data.checkinSummary])){daily=null;render();}}catch(error){if(error.code==='client_sign_in_required'&&!dirty&&!saving&&!saveFailure){data=null;await login();}else showError(error);}finally{refreshing=false;}
}
window.addEventListener('focus',refreshOnReturn);document.addEventListener('visibilitychange',refreshOnReturn);
window.addEventListener('beforeunload',event=>{if(dirty||saving||saveFailure){event.preventDefault();event.returnValue='';}});
if(new URLSearchParams(location.hash.slice(1)).has('setup'))await login();else await open();
