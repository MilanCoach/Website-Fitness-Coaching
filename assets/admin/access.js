import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {e,button,p,panel,safe,selectField} from '../planner/ui.js';
import {saveProfileDraft} from '../planner/errors.js';
import {identityChecks,revokePasskey,guarded} from './workspace-tools.js';
import {deviceManagement} from './devices.js';
import {sendNumberVerification,sendPortalCode} from './applicants.js';

export function renderClientAccess(ctx,client,host,data,{profileDraft=null,identityChecked=false,replace=null}={}){
 const root=e('div',{class:'client-access'}),profile=profileDraft||structuredClone(data.profile),verified=!!client.whatsapp_verified_at&&client.whatsapp_verified_phone===client.whatsapp_phone;
 const current=(client.portalSetups||[]).filter(row=>!row.used_at&&!row.revoked_at&&row.expires_at>Date.now()).sort((a,b)=>b.created_at-a.created_at)[0];
 const requested=current?.code_requested_at&&current.code_expires_at>Date.now();
 const keyHost=e('section',{class:'panel panelbody access-card'},e('h3',{},_mgText("Passkeys")));
 const steps=e('ol',{class:'access-progress','aria-label':_mgText("App setup progress")});
 for(const [name,state]of [['WhatsApp',verified?_mgText('Verified'):_mgText('To verify')],['Invitation',current?_mgText('Created'):_mgText('To send')],['Passkey','Not configured']])steps.append(e('li',{},e('strong',{},_mgText(name)),e('span',{},_mgText(state))));
 root.append(e('div',{class:'access-introduction'},p(_mgText("Set up access, manage the client’s devices and keep their app preferences here."),'muted')),steps);
 const flow=e('div',{class:'access-flow'}),number=e('section',{class:'panel panelbody access-card',id:'access-whatsapp',tabindex:-1},e('div',{class:'access-section-heading'},e('h3',{},_mgText("WhatsApp verification")),e('span',{class:verified?'status-success':'status-pending'},verified?_mgText("Verified"):_mgText("Awaiting verification"))),p(client.whatsapp_phone||_mgText("No WhatsApp number recorded."),'access-contact'));
 if(!verified)number.append(p(_mgText("Prepare the verification link and send it to the client on WhatsApp. When they confirm it, their status updates here."),'muted'),button(_mgText("Prepare verification message"),()=>sendNumberVerification(ctx,client.id)));
 else number.append(p(_mgText("This number is ready for the separate setup code."),'muted'));
 const invitation=e('section',{class:'panel panelbody access-card'},e('h3',{},_mgText("Setup invitation")),p(_mgText("Send the private setup link by email, or copy it for delivery to the client’s registered email. It expires after seven days."),'muted'));
 if(current)invitation.append(p(_mgFormat("Current invitation expires {value1}.", {value1: new Date(current.expires_at).toLocaleString()}),'field-note'));
 const identity=e('input',{type:'checkbox'});identity.checked=identityChecked;invitation.append(e('label',{class:'planner-checkbox'},identity,_mgText("I have verified this client’s identity")));
 let issuing=false,saving=false,refreshSerial=0,preferencesDirty=!!profileDraft;
 const issue=async(recovery,delivery)=>{
  if(issuing)return;if(saving)throw new Error(_mgText("Wait for client settings to finish saving."));
  if(!data.profile.enabled||!profile.enabled)throw new Error(_mgText("Enable this client’s portal and save client settings before creating an invitation."));
  if(!identity.checked)throw new Error(_mgText("Verify this client’s identity first."));issuing=true;
  try{
   const result=await ctx.api('admin/plans/setup-invitation',{clientId:client.id,identityVerified:true,recovery,delivery});
   await panel(recovery?_mgText("Access recovery invitation"):_mgText("Passkey setup invitation"),body=>{
    if(delivery==='manual'){
     if(!result.manualDelivery||typeof result.url!=='string')throw new Error(_mgText("Manual delivery is not available on this server."));
     const link=e('input',{type:'text',readonly:true,'aria-label':_mgText("Private setup invitation link"),autocomplete:'off',spellcheck:'false'});link.value=result.url;
     body.append(p(_mgFormat("Send this private link only to {value1}.", {value1: result.email})),link,button(_mgText("Copy invitation link"),safe(async()=>{try{await navigator.clipboard.writeText(link.value);ctx.flash(_mgText("Invitation link copied."));}catch{link.focus();link.select();ctx.flash(_mgText("Select and copy the invitation link manually."));}})));
    }else body.append(p(result.emailQueued?_mgText("The invitation has been queued to the client’s registered email."):_mgText("The email could not be queued. Use a manual invitation instead.")));
    body.append(p(_mgFormat("Expires {value1}.", {value1: new Date(result.expiresAt).toLocaleString()}),'field-note'),p(_mgText("The client confirms their WhatsApp number, then requests a setup code. Send that code separately on WhatsApp. Generating another invitation replaces the previous unused link."),'muted'));
   });await ctx.refresh({fresh:true});
  }finally{issuing=false;}
 };
 invitation.append(e('div',{class:'planner-actions'},button(_mgText("Send setup invitation by email"),safe(()=>issue(false,'email'))),button(_mgText("Generate manual invitation"),safe(()=>issue(false,'manual')),'quiet')));
 const code=e('section',{class:'panel panelbody access-card'},e('div',{class:'access-section-heading'},e('h3',{},_mgText("Separate setup code")),e('span',{class:requested?'status-pending':'muted'},requested?_mgText("Requested"):_mgText("Waiting for the client"))));
 code.append(p(requested?_mgText("The client has requested their code. Prepare it and send it separately on WhatsApp; it expires after ten minutes."):_mgText("Once the client opens their invitation and requests a code, you can prepare it here."),'muted'));
 if(requested)code.append(button(_mgText("Prepare setup code"),()=>sendPortalCode(ctx,current.id)));
 flow.append(invitation,code);root.append(number,flow);
 const security=e('div',{class:'access-security'});security.append(keyHost);const devices=e('div',{class:'access-devices'});security.append(devices);root.append(security);void deviceManagement(ctx,client,devices);
 void guarded(ctx,async()=>{
  const {passkeys}=await ctx.api('admin/plans/passkeys',{clientId:client.id}),active=passkeys.filter(key=>!key.revoked_at);
  if(active.length){steps.hidden=true;flow.hidden=true;root.querySelector('.access-introduction').replaceChildren(e('h3',{},_mgText('Access configured')),p(_mgText('Manage registered devices below. Use recovery to set up a replacement.'),'muted'));const reinstall=e('details',{class:'access-reinstallation'},e('summary',{},_mgText('Set up another device')),flow);flow.hidden=false;root.append(reinstall);const lastUsed=Math.max(0,...active.map(key=>key.last_used_at||0));if(lastUsed)root.querySelector('.access-introduction').append(p(_mgFormat('Last used {value1}',{value1:new Date(lastUsed).toLocaleString()}),'muted'));}steps.lastElementChild.querySelector('span').textContent=active.length?_mgText("Ready"):_mgText("Not configured");steps.lastElementChild.classList.toggle('access-ready',!!active.length);
  for(const key of passkeys)keyHost.append(e('div',{class:'listrow'},e('div',{},e('strong',{},key.label||_mgText("Passkey")),p(_mgFormat("{value1} · Created {value2}{value3}", {value1: _mgText(key.revoked_at?'Revoked':'Active'), value2: new Date(key.created_at).toLocaleString(), value3: key.last_used_at?_mgText(' · Last used ')+new Date(key.last_used_at).toLocaleString():''}),'muted')),key.revoked_at?null:button(_mgText("Revoke"),guarded(ctx,()=>revokePasskey(ctx,client.id,key,active.length<=1)),'quiet')));
  if(!passkeys.length)keyHost.append(p(_mgText("No passkeys registered."),'muted'));
 })();
 const preferences=e('section',{class:'panel panelbody access-card'},e('h3',{},_mgText("Client app preferences"))),enabled=e('input',{type:'checkbox'});enabled.checked=profile.enabled;enabled.onchange=()=>profile.enabled=enabled.checked;
 preferences.append(e('label',{class:'planner-checkbox'},enabled,_mgText("Enable this client’s portal")),e('div',{class:'planner-grid'},selectField(_mgText("Client interface language"),profile.preferences.language,[['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']],value=>profile.preferences.language=value),selectField(_mgText("Client food units"),profile.preferences.massUnit,[['g',_mgText('Grams')],['oz',_mgText('Ounces')],['lb',_mgText('Pounds')]],value=>profile.preferences.massUnit=value),selectField(_mgText("Client training weight units"),profile.preferences.weightUnit,[['kg',_mgText('Kilograms')],['lb',_mgText('Pounds')]],value=>profile.preferences.weightUnit=value)),p(_mgText('These preferences apply to the client’s app. Your workspace uses your own unit settings.'),'muted'));
 preferences.addEventListener('change',()=>preferencesDirty=true);
 const save=button(_mgText("Save client settings"),safe(async()=>{if(saving)return;saving=true;save.disabled=true;try{data.profile=await saveProfileDraft((action,body)=>ctx.api('admin/plans/'+action,{clientId:client.id,...body}),profile);preferencesDirty=false;ctx.flash(_mgText("Client settings saved."));}finally{saving=false;save.disabled=false;}}));preferences.append(save);root.append(preferences);
 const recovery=e('details',{class:'planner-secondary access-recovery'},e('summary',{},_mgText("Recover client access")),p(_mgText("Use recovery after independently verifying the client. Their older passkeys and sessions are replaced when the new passkey is registered."),'muted'));
 const recover=async delivery=>{if(await ctx.confirmPanel(_mgText("Recover client access?"),p(_mgText("After the verified client registers a replacement passkey, their older keys and sessions will be revoked.")),_mgText("Continue")))await issue(true,delivery);};
 const recoveryIdentity=e('input',{type:'checkbox'});recoveryIdentity.checked=identity.checked;recoveryIdentity.onchange=()=>identity.checked=recoveryIdentity.checked;identity.addEventListener('change',()=>recoveryIdentity.checked=identity.checked);recovery.append(e('label',{class:'planner-checkbox'},recoveryIdentity,_mgText('I have verified this client’s identity')));
 recovery.append(e('div',{class:'planner-actions'},button(_mgText("Recover client access by email"),safe(()=>recover('email')),'quiet'),button(_mgText("Generate manual recovery invitation"),safe(()=>recover('manual')),'quiet')));
 const record=e('details',{class:'planner-secondary access-identity'},e('summary',{},_mgText("Identity verification history")),identityChecks(ctx,client.id));root.append(recovery,record);if(replace)replace.replaceWith(root);else host.append(root);
 ctx.onRefresh?.(async latest=>{
  Object.assign(ctx,latest);if(issuing||saving)return;
  const marker=++refreshSerial,next=await ctx.api('admin/plans/bootstrap',{clientId:client.id});
  if(marker!==refreshSerial||issuing||saving||!root.isConnected)return;
  const updated=latest.clients.find(row=>row.id===client.id);if(updated)Object.assign(client,updated);
  Object.assign(data,next);
  renderClientAccess(ctx,client,host,data,{profileDraft:preferencesDirty?profile:null,identityChecked:identity.checked,replace:root});
 });
 return root;
}
