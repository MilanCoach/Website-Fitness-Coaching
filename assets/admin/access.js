import {e,button,p,panel,safe,selectField} from '../planner/ui.js';
import {saveProfileDraft} from '../planner/errors.js';
import {identityChecks,revokePasskey,guarded} from './workspace-tools.js';
import {deviceManagement} from './devices.js';
import {sendNumberVerification,sendPortalCode} from './applicants.js';

export function renderClientAccess(ctx,client,host,data){
 const root=e('div',{class:'client-access'}),profile=structuredClone(data.profile),verified=!!client.whatsapp_verified_at&&client.whatsapp_verified_phone===client.whatsapp_phone;
 const current=(client.portalSetups||[]).filter(row=>!row.used_at&&!row.revoked_at&&row.expires_at>Date.now()).sort((a,b)=>b.created_at-a.created_at)[0];
 const requested=current?.code_requested_at&&current.code_expires_at>Date.now();
 const keyHost=e('section',{class:'panel panelbody access-card'},e('h3',{},'Passkeys'));
 const steps=e('ol',{class:'access-progress','aria-label':'App setup progress'});
 for(const [name,state]of [['WhatsApp',verified?'Verified':'To verify'],['Invitation',current?'Created':'To send'],['Passkey','Not configured']])steps.append(e('li',{},e('strong',{},name),e('span',{},state)));
 root.append(e('div',{class:'access-introduction'},p('Set up access, manage the client’s devices and keep their app preferences here.','muted')),steps);
 const flow=e('div',{class:'access-flow'}),number=e('section',{class:'panel panelbody access-card'},e('div',{class:'access-section-heading'},e('h3',{},'WhatsApp verification'),e('span',{class:verified?'status-success':'status-pending'},verified?'Verified':'Awaiting verification')),p(client.whatsapp_phone||'No WhatsApp number recorded.','access-contact'));
 if(!verified)number.append(p('Prepare the verification link and send it to the client on WhatsApp. When they confirm it, their status updates here.','muted'),button('Prepare verification message',()=>sendNumberVerification(ctx,client.id)));
 else number.append(p('This number is ready for the separate setup code.','muted'));
 const invitation=e('section',{class:'panel panelbody access-card'},e('h3',{},'Setup invitation'),p('Send the private setup link by email, or copy it for delivery to the client’s registered email. It expires after seven days.','muted'));
 if(current)invitation.append(p('Current invitation expires '+new Date(current.expires_at).toLocaleString()+'.','field-note'));
 const identity=e('input',{type:'checkbox'});invitation.append(e('label',{class:'planner-checkbox'},identity,'I have verified this client’s identity'));
 let issuing=false,saving=false;
 const issue=async(recovery,delivery)=>{
  if(issuing)return;if(saving)throw new Error('Wait for client settings to finish saving.');
  if(!data.profile.enabled||!profile.enabled)throw new Error('Enable this client’s portal and save client settings before creating an invitation.');
  if(!identity.checked)throw new Error('Verify this client’s identity first.');issuing=true;
  try{
   const result=await ctx.api('admin/plans/setup-invitation',{clientId:client.id,identityVerified:true,recovery,delivery});
   await panel(recovery?'Access recovery invitation':'Passkey setup invitation',body=>{
    if(delivery==='manual'){
     if(!result.manualDelivery||typeof result.url!=='string')throw new Error('Manual delivery is not available on this server.');
     const link=e('input',{type:'text',readonly:true,'aria-label':'Private setup invitation link',autocomplete:'off',spellcheck:'false'});link.value=result.url;
     body.append(p('Send this private link only to '+result.email+'.'),link,button('Copy invitation link',safe(async()=>{try{await navigator.clipboard.writeText(link.value);ctx.flash('Invitation link copied.');}catch{link.focus();link.select();ctx.flash('Select and copy the invitation link manually.');}})));
    }else body.append(p(result.emailQueued?'The invitation has been queued to the client’s registered email.':'The email could not be queued. Use a manual invitation instead.'));
    body.append(p('Expires '+new Date(result.expiresAt).toLocaleString()+'.','field-note'),p('The client confirms their WhatsApp number, then requests a setup code. Send that code separately on WhatsApp. Generating another invitation replaces the previous unused link.','muted'));
   });await ctx.refresh({fresh:true});
  }finally{issuing=false;}
 };
 invitation.append(e('div',{class:'planner-actions'},button('Send setup invitation by email',safe(()=>issue(false,'email'))),button('Generate manual invitation',safe(()=>issue(false,'manual')),'quiet')));
 const code=e('section',{class:'panel panelbody access-card'},e('div',{class:'access-section-heading'},e('h3',{},'Separate setup code'),e('span',{class:requested?'status-pending':'muted'},requested?'Requested':'Waiting for the client')));
 code.append(p(requested?'The client has requested their code. Prepare it and send it separately on WhatsApp; it expires after ten minutes.':'Once the client opens their invitation and requests a code, you can prepare it here.','muted'));
 if(requested)code.append(button('Prepare setup code',()=>sendPortalCode(ctx,current.id)));
 flow.append(number,invitation,code);root.append(flow);
 const security=e('div',{class:'access-security'});security.append(keyHost);const devices=e('div',{class:'access-devices'});security.append(devices);root.append(security);void deviceManagement(ctx,client,devices);
 void guarded(ctx,async()=>{
  const {passkeys}=await ctx.api('admin/plans/passkeys',{clientId:client.id}),active=passkeys.filter(key=>!key.revoked_at);
  steps.lastElementChild.querySelector('span').textContent=active.length?'Ready':'Not configured';steps.lastElementChild.classList.toggle('access-ready',!!active.length);
  for(const key of passkeys)keyHost.append(e('div',{class:'listrow'},e('div',{},e('strong',{},key.label||'Passkey'),p((key.revoked_at?'Revoked':'Active')+' · Created '+new Date(key.created_at).toLocaleString()+(key.last_used_at?' · Last used '+new Date(key.last_used_at).toLocaleString():''),'muted')),key.revoked_at?null:button('Revoke',guarded(ctx,()=>revokePasskey(ctx,client.id,key,active.length<=1)),'quiet')));
  if(!passkeys.length)keyHost.append(p('No passkeys registered.','muted'));
 })();
 const preferences=e('section',{class:'panel panelbody access-card'},e('h3',{},'Client app preferences')),enabled=e('input',{type:'checkbox'});enabled.checked=profile.enabled;enabled.onchange=()=>profile.enabled=enabled.checked;
 preferences.append(e('label',{class:'planner-checkbox'},enabled,'Enable this client’s portal'),e('div',{class:'planner-grid'},selectField('Client interface language',profile.preferences.language,[['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']],value=>profile.preferences.language=value),selectField('Client food units',profile.preferences.massUnit,[['g','Grams'],['oz','Ounces'],['lb','Pounds']],value=>profile.preferences.massUnit=value),selectField('Client training weight units',profile.preferences.weightUnit,[['kg','Kilograms'],['lb','Pounds']],value=>profile.preferences.weightUnit=value)),p('Your coach view always shows grams and kilograms.','muted'));
 const save=button('Save client settings',safe(async()=>{if(saving)return;saving=true;save.disabled=true;try{data.profile=await saveProfileDraft((action,body)=>ctx.api('admin/plans/'+action,{clientId:client.id,...body}),profile);ctx.flash('Client settings saved.');}finally{saving=false;save.disabled=false;}}));preferences.append(save);root.append(preferences);
 const recovery=e('details',{class:'planner-secondary access-recovery'},e('summary',{},'Recover client access'),p('Use recovery after independently verifying the client. Their older passkeys and sessions are replaced when the new passkey is registered.','muted'));
 const recover=async delivery=>{if(await ctx.confirmPanel('Recover client access?',p('After the verified client registers a replacement passkey, their older keys and sessions will be revoked.'),'Continue'))await issue(true,delivery);};
 recovery.append(e('div',{class:'planner-actions'},button('Recover client access by email',safe(()=>recover('email')),'quiet'),button('Generate manual recovery invitation',safe(()=>recover('manual')),'quiet')));
 const record=e('details',{class:'planner-secondary access-identity'},e('summary',{},'Identity verification history'),identityChecks(ctx,client.id));root.append(recovery,record);host.append(root);
}
