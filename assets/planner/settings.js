import {statusText} from '../i18n/status.js';
import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {paymentExemptionCopy} from '../coaching/payment-exemption.js';
import {languageHref} from '../i18n/core.js';
import {navigateAppPage} from '../pwa/desktop.js';
import {notificationLabel} from '../coaching/notification-model.js';
import {e,p,button,selectField,safe,showError,panel,askText,confirm} from './ui.js';
import {icon} from './icons.js';
import {appText,appLocale,interfaceLanguages} from './app-locale.js';
import {settingsRow,nestedHeading,contactSelector,contractActions,themeMode,applyAppTheme,rememberLanguage} from './app-controls.js';
export function createSettings({getData,api,navigate,renderApp,setProfile,signOut,webauthn,getPWA,onPreferencesChanged,renderNotifications,applyGlobalPreferences=true}){
 let screen='root',timer,pending={},picks={},saving=Promise.resolve(),generation=0;
 const lang=()=>getData()?.profile.preferences.language||'en',t=key=>appText(lang(),key),row=(key,fn,options={})=>settingsRow(t(key),safe(fn),options);
 const show=async next=>{await flushPreferences();screen=next;await renderApp();};
 function cancel(){generation++;clearTimeout(timer);pending={};picks={};screen='root';}
 async function savePreferences(patch,{switching=false}={}){
  const currentGeneration=generation;
  const work=async()=>{
   if(currentGeneration!==generation||!getData())return;const profile=getData().profile,clientId=profile.clientId;
   let overlay;const started=performance.now(),root=document.querySelector('#portal');
   if(switching){overlay=e('div',{class:'app-language-overlay',role:'status','aria-live':'assertive'},e('span',{class:'app-spinner','aria-hidden':'true'}),p(t('switching')));document.body.append(overlay);if(root){root.inert=true;root.setAttribute('aria-busy','true');}}
   try{const {foodLanguage:retiredFoodLanguage,...preferences}=profile.preferences;const next=await api('profile',{...profile,preferences:{...preferences,...patch}});if(currentGeneration!==generation||getData()?.profile.clientId!==clientId)return;setProfile(next);if(patch.language&&applyGlobalPreferences)rememberLanguage(patch.language);if(patch.theme&&applyGlobalPreferences)applyAppTheme(patch.theme);for(const key of Object.keys(patch))if(picks[key]===patch[key])delete picks[key];await onPreferencesChanged(patch);}
   finally{if(overlay)await new Promise(resolve=>setTimeout(resolve,Math.max(0,250-(performance.now()-started))));overlay?.remove();if(switching&&root){root.inert=false;root.removeAttribute('aria-busy');}}
  };
  const result=saving.catch(()=>{}).then(work);saving=result;return result;
 }
 function flushPreferences(){
  clearTimeout(timer);const patch=pending;pending={};
  if(!Object.keys(patch).length)return saving.catch(()=>{});
  return savePreferences(patch,{switching:!!patch.language&&patch.language!==getData()?.profile.preferences.language}).catch(error=>{for(const key of Object.keys(patch))if(picks[key]===patch[key])delete picks[key];throw error;});
 }
 function queueLanguage(key,value,update){picks[key]=value;pending[key]=value;update();clearTimeout(timer);timer=setTimeout(()=>{void flushPreferences().catch(error=>{void renderApp().then(()=>showError(error)).catch(showError);});},2000);}
 function languageRow(key,label,options){
  const current=()=>picks[key]||getData().profile.preferences[key]||'en',value=e('button',{type:'button',class:'app-language-value','aria-label':t(label)}),left=e('button',{type:'button',class:'app-language-arrow','aria-label':t(label)+' · '+t('previousLanguage')},icon('back')),right=e('button',{type:'button',class:'app-language-arrow','aria-label':t(label)+' · '+t('nextLanguage')},icon('chevron'));
  const update=()=>{value.textContent=options.find(([code])=>code===current())?.[1]||current();value.dataset.language=current();};
  const shift=offset=>{const at=options.findIndex(([code])=>code===current()),next=options[(at+offset+options.length)%options.length][0];queueLanguage(key,next,update);};
  left.onclick=()=>shift(-1);right.onclick=()=>shift(1);value.onclick=safe(()=>panel(t(label),(body,close)=>{for(const [code,name]of options)body.append(e('button',{type:'button',class:'app-settings-row','aria-pressed':String(code===current()),onclick:()=>{queueLanguage(key,code,update);close();}},e('span',{class:'app-row-label'},name),code===current()?icon('check'):null));}));
  const control=e('div',{class:'app-language-control'},left,value,right),result=e('div',{class:'app-language-row'},e('span',{},t(label)),control);let start;
  result.addEventListener('touchstart',event=>{const touch=event.changedTouches[0];start={x:touch.clientX,y:touch.clientY};},{passive:true});
  result.addEventListener('touchend',event=>{if(!start)return;const touch=event.changedTouches[0],dx=touch.clientX-start.x,dy=touch.clientY-start.y;start=null;if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.5)shift(dx<0?1:-1);},{passive:true});update();return result;
 }
 async function render(content){
  const data=getData();if(!data)return;const profile=data.profile;
  content.classList.add('app-settings');content.dataset.settingsScreen=screen;
  const titles={root:'settings',personal:'personal',security:'security',passkeys:'passkeys',devices:'devices',billing:'billing',appearance:'appearance',language:'language',units:'units',legal:'legal',coaching:'notes'},parent=['passkeys','devices'].includes(screen)?'security':'root';
  nestedHeading(content,{title:screen==='notifications'?notificationLabel(lang(),'notifications'):t(titles[screen]||'settings'),trail:screen==='root'?[]:[t(['personal','security','passkeys','devices','billing'].includes(screen)?'account':'settings'),...(['passkeys','devices'].includes(screen)?[t('security')]:[]),screen==='notifications'?notificationLabel(lang(),'notifications'):t(titles[screen])],back:()=>screen==='root'?navigate('home'):show(parent),onTrail:index=>show(index===1&&parent==='security'?'security':'root')});
  const group=(title,rows)=>content.append(e('section',{class:'app-settings-group'},e('h2',{},t(title)),...rows));
  if(screen==='root'){
   group('account',[row('personal',()=>show('personal'),{name:'person'}),row('security',()=>show('security'),{name:'shield'}),row('documents',()=>navigate('documents'),{name:'document'}),row('billing',()=>show('billing'),{name:'card'})]);
   group('preferences',[settingsRow(notificationLabel(lang(),'notifications'),safe(()=>show('notifications')),{name:'bell'}),row('appearance',()=>show('appearance'),{name:'appearance',detail:t(themeMode())}),row('language',()=>show('language'),{name:'language'}),row('units',()=>show('units'),{name:'sliders'})]);
   group('support',[row('contact',()=>contactSelector(lang()),{name:'chat'}),row('legal',()=>show('legal'),{name:'info'}),...(Object.values(profile.guides||{}).some(Boolean)?[settingsRow(t('notes'),safe(()=>show('coaching')),{name:'document'})]:[])]);
   content.append(row('signOut',signOut,{name:'sign-out',className:'app-sign-out'}));return;
  }
  if(screen==='notifications'){await renderNotifications(content);return;}
  if(screen==='personal'){for(const [label,value]of [['name',profile.name],['email',profile.email],['phone',profile.phone]])if(value)content.append(e('div',{class:'app-information-row'},e('span',{},t(label)),e('span',{},value)));content.append(row('contact',()=>contactSelector(lang()),{name:'chat'}));}
  else if(screen==='security'){content.append(row('passkeys',()=>show('passkeys'),{name:'shield'}));if(getPWA())content.append(row('devices',()=>show('devices'),{name:'devices'}));}
  else if(screen==='passkeys'){
   if(!data.departure)content.append(row('addPasskey',async()=>{const client=await webauthn(),options=await api('register-options'),label=await askText(t('addPasskey'),t('name'),_mgText("Additional passkey"));if(label===null)return;const response=await client.startRegistration({optionsJSON:options.options});await api('register-verify',{challengeId:options.challengeId,response,label});await renderApp();},{name:'plus'}));
   const list=e('div');content.append(list);const result=await api('passkeys');if(!content.isConnected)return;
   for(const key of result.passkeys.filter(row=>!row.revoked_at))list.append(e('div',{class:'app-settings-row'},icon('shield'),e('span',{class:'app-row-label'},key.label),data.departure?null:button(t('remove'),safe(async()=>{if(await confirm(t('remove'),key.label+'?')){await api('revoke-passkey',{id:key.id});await renderApp();}}),'quiet')));
  }
  else if(screen==='devices')await getPWA()?.settings(content);
  else if(screen==='appearance')for(const value of ['system','light','dark','black']){const node=e('button',{type:'button',class:'app-settings-row','aria-pressed':String(themeMode()===value),onclick:safe(async()=>{applyAppTheme(value);if(!data.departure)await savePreferences({theme:value});else await renderApp();})},e('span',{class:'app-row-label'},t(value)),themeMode()===value?icon('check'):null);content.append(node);}
  else if(screen==='language'){
   if(data.departure)return;
   content.append(languageRow('language','interface',interfaceLanguages),languageRow('exerciseLanguage','exerciseDatabase',interfaceLanguages));
  }
  else if(screen==='units'){
   if(data.departure)return;
   const preference=(key,label,options)=>selectField(t(label),profile.preferences[key],options,safe(value=>savePreferences({[key]:value})));
   content.append(preference('massUnit','foodUnits',[['g','g'],['oz','oz'],['lb','lb']]),preference('weightUnit','weightUnits',[['kg','kg'],['lb','lb']]),preference('nutritionDefault','nutritionDefault',[['auto',t('automatic')],['coach',t('coachPlan')],['diary',t('diary')],...(data.personalPlans||[]).map(row=>['personal:'+row.id,row.plan.title])]));
  }
  else if(screen==='billing'){
   const {account,paymentExemption,paymentSetupRequired}=await api('account');if(!content.isConnected)return;
   if(paymentExemption?.blocked){const copy=paymentExemptionCopy(lang());content.append(e('h2',{},copy.label),p(paymentExemption.pending?copy.pending:copy.enabled,'home-secondary'),row('contact',()=>contactSelector(lang()),{name:'chat'}),row('invoices',()=>navigate('documents',{documentGroup:'invoices'}),{name:'document'}),contractActions(lang()));return;}
   if(paymentSetupRequired){const copy=paymentExemptionCopy(lang());content.append(p(copy.setupRequired,'home-secondary'),button(({en:'Set up payments',de:'Zahlungen einrichten',fr:'Configurer les paiements',sr:'Podesi plaćanja'})[lang()]||_mgText("Set up payments"),safe(async()=>{const result=await api('billing-setup'),url=new URL(result.url,location.origin);if(url.origin!==location.origin||url.pathname!=='/onboarding/payment')throw new Error(_mgText("Payment setup unavailable"));navigateAppPage(url.href);})),row('contact',()=>contactSelector(lang()),{name:'chat'}));return;}
   if(account){for(const [label,value]of [['status',statusText(account.status)],['paymentMethod',statusText(account.paymentMethod)],['nextPayment',account.nextPaymentAt?[new Intl.DateTimeFormat(appLocale(lang()),{dateStyle:'long'}).format(new Date(account.nextPaymentAt*1000)),Number.isFinite(account.nextPaymentAmount)?new Intl.NumberFormat(appLocale(lang()),{style:'currency',currency:'EUR'}).format(account.nextPaymentAmount/100):''].filter(Boolean).join(' · '):'']])if(value)content.append(e('div',{class:'app-information-row'},e('span',{},t(label)),e('span',{},value)));}
   else content.append(p(t('noBilling'),'home-secondary'));
   content.append(button(({en:'Update payment details',de:'Zahlungsdaten ändern',fr:'Modifier le moyen de paiement',sr:'Promeni podatke plaćanja'})[lang()]||_mgText("Update payment details"),safe(async()=>{const result=await api('billing-portal');if(!/^https:\/\/billing\.stripe\.com\//.test(result.url||''))throw new Error(_mgText("Payment update unavailable"));navigateAppPage(result.url);})),p(t('billingHelp'),'home-secondary'),row('contact',()=>contactSelector(lang()),{name:'chat'}),row('invoices',()=>navigate('documents',{documentGroup:'invoices'}),{name:'document'}),contractActions(lang()));
  }
  else if(screen==='legal')content.append(e('a',{href:languageHref('/privacy-policy',lang()),target:'_blank',rel:'noopener noreferrer',class:'app-settings-row'},icon('shield'),e('span',{class:'app-row-label'},t('privacy')),icon('chevron')),e('a',{href:languageHref('/legal-notice',lang()),target:'_blank',rel:'noopener noreferrer',class:'app-settings-row'},icon('info'),e('span',{class:'app-row-label'},t('imprint')),icon('chevron')),row('contract',()=>navigate('documents',{documentGroup:'contractual'}),{name:'document'}),contractActions(lang()));
  else if(screen==='coaching')for(const [key,value]of Object.entries(profile.guides||{}))if(value)content.append(e('section',{class:'app-document-group'},e('h2',{},t(key==='overview'?'notes':key)),p(value,'planner-prose')));
 }
 return {render,flush:flushPreferences,reset:()=>{screen='root';},cancel,show,savePreferences};
}
