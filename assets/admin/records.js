import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminUnits,displayedWeight} from './ux-state.js';
import {getLanguage,localeFor} from '../i18n/core.js';
import {homeScheduleEditor} from './home-schedule.js';
import {panel as schedulePanel,validateFields as validateScheduleFields} from '../planner/ui.js';
import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {trainingReview} from '../training/admin.js';
import {workoutEditor} from '../training/editor.js';
import {weeklyNutrition} from '../planner/week.js';
import {previewPlan} from '../planner/editor.js';
import {clone,emptyPlan,nutrientText} from '../planner/model.js';
import {recordChart} from '../planner/record-chart.js';
import {moveScheduledWorkout,undoClientScheduleChange,guarded} from './workspace-tools.js';

export const plannerApi=(ctx,clientId)=>(action,body={})=>ctx.api('admin/plans/'+action,{clientId,...body});
export const localDate=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
export const offsetDate=(date,n)=>new Date(Date.parse(date+'T12:00Z')+n*86400000).toISOString().slice(0,10);
export function simpleTable(headers,rows){const body=e('tbody');for(const row of rows)body.append(e('tr',{},row.map(cell=>e('td',{},cell??'—'))));if(!rows.length)body.append(e('tr',{},e('td',{colspan:headers.length,class:'empty-state'},_mgAdminText('No records in this range.'))));return e('div',{class:'tablewrap'},e('table',{},e('thead',{},e('tr',{},headers.map(label=>e('th',{scope:'col'},_mgText(label))))),body));}

export async function renderCurrentRecords(ctx,client,root,{record='Training'}={}) {
 const api=plannerApi(ctx,client.id),state=ctx.workspaceState['records:'+client.id]??={record,from:offsetDate(localDate(),-13),to:localDate()},tabs=e('div',{class:'segment'}),controls=e('div',{class:'record-range'}),body=e('div',{class:'live-records-body'});
 root.append(e('div',{class:'subheading'},e('h2',{},_mgAdminText('Current records')),p(_mgAdminText('Live records are independent of submitted check-in snapshots.'),'muted')),tabs,controls,body);
 for(const [key,label]of [['from','From'],['to','To']]){const input=e('input',{type:'date',value:state[key],'aria-label':_mgText(label)});controls.append(e('label',{class:'field'},_mgText(label),input));input.addEventListener('change',()=>{state[key]=input.value;void draw();});}
 async function draw(){
  tabs.replaceChildren();for(const name of ['Training','Food diary','Bodyweight','Cardio']){const b=button(_mgText(name),()=>{state.record=name;void draw();});b.setAttribute('aria-pressed',String(state.record===name));tabs.append(b);}
  controls.hidden=state.record==='Training';body.setAttribute('aria-busy','true');body.replaceChildren(p(_mgAdminText('Loading records…'),'muted'));try{
   if(!/^\d{4}-\d{2}-\d{2}$/.test(state.from)||!/^\d{4}-\d{2}-\d{2}$/.test(state.to)||state.from>state.to)throw new Error(_mgText("Choose a valid date range."));
   if(state.record==='Training'){body.replaceChildren();}if(state.record==='Training'){await trainingReview({api,root:body,language:getLanguage(),weightUnit:adminUnits().weightUnit});return;}
   if(state.record==='Food diary'){
    if(Date.parse(state.to)-Date.parse(state.from)>61*86400000)throw new Error(_mgText("Select at most 62 days for the food diary."));
    const data=await api('week',{start:state.from,end:state.to,timeZone:'Europe/Berlin'});body.replaceChildren();body.append(weeklyNutrition(data,{clientId:client.id,massUnit:adminUnits().massUnit,recordedOnly:true}));
    const extras=e('section',{class:'panel panelbody'},e('h3',{},_mgAdminText('Supplement intake')));let count=0;
    for(const row of data.days||[])for(const item of row.day?.supplementEntries||[]){count++;extras.append(p(row.date+' · '+item.name+' · '+(item.taken?'Logged as taken':'Not taken')+' · '+(item.quantity??item.prescribedQuantity??'')+' '+(item.unit??item.prescribedUnit??'')));}
    if(!count)extras.append(p(_mgAdminText('No supplement intake entries in this range.'),'muted'));body.append(extras);return;
   }
   const data=await api('training-state');body.replaceChildren();const rows=(state.record==='Bodyweight'?data.bodyWeights:data.cardioLogs).filter(row=>!row.deleted&&row.date>=state.from&&row.date<=state.to).sort((a,b)=>a.date.localeCompare(b.date));
   if(state.record==='Bodyweight'){
    const unit=adminUnits().weightUnit,mean=rows.length?rows.reduce((sum,row)=>sum+displayedWeight(row.valueKg,unit),0)/rows.length:null;body.append(p(_mgFormat("{value1} measurements{value2}", {value1: rows.length, value2: mean===null?'':' · Average '+Number(mean.toFixed(2))+' '+unit}),'muted'));
    if(rows.length)body.append(recordChart(rows.map(row=>({date:row.date,value:displayedWeight(row.valueKg,unit)})),{label:_mgText("Bodyweight"),unit}));
    body.append(simpleTable(['Date',...(new Set(rows.map(row=>row.date)).size<rows.length?['Recorded at']:[]),'Bodyweight'],rows.map((row,index)=>[row.date,...(new Set(rows.map(row=>row.date)).size<rows.length?[row.recordedAt||row.updatedAt?new Date(row.recordedAt||row.updatedAt).toLocaleTimeString(undefined,{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}):String(index+1)]:[]),displayedWeight(row.valueKg,unit)+' '+unit])));
   }else body.append(simpleTable(['Date','Activity','Minutes','Heart rate'],rows.map(row=>[row.date,row.activity||'Cardio',row.minutes,row.averageBpm==null?'—':row.averageBpm+' bpm'])));

  }catch(error){body.replaceChildren(p(error.message,'notice error'));}finally{body.removeAttribute('aria-busy');}
 }
 await draw();
}

