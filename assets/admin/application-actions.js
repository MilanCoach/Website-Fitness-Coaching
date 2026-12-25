import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {el as e,button,paragraph as p} from '../coaching/ui.js';
import {panel} from '../planner/ui.js';
import {inviteClient} from './clients.js';

export const inviteApplication=(ctx,row)=>inviteClient(ctx,null,row);
export async function declineApplication(ctx,row){
 return ctx.dialog(_mgFormat("Do not invite {value1}", {value1: row.name}),_mgText("This decision and your note stay private."),[{name:'note',label:_mgText("Private reason or note"),type:'textarea',required:false,maxlength:20000,value:row.note??row.application_note??''}],_mgText("Save decision"),async values=>{
  await ctx.api('admin/applications/update',{id:row.id,status:'declined',note:values.note});await ctx.refresh({fresh:true});
 });
}
export async function deleteApplication(ctx,row){
 if(!await ctx.confirmPanel(_mgText("Delete application?"),p(_mgText("Remove this application and its private notes? This does not delete a client account or send a message.")),_mgText("Delete application")))return;
 await ctx.api('admin/applications/delete',{id:row.id});await ctx.refresh({fresh:true});
}
export async function applicationDecision(ctx,row){
 const next=await panel(_mgText("What happens next?"),(body,close)=>body.append(p(row.name),p(_mgText("Choose whether to invite them to coaching. Your notes stay private."),'muted'),e('div',{class:'heading-actions'},button(_mgText("Invite to coaching"),()=>close('invite'),''),button(_mgText("Do not invite"),()=>close('decline'),'quiet'),button(_mgText("Decide later"),()=>close(null),'quiet'))));
 if(next==='invite')return inviteApplication(ctx,row);if(next==='decline')return declineApplication(ctx,row);
}
