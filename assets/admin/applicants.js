import {statusText} from '../i18n/status.js';
import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {cancelApplicantCall} from './cancellation-emails.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {showManualMessage} from './manual-whatsapp.js';
import {privateNote} from './workspace-tools.js';
import {inviteClient} from './clients.js';
import {attributionCard} from './referrals.js';

const methods=[['video','Video call'],['whatsapp_audio','WhatsApp audio call'],['whatsapp_messaging','WhatsApp messaging'],['other','Other']];
export function applicantList(ctx) {
  const section=e('section',{class:'workspace-section'},e('h2',{},_mgAdminText('Applicants'))),list=e('div',{class:'workspace-card task-list'});section.append(list);
  const rows=ctx.applicants||[];if(!rows.length)list.append(p(_mgAdminText('No applications awaiting review.'),'empty-state'));
  for(const row of rows)list.append(e('div',{class:'workspace-task'},e('div',{},e('strong',{},row.name),p(row.email,'muted'),row.referral_name?p(_mgFormat("Referred by {value1}", {value1: row.referral_name}),'referral-saved'):null,p((_mgText(methods.find(([id])=>id===row.contact_method)?.[1]||row.contact_method))+(row.appointment_at?' · '+dateTime(row.appointment_at):'')+' · '+statusText(row.booking_state),'field-note')),button(_mgAdminText('Review applicant'),()=>ctx.go({view:'applicant',id:row.id}))));
  return section;
}
export async function sendNumberVerification(ctx,clientId) {
  try{const delivery=await ctx.api('admin/verify-whatsapp',{clientId});await showManualMessage(ctx,delivery,{title:_mgText("Verify WhatsApp number")});await ctx.refresh({fresh:true});}catch(error){ctx.error(error);}
}
export async function sendPortalCode(ctx,id) {
  try{const delivery=await ctx.api('admin/manual-setup-code',{id});await showManualMessage(ctx,delivery,{title:_mgText("Send passkey setup code")});}catch(error){ctx.error(error);}
}
export function identityTasks(ctx,client) {
  const box=e('section',{class:'workspace-card'},e('h2',{},_mgAdminText('Portal setup')));
  if(client.whatsapp_phone){box.append(p(client.whatsapp_phone),p(client.whatsapp_verified_at&&client.whatsapp_verified_phone===client.whatsapp_phone?_mgText("WhatsApp number verified."):_mgText("WhatsApp number awaiting verification."),'field-note'));
    if(!client.whatsapp_verified_at||client.whatsapp_verified_phone!==client.whatsapp_phone)box.append(button(_mgAdminText('Copy WhatsApp verification link'),()=>sendNumberVerification(ctx,client.id)));
  }
  for(const setup of client.portalSetups||[]){
    if(setup.code_requested_at&&setup.code_expires_at>Date.now())box.append(p(_mgFormat("Passkey setup code requested {value1}", {value1: dateTime(setup.code_requested_at)}),'field-note'),button(_mgAdminText('Copy WhatsApp setup code'),()=>sendPortalCode(ctx,setup.id)));
    else box.append(p(_mgAdminText('Setup invitation sent by email. The client can request their code after number verification.'),'field-note'));
  }
  return box;
}
export function renderApplicant(ctx,page) {
  const row=ctx.applicants.find(item=>item.id===page.id),root=ctx.content;
  if(!row){root.append(p(_mgAdminText('Applicant not found.')));return;}
  root.append(button(_mgAdminText('‹ Back to onboarding'),()=>ctx.go({view:'onboarding'}),'back-link'),e('h1',{},row.name),p(_mgAdminText('Applicant'),'muted'));
  if(row.managed_id&&row.booking_state==='confirmed')root.append(button(_mgAdminText('Cancel call'),()=>cancelApplicantCall(ctx,row),'quiet'));
  const form=e('form',{class:'workspace-card applicant-review'}),inputs={};
  function field(name,label,value,type='text'){
    const id='applicant-'+name,input=e('input',{id,name,type,value:value||'',required:['name','email'].includes(name)});inputs[name]=input;
    form.append(e('div',{class:'field'},e('label',{for:id},label),input));return input;
  }
  field('name',_mgText("Name"),row.name);field('email',_mgText("Email"),row.email,'email');field('phone',_mgText("WhatsApp number (optional)"),row.whatsapp_phone,'tel');
  const method=e('select',{id:'applicant-method',name:'contactMethod'},methods.map(([id,label])=>e('option',{value:id},_mgText(label))));method.value=row.contact_method;inputs.contactMethod=method;
  form.append(e('div',{class:'field'},e('label',{for:'applicant-method'},_mgAdminText('Planned contact')),method));
  const other=field('contactOther',_mgText("Other contact method"),row.contact_other),otherField=other.closest('.field');
  const toggleOther=()=>{otherField.hidden=method.value!=='other';other.required=method.value==='other';};method.addEventListener('change',toggleOther);toggleOther();
  const date=field('appointmentAt',_mgText("Contact date and time (your timezone)"),row.appointment_at?localDateTime(row.appointment_at):'','datetime-local');
  const meeting=field('meetingUrl',_mgText("Call or contact link"),row.meeting_url,'url'),openMeeting=e('a',{class:'button secondary',target:'_blank',rel:'noopener noreferrer',hidden:true},_mgAdminText('Open call link'));meeting.closest('.field').append(openMeeting);
  const updateMeeting=()=>{try{const url=new URL(meeting.value);if(url.protocol!=='https:'||url.username||url.password)throw 0;openMeeting.href=url.href;openMeeting.hidden=false;}catch{openMeeting.hidden=true;openMeeting.removeAttribute('href');}};meeting.addEventListener('input',updateMeeting);updateMeeting();
  form.append(p(_mgFormat("Booking: {value1}{value2}", {value1: statusText(row.booking_state), value2: row.email_verified_at?' · '+_mgText('Booking email verified'):''}),'field-note'));
  function check(name,label,value){const input=e('input',{type:'checkbox',name});input.checked=!!value;inputs[name]=input;form.append(e('label',{class:'choice'},input,e('span',{},label)));return input;}
  const nameCheck=check('nameChecked',_mgText("I have checked the name."),row.name_checked),emailCheck=check('emailChecked',_mgText("I have checked the email address."),row.email_checked);
  inputs.name.addEventListener('input',()=>nameCheck.checked=false);inputs.email.addEventListener('input',()=>emailCheck.checked=false);
  const outcome=e('select',{id:'applicant-outcome',name:'contactOutcome',required:true},[['',_mgText("Select the contact outcome")],['happened',_mgText("Contact happened")],['not_happened',_mgText("Contact did not happen")]].map(([value,label])=>e('option',{value},_mgText(label))));outcome.value=row.contact_outcome;inputs.contactOutcome=outcome;
  form.append(e('div',{class:'field'},e('label',{for:'applicant-outcome'},_mgAdminText('Contact outcome')),outcome));
  const phoneCheck=check('whatsappChecked',_mgText("I have checked the WhatsApp number and its verification."),row.whatsapp_checked),verification=p(row.whatsapp_verified_at?_mgText("WhatsApp number verified."):_mgText("WhatsApp number awaiting verification."),'field-note');
  const verificationButton=button(_mgAdminText('Copy WhatsApp verification link'),async()=>{if(inputs.phone.value.trim()!==row.whatsapp_phone){ctx.flash(_mgText("Save the new number first, then send its verification link."));return;}await sendNumberVerification(ctx,row.client_id);});form.append(verification,verificationButton);
  const updatePhoneCheck=()=>{const has=!!inputs.phone.value.trim();phoneCheck.closest('label').hidden=!has;phoneCheck.disabled=!has||!row.whatsapp_verified_at||inputs.phone.value.trim()!==row.whatsapp_phone;verification.hidden=!has;verificationButton.hidden=!has;};inputs.phone.addEventListener('input',()=>{phoneCheck.checked=false;updatePhoneCheck();});updatePhoneCheck();
  const error=p('','notice error');error.hidden=true;
  const save=e('button',{type:'submit',class:'button'},_mgAdminText('Save review'));form.append(error,e('div',{class:'heading-actions'},save,button(_mgAdminText('Prepare contract invitation'),async()=>{
    if(!row.name_checked||!row.email_checked||row.contact_outcome!=='happened'){ctx.flash(_mgText("Save the completed name, email and contact checks first."));return;}
    await inviteClient(ctx,null,row);
  })));
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(!form.reportValidity()||save.disabled)return;save.disabled=true;error.hidden=true;
    const payload={id:row.id};for(const [name,input]of Object.entries(inputs))payload[name]=input.type==='checkbox'?input.checked:input.value;
    payload.appointmentAt=date.value?new Date(date.value).getTime():null;
    try{await ctx.mutate('admin/applicant-review',payload,_mgText("Applicant review saved."));}catch(value){error.textContent=value.message;error.hidden=false;}finally{save.disabled=false;}
  });
  if(row.referral_name)form.prepend(p(_mgFormat("Referred by {value1}", {value1: row.referral_name}),'referral-saved'));
  root.append(form,attributionCard(ctx,{clientId:row.client_id,applicantId:row.id,name:row.name}),privateNote(ctx,{applicantId:row.id}));
}
function localDateTime(stamp){const date=new Date(stamp-dateOffset(stamp));return date.toISOString().slice(0,16);}
function dateOffset(stamp){return new Date(stamp).getTimezoneOffset()*60000;}
