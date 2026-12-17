import {appLocale} from './app-locale.js';
import {foodName} from './model.js';
import {exerciseName} from '../training/model.js';
import {e,p,button,safe,showError} from './ui.js';
import {nestedHeading,contactSelector} from './app-controls.js';
import {icon} from './icons.js';
import {notificationDefaults,notificationLabel as label,notificationText,notificationIcon} from '../coaching/notification-model.js';

export function createClientNotifications({api,getData,navigate,openTarget,openSettings}={}){
 let items=[],owner=null,settings=null,registration=null,subscription=null,filter='all',write=Promise.resolve(),errorMessage='';
 const lang=()=>getData()?.profile.preferences.language||'en',t=key=>label(lang(),key),unread=()=>items.filter(item=>!item.read_at&&!item.dismissed_at).length;
 const active=item=>!item.dismissed_at&&(item.requires_action&&!item.resolved_at||!item.read_at&&!item.resolved_at);
 function checkOwner(){const id=getData()?.profile.clientId;if(id!==owner){owner=id;items=[];settings=null;errorMessage='';}}
 async function load(){checkOwner();const response=await api('notifications');items=response.items||[];await badge();return items;}
 async function badge(){try{if(navigator.setAppBadge){if(unread())await navigator.setAppBadge(unread());else await navigator.clearAppBadge();}const reg=await navigator.serviceWorker?.getRegistration('/');for(const notice of await reg?.getNotifications()||[]){const item=items.find(row=>row.id===notice.data?.notificationId);if(item&&(item.read_at||item.resolved_at))notice.close();}}catch{}}
 const titleNode=(title,extra)=>e('div',{class:'notification-title'},e('strong',{},title),extra);
 function card(item,{compact=false}={}){const [title,body]=notificationText(item,lang()),unread=!item.read_at,node=e('button',{type:'button',class:'notification-row'+(compact?' notification-home-row':'')+(unread?' unread':''),'data-notification-id':item.id,'data-notification-type':item.type,onclick:safe(()=>open(item.id))},icon(notificationIcon(item)),e('span',{class:'notification-row-content'},titleNode(title,unread?e('span',{class:'notification-unread','aria-label':t('unread')}):null),p(body,'notification-description'),!compact?e('span',{class:'notification-time'},new Intl.DateTimeFormat(appLocale(lang()),{hour:'2-digit',minute:'2-digit'}).format(new Date(item.created_at))+(item.requires_action&&!item.resolved_at?' · '+t('action'):'')):e('span',{class:'notification-open'},t('open'))));return node;}
 async function home(root){
  try{await load();}catch(error){if(error.code==='client_sign_in_required')throw error;root.append(button(t('updates')+' · '+t('retry'),safe(async()=>{retry.remove();await home(root);}), 'quiet'));const retry=root.lastChild;return;}
  const seenCheckins=new Set(),pending=items.filter(active).filter(item=>{if(!['checkin','checkinFollowup'].includes(item.type))return true;if(seenCheckins.has(item.entity_id))return false;seenCheckins.add(item.entity_id);return true;});if(!pending.length)return;
  const area=e('section',{class:'home-updates notification-home','aria-label':t('updates')}),heading=e('div',{class:'notification-section-heading'},e('h2',{},t('updates')),button(t('viewAll')+(unread()?' · '+unread():''),()=>navigate('updates'),'quiet'));
  const priority=[...pending].sort((a,b)=>Number(!!b.requires_action)-Number(!!a.requires_action)||b.created_at-a.created_at);area.append(heading,...priority.slice(0,3).map(item=>card(item,{compact:true})));root.append(area);
 }
 async function updates(root){
  nestedHeading(root,{title:t('updates'),back:()=>navigate('home')});root.classList.add('notification-page');
  root.querySelector('.app-page-heading').append(e('button',{type:'button',class:'notification-settings-button','aria-label':t('notifications'),onclick:safe(openSettings)},icon('settings')));
  const area=e('div',{});root.append(area);await load();
  function draw(){area.replaceChildren();const visible=items.filter(item=>!item.dismissed_at&&(filter==='all'||!item.read_at));const tabs=e('div',{class:'notification-filters'},...['all','unread'].map(key=>e('button',{type:'button','aria-pressed':String(filter===key),onclick:()=>{filter=key;draw();}},t(key)+(key==='unread'&&unread()?' ('+unread()+')':''))));
   area.append(tabs,e('div',{class:'notification-list-tools'},e('span',{},unread()+' '+t('unread').toLowerCase()),e('button',{type:'button',disabled:!unread(),onclick:safe(async()=>{await api('notification-read-all');items.forEach(item=>item.read_at||=Date.now());await badge();draw();})},t('markRead'))));
   if(!visible.length){area.append(e('div',{class:'notification-empty'},icon('check'),e('h2',{},t(filter==='unread'?'caughtUp':'noUpdates')),p(t(filter==='unread'?'noUnread':'noHistory'))));return;}
   let previous='';for(const item of visible){const date=new Intl.DateTimeFormat(appLocale(lang()),{day:'numeric',month:'long',year:'numeric'}).format(new Date(item.created_at));if(date!==previous)area.append(p(date,'notification-date'));previous=date;area.append(card(item));}
  }draw();
 }
 async function open(id){checkOwner();let item=items.find(row=>row.id===id);if(!item){await load();item=items.find(row=>row.id===id);}if(!item){try{item=(await api('notification-target',{id})).item;items.unshift(item);}catch(error){if(error.code!=='not_found')throw error;await navigate('updates');return;}}
  await openTarget(item);
  try{await api('notification-state',{id:item.id,state:'read'});item.read_at=Date.now();await badge();}catch(error){if(navigator.onLine)showError(error);}
 }
 async function details(root,item){
  const response=await api('notification-target',{id:item.id}),target=response.target,[title]=notificationText(item,lang());nestedHeading(root,{title,back:()=>navigate('updates')});root.classList.add('notification-detail');
  if(!target){root.append(p(t('unavailableItem'),'muted'),button(t('current'),safe(()=>navigate(item.action==='training'?'training':'nutrition')),'quiet'));return;}
  if(item.type==='plan'){root.append(p(t('publication')+' · '+new Intl.DateTimeFormat(appLocale(lang()),{dateStyle:'medium',timeStyle:'short'}).format(new Date(target.published_at)),'notification-detail-time'),e('h2',{},target.title));if(target.publication_note)root.append(e('blockquote',{class:'notification-coach-note'},e('strong',{},t('changes')),p(target.publication_note)));else root.append(p(t('noPublicationNote'),'muted'));
   const entities=target.kind==='training'?target.plan.routines||[]:target.plan.meals||[];for(const entry of entities)root.append(e('section',{class:'notification-plan-entry'},e('h3',{},entry.name||entry.title||t('plan')),p(target.kind==='training'?(entry.exercises||[]).map(ex=>exerciseName(ex,lang())).filter(Boolean).join(' · '):(entry.ingredients||[]).map(ingredient=>ingredient.food?foodName(ingredient.food,lang()):ingredient.name).filter(Boolean).join(' · '),'muted')));
  }else if(item.type==='schedule'){if(target.fromDate&&target.toDate)root.append(e('section',{class:'notification-plan-entry'},e('h2',{},target.entry?.template?.name||notificationLabel(lang(),'schedule')),p(target.undone?target.toDate+' → '+target.fromDate:target.fromDate+' → '+target.toDate)));else root.append(p(notificationText(item,lang())[1],'muted'));
  }else root.append(p(target.coach_reply||target.coachReply||target.status||t('pending'),'notification-coach-note'),target.note?p(target.note,'muted'):null);
  root.append(button(t('current'),safe(()=>navigate(item.action==='training'?'training':'nutrition')),''),button(t('contact'),()=>contactSelector(lang()),'quiet'));
  const related=items.filter(row=>row.id!==item.id&&['plan','feedback','request'].includes(row.type)&&Math.abs(row.created_at-item.created_at)<120000);if(related.length)root.append(e('section',{class:'notification-related'},...related.map(row=>card(row,{compact:true}))));
 }
 async function getSettings(){checkOwner();settings=await api('notification-preferences');try{registration=await navigator.serviceWorker?.getRegistration('/');subscription=await registration?.pushManager?.getSubscription();}catch{registration=null;subscription=null;}return settings;}
 async function enable(){
  if(!registration||!settings?.pushConfigured)return;errorMessage='';
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();if(permission!=='granted'){errorMessage=t('permissionDenied');return;}
  const bytes=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));
  subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(settings.publicKey)});
  try{await api('push-subscribe',{subscription:subscription.toJSON()});const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';if(settings.preferences.timeZone!==timeZone){const next=await api('notification-preferences-save',{revision:settings.revision,preferences:{timeZone}});settings={...settings,...next};}}catch(error){if(error.code==='push_subscription_in_use')errorMessage=t('subscriptionInUse');else throw error;}
 }
 async function pause(){if(!subscription){const reg=await navigator.serviceWorker?.getRegistration('/');subscription=await reg?.pushManager?.getSubscription();}if(subscription){try{await api('push-unsubscribe',{endpoint:subscription.endpoint});}finally{await subscription.unsubscribe();subscription=null;}}try{await navigator.clearAppBadge?.();}catch{}}
 async function preferences(root){
  root.classList.add('notification-preferences');await getSettings();
  const body=e('div',{});root.append(body);let saving=false;
  const save=(key,value)=>{write=write.catch(()=>{}).then(async()=>{saving=true;body.setAttribute('aria-busy','true');try{const result=await api('notification-preferences-save',{revision:settings.revision,preferences:{[key]:value,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}});settings={...settings,...result};}catch(error){await getSettings();showError(error);}finally{saving=false;body.removeAttribute('aria-busy');draw();}});};
  const time=(key,text)=>e('label',{class:'notification-time-field'},e('span',{},text),e('input',{type:'time',value:settings.preferences[key],'aria-label':text,onchange:event=>save(key,event.target.value)}));
  const preference=(key,description,sub)=>{const checked=settings.preferences[key],input=e('input',{id:'notification-pref-'+key,type:'checkbox',role:'switch',class:'notification-switch',checked,onchange:()=>save(key,input.checked)}),row=e('div',{class:'notification-pref-row'},e('label',{for:input.id},e('span',{},t(key)),description?p(description):null),input),group=e('div',{},row);if(checked&&sub)group.append(e('div',{class:'notification-pref-sub'},...sub()));return group;};
  function draw(){const position=document.querySelector('#portal')?.scrollTop||0,focus=document.activeElement?.id;body.replaceChildren();const supported=!!(globalThis.Notification&&registration?.pushManager),blocked=supported&&Notification.permission==='denied',enabled=supported&&Notification.permission==='granted'&&!!subscription;
   const status=e('section',{class:'notification-device'},e('div',{class:'notification-device-title'},icon('bell'),e('strong',{},t(enabled?'enabled':blocked?'blocked':!supported?'unavailable':'device'))),p(!settings.pushConfigured?t('notConfigured'):t(enabled?'enabledHint':blocked?'blockedHint':!supported?'unavailableHint':'notEnabled')));
   if(supported&&settings.pushConfigured&&!blocked)status.append(button(t(enabled?'test':'enable'),safe(async()=>{if(enabled)await api('push-test',{endpoint:subscription.endpoint,language:lang()});else await enable();draw();}),enabled?'secondary':''));
   if(enabled)status.append(button(t('pause'),safe(async()=>{await pause();draw();}),'quiet'));if(errorMessage)status.append(p(errorMessage,'notice error'),button(t('resetDevice'),safe(async()=>{if(subscription)await subscription.unsubscribe();subscription=null;await enable();draw();}),'quiet'));body.append(status);
   const section=(name,...children)=>body.append(e('section',{class:'notification-pref-group'},e('h2',{},t(name)),...children));
   section('yourCoaching',preference('checkins',t('checkinsHint'),()=>[time('checkinTime',t('reminderTime')),preference('followup')]),...['reviews','plans','schedule','account','referrals'].map(key=>preference(key,t(key+'Hint'))));
   section('optional',p(t('optionalHint'),'notification-pref-hint'),...['workouts','meals','weight','cardio','prs','streaks'].map(key=>preference(key,t(key+'Hint'),()=>key==='meals'?[time('mealBreakfast',t('breakfast')),time('mealLunch',t('lunch')),time('mealDinner',t('dinner'))]:['workouts','weight','cardio','streaks'].includes(key)?[time(({workouts:'workoutTime',weight:'weightTime',cardio:'cardioTime',streaks:'streakTime'})[key],t('reminderTime'))]:[])));
   section('timing',preference('quiet',t('quietHint'),()=>[e('div',{class:'notification-quiet-times'},time('quietStart',t('from')),time('quietEnd',t('until'))),p(t('localTime'),'notification-pref-hint')]),preference('previews',t('previewsHint')),p(t('available'),'notification-pref-hint'));
   if(document.querySelector('#portal'))document.querySelector('#portal').scrollTop=position;if(focus)document.getElementById(focus)?.focus({preventScroll:true});
  }draw();
 }
 return {home,updates,details,preferences,open,pause,unread,dispose(){items=[];settings=null;owner=null;},refresh:load};
}
