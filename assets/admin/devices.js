import {e,button,p,safe,confirm} from '../planner/ui.js';
export async function deviceManagement(ctx,client,content){
 const area=e('section',{class:'planner-note'},e('h3',{},'Devices'));content.append(area);
 async function load(){
  const {devices}=await ctx.api('admin/plans/devices',{clientId:client.id});
  area.replaceChildren(e('h3',{},'Devices'),p('Revocations take effect when the installation reconnects. An existing offline authorization expires within seven days. Restoring a revoked installation requires your identity check.','muted'));
  if(!devices.length)area.append(p('No app installations registered.','muted'));
  for(const device of devices){
   const row=e('div',{class:'saved-plan-row'},e('div',{},e('strong',{},device.label),p('Registered: '+new Date(device.created_at).toLocaleString(),'muted'),p('Last online: '+new Date(device.last_online_at).toLocaleString(),'muted'),p('Offline authorization expires: '+new Date(device.authorization_expires_at).toLocaleString(),'muted'),p(device.revoked_at?'Revoked':device.offline_tested_at?'Offline test completed':'Offline test pending','muted')));
   if(!device.revoked_at)row.append(button('Revoke installation',safe(async()=>{if(!await confirm('Revoke installation','Revoke this installation? Encrypted local data is preserved, but access requires your intervention to restore.'))return;await ctx.api('admin/plans/device-revoke',{clientId:client.id,id:device.id});await load();}),'quiet'));
   else row.append(button('Restore after identity verification',safe(async()=>{if(!await confirm('Verify client identity','Have you independently verified the client’s identity and approved restoring this installation?'))return;await ctx.api('admin/plans/device-restore',{clientId:client.id,id:device.id,identityVerified:true});await load();}),'quiet'));
   area.append(row);
  }
 }
 try{await load();}catch(error){area.append(p(error.message,'notice error'));}
}
