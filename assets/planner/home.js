import {nextWorkout,programmeMode} from '../training/programme.js';
import {recordChart} from './record-chart.js';
import {e,p,button,field,panel,safe,validateFields,confirm} from './ui.js';
import {icon} from './icons.js';
import {uid} from './model.js';
import {greeting,homeSchedule,homeTasks,localDay,cardioMinutes,cardioPrescription} from './home-model.js';
import {appText,appLocale} from './app-locale.js';
import {scheduleCard} from './schedule-card.js';
export function homeHeading(profile,onSettings,now=new Date(),onMenu=null){
 const language=profile.preferences.language||'en',{key,firstName}=greeting(profile.name,now),text=appText(language,key),wrap=Array.from(text+(firstName?', '+firstName:'')).length>24;
 return e('div',{class:'home-heading'},e('h1',{class:wrap?'home-greeting home-greeting-wrap':'home-greeting'},e('span',{},text+(firstName?',':'')),firstName?e('span',{class:'home-first-name'},(wrap?'':' ')+firstName):null),e('div',{class:'home-heading-actions'},onMenu?e('button',{type:'button',class:'home-menu-button','data-guide':'home-menu-button','aria-label':appText(language,'homeMenu'),onclick:safe(onMenu)},'☰'):e('button',{type:'button',class:'portal-settings-button','aria-label':appText(language,'settings'),onclick:safe(onSettings)},icon('settings'))),p(new Intl.DateTimeFormat(appLocale(language),{weekday:'long'}).format(now)+', '+new Intl.DateTimeFormat(appLocale(language),{day:'numeric',month:'long'}).format(now),'home-date'));
}
export async function homePage(content,{data,api,navigate,openCheckin,openTemplate,openCardio=null,refresh,manualSchedule=false,openRetrospective,beforeScheduleChange,onRecordReady}){
 const language=data.profile.preferences.language||'en',t=key=>appText(language,key),locale=appLocale(language),[state,status]=await Promise.all([api('training-state'),data.departure?null:api('schedule-state',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',...(manualSchedule?{manual:true}:{})})]);if(!content.isConnected)return;
 const schedule=homeSchedule(status?.schedule||data.profile.preferences.homeSchedule),now=new Date(),formatDate=value=>new Intl.DateTimeFormat(locale,{weekday:'long',day:'numeric',month:'long'}).format(new Date(value+'T12:00'));
 schedule.cardio=cardioPrescription(schedule,state);
 const card=status?scheduleCard(status,{language,api,refresh,openRetrospective,beforeChange:beforeScheduleChange}):null;if(card)content.append(card);
 const rotation=programmeMode(schedule)==='rotation'?nextWorkout(state,data.profile.preferences,status):null;
 const tasks=data.departure?[]:homeTasks({schedule,state,checkins:data.checkins,checkinSummary:data.checkinSummary,now,prescribed:rotation?[rotation]:status?.workouts}),pending=tasks.filter(row=>!row.complete&&!(row.kind==='checkin'&&content.querySelector('[data-notification-type=checkin],[data-notification-type=checkinFollowup]'))),done=tasks.filter(row=>row.complete),today=e('section',{class:'home-section home-today'},e('h2',{},t('today')));
 const openTask=row=>row.kind==='weight'?record('weight'):row.kind==='checkin'?openCheckin():openTemplate(row.entry||row.templateId);
 const taskRow=row=>e('button',{type:'button',class:'home-task'+(row.complete?' home-task-complete':''),onclick:safe(()=>openTask(row))},e('span',{class:'home-task-circle','aria-hidden':'true'},row.complete?icon('check'):null),e('span',{},row.label||t(row.key)),icon('chevron'));
 today.append(...pending.map(taskRow));if(!tasks.length)today.append(p(t('nothing'),'muted'));
 if(done.length){const completed=e('details',{class:'home-completed'});completed.append(e('summary',{},e('span',{},t('completed')+' ('+done.length+')'),icon('chevron-down')),...done.map(taskRow));today.append(completed);}content.append(today);
 const weights=(state.bodyWeights||[]).filter(row=>!row.deleted).sort((a,b)=>a.recordedAt-b.recordedAt),latest=weights.at(-1),weight=e('section',{class:'home-section home-weight'}),unit=data.profile.preferences.weightUnit||'kg',factor=unit==='lb'?0.45359237:1,display=value=>new Intl.NumberFormat(locale,{maximumFractionDigits:1,minimumFractionDigits:1}).format(value/factor)+' '+unit;
 const addAction=kind=>{const node=e('button',{type:'button',class:'home-add','data-guide':kind==='weight'?'weight-add':'cardio-add','aria-label':t('add')+' '+t(kind==='weight'?'bodyWeight':'cardio'),onclick:safe(()=>record(kind))},icon('plus'));return data.departure?null:node;};
 weight.append(e('div',{class:'home-section-heading'},e('h2',{},t('bodyWeight')),addAction('weight')),e('div',{class:'home-weight-value'},e('strong',{},latest?display(latest.valueKg):'—'),button(t('history')+' ›',safe(history),'quiet')));
 weight.append(p(latest?t('recorded')+' '+new Intl.DateTimeFormat(locale,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}).format(new Date(latest.recordedAt)):t('noWeight'),'home-secondary'));
 if(weights.length)weight.append(e('button',{type:'button',class:'home-weight-chart-button','aria-label':t('history'),onclick:safe(history)},weightChart(weights.slice(-30),t('bodyWeight'))));content.append(weight);
 if(schedule.cardio.weeklyMinutes&&!data.departure){const target=schedule.cardio.weeklyMinutes,minutes=cardioMinutes(state,now),cardio=e('section',{class:'home-section home-cardio'}),guide=schedule.cardio,bpm=guide.bpmMin&&guide.bpmMax?guide.bpmMin+'–'+guide.bpmMax+' bpm':guide.bpmMin?'≥ '+guide.bpmMin+' bpm':guide.bpmMax?'≤ '+guide.bpmMax+' bpm':'';cardio.append(e('div',{class:'home-section-heading'},e('h2',{},t('cardio')),addAction('cardio')),e('div',{class:'home-cardio-numbers'},e('strong',{},new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(minutes)+' / '+target+' min'),p(t('thisWeek'),'home-secondary')),e('progress',{value:Math.min(minutes,target),max:target,'aria-label':t('cardio')+' · '+t('thisWeek')}),p([bpm,guide.intensity,guide.activity||t('anyActivity')].filter(Boolean).join(' · '),'home-secondary'));content.append(cardio);}
 const upcoming=e('section',{class:'home-section home-upcoming'},e('h2',{},t('upcoming'))),items=[];
 if(data.checkinSummary?.nextDue&&!data.departure)items.push({date:data.checkinSummary.nextDue,label:t('nextCheckin'),open:()=>navigate('checkins')});
 if(!data.departure)for(const entry of status?.upcoming||[])items.push({date:entry.date,label:entry.template.name,open:()=>openTemplate(entry)});
 for(const row of items.sort((a,b)=>a.date.localeCompare(b.date)).slice(0,4))upcoming.append(e('button',{type:'button',class:'home-upcoming-item',onclick:safe(row.open)},e('span',{},e('strong',{},row.label),p(formatDate(row.date),'home-secondary')),icon('chevron')));
 if(!items.length)upcoming.append(p(t('noUpcoming'),'home-secondary'));content.append(upcoming);onRecordReady?.(record);
 async function record(kind,recordDate=localDay()){
  if(kind==='cardio'&&openCardio)return openCardio(recordDate);
  if(data.departure)return;let number='',activity='',averageBpm='',date=recordDate;const entryId=uid(),operationId=uid();
  return panel(t(kind==='weight'?'logWeight':'cardio'),(body,close)=>{
   body.append(field(t(kind==='weight'?'bodyWeight':'minutes')+(kind==='weight'?' ('+unit+')':''),number,value=>number=value,{type:'number',min:0.1,step:'any',required:true}),field(t('date'),date,value=>date=value,{type:'date',required:true}));if(kind==='cardio')body.append(field(t('activity'),activity,value=>activity=value),field(t('averageHeartRate'),averageBpm,value=>averageBpm=value,{type:'number',min:20,max:250,step:1}));
   let input=null,saving=false;const save=button(t('save'),safe(async()=>{if(saving)return;validateFields(body);saving=true;save.disabled=true;try{input??={kind,id:entryId,revision:0,operationId,value:{recordedAt:date===localDay()?Date.now():new Date(date+'T12:00').getTime(),date,...(kind==='weight'?{valueKg:Number(number)*factor}:{minutes:Number(number),activity,averageBpm:averageBpm===''?null:Number(averageBpm)})}};await api('training-save',input);close();await refresh();}finally{saving=false;save.disabled=false;}}));body.append(save);
  });
 }
 async function history(){return panel(t('bodyWeight')+' · '+t('history'),body=>{if(!weights.length)body.append(p(t('noWeight'),'muted'));for(const row of [...weights].reverse()){const entry=e('div',{class:'app-record-row'},e('span',{},e('strong',{},display(row.valueKg)),p(new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(row.recordedAt)),'home-secondary')));if(!data.departure)entry.append(button(t('remove'),safe(async()=>{if(!await confirm(t('remove'),display(row.valueKg)+' · '+row.date+'?'))return;await api('training-save',{kind:'weight',id:row.id,value:row,revision:row.revision,operationId:uid(),deleted:true});entry.remove();await refresh();}),'quiet'));body.append(entry);}});}
}
function weightChart(weights,label){return recordChart(weights.map(row=>({date:row.date,value:row.valueKg})),{label,compact:true});}
