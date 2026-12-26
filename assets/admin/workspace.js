import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {inviteApplication,declineApplication,deleteApplication,applicationDecision} from './application-actions.js';
import {icon as settingsIcon} from './icons.js';
import {adminText as t} from './text.js';
import {subscribeLanguage,getLanguage,localeFor} from '../i18n/core.js';
import {renderCancellationFollowups} from './cancellation-emails.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {icon} from './icons.js';
import {destinations,quickFind,taskQueue} from './workspace-data.js';
import {followup,completeFollowup,snooze,guarded} from './workspace-tools.js';
import {designOnly} from './capabilities.js';
import {sendNumberVerification,sendPortalCode} from './applicants.js';
import {sendManualCode,sendManualCheckin} from './manual-whatsapp.js';
import {onboardingState,recentViewLabel} from './ux-state.js';
import {draftStore} from '../planner/drafts.js';
import {bindMainTabShortcuts} from './shortcuts.js';
import {editReminder,reminderQuickActions,moveReminder} from './reminders.js';

export function unavailable(id) {
 const item=designOnly.find(row=>row.id===id);
 if(['onboarding-note','publication-note','document-message'].includes(id))return e('label',{class:'field design-only-control'},item.label,e('textarea',{disabled:true,rows:2,'aria-label':item.label,title:item.reason,placeholder:_mgAdminText('Not available yet')}));
 const control=button(item.label,()=>{},'quiet design-only');control.disabled=true;control.title=item.reason;
 return e('span',{class:'design-only-control'},control,e('small',{class:'muted'},_mgAdminText('Not available yet')));
}
export async function loadWorkspaceStyles(){
 for(const href of ['/assets/admin/design/styles.css','/assets/admin/design/workflows.css','/assets/admin/design/workspace.css','/assets/admin/workspace.css','/assets/admin/reminders.css','/assets/admin/applications.css','/assets/planner/nutrition/nutrition.css','/assets/planner/nutrition/addendum.css']){if([...document.querySelectorAll('link[href]')].some(link=>new URL(link.href,document.baseURI).pathname===href))continue;
  await new Promise((resolve,reject)=>{const link=e('link',{rel:'stylesheet',href});link.onload=resolve;link.onerror=()=>reject(new Error(_mgText("Workspace styles could not be loaded. Refresh to retry.")));document.head.append(link);});
 }
}
export function mountWorkspace({shell,sidebar,main,content,nav,footer,getContext,signOut,session}) {
 let page={view:'overview'},recent=[],activeSearch=null,focusMode=false;
 const positions=new Map(),canonical=value=>{const out={...value};if(out.view==='client'){out.tab||='overview';if(out.tab==='plans'){out.kind||='nutrition';out.planTab||='editor';}}return out;},routeKey=value=>new URLSearchParams(Object.entries(canonical(value)).filter(([,v])=>v!=null).sort()).toString();
 try{recent=JSON.parse(sessionStorage.getItem('mg_admin_recent')||'[]');}catch{}
 const staticLabels=[];
 const brand=e('div',{class:'brand'},e('img',{src:'/assets/mg-monogram.svg',alt:_mgAdminText('MG')}),e('div',{},e('strong',{},_mgAdminText('MG Coaching')),e('small',{},t('Coach workspace'))));
 const shortcut=button('',()=>search(),'search-shortcut');shortcut.setAttribute('aria-label',t('Quick Find'));shortcut.append(icon('search'),e('span',{},t('Quick Find')),e('kbd',{},/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K'));
 const recentNode=e('div',{class:'workspace-recent'}),bread=e('div',{class:'workspace-breadcrumbs'}),focus=button(t('Toggle navigation'),()=>{focusMode=!focusMode;shell.classList.toggle('focus',focusMode);},'icon quiet');focus.setAttribute('aria-label',t('Toggle navigation'));focus.replaceChildren(icon('overview'));
 const refresh=button(t('Refresh'),()=>getContext().refresh({fresh:true}),'quiet'),refs=button(t('References'),()=>workspace.references?.toggle(),'quiet');
 refs.setAttribute('aria-expanded','false');
 const top=e('header',{class:'topbar workspace-topbar'},e('div',{class:'row'},focus,bread),e('div',{class:'row'},refs,refresh));
 const panes=e('div',{class:'workspace-panes'}),stage=e('div',{class:'workspace-stage',id:'workspace-content',tabindex:-1});content.replaceWith(panes);stage.append(content);panes.append(stage);main.prepend(top);
 sidebar.replaceChildren(brand,shortcut,nav,recentNode,footer);footer.classList.add('sidebar-bottom');
 for(const [node,label]of [[brand.querySelector('small'),'Coach workspace'],[shortcut.querySelector('span'),'Quick Find'],[refs,'References'],[refresh,'Refresh']])staticLabels.push([node,label]);
 const titleRow=e('div',{class:'coach'},e('span',{class:'avatar'},_mgAdminText('MG')),e('div',{},_mgAdminText('Milan Grubor'),e('small',{},_mgText("Admin"))));
 const settingsMenu=e('div',{class:'workspace-account-menu',hidden:true}),closeSettings=()=>{settingsMenu.hidden=true;settingsToggle.setAttribute('aria-expanded','false');},settingsToggle=button('',()=>{settingsMenu.hidden=!settingsMenu.hidden;settingsToggle.setAttribute('aria-expanded',String(!settingsMenu.hidden));},'icon quiet workspace-settings-toggle');settingsToggle.setAttribute('aria-label',t('Settings'));settingsToggle.setAttribute('aria-expanded','false');settingsToggle.append(settingsIcon('settings'));
 const settingsAction=button(t('Settings'),()=>{closeSettings();getContext().go({view:'settings'});},'quiet'),signOutLabel=e('span',{},t('Sign out'));settingsMenu.append(settingsAction,button([settingsIcon('logout'),signOutLabel],()=>signOut(),'danger workspace-signout'));staticLabels.push([settingsAction,'Settings'],[signOutLabel,'Sign out']);
 footer.replaceChildren(settingsToggle,session,titleRow,settingsMenu);
 const dismissSettings=event=>{if(!footer.contains(event.target))closeSettings();};document.addEventListener('pointerdown',dismissSettings);

 const mainTabShortcuts=bindMainTabShortcuts({document,tabs:()=>[...nav.querySelectorAll('.management-nav-item'),footer.firstChild]});
 const languageUnsubscribe=subscribeLanguage(()=>{for(const [node,label]of staticLabels)if(node)node.textContent=t(label);shortcut.setAttribute('aria-label',t('Quick Find'));focus.setAttribute('aria-label',t('Toggle navigation'));settingsToggle.setAttribute('aria-label',t('Settings'));redraw();});
 nav.classList.add('workspace-nav');sidebar.classList.add('sidebar');shell.classList.add('shell');main.classList.add('main');content.classList.add('workspace-live-content');
 function redraw(){
  const ctx=getContext(),queue=taskQueue(ctx),counts={inbox:ctx.inboxCounts?.total??(ctx.applicants||[]).filter(row=>!['contacted','archived','deleted'].includes(row.review_status)).length,reminders:queue.filter(t=>t.kind==='Reminders'&&!t.done&&!t.snoozed).length,overview:queue.filter(t=>!t.done&&!t.snoozed&&t.owner==='coach').length,checkins:ctx.checkinData.checkins.filter(x=>!x.reviewed_at).length,requests:ctx.planReviews.length,onboarding:ctx.clients.filter(c=>c.lifecycle==='onboarding'||!c.contract).length};nav.replaceChildren();
  for(const [view,label,glyph]of destinations){if(view==='checkins')nav.append(e('span',{class:'nav-section'},t('Coaching')));if(view==='plans')nav.append(e('span',{class:'nav-section'},t('Manage')));const link=button('',()=>ctx.go({view}),'management-nav-item');link.setAttribute('title',t(label));link.setAttribute('aria-label',t(label));link.append(icon(glyph),e('span',{},t(label)));if(counts[view])link.append(e('span',{class:'count'},counts[view]));if(page.view===view||page.view==='client'&&view==='clients'||['applications','applicant'].includes(page.view)&&view==='inbox')link.setAttribute('aria-current','page');nav.append(link);}
  mainTabShortcuts.refresh();
  bread.replaceChildren(button(t('Workspace'),()=>ctx.go({view:'overview'}),'textbutton'));const client=ctx.clients.find(c=>c.id===page.id);bread.append(e('span',{},' / '),e('span',{},page.view==='client'?client?.name||t('Client'):page.view==='applicant'?t('First conversation'):t(destinations.find(d=>d[0]===page.view)?.[1]||'Settings')));
  refs.hidden=!(page.view==='client'||page.view==='checkins');refresh.disabled=!!ctx.refreshing;
  recentNode.replaceChildren();if(recent.length){recentNode.append(e('span',{class:'nav-section'},t('Recent views')));for(const row of recent)recentNode.append(button(recentViewLabel(row.page,ctx.clients.find(c=>c.id===row.page.id),ctx.checkinData.checkins.find(c=>c.submission_id===row.page.id)),()=>ctx.go(row.page),'recent-work-link'));}
 }
 function remember(next){
  positions.set(routeKey(page),{scroll:stage.scrollTop});page={...next};
  const ctx=getContext(),c=ctx.clients.find(c=>c.id===next.id);if(['client','checkins','applicant'].includes(next.view)&&!(next.view==='checkins'&&!next.id)){
   const checkin=ctx.checkinData.checkins.find(row=>row.submission_id===next.id);const label=next.view==='checkins'&&checkin?checkin.name+' · Check-in':c?c.name+' · '+(next.planTab==='portal'?'App access':(next.planTab&&next.planTab!=='editor'?next.planTab:next.kind||next.tab||'Overview').replace(/^./,x=>x.toUpperCase())):next.view==='checkins'?'Check-in review':'First conversation';
   recent=recent.filter(row=>routeKey(row.page)!==routeKey(next));recent.unshift({page:canonical(next),label});try{sessionStorage.setItem('mg_admin_recent',JSON.stringify(recent));}catch{}
  }
  redraw();
 }
 function search(){
  if(activeSearch?.open){activeSearch.querySelector('input').focus();return;}
  const dialog=e('dialog',{class:'admin-dialog quick-find', 'aria-labelledby':'quick-find-title'}),input=e('input',{type:'search',placeholder:t('Client, activity or tool…'),'aria-label':t('Quick Find'),role:'combobox','aria-expanded':'true','aria-controls':'quick-find-results','aria-autocomplete':'list'}),list=e('div',{id:'quick-find-results',role:'listbox','aria-label':t('Search results')});let selected=0,rows=[];
  const select=idx=>{selected=Math.max(0,Math.min(rows.length-1,idx));for(const [i,node]of [...list.children].entries())node.setAttribute('aria-selected',String(i===selected));if(rows.length){input.setAttribute('aria-activedescendant','quick-result-'+selected);list.children[selected]?.scrollIntoView({block:'nearest'});}else input.removeAttribute('aria-activedescendant');};
  const pick=row=>{dialog.close();getContext().go(row.route);};
  const update=()=>{rows=quickFind(getContext(),input.value);list.replaceChildren();for(const [i,row]of rows.entries()){const item=button('',()=>pick(row),'quick-result');item.id='quick-result-'+i;item.setAttribute('role','option');item.append(e('strong',{},row.label),e('small',{},row.detail));list.append(item);}if(!rows.length)list.append(p(t('No matching clients or tools.'),'empty-state'));select(0);};
  input.addEventListener('input',update);input.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dialog.close();return;}if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();select(selected+(event.key==='ArrowDown'?1:-1));}else if(event.key==='Enter'&&rows[selected]){event.preventDefault();pick(rows[selected]);}});
  const close=button(_mgAdminText('Close'),()=>dialog.close(),'quiet');dialog.append(e('div',{class:'quick-heading'},e('h2',{id:'quick-find-title'},_mgAdminText('Quick Find')),close),input,list,e('small',{class:'muted'},_mgAdminText('↑ ↓ to choose · Enter to open · Esc to close')));document.body.append(dialog);activeSearch=dialog;dialog.addEventListener('close',()=>{dialog.remove();activeSearch=null;shortcut.focus();},{once:true});update();dialog.showModal();input.focus();
 }
 const keydown=event=>{if(event.key==='Escape')closeSettings();if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();search();}else if(event.key==='/'&&!event.metaKey&&!event.ctrlKey&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)){const query=content.querySelector('[data-desk-search]');if(query){event.preventDefault();query.focus();}}};document.addEventListener('keydown',keydown);
 const workspace={get page(){return page;},get recent(){return recent;},stage,panes,refsButton:refs,redraw,remember,restoreScroll:()=>{stage.scrollTop=positions.get(routeKey(page))?.scroll||0;},search,references:null,dispose(){languageUnsubscribe();mainTabShortcuts.dispose();document.removeEventListener('pointerdown',dismissSettings);document.removeEventListener('keydown',keydown);activeSearch?.close();workspace.references?.dispose();recent=[];positions.clear();}};return workspace;
}