export async function renderClientLibrary(ctx,client,root){
 const api=plannerApi(ctx,client.id),[data,state]=await Promise.all([api('bootstrap'),api('training-state')]);root.append(e('div',{class:'subheading'},e('h2',{},_mgAdminText('Client creations')),p(_mgAdminText('Personal plans and templates. Originals remain read-only.'),'muted')));
 const use=plan=>async()=>{if(!await ctx.confirmPanel(_mgText("Copy to coach draft?"),p(_mgFormat("Create an independent {value1} draft for {value2}? The client’s original remains unchanged.", {value1: plan.kind, value2: client.name})),_mgText("Copy to draft")))return;await ctx.openPlanCopy(client.id,plan);};
 root.append(e('h3',{},_mgAdminText('Personal nutrition plans')));for(const item of data.personalPlans||[])root.append(e('section',{class:'panel library-record'},e('div',{},e('strong',{},item.plan.title),p(_mgFormat("Client plan · revision {value1}", {value1: item.revision}),'muted')),e('div',{class:'row'},button(_mgAdminText('Inspect'),()=>previewPlan(clone(item.plan))),button(_mgAdminText('Copy to coach draft'),use(clone(item.plan))))));if(!data.personalPlans?.length)root.append(p(_mgAdminText('No personal nutrition plans.'),'empty-state'));
 root.append(e('h3',{},_mgAdminText('Personal workout templates')));for(const item of state.templates||[]){const plan={...emptyPlan('training'),title:item.name,routines:[clone(item)]};root.append(e('section',{class:'panel library-record'},e('div',{},e('strong',{},item.name),p(_mgFormat("Client workout · revision {value1}", {value1: item.revision}),'muted')),e('div',{class:'row'},button(_mgAdminText('Inspect'),()=>previewPlan(plan)),button(_mgAdminText('Copy to coach draft'),use(plan)))));}if(!state.templates?.length)root.append(p(_mgAdminText('No personal workout templates.'),'empty-state'));
}

