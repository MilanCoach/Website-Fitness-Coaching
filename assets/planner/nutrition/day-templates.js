import {clone,uid} from '../model.js';

// Old single-day plans have one implicit template. Dates and templates are
// separate identities: a diary date can select any template in its version.
export const planTemplates=plan=>plan?.dayTemplates?.length?plan.dayTemplates:[{id:'default',name:'Day',meals:plan?.meals||[],instructions:'',supplementItems:[]}];
export function templateFor(plan,id){return planTemplates(plan).find(row=>row.id===(id||plan?.defaultTemplateId))||planTemplates(plan)[0];}
export function templateForDate(plan,date){return templateFor(plan,plan?.dayAssignments?.[date]||plan?.defaultTemplateId);}
export function planDay(plan,id){
 const template=templateFor(plan,id),multi=!!plan?.dayTemplates?.length;
 return {...clone(plan),dayTemplates:undefined,defaultTemplateId:undefined,dayAssignments:undefined,templateId:template.id,templateName:template.name,meals:clone(template.meals),instructions:multi?(template.planNotesOverride??[plan.instructions,template.instructions].filter(Boolean).join('\n\n')):plan.instructions||'',supplementItems:clone([...(plan?.supplementItems||[]),...(multi?template.supplementItems||[]:[])])};
}
export function independentDay(day,title='Day'){
 return {id:uid(),name:title,meals:clone(day.meals||[]),instructions:'',planNotesOverride:day.noteEdits?.plan?.value??day.planNotes??'',supplementItems:clone(day.supplementEntries||[]).map(row=>({...row,taken:false,origin:'personal'}))};
}
export function replacePlanDay(plan,id,day){
 const next=clone(plan);if(!next.dayTemplates?.length)return {...next,meals:clone(day.meals),instructions:day.instructions,supplementItems:clone(day.supplementItems||[])};
 const at=next.dayTemplates.findIndex(row=>row.id===id);if(at<0)throw new Error('This day template is unavailable.');
 next.dayTemplates[at]={...next.dayTemplates[at],meals:clone(day.meals),instructions:day.templateInstructions??next.dayTemplates[at].instructions,supplementItems:clone(day.templateSupplements??next.dayTemplates[at].supplementItems??[])};
 next.meals=clone(templateFor(next).meals);return next;
}

export function requestVersionPlan(original,modified,templateId,planNotesScope='template'){
 if(!original.dayTemplates?.length)return clone(modified);
 const next=clone(original),template=next.dayTemplates.find(row=>row.id===templateId);if(!template)throw new Error('This day template is unavailable.');
 template.meals=clone(modified.meals);const before=planDay(original,templateId);
 if(before.instructions!==modified.instructions){if(planNotesScope==='plan'){next.instructions=modified.instructions;for(const day of next.dayTemplates)day.planNotesOverride=modified.instructions;}else template.planNotesOverride=modified.instructions;}
 // The diary contains combined supplements. Keep the plan-wide prescriptions
 // once, and place additions/edits in the originating day template.
 const shared=new Set((original.supplementItems||[]).map(row=>row.id));template.supplementItems=clone((modified.supplementItems||[]).filter(row=>!shared.has(row.id)));
 next.meals=clone(templateFor(next).meals);return next;
}
