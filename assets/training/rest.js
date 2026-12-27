import {nutritionText as _mgText, nutritionMessage as _mgFormat} from '../planner/nutrition/locale.js';
import {e} from '../planner/ui.js';
import {tr} from './locale.js';
export function durationText(seconds){
 const value=Math.max(0,Math.floor(Number(seconds)||0)),hours=Math.floor(value/3600),minutes=Math.floor(value/60)%60,rest=String(value%60).padStart(2,'0');
 return hours?hours+':'+String(minutes).padStart(2,'0')+':'+rest:minutes+':'+rest;
}
export function compactSeconds(text){
 const value=String(text).trim();if(!value)return 0;
 if(!/^\d{1,5}(?::\d{1,2})?$/.test(value))throw new Error(_mgText("Enter minutes and seconds, for example 130 or 1:30."));
 const parts=value.split(':'),digits=parts.length===2?parts:null,minutes=digits?Number(digits[0]):Math.floor(Number(value)/100),seconds=digits?Number(digits[1]):Number(value)%100;
 const result=minutes*60+seconds;if(result>86400)throw new Error(_mgText("Use a rest duration of at most 24 hours."));return result;
}
export function restRemaining(timer,now=Date.now()){
 if(!timer)return 0;return timer.paused?Math.max(0,Number(timer.remaining)||0):Math.max(0,Math.ceil(((Number(timer.endAt)||now)-now)/1000));
}
export function inlineRest({value,exercise,set,state,language='en',changed=()=>{},always=false,allowRun=true}){
 const t=key=>tr(language,key),node=e('div',{class:'training-inline-rest','data-rest-set':set.id}),line=e('div',{class:'training-rest-line'}),time=e('button',{type:'button',class:'training-rest-time','aria-label':t('rest')+' · '+t('set')+' '+(exercise.setRows.indexOf(set)+1)}),actions=e('div',{class:'training-rest-actions'});
 const current=()=>value.timer?.exerciseId===exercise.id&&(!value.timer.setId||value.timer.setId===set.id)?value.timer:null;
 state.seconds??=set.restSeconds??exercise.restSeconds??90;
 let input=null,lastFinished=null;
 const left=e('div',{class:'training-rest-side'},e('span',{})),right=e('div',{class:'training-rest-side'},e('span',{}));
 const adjust=delta=>{const timer=current();state.seconds=Math.min(86400,Math.max(0,(timer?restRemaining(timer):state.seconds)+delta));if(always)set.restSeconds=state.seconds;if(timer){timer.durationSeconds=state.seconds;if(timer.paused)timer.remaining=state.seconds;else timer.endAt=Date.now()+state.seconds*1000;}if(timer||always)changed();draw();};
 const plus=e('button',{type:'button',class:'training-rest-adjust','aria-label':t('add15'),onclick:()=>adjust(15)},'+15'),minus=e('button',{type:'button',class:'training-rest-adjust','aria-label':t('subtract15'),onclick:()=>adjust(-15)},'−15');left.append(plus,e('span',{}));right.prepend(e('span',{}),minus);line.append(left,time,right);
 const edit=()=>{if(input)return;state.open=true;const timer=current();if(timer){timer.remaining=restRemaining(timer);timer.paused=true;changed();}input=e('input',{type:'text',inputmode:'numeric',value:durationText(current()?restRemaining(current()):state.seconds),'aria-label':t('restDuration'),class:'training-rest-input'});time.replaceWith(input);const commit=()=>{if(!input)return;try{state.seconds=compactSeconds(input.value);if(always){set.restSeconds=state.seconds;changed();}const timer=current();if(timer){timer.remaining=state.seconds;timer.durationSeconds=state.seconds;timer.paused=true;changed();}input.setCustomValidity('');const old=input;input=null;old.replaceWith(time);draw();}catch(error){input.setCustomValidity(error.message);input.reportValidity();}};input.addEventListener('blur',commit);input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();input.blur();}});draw();input.focus({preventScroll:true});input.select();};time.addEventListener('click',edit);
 const begin=e('button',{type:'button',class:'training-rest-begin',onclick:()=>{if(input){input.blur();if(input)return;}value.timer={exerciseId:exercise.id,setId:set.id,durationSeconds:state.seconds,endAt:Date.now()+state.seconds*1000,remaining:null,paused:false};lastFinished=null;state.open=true;changed();draw();}},t('begin'));
 const cancel=e('button',{type:'button',class:'training-rest-cancel',onclick:()=>{if(input){const old=input;input=null;old.replaceWith(time);}if(current()){value.timer=null;changed();}state.open=false;draw();}},t('cancel'));actions.append(cancel,begin);node.append(line,actions);
 function draw(){
  const timer=current(),running=!!timer&&!timer.paused&&restRemaining(timer)>0;node.classList.toggle('training-rest-open',!!state.open||!!timer);node.classList.toggle('training-rest-running',running);plus.hidden=minus.hidden=!always&&!state.open&&!timer;actions.hidden=!allowRun||!state.open&&!timer;begin.hidden=running;
  if(!input)time.textContent=durationText(timer?restRemaining(timer):state.seconds);
  if(timer&&!running&&!timer.paused&&lastFinished!==timer.endAt){lastFinished=timer.endAt;time.setAttribute('aria-label',t('restDone'));if(typeof navigator!=='undefined')navigator.vibrate?.(150);}
 }
 draw();return {node,tick:draw,open(){state.open=true;draw();}};
}
