import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {e,p,button,panel,safe} from '../planner/ui.js';
import {QUESTIONS} from '../check-in/model.js';

export async function questionControls(ctx,client){
 const settings=await ctx.api('admin/checkins/question-settings',{clientId:client.id}),node=e('section',{class:'planner-home-card'},e('h3',{},_mgText("Meal plan questions")),p(_mgText("Choose questions for upcoming check-ins. Leave the count blank to keep a question until you remove it."),'muted')),controls=[];
 for(const question of QUESTIONS.filter(q=>q.temporary)){
  const rule=settings.temporary[question.id],enabled=e('input',{type:'checkbox','aria-label':question.label}),count=e('input',{type:'number',min:1,max:100,step:1,placeholder:_mgText("Until removed"),'aria-label':_mgFormat("{value1} · number of check-ins", {value1: question.label})});enabled.checked=!!rule;count.value=rule?.count??'';count.disabled=!enabled.checked;enabled.onchange=()=>count.disabled=!enabled.checked;
  node.append(e('div',{class:'planner-actions'},e('label',{},enabled,e('span',{},question.label)),count));controls.push({question,enabled,count,rule});
 }
 return {node,async save(planId){const temporary={};for(const {question,enabled,count,rule}of controls)if(enabled.checked){if(count.value!==''&&!count.reportValidity())throw new Error(_mgText("Choose a whole number from 1 to 100."));temporary[question.id]={count:count.value===''?null:Number(count.value),planId:planId||rule?.planId||null};}return ctx.api('admin/checkins/questions',{clientId:client.id,revision:settings.revision,temporary});}};
}
export async function configureCheckinQuestions(ctx,client){const controls=await questionControls(ctx,client);return panel(_mgText("Check-in questions"),(body,close)=>{body.append(controls.node,button(_mgText("Save questions"),safe(async()=>{await controls.save();ctx.flash(_mgText("Check-in questions saved."));close();})));});}
