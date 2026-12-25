import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {e,button,p,safe,confirm} from '../planner/ui.js';
export async function deviceManagement(ctx,client,content){
 const area=e('section',{class:'planner-note'},e('h3',{},_mgText("Devices")));content.append(area);
 async function load(){
  const {devices}=await ctx.api('admin/plans/devices',{clientId:client.id});
  area.replaceChildren(e('h3',{},_mgText("Devices")),p(_mgText("Revocations take effect when the installation reconnects. Restoring a revoked installation requires your identity check."),'muted'));
  if(!devices.length)area.append(p(_mgText("No app installations registered."),'muted'));
  for(const device of devices){
   const row=e('div',{class:'saved-plan-row'},e('div',{},e('strong',{},device.label),p(_mgFormat("Registered: {value1}", {value1: new Date(device.created_at).toLocaleString()}),'muted'),p(_mgFormat("Last online: {value1}", {value1: new Date(device.last_online_at).toLocaleString()}),'muted'),p(_mgFormat("Offline authorization expires: {value1}", {value1: new Date(device.authorization_expires_at).toLocaleString()}),'muted'),p(device.revoked_at?_mgText("Revoked"):_mgText("Active"),'muted')));
   if(!device.revoked_at)row.append(button(_mgText("Revoke installation"),safe(async()=>{if(!await confirm(_mgText("Revoke installation"),_mgText("Revoke this installation? Encrypted local data is preserved, but access requires your intervention to restore.")))return;await ctx.api('admin/plans/device-revoke',{clientId:client.id,id:device.id});await load();}),'quiet'));
   else row.append(button(_mgText("Restore after identity verification"),safe(async()=>{if(!await confirm(_mgText("Verify client identity"),_mgText("Have you independently verified the client’s identity and approved restoring this installation?")))return;await ctx.api('admin/plans/device-restore',{clientId:client.id,id:device.id,identityVerified:true});await load();}),'quiet'));
   area.append(row);
  }
 }
 try{await load();}catch(error){area.append(p(error.message,'notice error'));}
}
