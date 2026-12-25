import {reminderTiming,reminderSchedule,reminderTrigger} from './reminder-locale.js';
import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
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
 return ctx.mutate('admin/plans/reminder-item',{id:item.id,revision:item.revision,action,...(at===undefined?{}:{at})},action==='done'?_mgText("Reminder marked as done."):action==='skip'?_mgText("Reminder skipped."):action==='reopen'?_mgText("Reminder reopened."):_mgText("Reminder moved."));
}
export async function moveReminder(ctx,item,action='snooze'){
 const initial=reminderLocalParts(reminderAfterDays(Date.now(),1,'09:00'));
 return ctx.dialog(action==='snooze'?_mgText("Snooze reminder"):_mgText("Move this reminder"),_mgText("Choose when to return to this reminder. Times are Europe/Berlin."),[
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

export function editReminder(ctx,{rule=null,template=null,clientId=null,templateMode=false}={}){
 return new Promise(resolve=>{
  const data=records(ctx),previous=document.activeElement,client=ctx.clients.find(c=>c.id===(rule?.client_id||clientId)),box=e('dialog',{class:'admin-dialog document-dialog reminder-editor reminder-editor-simple','aria-labelledby':'reminder-editor-title'}),form=e('form'),fields={};
  const createField=(name,label,type='text',value='',options={})=>{
   let control;
   if(type==='select')control=e('select',{name,id:'reminder-'+name},...(options.choices||[]).map(([id,text])=>e('option',{value:id},['clientId','templateId'].includes(name)?text:_mgText(text))));
   else if(type==='textarea')control=e('textarea',{name,id:'reminder-'+name,rows:2,maxlength:4000});
   else control=e('input',{name,id:'reminder-'+name,type,...options});
   control.value=value??'';fields[name]=control;
   const wrap=e('div',{class:'field'},e('label',{for:control.id},_mgText(label)),control);control.wrapper=wrap;return wrap;
  };
  const base=structuredClone(rule||template||{title:'',note:'',standard:false,config:{trigger:'date',offsetDays:0,intervalDays:0,cadence:'completion',time:'09:00',startAt:Date.now(),endAt:null,maxOccurrences:null,endAfterDays:null}}),local=reminderLocalParts(base.config.startAt??Date.now());
  const heading=e('div',{class:'planner-dialog-head'},e('div',{},e('span',{class:'eyebrow'},templateMode?_mgText("Settings for new clients"):client?.name||_mgText("New reminder")),e('h2',{id:'reminder-editor-title'},templateMode?_mgText("Reminder template"):rule?_mgText("Edit reminder"):_mgText("Add reminder"))),button(_mgAdminText('Close'),()=>box.close(),'quiet'));
  form.append(heading);if(!templateMode&&!client){form.append(createField('clientId','Client','select','',{choices:[['',_mgText("Choose a client")],...ctx.clients.filter(activeClient).map(c=>[c.id,c.name])]}));fields.clientId.required=true;}
  if(!templateMode&&!rule)form.append(createField('templateId',_mgText("Start with"),'select',template?.id||'',{choices:[['',_mgText("Custom reminder")],...data.templates.map(t=>[t.id,t.title])]}));
  form.append(createField('title','Reminder','text',base.title,{required:true,maxlength:180}));
  const timing=e('div',{class:'reminder-primary-timing'});
  timing.append(createField('trigger','When','select',base.config.trigger,{choices:REMINDER_TRIGGERS}));
  const eventTiming=createField('offsetDays',_mgText("Days afterwards"),'number',base.config.offsetDays,{min:0,max:365,step:1,required:true});timing.append(eventTiming);
  const frequency=base.config.intervalDays===0?'once':[7,14,21,28].includes(base.config.intervalDays)?String(base.config.intervalDays):'custom';
  timing.append(createField('frequency','Repeat','select',frequency,{choices:[['once','Once'],['7',_mgText("Every week")],['14',_mgText("Every two weeks")],['21',_mgText("Every three weeks")],['28',_mgText("Every four weeks")],['custom',_mgText("Custom interval")]]}));
  timing.append(createField('intervalDays','Every · days','number',base.config.intervalDays||7,{min:1,max:365,step:1,required:true}));
  const onceDate=templateMode?null:createField('dueDate','Date','date',local.date,{required:true});if(onceDate)timing.append(onceDate);form.append(timing);
  const summary=p('','reminder-timing-preview');form.append(summary);
  const more=e('details',{class:'reminder-more-options'},e('summary',{},_mgAdminText('More options'))),advanced=e('div',{class:'reminder-more-body'});
  advanced.append(createField('note',_mgText("Context for me"),'textarea',base.note));
  const dates=e('div',{class:'reminder-field-row'});if(!templateMode)dates.append(createField('startDate',_mgText("Start date"),'date',local.date,{required:true}));dates.append(createField('time','Time · Europe/Berlin','time',base.config.time||'09:00',{required:true}));advanced.append(dates);
  advanced.append(createField('cadence',_mgText("Repeat from"),'select',base.config.cadence,{choices:[['completion',_mgText("When I mark it done or skip it")],['scheduled',_mgText("Keep the calendar dates")]]}));
  const endMode=base.config.endAt?'date':base.config.endAfterDays?'days':base.config.maxOccurrences?'count':'none';
  advanced.append(createField('endMode','Ends','select',endMode,{choices:[['none',_mgText("No end date")],...(!templateMode?[['date',_mgText("On a date")]]:[]),['days',_mgText("After a number of days")],['count',_mgText("After a number of reminders")]]}));
  if(!templateMode)advanced.append(createField('endDate',_mgText("Last day"),'date',base.config.endAt?reminderLocalParts(base.config.endAt).date:local.date));
  advanced.append(createField('endAfterDays',_mgText("Days from the start"),'number',base.config.endAfterDays||30,{min:1,max:3650,step:1}),createField('maxOccurrences',_mgText("Number of reminders"),'number',base.config.maxOccurrences||3,{min:1,max:1000,step:1}));
  const enabled=e('input',{type:'checkbox'});enabled.checked=rule?rule.enabled:true;
  const standard=e('input',{type:'checkbox'});standard.checked=!!template?.standard;
  advanced.append(templateMode?e('label',{class:'choice'},standard,e('span',{},_mgAdminText('Include for new clients'))):e('label',{class:'choice'},enabled,e('span',{},_mgAdminText('Enabled for this client'))));
  more.append(advanced);form.append(more);
  const error=p('','notice error');error.hidden=true;error.setAttribute('role','alert');
  const save=e('button',{type:'submit',class:'button primary'},_mgAdminText('Save')),cancel=button(_mgAdminText('Cancel'),()=>box.close(),'quiet');form.append(error,e('div',{class:'dialog-actions'},cancel,save));box.append(form);
  const show=(control,on)=>{control.wrapper.hidden=!on;control.disabled=!on;};
  const interval=()=>fields.trigger.value==='date'?(fields.frequency.value==='once'?0:fields.frequency.value==='custom'?Number(fields.intervalDays.value):Number(fields.frequency.value)):0;
  const update=()=>{
   const date=fields.trigger.value==='date',every=interval();show(fields.offsetDays,!date);show(fields.frequency,date);show(fields.intervalDays,date&&fields.frequency.value==='custom');
   if(fields.dueDate)show(fields.dueDate,date&&!every);if(fields.startDate){show(fields.startDate,!date||!!every);fields.startDate.wrapper.querySelector('label').textContent=date?_mgText("First reminder"):_mgText("Include events from");}
   show(fields.cadence,date&&!!every);
   if(fields.endDate)show(fields.endDate,fields.endMode.value==='date');show(fields.endAfterDays,fields.endMode.value==='days');show(fields.maxOccurrences,fields.endMode.value==='count');
   summary.textContent=date?(every?_mgFormat("Every {value1} days{value2}", {value1: every, value2: !templateMode?_mgText(' · starts ')+fields.startDate.value:''}):_mgFormat("One reminder{value1}", {value1: !templateMode?' · '+fields.dueDate.value:''})):_mgFormat("{value1} {value2} after {value3}", {value1: Number(fields.offsetDays.value), value2: _mgText(Number(fields.offsetDays.value)===1?'day':'days'), value3: reminderTrigger(fields.trigger.value).toLowerCase()});
  };
  if(fields.templateId)fields.templateId.addEventListener('change',()=>{
   const chosen=data.templates.find(t=>t.id===fields.templateId.value);if(!chosen)return;const cfg=clientReminderConfig(chosen,Date.now());
   fields.title.value=chosen.title;fields.note.value=chosen.note;
   for(const name of ['trigger','offsetDays','cadence','time'])fields[name].value=cfg[name];
   fields.frequency.value=cfg.intervalDays===0?'once':[7,14,21,28].includes(cfg.intervalDays)?String(cfg.intervalDays):'custom';fields.intervalDays.value=cfg.intervalDays||7;
   const start=reminderLocalParts(cfg.startAt);fields.startDate.value=start.date;fields.dueDate.value=start.date;
   fields.endMode.value=cfg.endAfterDays?'days':cfg.maxOccurrences?'count':'none';fields.endAfterDays.value=cfg.endAfterDays||30;fields.maxOccurrences.value=cfg.maxOccurrences||3;update();
  });
  form.addEventListener('input',update);form.addEventListener('change',update);
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(save.disabled)return;if(!form.checkValidity()){more.open=true;form.reportValidity();return;}save.disabled=true;cancel.disabled=true;error.hidden=true;
   try{
    const date=fields.trigger.value==='date',every=interval(),selectedDate=date&&!every?fields.dueDate?.value:fields.startDate?.value;
    const preserveStart=rule&&selectedDate===local.date&&fields.time.value===base.config.time;
    const config={trigger:fields.trigger.value,time:fields.time.value,offsetDays:date?0:Number(fields.offsetDays.value),intervalDays:every,cadence:fields.cadence.value,startAt:templateMode?null:preserveStart?base.config.startAt:reminderTimestamp(selectedDate,fields.time.value),endAt:fields.endMode.value==='date'?reminderTimestamp(fields.endDate.value,'23:59'):null,endAfterDays:fields.endMode.value==='days'?Number(fields.endAfterDays.value):null,maxOccurrences:fields.endMode.value==='count'?Number(fields.maxOccurrences.value):null};
    const values={id:(templateMode?template?.id:rule?.id)||crypto.randomUUID(),revision:(templateMode?template?.revision:rule?.revision)||0,title:fields.title.value,note:fields.note.value,config};
    if(templateMode)values.standard=standard.checked;else Object.assign(values,{clientId:rule?.client_id||clientId||fields.clientId.value,templateId:rule?.template_id||fields.templateId?.value||null,enabled:enabled.checked});
    await ctx.mutate('admin/plans/'+(templateMode?'reminder-template-save':'reminder-rule-save'),values,templateMode?_mgText("Reminder template saved."):_mgText("Reminder saved."));box.close('saved');
   }catch(value){error.textContent=value.message||_mgText("The reminder could not be saved.");error.hidden=false;more.open=true;}finally{save.disabled=false;cancel.disabled=false;}
  });
  box.addEventListener('close',()=>{box.remove();previous?.focus();resolve(box.returnValue==='saved');},{once:true});document.body.append(box);update();box.showModal();(fields.title.value?save:fields.title).focus();
 });
}

function reminderCard(ctx,item,{showClient=false}={}){
 const data=records(ctx),rule=data.rules.find(r=>r.id===item.rule_id),client=ctx.clients.find(c=>c.id===item.client_id),overdue=item.status==='pending'&&dueAt(item)<Date.now();
 const card=e('article',{class:'reminder-card'+(overdue?' reminder-due':''),'data-reminder-id':item.id});
 const top=e('div',{class:'reminder-card-top'},e('div',{},showClient?e('span',{class:'eyebrow'},client?.name):null,e('h3',{},item.title)),e('span',{class:'badge'},item.status==='done'?_mgText("Done"):item.status==='skipped'?_mgText("Skipped"):item.snoozed_until>Date.now()?_mgText("Snoozed"):overdue?_mgText("To do"):_mgText("Upcoming")));
 card.append(top);if(item.note)card.append(p(item.note,'reminder-note'));if(item.source?.label&&item.source?.route)card.append(p(item.source.label,'field-note'));
 card.append(p(item.status==='pending'?_mgFormat("Due {value1}", {value1: when(dueAt(item))}):(item.status==='done'?'Done ':'Skipped ')+when(item.completed_at),'reminder-timing'));
 if(item.source?.route)card.append(button(_mgAdminText('View context'),()=>ctx.go(item.source.route),'textbutton'));
 const actions=reminderQuickActions(ctx,item);if(item.status==='pending')actions.append(button(_mgAdminText('Skip this time'),run(ctx,()=>reminderAction(ctx,item,'skip')),'quiet'));
 if(rule)actions.append(button(_mgAdminText('Edit schedule'),run(ctx,()=>editReminder(ctx,{rule})),'quiet'));card.append(actions);return card;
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
 const root=ctx.content,data=records(ctx),clients=ctx.clients.filter(activeClient),clientById=new Map(ctx.clients.map(c=>[c.id,c]));
 root.classList.add('reminders-page');const enabled=new Set(data.rules.filter(r=>r.enabled).map(r=>r.id)),pending=data.items.filter(i=>i.status==='pending'&&enabled.has(i.rule_id)&&activeClient(clientById.get(i.client_id))),todo=pending.filter(i=>dueAt(i)<=Date.now()),upcoming=pending.filter(i=>dueAt(i)>Date.now()),completed=data.items.filter(i=>i.status!=='pending').toSorted((a,b)=>b.completed_at-a.completed_at),unconfigured=clients.filter(c=>c.lifecycle==='active'&&!data.rules.some(r=>r.client_id===c.id));
 const selected=page.tab||'todo';
 root.append(e('div',{class:'heading'},e('div',{},e('span',{class:'eyebrow'},_mgAdminText('A little attention, at the right moment')),e('h1',{},_mgAdminText('Reminders')),p(_mgAdminText('Keep the conversations you want to have in view.'),'muted')),button(_mgAdminText('Add reminder'),run(ctx,()=>editReminder(ctx)),'primary')));
 const tabs=e('nav',{class:'workspace-tabs reminder-tabs','aria-label':_mgAdminText('Reminders')});
 for(const [id,label,count]of [['todo',_mgText("To do"),todo.length],['upcoming','Upcoming',upcoming.length],['completed','Completed',completed.length],['clients','Clients',null],['templates','Templates',null]]){
  const b=button(label+(count!==null?' ('+count+')':''),()=>ctx.go({view:'reminders',tab:id}),'tab'+(id===selected?' selected':''));if(id===selected)b.setAttribute('aria-current','page');tabs.append(b);
 }root.append(tabs);
 if(selected==='templates'){
  root.append(e('div',{class:'workspace-section-heading'},p(_mgAdminText('Included for new clients. Existing clients keep their own settings.'),'muted'),button(_mgAdminText('New template'),run(ctx,()=>editReminder(ctx,{templateMode:true})))));
  for(const standard of [true,false]){
   const choices=data.templates.filter(t=>!!t.standard===standard);if(!choices.length)continue;
   root.append(e('h2',{class:'reminder-settings-section'},standard?_mgText("Standard reminders"):_mgText("Add when useful")));
   const list=e('div',{class:'reminder-settings-list'});for(const template of choices)list.append(templateSettingsRow(ctx,template));root.append(list);
  }return;
 }
 if(selected==='clients'){
  const filter=e('input',{type:'search',placeholder:_mgAdminText('Find a client…'),'aria-label':_mgAdminText('Find reminder client')}),list=e('div',{class:'reminder-client-list'});root.append(p(_mgAdminText('The standard set is prefilled for active clients. Adjust each person’s settings here.'),'muted'),filter,list);
  const draw=()=>{list.replaceChildren();for(const client of clients.filter(c=>(c.name+' '+c.email).toLowerCase().includes(filter.value.toLowerCase())).toSorted((a,b)=>Number(data.rules.some(r=>r.client_id===a.id))-Number(data.rules.some(r=>r.client_id===b.id))||a.name.localeCompare(b.name))){
   const rules=data.rules.filter(r=>r.client_id===client.id),active=rules.filter(r=>r.enabled),last=data.items.filter(i=>i.client_id===client.id&&i.status==='done').toSorted((a,b)=>b.completed_at-a.completed_at)[0];
   list.append(e('article',{class:'panel panelbody reminder-client-row'},e('div',{class:'avatar'},initials(client.name)),e('div',{class:'reminder-client-main'},e('h3',{},client.name),p(!rules.length?_mgText("Starts when coaching is active"):active.length?_mgFormat("{value1} enabled · {value2} paused", {value1: active.length, value2: rules.length-active.length}):_mgText("All reminders paused"),'field-note'),p(last?_mgFormat("Last reminder done {value1}", {value1: when(last.completed_at)}):_mgText("No reminder completed yet"),'field-note')),e('div',{class:'reminder-actions'},whatsappReminderLink(client),button(_mgAdminText('Settings'),()=>ctx.go({view:'client',id:client.id,tab:'reminders'}),rules.length?'secondary':'primary'))));
  }if(!list.childElementCount)list.append(p(_mgAdminText('No matching clients.'),'empty-state'));};filter.addEventListener('input',draw);draw();return;
 }
 const items=selected==='upcoming'?upcoming:selected==='completed'?completed:todo;
 if(selected==='todo'){
  const people=new Set(todo.map(i=>i.client_id)).size;
  root.append(e('div',{class:'reminder-intro'},e('div',{},e('strong',{},people?_mgFormat("{value1} {value2} to reach out to", {value1: people, value2: people===1?'person':'people'}):unconfigured.length?_mgText("Set up your reminders"):_mgText("You’re up to date")),p(people?_mgText("Open their chat, have the conversation, then mark the reminder done."):unconfigured.length?_mgText("Choose the timing for each client to get started."):_mgText("Your next reminders are in Upcoming."),'muted')),unconfigured.length?button(_mgFormat("Set up {value1} {value2}", {value1: unconfigured.length, value2: unconfigured.length===1?'client':'clients'}),()=>ctx.go({view:'reminders',tab:'clients'}),'quiet'):null));
 }
 if(!items.length){root.append(e('section',{class:'panel panelbody reminder-empty'},e('h2',{},selected==='completed'?_mgText("Your completed reminders will appear here"):selected==='upcoming'?_mgText("Nothing scheduled yet"):_mgText("Nothing waiting here")),p(selected==='completed'?_mgText("Done and skipped reminders stay available with an Undo action."):_mgText("Set reminders individually from Client setup."),'muted')));return;}
 const groups=new Map();for(const item of items){if(!groups.has(item.client_id))groups.set(item.client_id,[]);groups.get(item.client_id).push(item);}
 for(const [id,list]of groups){const client=clientById.get(id);if(!client)continue;const last=data.items.filter(i=>i.client_id===id&&i.status==='done').toSorted((a,b)=>b.completed_at-a.completed_at)[0],group=e('section',{class:'reminder-client-group'},e('div',{class:'reminder-group-heading'},e('div',{class:'avatar'},initials(client.name)),e('div',{class:'reminder-client-main'},button(client.name,()=>ctx.go({view:'client',id,tab:'reminders'}),'textbutton'),p([client.whatsapp_phone,last?_mgText("Last reminder done ")+when(last.completed_at):null].filter(Boolean).join(' · '),'field-note')),e('span',{class:'badge'},list.length+' '+(list.length===1?'reminder':'reminders'))));for(const item of list)group.append(reminderCard(ctx,item));root.append(group);}
}
