import {e,p,safe,confirm} from './ui.js';
import {icon} from './icons.js';
import {uid} from './model.js';
import {appText} from './app-locale.js';
import {addCalendarDays} from './schedule-model.js';

export function scheduleCard(status,{language='en',api,refresh,openRetrospective,beforeChange=async()=>{}}){
 const notice=status.notice;if(!notice)return null;const t=key=>appText(language,key),confirmed=notice.status==='confirmed'&&status.confirmation;
 const root=e('section',{class:'home-schedule-card','aria-label':t('scheduleChange')}),dismiss=e('button',{type:'button',class:'home-schedule-close','aria-label':t('closeSchedule')},'×');
 const title=confirmed?t(confirmed.choice==='move'?'scheduleMoved':'scheduleKept'):t('scheduleChange');
 root.append(e('div',{class:'home-schedule-heading'},icon(confirmed?'check':'schedule'),e('h2',{},title),dismiss));
 let selection=null,busy=false,retryInput=null;
 const controls=[];
 async function apply(choice){
  if(busy)return;busy=true;for(const control of controls)control.disabled=true;dismiss.disabled=true;
  try{
   await beforeChange();
   if(!retryInput||retryInput.choice!==choice){
    const body={choice,noticeId:notice.id,manual:notice.manual===true,timeZone:status.timeZone,...(choice==='undo'?{actionId:confirmed.id}:{})},preview=await api('schedule-preview',body);
    if(preview.requiresNutritionConfirmation&&!await confirm(t('replaceScheduleNutrition'),t('replaceScheduleNutritionHint')+' '+preview.replacements.map(row=>row.date).join(', ')))return;
    retryInput={...body,revision:preview.revision,operationId:uid(),previewToken:preview.token,replaceNutrition:preview.requiresNutritionConfirmation};
   }
   await api('schedule-apply',retryInput);retryInput=null;await refresh();
  }finally{busy=false;for(const control of controls)control.disabled=false;dismiss.disabled=false;if(confirmButton)confirmButton.disabled=!selection;}
 }
 const confirmButton=confirmed?null:e('button',{type:'button',class:'home-schedule-confirm',onclick:safe(()=>apply(selection))},t('confirmSchedule'));
 dismiss.onclick=safe(()=>apply(confirmed?'close':'dismiss'));
 if(confirmed){root.append(p(t(confirmed.choice==='move'?'scheduleMovedHint':'keepScheduleHint'),'home-schedule-description'),e('button',{type:'button',class:'home-schedule-undo',onclick:safe(()=>apply('undo'))},t('undoSchedule')));}
 else{
  const description=p(notice.manual?t('scheduleManual'):notice.date===addCalendarDays(status.today,-1)?t('scheduleDescription'):t('scheduleOlder')+' '+notice.date+'. '+t('scheduleManual'),'home-schedule-description');
  if(notice.entries.length){const forgot=e('button',{type:'button',class:'home-schedule-forgot',onclick:safe(async()=>{if(busy)return;busy=true;try{await openRetrospective(notice);}finally{busy=false;}})},t('forgotLog'));description.append(document.createTextNode(' '),forgot);controls.push(forgot);}
  const choices=e('fieldset',{class:'home-schedule-options','aria-label':t('scheduleMenu')});
  for(const [value,title,hint]of [['keep','keepSchedule','keepScheduleHint'],['move','moveSchedule','moveScheduleHint']]){
   const radio=e('input',{type:'radio',name:'schedule-'+notice.id,value});radio.addEventListener('change',()=>{selection=value;retryInput=null;confirmButton.disabled=false;});controls.push(radio);
   choices.append(e('label',{},radio,e('span',{},e('span',{},t(title)),e('small',{},t(hint)))));
  }
  confirmButton.disabled=true;controls.push(confirmButton);root.append(description,choices,confirmButton);
 }
 return root;
}
