import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './locale.js';
import {clone} from '../model.js';
import {upgradeDay,foodFingerprint,monthBounds,monthSummary,zone,localDay} from './core.js';
export function createNutritionStore({api,getPWA,getData}){
 const days=new Map(),dirty=new Map(),months=new Map(),listeners=new Set();let serial=0,epoch=0,saving=null,disposed=false,failure=false;
 const emit=date=>{for(const listener of listeners)listener(date);};
 async function get(date=localDay(),{fresh=false}={}){if(!fresh&&days.has(date))return days.get(date);const marker=epoch,value=await api('day',{date,timeZone:zone()});if(disposed)return null;if(marker!==epoch&&days.has(date))return days.get(date);const day=upgradeDay(value,value.baseline||getData()?.current?.nutrition),legacy=getData()?.personalPlan;if(value.nutritionVersion!==2&&value.revision===0&&!value.meals?.length&&date===localDay()&&legacy?.baseVersionId===day.baseline?.id){day.meals=clone(legacy.plan.meals);day.planNotes=legacy.plan.instructions;day.noteEdits=clone(legacy.plan.noteEdits||{});day.source={type:'coach',id:day.baseline.id,title:day.baseline.plan.title};day.foodConfirmed=false;day.complete=false;}days.set(date,day);return day;}
 function change(date,mutate,{confirm=false,restore=false}={}){const before=days.get(date);if(!before)throw new Error(_mgText("Load this day first."));const next=clone(before);mutate(next);next.nutritionVersion=2;
  if(!restore&&foodFingerprint(before.meals)!==foodFingerprint(next.meals)){next.foodConfirmed=false;next.complete=false;}
  if(confirm){next.foodConfirmed=true;next.complete=true;next.confirmIntake=true;}
  if(restore&&next.foodConfirmed)next.confirmIntake=true;
  const marker=++serial;days.set(date,next);dirty.set(date,marker);epoch++;months.clear();failure=false;getPWA()?.stageNutrition({source:'day',day:clone(next)},marker);emit(date);void flush();return clone(before);
 }
 function restore(date,snapshot){return change(date,day=>Object.assign(day,clone(snapshot),{revision:day.revision}),{restore:true});}
 async function flush(){if(saving)return saving;if(!dirty.size||disposed)return;failure=false;
  saving=(async()=>{while(dirty.size&&!disposed){const [date,marker]=dirty.entries().next().value,current=days.get(date),payload={day:clone(current),timeZone:zone()};try{const result=await api('day-save',payload);const latest=days.get(date);if(disposed||!latest)return;latest.revision=result.revision;if(dirty.get(date)===marker){dirty.delete(date);delete latest.confirmIntake;}await getPWA()?.unstageNutrition({source:'day',day:payload.day},marker);emit(date);}catch{failure=true;break;}}})();try{await saving;}finally{saving=null;}
 }
 async function loadMonth(month){const cached=months.get(month);if(cached?.epoch===epoch)return cached.value;const marker=epoch,{start,end}=monthBounds(month);const value=await api('week',{start,end,timeZone:zone()});if(marker!==epoch)return loadMonth(month);const result=overlay(value);months.set(month,{epoch,value:result});return result;}
 function overlay(summary){const result=clone(summary);for(const row of result.days||[])if(days.has(row.date)){row.day=clone(days.get(row.date));const agg=monthSummary([row.day]);row.totals=agg.days?agg.totals:null;row.status=agg.days?'with-entries':'unlogged';}return result;}
 function invalidate(){epoch++;months.clear();for(const date of days.keys())if(!dirty.has(date))days.delete(date);}
 return {get,change,restore,flush,month:loadMonth,invalidate,peek:date=>days.get(date),pending:()=>dirty.size>0||!!saving,failed:()=>failure,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},dispose(){disposed=true;days.clear();months.clear();dirty.clear();listeners.clear();},get epoch(){return epoch;}};
}
