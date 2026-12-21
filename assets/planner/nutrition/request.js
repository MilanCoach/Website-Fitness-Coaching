import {nutritionText as nt} from './locale.js';
import {clone,normalisePlan,nutrition,uid,foodName} from '../model.js';
import {mealPlanDifferences,changedNutritionTotals,selectedNutritionChanges} from '../changes.js';
import {e,p,action,heading,line,ellipsis,menu,valueText,run,toast,swipeRemove,glyph,pencil} from './components.js';
import {noteValue,mealPreparation} from './core.js';
import {multimediaEditor} from './multimedia.js';
import {createAttachmentViewer} from './viewer.js';
import {planDay,templateFor,requestVersionPlan} from './day-templates.js';
import {nutritionComparison} from './comparison.js';

export function effectivePlan(day,base){const plan={...clone(base),meals:clone(day.meals),instructions:noteValue(day,'plan',day.planNotes??base.instructions),noteEdits:clone(day.noteEdits||{}),supplementItems:clone(day.supplementEntries||[])};for(const meal of plan.meals){meal.instructions=noteValue(meal,'preparation',mealPreparation(meal));}return normalisePlan(plan);}
export function requestComposer({api,getPWA,getBlob,screens,day,base,mealId=null,getData,limits={voices:5,files:5},onSubmitted}={}){
 const versionPlan=base.plan,templateId=day.source?.templateId||day.assignedTemplateId||templateFor(base.plan).id;base={...base,plan:planDay(base.plan,templateId)};let planNotesScope='template';
 const draftKey='nutrition-request:'+day.date+':'+base.id+':'+templateId,restored=getPWA()?.readDraft?.(draftKey),state=clone(restored||{requestId:uid().replaceAll('-',''),note:'',voices:[],files:[],recording:null,voicesOpen:true,filesOpen:true});let disposed=false,busy=false;
 const requested=effectivePlan(day,base.plan),differences=mealPlanDifferences(base.plan,requested).filter(row=>!row.key.endsWith(':name')),selected=new Set(differences.filter(row=>!mealId||row.key.includes(mealId)).map(row=>row.key)),root=e('section',{class:'nut-screen nut-request-screen'}),form=e('div',{class:'nut-request-form'}),scroll=e('div',{class:'nut-request-scroll'}),footer=e('div',{class:'nut-request-footer'}),send=action(nt('Send request'),run(submit),'nut-primary nut-full'),note=e('textarea',{placeholder:nt('What would you like to change?'),'aria-label':nt('Note to your coach'),rows:3,maxlength:8000});note.value=state.note;
 planNotesScope=state.planNotesScope==='plan'?'plan':'template';
 const save=async()=>{if(disposed)return;await getPWA()?.saveDraft?.(draftKey,state);};
 const validate=()=>{send.disabled=busy||!!state.recording||!state.note.trim()&&!state.voices.length&&!state.files.length&&!selected.size;send.setAttribute('aria-description',state.recording?nt('Finish or delete your recording before sending.'):'');};
 note.addEventListener('input',()=>{state.note=note.value;void save();validate();});
 const media=multimediaEditor({state,limits:{...limits,maxBytes:10*1024*1024},save,api,getBlob,onState:value=>{busy=value.busy;validate();}});
 function selectedPlan(){return mealId?selectedNutritionChanges(base.plan,requested,selected):requested;}
 async function submit(){if(state.recording||send.disabled)return;busy=true;validate();try{await getPWA()?.synchronize?.();const result=await api('nutrition-review',{requestId:state.requestId,baseVersionId:base.id,plan:requestVersionPlan(versionPlan,selectedPlan(),templateId,planNotesScope),templateIds:[templateId],planNotesScope,note:state.note,voices:state.voices,files:state.files});await getPWA()?.saveDraft?.(draftKey,null);toast(nt('Request sent'));onSubmitted?.(result);screens.back();}finally{busy=false;validate();}}
 form.append(scroll,footer);root.append(heading(nt('Request changes'),{back:()=>screens.back()}),form);if(!differences.length)scroll.append(p(nt("Tell your coach what you’d like to change about your meal plan."),'nut-request-description'));
 if(versionPlan.dayTemplates?.length>1){scroll.append(p(nt('Day template: ')+templateFor(versionPlan,templateId).name,'nut-muted'));if(differences.some(row=>row.key==='plan:instructions')){const scope=action(planNotesScope==='plan'?nt('Plan notes: all day templates ⌄'):nt('Plan notes: this day template ⌄'),()=>menu(scope,[{label:nt('This day template'),checked:planNotesScope==='template',onClick:()=>{planNotesScope='template';state.planNotesScope=planNotesScope;void save();scope.textContent=nt('Plan notes: this day template ⌄');}},{label:nt('Plan-wide notes'),checked:planNotesScope==='plan',onClick:async()=>{const {confirm}=await import('./components.js');if(await confirm(nt('Update plan-wide notes'),nt('This request changes the notes for ')+versionPlan.dayTemplates.map(row=>row.name).join(', ')+'.')){planNotesScope='plan';state.planNotesScope=planNotesScope;void save();scope.textContent=nt('Plan notes: all day templates ⌄');}}}],{label:nt('Plan notes scope')}));scroll.append(scope);}}
 if(differences.length)scroll.append(nutritionComparison(base.plan,requested,{selected:mealId?selected:null,onSelection:validate,projected:selectedPlan}));
 scroll.append(line(e('label',{for:'nut-request-note'},nt('Note to your coach')),e('small',{class:'nut-muted'},differences.length?nt('Optional'):'')));note.id='nut-request-note';scroll.append(note,media.node);footer.append(send,p(nt('Your prescribed plan remains unchanged until your coach approves the request.'),'nut-request-disclaimer'));
 const resize=()=>{form.style.setProperty('--nut-request-max',Math.max(160,(window.visualViewport?.height||window.innerHeight)*.65)+'px');};resize();window.visualViewport?.addEventListener('resize',resize);
 const dispose=()=>{void media.serialize();disposed=true;media.dispose();window.visualViewport?.removeEventListener('resize',resize);};screens.push({node:root,dispose});return {node:root,dispose};
}
