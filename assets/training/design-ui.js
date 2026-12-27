import {e,p,field} from '../planner/ui.js';
import {exerciseName,completeSets,summary,massFactor,rounded,estimatedMax} from './model.js';
import {tr} from './locale.js';
import {designText} from './design-copy.js';
import {durationText} from './rest.js';

const paths={clock:'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',calendar:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',plate:'M5 8v8m3-11v14m8-14v14m3-11v8M2 12h20',trophy:'M8 3h8v8a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4M12 15v6m-4 0h8',run:'m9 7 4 2 3-3m-7 1-3 5 5 2-2 7m4-12 1 6 5 2M15 3h.01',folder:'M3 5h7l2 3h9v13H3zM3 10h18',lock:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z',next:'m9 5 7 7-7 7',back:'m15 5-7 7 7 7',close:'m6 6 12 12M18 6 6 18',edit:'m4 16 12-12 4 4-12 12H4z'};
export function trainingIcon(name){const node=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(node.namespaceURI,'path');node.setAttribute('viewBox','0 0 24 24');node.setAttribute('class','strong-icon');node.setAttribute('aria-hidden','true');path.setAttribute('d',paths[name]||paths.next);node.append(path);return node;}
export const formatTrainingDate=(date,language='en',options={weekday:'long',day:'numeric',month:'short'})=>new Intl.DateTimeFormat(language,options).format(new Date(date+'T12:00'));
export function shortDuration(seconds){return Number(seconds)<60?Math.round(Number(seconds)||0)+' s':durationText(seconds);}
export function bpmText(value){return value?.bpmMin&&value?.bpmMax?value.bpmMin+'–'+value.bpmMax+' BPM':value?.bpmMin?'≥ '+value.bpmMin+' BPM':value?.bpmMax?'≤ '+value.bpmMax+' BPM':'';}
export function singleWorkoutNote(value,{language='en',onChange,disabled=false}={}){const input=e('input',{type:'text',class:'strong-workout-note',value:value.workoutNote||'',placeholder:designText('notePlaceholder',language),'aria-label':tr(language,'workoutNote'),maxlength:12000,disabled:disabled||!onChange});input.oninput=()=>{if(input.isConnected)onChange?.(input.value);};return input;}
export function setText(exercise,set,weightUnit='kg',settings={}){
 if(!set)return '—';weightUnit=exercise.displayWeightUnit||weightUnit;const mass=massFactor(weightUnit);
 if(exercise.type==='weighted')return rounded(set.weightKg/mass)+' '+weightUnit+' × '+set.reps;
 if(exercise.type==='assisted')return rounded(set.assistanceKg/mass)+' '+weightUnit+' × '+set.reps;
 if(['bodyweight','reps'].includes(exercise.type))return String(set.reps);
 if(exercise.type==='time')return durationText(set.seconds);
 const factor=({km:1000,mi:1609.344,m:1,yd:.9144})[settings.distanceUnit||'km'];return rounded(set.distanceM/factor)+' '+(settings.distanceUnit||'km')+(set.seconds?' · '+durationText(set.seconds):'');
}
export function summaryStats(value,{language='en',weightUnit='kg',prs=0,onDuration}={}){
 const t=key=>tr(language,key),totals=summary([value]),time=onDuration?e('button',{type:'button','aria-label':t('duration'),onclick:onDuration},trainingIcon('clock'),shortDuration(value.durationSeconds)):e('span',{},trainingIcon('clock'),shortDuration(value.durationSeconds));
 return e('div',{class:'strong-summary-stats'},time,e('span',{},trainingIcon('plate'),rounded(totals.volumeKg/massFactor(weightUnit))+' '+weightUnit),e('span',{},trainingIcon('trophy'),prs+' PRs'));
}
export function compactWorkout(value,{language='en',exerciseLanguage=language,weightUnit='kg',settings={},prs=0,onOpen,onDuration}={}){
 const t=key=>tr(language,key),card=e('section',{class:'strong-summary-card'},e('h3',{},value.name),p(formatTrainingDate(value.date,language),'strong-date'),summaryStats(value,{language,weightUnit,prs,onDuration})),grid=e('div',{class:'strong-summary-grid'},e('strong',{},t('exercise')),e('strong',{},designText('bestSet',language)));
 for(const exercise of value.exercises){const sets=exercise.setRows.filter(set=>set.completed);if(!sets.length)continue;const best=[...sets].sort((a,b)=>exercise.type==='assisted'?(a.assistanceKg??Infinity)-(b.assistanceKg??Infinity)||(b.reps||0)-(a.reps||0):exercise.type==='time'?(b.seconds||0)-(a.seconds||0):exercise.type==='distance'?(b.distanceM||0)-(a.distanceM||0):exercise.type==='weighted'?(b.weightKg||0)*(b.reps||0)-(a.weightKg||0)*(a.reps||0):(b.reps||0)-(a.reps||0))[0],name=sets.length+' × '+exerciseName(exercise,exerciseLanguage),title=onOpen?e('button',{type:'button',onclick:onOpen,title:name},name):e('span',{title:name},name);grid.append(title,e('span',{},setText(exercise,best,weightUnit,settings)));}
 card.append(grid);
 if(value.cardioEntries?.length)card.append(cardioSummary(value.cardioEntries,language));return card;
}
export function cardioSummary(rows,language='en'){return e('section',{class:'strong-summary-cardio'},e('strong',{},tr(language,'cardio')),...rows.map(row=>e('div',{},e('span',{},row.activity||tr(language,'cardio')),e('span',{},row.minutes+' min'+(row.averageBpm?' · '+row.averageBpm+' BPM':'')))));}
export function calendarPicker(initial,{language='en',sheet,action}={}){
 return sheet(designText('chooseDate',language),(body,close)=>{
  let year=Number(initial.slice(0,4)),month=Number(initial.slice(5,7));
  const draw=()=>{body.replaceChildren();const previous=action('‹',()=>move(-1)),next=action('›',()=>move(1)),months=e('select',{'aria-label':designText('month',language)}),years=e('input',{type:'number',min:1900,max:2200,value:year,'aria-label':designText('year',language)});
   for(let index=0;index<12;index++)months.append(e('option',{value:index+1},new Intl.DateTimeFormat(language,{month:'long'}).format(new Date(2026,index,1))));months.value=String(month);months.onchange=()=>{month=Number(months.value);draw();};years.onchange=()=>{const value=Number(years.value);if(value>=1900&&value<=2200){year=value;draw();}};
   body.append(e('div',{class:'strong-calendar-controls'},previous,months,years,next));
   const grid=e('div',{class:'strong-calendar-grid'}),first=(new Date(year,month-1,1).getDay()+6)%7,days=new Date(year,month,0).getDate(),prefix=year+'-'+String(month).padStart(2,'0');
   for(let i=0;i<7;i++)grid.append(e('small',{},new Intl.DateTimeFormat(language,{weekday:'narrow'}).format(new Date(2026,11,21+i))));for(let i=0;i<first;i++)grid.append(e('span'));
   for(let day=1;day<=days;day++){const date=prefix+'-'+String(day).padStart(2,'0'),button=action(String(day),()=>close({month:prefix,date}));button.classList.add('strong-calendar-day');button.setAttribute('aria-label',formatTrainingDate(date,language,{weekday:'long',day:'numeric',month:'long',year:'numeric'}));button.setAttribute('aria-pressed',String(date===initial));grid.append(button);}
   body.append(grid,action(designText('showMonth',language),()=>close({month:prefix,date:null}),{primary:true}));
  };function move(delta){const date=new Date(year,month-1+delta,1);year=date.getFullYear();month=date.getMonth()+1;draw();}draw();
 },language);
}
export function monthControls(state,render,{language='en',sheet,action}={}){
 const jump=delta=>{const date=new Date(state.month+'-15T12:00');date.setMonth(date.getMonth()+delta);state.month=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0')].join('-');state.date=null;render();};
 const label=state.date?formatTrainingDate(state.date,language,{day:'numeric',month:'long',year:'numeric'}):formatTrainingDate(state.month+'-01',language,{month:'long',year:'numeric'}),choose=action(label,async()=>{const next=await calendarPicker(state.date||state.month+'-01',{language,sheet,action});if(next){Object.assign(state,next);render();}});choose.append(trainingIcon('calendar'));
 const previous=action('‹',()=>jump(-1)),next=action('›',()=>jump(1));previous.setAttribute('aria-label',tr(language,'back'));next.setAttribute('aria-label',tr(language,'continue'));return e('div',{class:'strong-month-controls'},previous,choose,next);
}

Object.assign(paths,{
 link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',dots:'M5 12h.01M12 12h.01M19 12h.01',
 check:'m4 12 5 5L20 6',copy:'M8 8h13v13H8zM4 16H3V3h13v1',send:'M3 3l18 9-18 9 4-9zm4 9h14',
 trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
 note:'M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8M8 12h4',
 pin:'M9 3h6l-1 7 4 4v1H6v-1l4-4zM12 15v7',download:'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
 up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',plus:'M4 12h16M12 4v16',
 chart:'M4 20V4m0 16h17M8 16v-5m5 5V6m5 10V9',replace:'M3 9h13a5 5 0 0 1 0 10h-4M8 4 3 9l5 5',
 settings:'M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m4 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'
});

// Keep native dialog focus handling and Escape, positioning the action list at its trigger.
export function actionMenu(sheet,anchor,title,build,language){
 const edge=anchor.getBoundingClientRect().bottom;
 return sheet(title,(body,close)=>{
  const dialog=body.closest('dialog');
  dialog.classList.add('strong-popover');
  dialog.setAttribute('aria-label',title);
  const item=(icon,button)=>{
   button.prepend(trainingIcon(icon));
   if(icon==='trash')button.classList.add('strong-danger');
   return button;
  };
  build(body,close,item);
  dialog.addEventListener('click',event=>{
   if(event.target!==dialog)return;
   const r=dialog.getBoundingClientRect();
   if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close(null);
  });
  const position=()=>{
   if(!dialog.open)return;
   dialog.style.top=Math.max(12,Math.min(edge+5,window.innerHeight-dialog.offsetHeight-16))+'px';
  };
  window.requestAnimationFrame(position);
  if(typeof ResizeObserver!=='undefined'){
   const observer=new ResizeObserver(position);
   observer.observe(dialog);
   dialog.addEventListener('close',()=>observer.disconnect(),{once:true});
  }
 },language);
}
