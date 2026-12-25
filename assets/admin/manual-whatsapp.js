import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
export const deliveryOptions=ctx=>[{value:'email',label:_mgText("Email")},{value:'whatsapp_manual',label:_mgText("WhatsApp — send manually")},...(ctx.status.whatsappReady?[{value:'whatsapp',label:_mgText("WhatsApp — automatic")}]:[])];
export const selectedChannel=(ctx,value)=>value==='whatsapp'&&!ctx.status.whatsappReady?'whatsapp_manual':value||'email';
export async function showManualMessage(ctx,delivery,{title=_mgText("Send on WhatsApp"),sentAction}={}){
 const message=e('textarea',{readonly:true,rows:6,'aria-label':_mgAdminText('WhatsApp message')});message.value=delivery.message;const copied=p('','field-note'),copy=button(_mgAdminText('Copy message'),async()=>{try{await navigator.clipboard.writeText(delivery.message);copied.textContent=_mgText("Message copied.");}catch{message.focus();message.select();copied.textContent=_mgText("Select and copy the message.");}}),body=e('div',{},p(_mgFormat("Send this message to {value1}.", {value1: delivery.phone})),delivery.expiresAt?p(_mgFormat("Code expires {value1}.", {value1: dateTime(delivery.expiresAt)}),'field-note'):null,message,e('div',{class:'heading-actions'},copy,e('a',{href:delivery.whatsappUrl,target:'_blank',rel:'noopener noreferrer',class:'button secondary'},_mgAdminText('Open WhatsApp'))),copied);
 if(await ctx.confirmPanel(title,body,sentAction?_mgText("Mark as sent"):_mgText("Done"))&&sentAction)await sentAction();
}
export async function sendManualCheckin(ctx,id){try{const message=await ctx.api('admin/checkins/manual-message',{id});await showManualMessage(ctx,message,{sentAction:()=>ctx.mutate('admin/checkins/manual-sent',{id},_mgText("Check-in marked as sent on WhatsApp."))});}catch(error){ctx.error(error);}}
export async function sendManualCode(ctx,id){try{const message=await ctx.api('admin/manual-download-code',{id});await showManualMessage(ctx,message,{title:_mgText("Send verification code")});await ctx.refresh();}catch(error){ctx.error(error);}}
export const pendingManualCodes=ctx=>ctx.clients.flatMap(client=>client.downloads.filter(link=>link.manual_requested_at&&!link.used_at&&!link.revoked_at&&link.expires_at>Date.now()).map(link=>({client,link})));
