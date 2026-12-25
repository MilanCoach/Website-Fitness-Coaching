import {adminText as _mgText} from './text.js';
import {adminText as _mgAdminText,adminFormat} from './text.js';
import {el as e,button,paragraph as p} from '../coaching/ui.js';

function errorMessage(problem){
 const text=problem.code==='deletion_preview_required'?_mgText("Open a fresh deletion preview before removing this client."):problem.message;
 return _mgAdminText(text)+(problem.requestId?' '+adminFormat('Reference: {reference}',{reference:problem.requestId}):'');
}

export function deletionControl(ctx,client){
 const root=e('section',{class:'workspace-card client-removal'},e('h2',{},_mgAdminText('Remove client')),p(_mgAdminText('Permanently remove this profile and its online coaching data. Ending coaching and removing a client are separate actions.'),'muted'));
 root.append(button(_mgAdminText('Delete client permanently'),async()=>{
  let preview;try{preview=await ctx.api('admin/client-delete-preview',{clientId:client.id});}catch(error){error.message=errorMessage(error);ctx.error(error);return;}
  const previous=document.activeElement,dialog=e('dialog',{class:'document-dialog admin-dialog deletion-dialog'}),form=e('form'),error=p('','notice error');error.setAttribute('role','alert');error.hidden=true;
  const cancel=button(_mgAdminText('Cancel'),()=>dialog.close()),submit=e('button',{type:'submit',class:'button danger',disabled:true},_mgAdminText('Delete client permanently'));
  const safety=e('input',{type:'checkbox',role:'switch',id:'delete-client-safety','aria-checked':'false'}),email=e('input',{id:'delete-client-email',type:'email',autocomplete:'off',spellcheck:'false',placeholder:preview.email,required:true});
  form.append(e('h2',{},adminFormat('Delete {name}?',{name:preview.name})),p(_mgAdminText('This cannot be undone.'),'dialog-description'),e('h3',{},_mgAdminText('Removed')),e('ul',{},preview.removes.map(text=>e('li',{},_mgAdminText(text)))),e('details',{},e('summary',{},_mgAdminText('Records retained')),e('ul',{},preview.retains.map(text=>e('li',{},_mgAdminText(text))))));
  for(const text of preview.blockers)form.append(p(_mgAdminText(text),'notice error'));
  const armed=e('div',{class:'deletion-armed',hidden:true},e('label',{for:'delete-client-email'},adminFormat('Type {email} to confirm',{email:preview.email})),email);
  form.append(e('label',{class:'deletion-safety',for:'delete-client-safety'},safety,e('span',{},_mgAdminText('I understand this permanently removes this client.'))),armed,error,e('div',{class:'dialog-actions'},cancel,submit));
  function update(){safety.setAttribute('aria-checked',String(safety.checked));armed.hidden=!safety.checked;submit.disabled=!!preview.blockers.length||!safety.checked||email.value.trim().toLowerCase()!==preview.email.toLowerCase();}
  safety.addEventListener('change',()=>{update();if(safety.checked)email.focus();else email.value='';});email.addEventListener('input',update);
  form.addEventListener('submit',async event=>{event.preventDefault();if(submit.disabled||!form.reportValidity())return;submit.disabled=true;cancel.disabled=true;error.hidden=true;try{const result=await ctx.api('admin/client-delete-confirm',{id:preview.id,safetySwitch:safety.checked,email:email.value.trim()});dialog.close();await ctx.refresh({fresh:true});ctx.go({view:'clients'});ctx.flash(_mgAdminText(result.filesPending?'Client removed. Remaining file cleanup is queued.':'Client removed permanently.'));}catch(problem){error.textContent=errorMessage(problem);error.hidden=false;cancel.disabled=false;update();}});
  dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();if(previous?.isConnected)previous.focus();},{once:true});dialog.showModal();cancel.focus();
 },'danger'));return root;
}