export async function renderSchedule(ctx,client,root){
 const today=localDate(),state=ctx.workspaceState['schedule:'+client.id]??={from:offsetDate(today,-((new Date(today+'T12:00Z').getUTCDay()+6)%7))},from=state.from,api=plannerApi(ctx,client.id),[data,profile]=await Promise.all([api('schedule-calendar',{start:from,end:offsetDate(from,13),timeZone:'Europe/Berlin'}),api('bootstrap')]);
 root.append(e('div',{class:'subheading'},e('h2',{},_mgAdminText('Schedule')),p(_mgAdminText('Effective workout dates include shifts already confirmed by the client.'),'muted')),button(_mgAdminText('Recurring rules & activity prescription'),()=>schedulePanel(_mgText("Recurring schedule & activity"), (body,close)=>{const draft=structuredClone(profile.profile);body.append(homeScheduleEditor(draft,profile.versions),button(_mgText("Save schedule"),guarded(ctx,async()=>{validateScheduleFields(body);await api('profile',draft);close(true);await ctx.refresh({fresh:true});})));})));
 const jump=e('input',{type:'date',value:from,'aria-label':_mgAdminText('Schedule begins')}),browse=async date=>{state.from=date;root.replaceChildren();await renderSchedule(ctx,client,root);};jump.addEventListener('change',()=>{if(jump.value)void browse(jump.value);});root.append(e('div',{class:'row'},button(_mgAdminText('Previous fortnight'),()=>browse(offsetDate(from,-14))),button(_mgAdminText('Today'),()=>browse(today)),jump,button(_mgAdminText('Next fortnight'),()=>browse(offsetDate(from,14)))));const calendar=e('div',{class:'schedule-grid live-schedule'});for(const row of data.days){const cell=e('div',{class:'daycell'+(row.date===today?' today':'')},e('span',{class:'date'},new Intl.DateTimeFormat(localeFor(getLanguage()),{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(row.date+'T12:00Z'))));for(const workout of row.workouts){cell.append(button(workout.template.name,()=>ctx.confirmPanel(workout.template.name,e('div',{},p(row.date),workoutEditor({value:workout.template,mode:'reference',actor:'coach',language:getLanguage(),weightUnit:adminUnits().weightUnit}),...(row.date>=today?[button(_mgText('Move a workout'),guarded(ctx,()=>moveScheduledWorkout(ctx,client,data,{fromDate:row.date,templateId:workout.id})))]:[])),_mgText('Close')),'event textbutton'));if(workout.sourceDate&&workout.sourceDate!==row.date)cell.append(e('small',{class:'shift'},_mgFormat("Original: {value1}", {value1: workout.sourceDate})));};if(!row.workouts.length)cell.append(row.date>=today?button(_mgText('Move a workout'),guarded(ctx,()=>moveScheduledWorkout(ctx,client,data,{toDate:row.date})),'textbutton'):e('small',{class:'muted'},_mgAdminText('No workout')));calendar.append(cell);}root.append(e('div',{class:'calendar-wrap'},calendar));
 const actions=data.calendar.state.actions||[];root.append(e('h3',{class:'spaced'},_mgAdminText('Schedule changes')),simpleTable(['Date','Decision','State'],actions.map(row=>[row.date||row.effectiveDate||row.at,_mgText(({move:'Move schedule forward',keep:'Keep schedule',undo:'Undo'})[row.choice||row.kind]||row.choice||row.kind),_mgText(row.undone?'Undone':'Recorded')])));
 root.append(e('div',{class:'workspace-future-tools'},button(_mgAdminText('Move a workout'),guarded(ctx,()=>moveScheduledWorkout(ctx,client,data)))));
 for(const action of actions.filter(row=>!row.undone))root.append(button(_mgFormat("Undo {value1} · {value2}", {value1: action.choice, value2: action.effectiveDate}),guarded(ctx,()=>undoClientScheduleChange(ctx,client,action))));
 for(const row of data.calendar.state.overrides||[])root.append(e('div',{class:'listrow'},p(row.entry.template.name+' · '+row.fromDate+' → '+row.toDate+(row.undone?' · Undone':'')),row.undone?null:button(_mgAdminText('Undo workout move'),guarded(ctx,async()=>{await api('schedule-override-undo',{id:row.id,revision:data.calendar.revision,timeZone:'Europe/Berlin'});ctx.invalidateViews?.();await ctx.refresh({fresh:true});}))));
 const versions=profile.versions.filter(row=>row.kind==='nutrition');if(versions[0])root.append(button(_mgAdminText('Nutrition weekdays, dates & default'),()=>ctx.go({view:'client',id:client.id,tab:'plans',kind:'nutrition',assign:'true'})));
}
