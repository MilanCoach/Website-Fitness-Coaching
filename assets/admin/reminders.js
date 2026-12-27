import {editCoachTask} from './task-editor.js';
import {coachText as c} from './coach-copy.js';
import {reminderTiming,reminderSchedule,reminderTrigger} from './reminder-locale.js';
import {adminText as _mgText, adminText as t, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {REMINDER_TRIGGERS,reminderLocalParts,reminderTimestamp,reminderAfterDays,reminderEnd,whatsappWebLink,clientReminderConfig} from '../coaching/reminder-model.js';

const records=ctx=>ctx.workspaceRecords?.reminders||{rules:[],items:[],templates:[]};
const run=(ctx,fn)=>async event=>{const control=event?.currentTarget;if(control?.disabled)return;if(control)control.disabled=true;try{await fn();}catch(error){ctx.error(error);}finally{if(control)control.disabled=false;}};
const initials=name=>(name||'').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('');
const activeClient=client=>client&&client.lifecycle!=='left';
const dueAt=item=>Math.max(item.due_at,item.snoozed_until||0);
const when=at=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Berlin'}).format(new Date(at));

export function whatsappReminderLink(client){
 const href=whatsappWebLink(client?.whatsapp_phone);
 if(!href)return e('span',{class:'reminder-no-phone'},_mgAdminText('No WhatsApp number'));
 return e('a',{href,target:'_blank',rel:'noopener noreferrer',class:'button secondary reminder-whatsapp','aria-label':'WhatsApp '+client.name},_mgAdminText('WhatsApp'));
}
export async function reminderAction(ctx,item,action,at){
 if(item.followup){const row=item.followup;if(['snooze','restore'].includes(action)){const old=ctx.workspaceRecords?.snoozes?.find(value=>value.task_id==='followup:'+row.id);return ctx.mutate('admin/plans/task-snooze',{taskId:'followup:'+row.id,revision:old?.revision||0,untilAt:action==='restore'?0:at},t('Reminder moved.'));}return ctx.mutate('admin/plans/followup-save',{id:row.id,revision:row.revision,title:row.title,clientId:row.client_id,dueAt:at??row.due_at,completed:action==='done'||action==='skip',skipped:action==='skip'},action==='done'?t('Reminder marked as done.'):action==='skip'?t('Reminder skipped.'):action==='reopen'?t('Reminder reopened.'):t('Reminder moved.'));}
 return ctx.mutate('admin/plans/reminder-item',{id:item.id,revision:item.revision,action,...(at===undefined?{}:{at})},action==='done'?_mgText("Reminder marked as done."):action==='skip'?_mgText("Reminder skipped."):action==='reopen'?_mgText("Reminder reopened."):_mgText("Reminder moved."));
}
export async function moveReminder(ctx,item,action='snooze'){
 const initial=reminderLocalParts(reminderAfterDays(Date.now(),1,'09:00'));
 return ctx.dialog(action==='snooze'?_mgText("Snooze reminder"):_mgText("Move this reminder"),_mgText("Choose when to return to this reminder. Times are Europe/Berlin.")+(action==='reschedule'?' '+t('Changes apply to this occurrence only.') : ''),[
  {name:'date',label:_mgText("Date"),type:'date',value:initial.date},
  {name:'time',label:_mgText("Time"),type:'time',value:initial.time}
 ],_mgText("Save"),values=>reminderAction(ctx,item,action,reminderTimestamp(values.date,values.time)));
}

export function reminderQuickActions(ctx,item,{compact=false}={}){
 const client=ctx.clients.find(c=>c.id===item.client_id),controls=e('div',{class:'reminder-actions'});
 if(activeClient(client))controls.append(whatsappReminderLink(client));
 if(item.status==='pending'){
  controls.append(button(_mgAdminText('Done'),run(ctx,()=>reminderAction(ctx,item,'done')),'primary'));
  if(!compact)controls.append(item.snoozed_until>Date.now()?button(_mgAdminText('Restore now'),run(ctx,()=>reminderAction(ctx,item,'restore')),'quiet'):button(_mgAdminText('Snooze'),run(ctx,()=>moveReminder(ctx,item)),'quiet'));
 }else controls.append(button(_mgAdminText('Undo'),run(ctx,()=>reminderAction(ctx,item,'reopen')),'quiet'));
 return controls;
}

export function editReminder(ctx,options={}){return editCoachTask(ctx,options);}
export async function editReminderOccurrence(ctx,item,rule){
 const choice=await ctx.dialog(t('Modify'),'', [{name:'scope',label:t('Action'),type:'select',options:[{value:'occurrence',label:t('Review this occurrence')},{value:'rule',label:t('Edit recurring rule')}]}],t('Continue'));
 if(!choice)return;if(choice.scope==='occurrence')return moveReminder(ctx,item,'reschedule');
 if(await ctx.confirmPanel(t('Edit recurring rule'),p(t('Changes apply to future occurrences.')),t('Continue')))return editReminder(ctx,rule?{rule}:{followup:item.followup});
}


function reminderCard(ctx,item,{showClient=false}={}){
 const data=records(ctx),rule=data.rules.find(r=>r.id===item.rule_id),client=ctx.clients.find(c=>c.id===item.client_id);
 const card=e('article',{class:'reminder-card coach-reminder-row','data-reminder-id':item.id}),text=e('div',{class:'coach-reminder-text'},showClient?e('span',{class:'eyebrow'},client?.name||c('General task')):null,e('h3',{},item.title));
 if(item.note)text.append(p(item.note,'reminder-note'));if(item.source?.route)text.append(button(item.source.label||t('View context'),()=>ctx.go(item.source.route),'textbutton reminder-context-link'));
 text.append(p(item.paused?t('Paused'):item.status==='pending'?_mgFormat('Due {value1}',{value1:when(dueAt(item))}):(item.status==='done'?t('Done'):t('Skipped'))+' · '+when(item.completed_at),'reminder-timing'));
 const actions=item.paused?e('div',{class:'reminder-actions'}):reminderQuickActions(ctx,item);if(item.paused){actions.append(button(c('Enable'),run(ctx,()=>item.followup?ctx.mutate('admin/plans/followup-save',{id:item.followup.id,revision:item.followup.revision,title:item.title,dueAt:item.due_at,enabled:true},t('Reminder enabled.')):ruleToggle(ctx,client,item.rule,true)),'primary'));}if(item.status==='pending'&&!item.paused)actions.append(button(_mgAdminText('Skip this time'),run(ctx,()=>reminderAction(ctx,item,'skip')),'quiet'));
 if(rule||item.rule)actions.append(button(t('Modify'),run(ctx,()=>editReminderOccurrence(ctx,item,rule||item.rule)),'quiet'));
 if(item.followup)actions.append(button(t('Modify'),run(ctx,()=>editReminderOccurrence(ctx,{...item,followup:(ctx.workspaceRecords?.followups||[]).find(row=>row.series_id===item.followup.series_id&&!row.completed_at)||item.followup},null)),'quiet'));
 card.append(text,actions);return card;
}

function settingsToggle(ctx,label,checked,change){
 const input=e('input',{type:'checkbox',role:'switch','aria-label':label});input.checked=checked;
 const control=e('label',{class:'reminder-switch'},input,e('span',{'aria-hidden':'true'}));
 input.addEventListener('change',async()=>{input.disabled=true;try{await change(input.checked);}catch(error){input.checked=checked;ctx.error(error);}finally{input.disabled=false;}});return control;
}
function timingLabel(config){
 return config.trigger==='date'&&[7,14,21,28].includes(config.intervalDays)?{7:_mgText("Every week"),14:_mgText("Every two weeks"),21:_mgText("Every three weeks"),28:_mgText("Every four weeks")}[config.intervalDays]:reminderTiming(config);
}
function ruleToggle(ctx,client,rule,enabled){return ctx.mutate('admin/plans/reminder-rule-save',{id:rule.id,clientId:client.id,revision:rule.revision,title:rule.title,note:rule.note,config:rule.config,enabled},enabled?_mgText("Reminder enabled."):_mgText("Reminder paused."));}
function templateToggle(ctx,template,standard){return ctx.mutate('admin/plans/reminder-template-save',{...template,standard},_mgText("Standard reminders updated for new clients."));}
function templateSettingsRow(ctx,template){
 const edit=button(timingLabel(template.config),run(ctx,()=>editReminder(ctx,{template,templateMode:true})),'quiet reminder-timing-button');edit.setAttribute('aria-label',_mgFormat("Edit template {value1}", {value1: template.title}));
 return e('div',{class:'reminder-settings-row','data-template-id':template.id},settingsToggle(ctx,_mgFormat('Include {title} for new clients',{title:template.title}),!!template.standard,standard=>templateToggle(ctx,template,standard)),e('div',{class:'reminder-settings-main'},e('h3',{},template.title)),edit);
}

export function renderClientReminders(ctx,client,root){
 const data=records(ctx),rules=data.rules.filter(r=>r.client_id===client.id).toSorted((a,b)=>{const rank=r=>{const index=data.templates.findIndex(t=>t.id===r.template_id);return index<0?1000:index;};return rank(a)-rank(b)||a.created_at-b.created_at;}),pending=data.items.filter(i=>i.client_id===client.id&&i.status==='pending'),completed=data.items.filter(i=>i.client_id===client.id&&i.status!=='pending').toSorted((a,b)=>b.completed_at-a.completed_at);
 root.append(e('div',{class:'workspace-section-heading'},e('div',{},e('h2',{},_mgAdminText('Reminders')),p(_mgFormat("The standard set is ready. Adjust anything for {value1}.", {value1: client.name}),'muted')),button(_mgAdminText('Add reminder'),run(ctx,()=>editReminder(ctx,{clientId:client.id})),'secondary')));
 if(!rules.length)root.append(p(client.lifecycle==='active'?_mgText("Add a personal reminder or choose one of the prepared templates."):_mgText("Standard reminders start when coaching becomes active. You can add a personal reminder now."),'muted'));
 const list=e('div',{class:'reminder-settings-list','aria-label':_mgAdminText('Client reminder settings')});
 for(const rule of rules){
  const next=pending.find(i=>i.rule_id===rule.id),end=reminderEnd(rule.config),metadata=[];
  if(!rule.enabled)metadata.push('Paused');else if(next)metadata.push(_mgFormat('Next {date}',{date:when(dueAt(next))}));else if(rule.config.trigger!=='date')metadata.push(_mgText("Waiting for ")+reminderTrigger(rule.config.trigger).toLowerCase());else metadata.push(_mgText("No further reminder scheduled"));
  if(end)metadata.push('Ends '+when(end));if(rule.config.maxOccurrences)metadata.push(_mgText("Up to ")+rule.config.maxOccurrences+' reminders');
  const edit=button(timingLabel(rule.config),run(ctx,()=>editReminder(ctx,{rule})),'quiet reminder-timing-button');edit.setAttribute('aria-label',_mgFormat("Edit {value1}", {value1: rule.title}));
  list.append(e('div',{class:'reminder-settings-row','data-rule-id':rule.id},settingsToggle(ctx,'Enable '+rule.title,rule.enabled,enabled=>ruleToggle(ctx,client,rule,enabled)),e('div',{class:'reminder-settings-main'},e('h3',{},rule.title),p(metadata.join(' · '),'field-note')),edit));
 }root.append(list,p(_mgAdminText('Timings use Europe/Berlin. Each client keeps their own settings.'),'reminder-settings-footnote'));
 if(completed.length){const history=e('details',{class:'reminder-history'},e('summary',{},_mgFormat("Completed & skipped · {value1}", {value1: completed.length})));for(const item of completed)history.append(reminderCard(ctx,item));root.append(history);}
}

export function renderReminders(ctx,page={}){
 const root=ctx.content,data=records(ctx),clients=ctx.clients.filter(activeClient),clientById=new Map(ctx.clients.map(client=>[client.id,client])),enabled=new Set(data.rules.filter(rule=>rule.enabled).map(rule=>rule.id));root.classList.add('reminders-page','coach-reminders-page');
 const native=data.items.filter(item=>item.status!=='pending'||enabled.has(item.rule_id)&&activeClient(clientById.get(item.client_id))),manual=(ctx.workspaceRecords?.followups||[]).filter(row=>row.enabled!==false||row.completed_at).map(row=>({id:'followup:'+row.id,client_id:row.client_id,title:row.title,note:row.note||'',due_at:row.due_at,snoozed_until:ctx.workspaceRecords?.snoozes?.find(value=>value.task_id==='followup:'+row.id)?.until_at||0,completed_at:row.completed_at,status:row.completed_at?row.skipped_at?'skipped':'done':'pending',ordinal:row.ordinal||0,followup:row})),all=[...native,...manual];
 const paused=[...data.rules.filter(rule=>!rule.enabled&&activeClient(clientById.get(rule.client_id))).map(rule=>({id:'paused:'+rule.id,rule,paused:true,client_id:rule.client_id,title:rule.title,note:rule.note,due_at:rule.config.startAt||Date.now(),status:'paused'})),...(ctx.workspaceRecords?.followups||[]).filter(row=>row.enabled===false&&!row.completed_at).map(row=>({id:'followup:'+row.id,followup:row,paused:true,client_id:row.client_id,title:row.title,note:row.note||'',due_at:row.due_at,status:'paused'}))];
 const pending=all.filter(item=>item.status==='pending'),todo=pending.filter(item=>dueAt(item)<=Date.now()),snoozed=pending.filter(item=>item.snoozed_until>Date.now()),upcoming=pending.filter(item=>dueAt(item)>Date.now()&&!(item.snoozed_until>Date.now())),completed=all.filter(item=>item.status==='done'),skipped=all.filter(item=>item.status==='skipped'),selected=page.tab||'todo';
 const actions=e('div',{class:'row'},button(t('Clients'),()=>ctx.go({view:'reminders',tab:'clients'}),'quiet'),button(t('Templates'),()=>ctx.go({view:'reminders',tab:'templates'}),'quiet'),button(c('Add task'),run(ctx,()=>editReminder(ctx)),'primary'));
 root.append(e('div',{class:'heading'},e('div',{},e('h1',{},t('Reminders')),p(_mgAdminText('Keep the conversations you want to have in view.'),'muted')),actions));
 const tabs=e('nav',{class:'workspace-tabs reminder-tabs','aria-label':t('Reminders')});for(const [id,label,items]of [['todo',t('To do'),todo],['upcoming',t('Upcoming'),upcoming],['snoozed',t('Snoozed'),snoozed],['completed',t('Completed'),completed],['skipped',t('Skipped'),skipped],...(paused.length?[['paused',t('Paused'),paused]]:[])]){const b=button(label+' ('+items.length+')',()=>ctx.go({view:'reminders',tab:id}),'tab'+(id===selected?' selected':''));if(id===selected)b.setAttribute('aria-current','page');tabs.append(b);}root.append(tabs);
 if(selected==='templates'){
  root.append(e('div',{class:'workspace-section-heading'},p(_mgAdminText('Included for new clients. Existing clients keep their own settings.'),'muted'),button(_mgAdminText('New template'),run(ctx,()=>editReminder(ctx,{templateMode:true})))));
  for(const standard of [true,false]){const choices=data.templates.filter(template=>!!template.standard===standard);if(!choices.length)continue;root.append(e('h2',{class:'reminder-settings-section'},standard?t('Standard reminders'):t('Add when useful')));const list=e('div',{class:'reminder-settings-list'});for(const template of choices)list.append(templateSettingsRow(ctx,template));root.append(list);}return;
 }
 if(selected==='clients'){
  const filter=e('input',{type:'search',placeholder:t('Find a client…'),'aria-label':t('Find reminder client')}),list=e('div',{class:'reminder-client-list'});root.append(filter,list);
  const draw=()=>{list.replaceChildren();for(const client of clients.filter(row=>(row.name+' '+row.email).toLowerCase().includes(filter.value.toLowerCase())).toSorted((a,b)=>a.name.localeCompare(b.name))){const rules=data.rules.filter(rule=>rule.client_id===client.id);list.append(e('article',{class:'reminder-client-row'},e('div',{class:'avatar'},initials(client.name)),e('div',{class:'reminder-client-main'},e('h3',{},client.name),p(rules.filter(rule=>rule.enabled).length+' / '+rules.length,'field-note')),button(t('Settings'),()=>ctx.go({view:'client',id:client.id,tab:'reminders'}),'secondary')));}if(!list.childElementCount)list.append(p(t('No matching clients.'),'empty-state'));};filter.addEventListener('input',draw);draw();return;
 }
 const items=selected==='upcoming'?upcoming:selected==='snoozed'?snoozed:selected==='completed'?completed:selected==='skipped'?skipped:selected==='paused'?paused:todo,search=e('input',{type:'search',placeholder:t('Find work or client…'),'aria-label':t('Find work')}),list=e('div',{class:'coach-reminder-groups'});search.value=ctx.workspaceState?.reminderSearch||'';root.append(search,list);
 const draw=()=>{list.replaceChildren();const groups=new Map(),query=search.value.trim().toLocaleLowerCase();for(const item of items.toSorted((a,b)=>dueAt(a)-dueAt(b))){const client=clientById.get(item.client_id),name=client?.name||c('General task');if(!(name+' '+item.title+' '+(item.note||'')).toLocaleLowerCase().includes(query))continue;const key=item.client_id||'general';if(!groups.has(key))groups.set(key,{client,name,items:[]});groups.get(key).items.push(item);}
  for(const {client,name,items:rows}of groups.values()){const group=e('section',{class:'reminder-client-group'},e('div',{class:'reminder-group-heading'},e('div',{class:'avatar'},initials(name)),e('div',{class:'reminder-client-main'},client?button(name,()=>ctx.go({view:'client',id:client.id,tab:'reminders'}),'textbutton'):e('strong',{},name)),e('span',{class:'badge'},String(rows.length)))),indented=e('div',{class:'coach-reminder-items'});for(const item of rows)indented.append(reminderCard(ctx,item));group.append(indented);list.append(group);}if(!groups.size)list.append(p(t('Nothing waiting here.'),'empty-state'));
 };if(page.id)requestAnimationFrame(()=>{const card=[...list.querySelectorAll('[data-reminder-id]')].find(row=>row.dataset.reminderId===page.id);card?.scrollIntoView?.({block:'center'});card?.classList.add('workspace-located');});search.addEventListener('input',()=>{if(ctx.workspaceState)ctx.workspaceState.reminderSearch=search.value;draw();});draw();
}
