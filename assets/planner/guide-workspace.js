import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {openHomeMenu,dismissHomeMenu} from './home-menu.js';
import {appText} from './app-locale.js';
import {notificationLabel} from '../coaching/notification-model.js';
import {referralCopy} from '../coaching/referral-copy.js';
import {e,p,button,panel,safe} from './ui.js';
import {icon} from './icons.js';
import {homeHeading,homePage} from './home.js';
import {tabSwipes} from './navigation.js';
import {createTrainingClient} from '../training/client.js';
import {createNutritionClient} from './nutrition/client.js';
import {createCheckinsClient} from '../check-in/client.js';
import {createSettings} from './settings.js';
import {guideText} from './guide-model.js';
import {GUIDE_TIMING} from './guide-motion.js';

export function createGuideWorkspace({practice,onView=()=>{},onGuide=()=>{},onClose=()=>{}}){
 const root=e('main',{id:'portal',class:'planner app-guide-practice','data-guide-practice':''}),data=practice.data;
 const tabs=['home','nutrition','training','checkins'];let view='home',rendering=Promise.resolve(),alive=true;
 const t=key=>guideText(data.profile.preferences.language,key);
 const api=(action,input)=>practice.request(action,input);
 const training=createTrainingClient({api,onGuide,onChanged:async()=>{if(view==='home')await render();}});
 const nutrition=createNutritionClient({api,getData:()=>data,onGuide,download:async()=>{throw new Error(_mgText("Downloads use your own records outside the practice session."));}});
 const checkins=createCheckinsClient({api,getData:()=>data,onGuide,navigate:go,openNutrition:async date=>{await go('nutrition');await nutrition.openDay(date,{root:true});},onSubmitted:async()=>{}});
 const settings=createSettings({api,getPWA:()=>null,applyGlobalPreferences:false,getData:()=>data,setProfile:profile=>data.profile=profile,navigate:go,renderApp:render,signOut:onClose,webauthn:async()=>{throw new Error(_mgText("Passkeys are managed outside practice."));},renderNotifications:content=>{content.append(e('h1',{},_mgText("Notifications")),p(_mgText("Choose which coaching updates and reminders you receive in Settings → Notifications.")));},onPreferencesChanged:async()=>{}});
 function homeMenu({focus=true,slow=false}={}){const menu=openHomeMenu({anchor:root.querySelector('[data-guide=home-menu-button]'),focus,items:[
  {id:'schedule',icon:'schedule',label:appText(data.profile.preferences.language,'scheduleMenu'),onSelect:()=>go('schedule')},
  {id:'referrals',icon:'gift',label:referralCopy(data.profile.preferences.language).title,onSelect:()=>go('referrals')},
  {id:'updates',icon:'bell',label:notificationLabel(data.profile.preferences.language,'updates'),onSelect:()=>go('updates')},{separator:true},
  {id:'settings',icon:'settings',label:appText(data.profile.preferences.language,'settings'),onSelect:()=>go('settings')},
  {id:'guide',icon:'guide',label:t('guide'),onSelect:()=>onGuide()}
 ]});if(menu&&slow&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches&&menu.node.animate){const animation=menu.node.animate([{opacity:0,transform:'translateY(-8px) scale(.96)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:GUIDE_TIMING.menuOpen,easing:'cubic-bezier(.2,.7,.2,1)'});menu.node.style.transformOrigin=_mgText("top right");menu.ready=animation.finished.catch(()=>{});}return menu;}
 async function render(){
  if(!alive)return;
  root.replaceChildren();
  const content=e('div',{class:'portal-content','data-view':view}),header=e('header',{class:'portal-header'+(view==='home'?' portal-home-header':'')},view==='home'?homeHeading(data.profile,()=>go('settings'),new Date(),homeMenu):null);
  const shell=e('div',{class:'client-portal','data-view':view},header,content),nav=e('nav',{class:'portal-nav','aria-label':_mgText("Practice navigation")});
  for(const key of tabs)nav.append(e('button',{type:'button','aria-current':view===key?'page':null,'data-guide-tab':key,'aria-label':t(key),onclick:safe(()=>go(key))},icon(key),e('span',{},t(key))));
  nav.append(e('button',{type:'button','aria-label':_mgText("Contact Milan"),onclick:()=>onGuide('account')},icon('whatsapp')));
  root.append(shell,nav);
  if(view==='home')await homePage(content,{data,api,navigate:go,openCheckin:()=>go('checkins'),openTemplate:async()=>{await go('training');await training.previewTemplate(practice.state.coachTemplates[0]);},refresh:render});
  else if(view==='training')await training.mount(content,data);
  else if(view==='nutrition')await nutrition.mount(content);
  else if(view==='checkins')await checkins.mount(content);
  else if(view==='settings')await settings.render(content);
  else content.append(e('h1',{},view==='updates'?notificationLabel(data.profile.preferences.language,'updates'):view==='referrals'?referralCopy(data.profile.preferences.language).title:appText(data.profile.preferences.language,'scheduleMenu')),p(t('practiceUtility')));
  if(alive){await training.attach(root,data);onView(view);}
 }
 function go(next){
  if(!alive)return Promise.resolve();
  rendering=rendering.catch(()=>{}).then(async()=>{if(!alive)return;dismissHomeMenu();await checkins.leave();await nutrition.flush();await training.flush();view=next;await render();root.scrollTop=0;});return rendering;
 }
 const removeSwipes=tabSwipes({target:root,tabs,current:()=>view,navigate:go,enabled:()=>alive});
 return {root,go,render,homeMenu,closeMenu:dismissHomeMenu,get view(){return view;},training,nutrition,checkins,settings,
  dispose(){dismissHomeMenu();alive=false;removeSwipes();training.dispose();nutrition.dispose();checkins.dispose();settings.cancel();root.remove();practice.dispose();}
 };
}
