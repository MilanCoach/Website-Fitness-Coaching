import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {statusText} from '../i18n/status.js';
import {appLocale} from './app-locale.js';
import {foodName} from './model.js';
import {exerciseName} from '../training/model.js';
import {e,p,button,safe,showError} from './ui.js';
import {nestedHeading,contactSelector,settingsRow} from './app-controls.js';
import {toast} from './nutrition/components.js';
import {icon} from './icons.js';
import {notificationDefaults,notificationCategory,notificationLabel as label,notificationText,notificationIcon} from '../coaching/notification-model.js';

export function createClientNotifications({api,getData,navigate,openTarget,openSettings,openInvoices=()=>navigate('documents'),backSettings=()=>navigate('settings')}={}){
 let items=[],owner=null,settings=null,registration=null,subscription=null,filter='all',write=Promise.resolve(),errorMessage='';
 const views=new Set(),lang=()=>getData()?.profile.preferences.language||'en',t=key=>label(lang(),key);
 const categoryFor=item=>Object.hasOwn(notificationDefaults,notificationCategory(item.type))?notificationCategory(item.type):'account';
 const selected=item=>settings?.preferences?.[categoryFor(item)]!==false;
 const unread=()=>items.filter(item=>!item.read_at&&!item.dismissed_at&&selected(item)).length;
 const active=item=>!item.dismissed_at&&selected(item)&&(item.requires_action&&!item.resolved_at||!item.read_at&&!item.resolved_at);
 function checkOwner(){const id=getData()?.profile.clientId;if(id!==owner){owner=id;items=[];settings=null;errorMessage='';views.clear();}}
 function redraw(){for(const draw of views){if(!draw())views.delete(draw);}}
 async function getSettings({device=false}={}){
  checkOwner();const clientId=owner;
  if(device)try{registration=await navigator.serviceWorker?.getRegistration('/');subscription=await registration?.pushManager?.getSubscription();}catch{registration=null;subscription=null;}
  const result=await api('notification-preferences',device&&subscription?{endpoint:subscription.endpoint}:{});if(clientId!==getData()?.profile.clientId)return result;
  if(!settings||result.revision>=settings.revision)settings={...result,subscribed:device?result.subscribed:settings?.subscribed};return settings;
 }
 async function savePreferences(patch){
  const work=async()=>{if(!settings)await getSettings();try{const result=await api('notification-preferences-save',{revision:settings.revision,preferences:patch});settings={...settings,...result};return result;}catch(error){await getSettings({device:!!registration});throw error;}};
  const result=write.catch(()=>{}).then(work);write=result;return result;
 }
 async function load(){checkOwner();const clientId=owner,[response]=await Promise.all([api('notifications'),getSettings()]);if(clientId!==getData()?.profile.clientId)return [];items=response.items||[];await badge();return items;}
 async function badge(){try{if(navigator.setAppBadge){if(unread())await navigator.setAppBadge(unread());else await navigator.clearAppBadge();}const reg=await navigator.serviceWorker?.getRegistration('/');for(const notice of await reg?.getNotifications()||[]){const item=items.find(row=>row.id===notice.data?.notificationId);if(item&&(item.read_at||item.resolved_at||item.dismissed_at||!selected(item)))notice.close();}}catch{}}
 async function collapse(node,direction=0){
  if(node.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){try{await node.animate([{opacity:1,transform:node.style.transform||'translateX(0)',maxHeight:node.offsetHeight+'px'},{opacity:0,transform:'translateX('+direction+'px)',maxHeight:'0px',marginBottom:'0px',paddingTop:'0px',paddingBottom:'0px'}],{duration:180,easing:'ease-out'}).finished;}catch{}}
 }
 async function turnOff(item,node){
  const category=categoryFor(item);await savePreferences({[category]:false});
  await Promise.all([...document.querySelectorAll('.notification-row')].filter(row=>categoryFor({type:row.dataset.notificationType})===category).map(row=>collapse(row)));
  redraw();await badge();toast(t('notificationsOff')+' '+t(category).toLowerCase(),async()=>{await savePreferences({[category]:true});redraw();await badge();},t('undo'));
 }
 async function dismiss(item,node,direction=0){
  if(item.dismissed_at)return;const wasUnread=!item.read_at,result=await api('notification-state',{id:item.id,state:'dismiss'}),dismissedAt=result.syncedAt;
  item.dismissed_at=dismissedAt;item.read_at||=dismissedAt;await collapse(node,direction);redraw();await badge();
  toast(t('dismissed'),async()=>{await api('notification-state',{id:item.id,state:'restore',dismissedAt,wasUnread});item.dismissed_at=null;if(wasUnread)item.read_at=null;redraw();await badge();},t('undo'));
 }
 function swipe(node,item){
  let start=null,dragging=false,ignoreClick=false;
  node.addEventListener('click',event=>{if(ignoreClick){event.preventDefault();event.stopImmediatePropagation();ignoreClick=false;}},true);
  node.addEventListener('pointerdown',event=>{if(event.isPrimary===false||event.button>0||event.target.closest('.notification-turn-off,.notification-location,.notification-dismiss'))return;start={x:event.clientX,y:event.clientY,id:event.pointerId};dragging=false;});
  node.addEventListener('pointermove',event=>{if(!start||event.pointerId!==start.id)return;const dx=event.clientX-start.x,dy=event.clientY-start.y;if(!dragging&&Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){start=null;return;}if(Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.5){dragging=true;node.setPointerCapture?.(event.pointerId);event.preventDefault();node.style.transform='translateX('+dx+'px)';node.style.opacity=String(Math.max(.25,1-Math.abs(dx)/350));}});
  const reset=()=>{start=null;dragging=false;node.style.transform='';node.style.opacity='';};
  node.addEventListener('pointerup',event=>{if(!start)return;const dx=event.clientX-start.x,shouldDismiss=dragging&&Math.abs(dx)>=70;ignoreClick=dragging;start=null;if(shouldDismiss)void dismiss(item,node,dx<0?-100:100).catch(error=>{reset();showError(error);});else reset();});
  node.addEventListener('pointercancel',reset);
 }
 function card(item,{compact=false}={}){
  const [title,body]=notificationText(item,lang()),category=categoryFor(item),invoice=item.type==='invoice';
  const node=e('article',{class:'notification-row'+(compact?' notification-home-row':'')+(!item.read_at?' unread':''),'data-no-tab-swipe':true,'data-notification-id':item.id,'data-notification-type':item.type,onclick:safe(event=>{if(event.target.closest('button:not(.notification-hit),a'))return;return open(item.id);})});
  node.append(e('button',{type:'button',class:'notification-hit','aria-label':title}));
  const heading=e('span',{class:'notification-heading'},e('strong',{},title));
  if(invoice)heading.append(e('span',{class:'notification-location'},e('button',{type:'button',onclick:safe(()=>navigate('settings'))},t('settings')),e('button',{type:'button','aria-label':t('invoices'),onclick:safe(openInvoices)},icon('chevron'),e('span',{},t('invoices')))));
  const off=e('button',{type:'button',class:'notification-turn-off','aria-label':t('turnOff')+' · '+t(category),onclick:safe(async()=>{off.disabled=true;try{await turnOff(item,node);}finally{off.disabled=false;}})},t('turnOff'));
  const copy=e('div',{class:'notification-row-content'},e('div',{class:'notification-title'},heading,off));
  if(invoice){const value=item.data||{},amount=Number.isFinite(value.total)?new Intl.NumberFormat(appLocale(lang()),{style:'currency',currency:value.currency||'eur'}).format(value.total/100):'';copy.append(e('div',{class:'notification-invoice'},e('span',{class:'notification-pdf','aria-hidden':'true'},_mgText("PDF")),e('span',{},e('strong',{},t('invoice')+' '+(value.number||value.invoiceId||'')),e('small',{},[amount,t(value.status==='paid'?'paid':value.status==='void'?'void':value.status==='uncollectible'?'uncollectible':'paymentPending')].filter(Boolean).join(' · ')))));}
  else copy.append(p(body,'notification-description'));
  if(!compact)copy.append(e('span',{class:'notification-time'},new Intl.DateTimeFormat(appLocale(lang()),{hour:'2-digit',minute:'2-digit'}).format(new Date(item.created_at))+(item.requires_action&&!item.resolved_at?' · '+t('action'):'')));
  if(!invoice)node.append(icon(notificationIcon(item)));node.append(copy,e('button',{type:'button',class:'notification-dismiss',onclick:safe(()=>dismiss(item,node)),'aria-label':t('dismiss')},t('dismiss')));
  node.addEventListener('keydown',event=>{if(event.key==='Delete'&&event.target.matches('.notification-hit')){event.preventDefault();void dismiss(item,node).catch(showError);}});swipe(node,item);return node;
 }
 async function home(root){
  try{await load();}catch(error){if(error.code==='client_sign_in_required')throw error;const retry=button(t('updates')+' · '+t('retry'),safe(async()=>{retry.remove();await home(root);}), 'quiet');root.append(retry);return;}
  const area=e('section',{class:'home-updates notification-home','aria-label':t('updates')});root.append(area);
  function draw(){if(!area.isConnected)return false;area.replaceChildren();const seen=new Set(),pending=items.filter(active).filter(item=>{if(!['checkin','checkinFollowup'].includes(item.type))return true;if(seen.has(item.entity_id))return false;seen.add(item.entity_id);return true;});area.hidden=!pending.length;if(!pending.length)return true;
   area.append(e('div',{class:'notification-section-heading'},e('h2',{},t('updates')),button(t('viewAll')+(unread()?' · '+unread():''),()=>navigate('updates'),'quiet')),...[...pending].sort((a,b)=>Number(!!b.requires_action)-Number(!!a.requires_action)||b.created_at-a.created_at).slice(0,3).map(item=>card(item,{compact:true})));return true;
  }views.add(draw);draw();
 }
 async function updates(root){
  nestedHeading(root,{title:t('updates'),back:()=>navigate('home')});root.classList.add('notification-page');
  root.querySelector('.app-page-heading').append(e('button',{type:'button',class:'notification-settings-button','aria-label':t('notifications'),onclick:safe(openSettings)},icon('settings')));
  let query='';const search=e('input',{type:'search',placeholder:t('search'),'aria-label':t('search'),oninput:()=>{query=search.value;draw();}}),area=e('div',{});root.append(e('div',{class:'notification-search'},icon('search'),search),area);await load();
  function draw(){if(!area.isConnected)return false;area.replaceChildren();const visible=items.filter(item=>!item.dismissed_at&&selected(item)&&(filter==='all'||!item.read_at)&&(!query||[...notificationText(item,lang()),item.data?.number||''].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())));
   area.append(e('div',{class:'notification-filters'},...['all','unread'].map(key=>e('button',{type:'button','aria-pressed':String(filter===key),onclick:()=>{filter=key;draw();}},t(key)+(key==='unread'&&unread()?' ('+unread()+')':'')))),e('div',{class:'notification-list-tools'},e('span',{},unread()+' '+t('unread').toLowerCase()),e('button',{type:'button',disabled:!unread(),onclick:safe(async()=>{await api('notification-read-all');items.forEach(item=>item.read_at||=Date.now());await badge();draw();})},t('markRead'))));
   if(!visible.length){area.append(e('div',{class:'notification-empty'},icon('check'),e('h2',{},query?t('noResults'):t(filter==='unread'?'caughtUp':'noUpdates')),query?null:p(t(filter==='unread'?'noUnread':'noHistory'))));return true;}
   let previous='';for(const item of visible){const date=new Intl.DateTimeFormat(appLocale(lang()),{day:'numeric',month:'long',year:'numeric'}).format(new Date(item.created_at));if(date!==previous)area.append(p(date,'notification-date'));previous=date;area.append(card(item));}return true;
  }views.add(draw);draw();
 }
 async function open(id){checkOwner();let item=items.find(row=>row.id===id);if(!item){await load();item=items.find(row=>row.id===id);}if(!item){try{item=(await api('notification-target',{id})).item;items.unshift(item);}catch(error){if(error.code!=='not_found')throw error;await navigate('updates');return;}}
  await openTarget(item);
  try{await api('notification-state',{id:item.id,state:'read'});item.read_at=Date.now();redraw();await badge();}catch(error){if(navigator.onLine)showError(error);}
 }
 async function details(root,item){
  const response=await api('notification-target',{id:item.id}),target=response.target,[title]=notificationText(item,lang());nestedHeading(root,{title,back:()=>navigate('updates')});root.classList.add('notification-detail');
  if(!target){root.append(p(t('unavailableItem'),'muted'),button(t('current'),safe(()=>navigate(item.action==='training'?'training':'nutrition')),'quiet'));return;}
  if(item.type==='plan'){root.append(p(t('publication')+' · '+new Intl.DateTimeFormat(appLocale(lang()),{dateStyle:'medium',timeStyle:'short'}).format(new Date(target.published_at)),'notification-detail-time'),e('h2',{},target.title));if(target.publication_note)root.append(e('blockquote',{class:'notification-coach-note'},e('strong',{},t('changes')),p(target.publication_note)));else root.append(p(t('noPublicationNote'),'muted'));
   const entities=target.kind==='training'?target.plan.routines||[]:target.plan.meals||[];for(const entry of entities)root.append(e('section',{class:'notification-plan-entry'},e('h3',{},entry.name||entry.title||t('plan')),p(target.kind==='training'?(entry.exercises||[]).map(ex=>exerciseName(ex,lang())).filter(Boolean).join(' · '):(entry.ingredients||[]).map(ingredient=>ingredient.food?foodName(ingredient.food,lang()):ingredient.name).filter(Boolean).join(' · '),'muted')));
  }else if(item.type==='schedule'){if(target.fromDate&&target.toDate)root.append(e('section',{class:'notification-plan-entry'},e('h2',{},target.entry?.template?.name||notificationLabel(lang(),'schedule')),p(target.undone?target.toDate+' → '+target.fromDate:target.fromDate+' → '+target.toDate)));else root.append(p(notificationText(item,lang())[1],'muted'));
  }else root.append(p(target.coach_reply||target.coachReply||(target.status?statusText(target.status,lang()):t('pending')),'notification-coach-note'),target.note?p(target.note,'muted'):null);
  root.append(button(t('current'),safe(()=>navigate(item.action==='training'?'training':'nutrition')),''),button(t('contact'),()=>contactSelector(lang()),'quiet'));
  const related=items.filter(row=>row.id!==item.id&&['plan','feedback','request'].includes(row.type)&&Math.abs(row.created_at-item.created_at)<120000);if(related.length)root.append(e('section',{class:'notification-related'},...related.map(row=>card(row,{compact:true}))));
 }
 async function enable(){
  if(!registration||!settings?.pushConfigured)return;errorMessage='';
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();if(permission!=='granted'){errorMessage=t('permissionDenied');return;}
  const bytes=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));
  subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(settings.publicKey)});
  try{await api('push-subscribe',{subscription:subscription.toJSON()});settings.subscribed=true;const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';if(settings.preferences.timeZone!==timeZone)await savePreferences({timeZone});}catch(error){settings.subscribed=false;if(error.code==='push_subscription_in_use')errorMessage=t('subscriptionInUse');else throw error;}
 }
 async function pause(){
  if(!subscription){const reg=await navigator.serviceWorker?.getRegistration('/');subscription=await reg?.pushManager?.getSubscription();}
  if(subscription){await api('push-unsubscribe',{endpoint:subscription.endpoint});if(settings)settings.subscribed=false;try{await subscription.unsubscribe();}finally{subscription=null;}}if(settings)settings.subscribed=false;try{await navigator.clearAppBadge?.();}catch{}
 }
 async function preferences(root){
  root.classList.add('notification-preferences');await getSettings({device:true});
  for(const node of root.querySelectorAll(':scope > .app-page-heading,:scope > .app-breadcrumb'))node.remove();
  const heading=e('div',{}),body=e('div',{});root.append(heading,body);let screen='root',query='',saving=false,deviceBusy=false;
  const enabled=()=>!!(globalThis.Notification&&Notification.permission==='granted'&&subscription&&settings.subscribed);
  async function save(key,value){saving=true;try{await savePreferences({[key]:value});}finally{saving=false;draw();}}
  const time=(key,text)=>e('label',{class:'notification-time-field'},e('span',{},text),e('input',{id:'notification-pref-'+key,type:'time',value:settings.preferences[key],'aria-label':text,onchange:safe(event=>save(key,event.target.value))}));
  const preference=(key,description,sub)=>{const checked=settings.preferences[key],input=e('input',{id:'notification-pref-'+key,type:'checkbox',role:'switch',class:'notification-switch',checked,onchange:safe(()=>save(key,input.checked))}),row=e('div',{class:'notification-pref-row'},e('label',{for:input.id},e('span',{},t(key)),description?p(description):null),input),group=e('div',{'data-preference':key},row);if((checked||query)&&sub)group.append(e('div',{class:'notification-pref-sub'},...sub()));return group;};
  const definitions=[
   {key:'invoices',group:'invoices',hint:'invoicesHint'}, {key:'invoiceEmail',group:'invoices',hint:'invoiceEmailHint',independent:true},
   {key:'checkins',group:'yourCoaching',hint:'checkinsHint',terms:['followup','checkinTime'],sub:()=>[time('checkinTime',t('reminderTime')),preference('followup')]},
   ...['reviews','plans','schedule','account','referrals'].map(key=>({key,group:'yourCoaching',hint:key+'Hint'})),
   ...['workouts','meals','weight','cardio','prs','streaks'].map(key=>({key,group:'optional',hint:key+'Hint',terms:key==='meals'?['breakfast','lunch','dinner']:['reminderTime'],sub:()=>key==='meals'?[time('mealBreakfast',t('breakfast')),time('mealLunch',t('lunch')),time('mealDinner',t('dinner'))]:['workouts','weight','cardio','streaks'].includes(key)?[time(({workouts:'workoutTime',weight:'weightTime',cardio:'cardioTime',streaks:'streakTime'})[key],t('reminderTime'))]:[]})),
   {key:'quiet',group:'timing',hint:'quietHint',terms:['from','until','localTime'],sub:()=>[e('div',{class:'notification-quiet-times'},time('quietStart',t('from')),time('quietEnd',t('until'))),p(t('localTime'),'notification-pref-hint')]},
   {key:'previews',group:'timing',hint:'previewsHint'}
  ];
  const fieldset=definition=>e('fieldset',{class:'notification-controls',disabled:saving||!definition.independent&&!enabled(),'data-push-controls':!definition.independent||null},preference(definition.key,t(definition.hint),definition.sub));
  function show(next){screen=next;query='';draw();document.querySelector('#portal')?.scrollTo?.({top:0});}
  function draw(){if(!root.isConnected)return;const position=document.querySelector('#portal')?.scrollTop||0,focus=document.activeElement?.id,selection=document.activeElement?.selectionStart;
   heading.replaceChildren();body.replaceChildren();nestedHeading(heading,{title:t(screen==='root'?'notifications':screen),trail:[t('settings'),t('notifications'),...(screen==='root'?[]:[t(screen)])],back:screen==='root'?backSettings:()=>show('root'),onTrail:index=>index===0?backSettings():show('root')});
   const search=e('input',{id:'notification-preference-search',type:'search',value:query,placeholder:t('searchPreferences'),'aria-label':t('searchPreferences'),oninput:()=>{query=search.value;draw();}});body.append(e('div',{class:'notification-search'},icon('search'),search));
   if(query){const matches=definitions.filter(definition=>[t(definition.key),t(definition.hint),...(definition.terms||[]).map(t)].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase()));for(const definition of matches)body.append(p(t(definition.group),'notification-pref-caption'),fieldset(definition));if(!matches.length)body.append(p(t('noResults'),'notification-pref-hint'));}
   else if(screen!=='root')body.append(...definitions.filter(definition=>definition.group===screen).map(fieldset));
   else{
    const supported=!!(globalThis.Notification&&registration?.pushManager),blocked=supported&&Notification.permission==='denied',on=enabled(),toggle=e('input',{id:'notification-push',type:'checkbox',role:'switch',class:'notification-switch',checked:on,disabled:deviceBusy||!supported||blocked||!settings.pushConfigured,'aria-label':t('push'),onchange:safe(async()=>{deviceBusy=true;toggle.disabled=true;for(const controls of body.querySelectorAll('[data-push-controls]'))controls.disabled=true;try{if(toggle.checked)await enable();else await pause();}finally{deviceBusy=false;draw();}})});
    body.append(e('section',{class:'notification-device'},e('div',{class:'notification-pref-row notification-push-master'},e('label',{for:toggle.id},e('span',{},t('push')),p(t(on?'on':'off'))),toggle),e('div',{class:'notification-device-title'},e('strong',{},t('deviceHeading'))),p(!settings.pushConfigured?t('notConfigured'):t(on?'enabledHint':blocked?'blockedHint':!supported?'unavailableHint':'notEnabled'))));
    if(on)body.append(button(t('test'),safe(async()=>api('push-test',{endpoint:subscription.endpoint,language:lang()})),'quiet'));
    if(errorMessage){body.append(p(errorMessage,'notice error'));if(errorMessage===t('subscriptionInUse'))body.append(button(t('resetDevice'),safe(async()=>{if(subscription)await subscription.unsubscribe();subscription=null;await enable();draw();}),'quiet'));}
    body.append(e('section',{class:'notification-pref-group'},e('h2',{},t('timing')),...definitions.filter(definition=>definition.group==='timing').map(fieldset)));
    body.append(...['invoices','yourCoaching','optional'].map(key=>{const row=settingsRow(t(key),()=>show(key),{name:key==='invoices'?'document':'bell'});if(!on)row.classList.add('notification-submenu-muted');return row;}),p(t('available'),'notification-pref-hint'));
   }
   if(document.querySelector('#portal'))document.querySelector('#portal').scrollTop=position;
   if(focus){const node=document.getElementById(focus);node?.focus({preventScroll:true});if(node?.type==='search'&&selection!==null)node.setSelectionRange(selection,selection);}
  }draw();
 }
 return {home,updates,details,preferences,open,pause,unread,dispose(){items=[];settings=null;owner=null;views.clear();},refresh:load};
}