export function renderDesk(ctx,page={}) {
 const all=taskQueue(ctx),root=ctx.content,state=ctx.workspaceState.desk??={owner:'coach',kind:'All work',query:'',task:null,sort:'Priority'};
 if(page.kind)state.kind=page.kind;const active=all.filter(t=>!t.done&&!t.snoozed),metrics=e('div',{class:'metrics'});
 for(const [label,value]of [['With you',active.filter(t=>t.owner==='coach').length],['With clients',active.filter(t=>t.owner==='client').length],['Check-ins',active.filter(t=>t.kind==='Check-ins'&&t.owner==='coach').length],['Active clients',ctx.clients.filter(c=>c.lifecycle==='active').length]])metrics.append(e('div',{class:'metric'},e('span',{},t(label)),e('strong',{},value)));
 root.classList.add('workspace-desk-page');root.append(e('div',{class:'heading'},e('div',{},e('span',{class:'eyebrow'},new Intl.DateTimeFormat(localeFor(getLanguage()),{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Berlin'}).format(new Date())),e('h1',{},t('Work desk')),p(_mgAdminText('Your coaching work, together.'),'muted')),e('div',{class:'row'},button(_mgAdminText('Review check-ins'),()=>ctx.go({view:'checkins'})),button(_mgAdminText('Invite client'),ctx.invite,'primary'))));
 const bar=e('div',{class:'desk-title'}),owners=e('div',{class:'segment'}),kinds=e('select',{'aria-label':_mgAdminText('Type of work')},...['All work',...new Set(all.map(t=>t.kind))].map(kind=>e('option',{value:kind},t(kind)))),query=e('input',{type:'search',value:state.query,placeholder:_mgAdminText('Find work or client…'),'aria-label':_mgAdminText('Find work'),'data-desk-search':true}),sort=e('select',{'aria-label':_mgAdminText('Sort work')},e('option',{value:'Priority'},_mgAdminText('Oldest first')),e('option',{value:'Client'},_mgAdminText('Client name')));
 kinds.value=state.kind;sort.value=state.sort;bar.append(owners);
 const list=e('div',{class:'queue-list',tabindex:0,'aria-label':_mgAdminText('Work queue')}),preview=e('section',{class:'review workspace-task-preview','aria-label':_mgAdminText('Selected work')}),queue=e('section',{class:'desk-queue'},bar,e('div',{class:'queue-toolbar'},query,kinds,sort),list),rail=e('aside',{class:'desk-rail','aria-label':_mgAdminText('Today and recent work')}),layout=e('div',{class:'desk-main-layout'},queue,rail);
 const today=e('section',{},e('h2',{},_mgAdminText('Today'))),date=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}),appointments=ctx.applicants.filter(row=>row.booking_state==='confirmed'&&row.appointment_at&&new Date(row.appointment_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})===date);for(const row of appointments)today.append(button([dateTime(row.appointment_at),' · ',row.name],()=>ctx.go({view:'inbox',tab:'applications',id:row.id}),'rail-link'));if(!appointments.length)today.append(p(_mgAdminText('No first conversations scheduled.'),'muted'));rail.append(today);
 const resume=e('section',{},e('h2',{},_mgAdminText('Continue working'))),recent=ctx.workspace.recent.filter(row=>row.page.tab==='plans');for(const row of recent.slice(0,4))resume.append(button(recentViewLabel(row.page,ctx.clients.find(c=>c.id===row.page.id)),()=>ctx.go(row.page),'rail-link'));if(!recent.length)resume.append(p(_mgAdminText('Your recent plan work appears here.'),'muted'));rail.append(resume);const starting=e('section',{},e('h2',{},_mgAdminText('Onboarding')));for(const c of ctx.clients.filter(c=>c.lifecycle==='onboarding').slice(0,5))starting.append(e('button',{class:'rail-link',type:'button',onclick:()=>ctx.go(onboardingState(c).route)},e('strong',{},c.name),e('small',{},onboardingState(c).label)));if(!starting.querySelector('button'))starting.append(p(_mgAdminText('No clients onboarding.'),'muted'));rail.append(starting);
 root.append(layout,e('div',{class:'workspace-future-tools'},button(_mgAdminText('Add reminder'),guarded(ctx,()=>editReminder(ctx))),button(_mgAdminText('Add general follow-up'),guarded(ctx,()=>followup(ctx))),unavailable('messages')));
 let visible=[];
 function select(task){if(state.task===task.id&&preview.isConnected){state.task=null;preview.remove();return;}state.task=task.id;list.querySelector('[data-task-id="'+CSS.escape(task.id)+'"]')?.after(preview);for(const row of list.querySelectorAll('[data-task-id]'))row.setAttribute('aria-pressed',String(row.dataset.taskId===task.id));preview.replaceChildren(e('div',{class:'review-head'},e('span',{class:'eyebrow'},t(task.kind)),e('h2',{},task.title),p(task.name,'muted')),e('div',{class:'review-body stack'},p(task.summary),task.done?p(task.reminderItem?(task.reminderItem.status==='done'?_mgText("Done"):_mgText("Skipped")):_mgText("Reviewed"),'status-success'):null),e('div',{class:'review-foot'},button(_mgAdminText('Open client'),()=>ctx.go({view:'client',id:task.clientId}),'quiet'),button(t(task.document?'View document':'Open '+(task.kind==='Billing'?'billing':task.kind==='Plan requests'?'request':'work')),()=>task.document?ctx.preview(task.document):ctx.go(task.route),'primary')));const foot=preview.lastChild;
  if(task.kind==='Inbox'){const applicant=(ctx.applicants||[]).find(row=>task.id==='applicant:'+row.id);if(applicant){foot.append(button(_mgText("Invite to coaching"),guarded(ctx,()=>inviteApplication(ctx,applicant))),button(_mgText("Do not invite"),guarded(ctx,()=>declineApplication(ctx,applicant)),'quiet'),button(_mgText("Delete"),guarded(ctx,()=>deleteApplication(ctx,applicant)),'danger'));}}
  if(task.manual){foot.lastChild.remove();foot.append(button(_mgAdminText('Edit follow-up'),guarded(ctx,()=>followup(ctx,task.manual))),button(task.done?_mgText("Reopen"):_mgText("Complete"),guarded(ctx,()=>completeFollowup(ctx,task.manual))));}
  if(task.reminderItem){foot.lastChild.remove();foot.append(reminderQuickActions(ctx,task.reminderItem),button(_mgAdminText('Edit schedule'),guarded(ctx,()=>editReminder(ctx,{rule:task.reminderRule}))));if(!task.done)foot.append(button(_mgAdminText('Move reminder'),guarded(ctx,()=>moveReminder(ctx,task.reminderItem,'reschedule'))));}
  if(!task.done&&!task.reminderItem)foot.append(button(task.snoozed?_mgText("Restore now"):_mgText("Snooze"),guarded(ctx,()=>snooze(ctx,task,task.snoozed))));
  if(!task.clientId)foot.firstChild.remove();if(task.document&&!task.done)foot.prepend(button(_mgAdminText('Mark reviewed'),()=>ctx.mutate('admin/document-reviewed',{id:task.document.id},_mgText("Document marked as reviewed.")).catch(()=>{})));
  const c=ctx.clients.find(c=>c.id===task.clientId);if(task.action==='verify')foot.prepend(button(_mgAdminText('Copy WhatsApp verification link'),()=>sendNumberVerification(ctx,c.id)));if(task.action==='setup')foot.prepend(button(_mgAdminText('Copy WhatsApp setup code'),()=>sendPortalCode(ctx,task.subjectId)));if(task.action==='download')foot.prepend(button(_mgAdminText('Create code and send'),()=>sendManualCode(ctx,task.subjectId)));if(task.action==='checkin-message')foot.prepend(button(_mgAdminText('Send on WhatsApp'),()=>sendManualCheckin(ctx,task.subjectId)));
 }
 function draw(){
  owners.replaceChildren();for(const [owner,label]of [['coach','With you'],['reminders','Reminders'],['client','With clients'],['done','Completed'],['snoozed','Snoozed']]){const count=all.filter(t=>owner==='done'?t.done:owner==='snoozed'?t.snoozed:!t.done&&!t.snoozed&&(owner==='reminders'?t.kind==='Reminders':t.owner===owner)).length,b=button(t(label)+' '+count,()=>{state.owner=owner;draw();});b.setAttribute('aria-pressed',String(state.owner===owner));owners.append(b);}
  visible=all.filter(t=>state.owner==='done'?t.done:state.owner==='snoozed'?t.snoozed:!t.done&&!t.snoozed&&(state.owner==='reminders'?t.kind==='Reminders':t.owner===state.owner)).filter(t=>state.kind==='All work'||t.kind===state.kind).filter(t=>(t.title+' '+t.name+' '+t.summary).toLowerCase().includes(state.query.toLowerCase()));if(state.sort==='Client')visible.sort((a,b)=>a.name.localeCompare(b.name));list.replaceChildren();
  for(const task of visible){const row=button('',()=>select(task),'task');row.setAttribute('aria-label',task.name+' · '+task.title);row.dataset.taskId=task.id;row.append(icon(task.kind==='Billing'?'payments':task.kind==='Check-ins'?'checkins':task.kind==='Reminders'?'reminders':'document'),e('div',{class:'task-main'},e('strong',{},task.name),e('span',{},task.title),e('small',{},task.summary),task.appointmentAt?e('small',{},_mgFormat('Appointment: {value1}',{value1:dateTime(task.appointmentAt)})):null,task.stamp?e('small',{},_mgFormat(task.kind==='Reminders'||task.manual?'Due {value1}':task.stamp>Date.now()?'Scheduled for {value1}':'Waiting since {value1}',{value1:dateTime(task.stamp)})):null,task.responseHours&&task.stamp?e('small',{class:'task-deadline'},_mgFormat('Reply deadline {value1}',{value1:dateTime(task.stamp+task.responseHours*3600000)})):null),e('span',{class:'badge'},t(task.kind)));list.append(e('div',{class:'task-stack'},row,task.reminderItem?reminderQuickActions(ctx,task.reminderItem,{compact:true}):null));}
  const selected=visible.find(t=>t.id===state.task);if(selected)select(selected);else if(!visible.length)list.append(p(_mgAdminText('Nothing waiting here.'),'empty-state'));
 }
 query.addEventListener('input',()=>{state.query=query.value;draw();});kinds.addEventListener('change',()=>{state.kind=kinds.value;draw();});sort.addEventListener('change',()=>{state.sort=sort.value;draw();});list.addEventListener('keydown',event=>{if(!['j','k','ArrowDown','ArrowUp'].includes(event.key)||!visible.length)return;event.preventDefault();const index=visible.findIndex(t=>t.id===state.task),next=visible[Math.max(0,Math.min(visible.length-1,index+(['j','ArrowDown'].includes(event.key)?1:-1)))];select(next);list.querySelector('[data-task-id="'+CSS.escape(next.id)+'"]')?.focus();});draw();
}

export function renderRequestsPage(ctx) {
 const root=ctx.content;root.append(e('div',{class:'heading'},e('div',{},e('h1',{},_mgAdminText('Requests')),p(_mgAdminText('Review the request, adjust the draft, then publish.'),'muted'))));
 const rows=taskQueue(ctx).filter(row=>row.kind==='Plan requests');for(const task of rows)root.append(e('section',{class:'panel request-row'},e('div',{},e('span',{class:'eyebrow'},task.name),e('h2',{},task.title),p(task.summary,'muted')),button(_mgAdminText('Review in editor'),()=>ctx.go(task.route),'primary')));if(!rows.length)root.append(p(_mgAdminText('No plan changes are waiting for review.'),'empty-state'));
 root.append(e('section',{class:'panel panelbody'},e('h2',{},_mgAdminText('Billing requests')),p(_mgAdminText('Review pauses, cancellations and recorded withdrawals.'),'muted'),button(_mgAdminText('Review billing requests'),()=>ctx.go({view:'payments',tab:'requests'}))));
 renderCancellationFollowups(ctx,root);
}

export function renderProgrammes(ctx) {
 const root=ctx.content;root.append(e('div',{class:'heading'},e('div',{},e('h1',{},_mgAdminText('Programmes')),p(_mgAdminText('Prepare or update a client’s issued plans.'),'muted')),button(_mgAdminText('Plan library'),()=>ctx.go({view:'plans'}))));
 const input=e('input',{type:'search','aria-label':t('Find programme or client'),placeholder:t('Find programme or client')}),list=e('div',{class:'programme-grid'}),drafts=draftStore();root.append(input,list);
 const draw=()=>{list.replaceChildren();const query=input.value.trim().toLocaleLowerCase();for(const client of ctx.clients.filter(c=>c.lifecycle!=='left')){
  const versions=client.publishedPlans||[],working=['training','nutrition'].map(kind=>({kind,draft:drafts.load(client.id,kind),version:versions.find(v=>v.kind===kind)}));
  const search=[client.name,client.email,...versions.map(v=>v.title),...working.map(row=>row.draft?.plan.title||'')].join(' ').toLocaleLowerCase();if(!search.includes(query))continue;
  const card=e('section',{class:'panel panelbody'},e('h2',{},client.name),p(client.email,'muted'));
  for(const {kind,draft,version}of working){const pending=(ctx.planReviews||[]).filter(row=>row.client_id===client.id&&row.kind===kind).length,section=e('div',{class:'programme-plan'},e('strong',{},t(kind==='training'?'Training':'Nutrition')),p(version?version.title+' · v'+version.sequence:t('Not published'),'muted'));
   if(version)section.append(p(_mgFormat('Last published {value1}',{value1:dateTime(version.published_at)}),'muted'));
   if(draft)section.append(p(_mgFormat('Local draft: {value1}',{value1:draft.plan.title}),'status-pending'));
   if(pending)section.append(p(_mgFormat('{value1} changes awaiting review',{value1:pending}),'status-pending'));
   section.append(e('div',{class:'row wrap'},button(t(version?'Edit plan':'Prepare plan'),()=>ctx.go({view:'client',id:client.id,tab:'plans',kind})),...(version?[button(t('Versions'),()=>ctx.go({view:'client',id:client.id,tab:'plans',kind,planTab:'versions'}),'quiet')]:[])));card.append(section);
  }list.append(card);
 }if(!list.childElementCount)list.append(p(t('No matching plans or clients.'),'empty-state'));};input.addEventListener('input',draw);draw();
}
