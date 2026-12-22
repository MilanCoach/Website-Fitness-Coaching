import {el as e,button,paragraph as p} from '../coaching/ui.js';
import {getLanguage} from '../i18n/core.js';
import {paymentExemptionCopy} from '../coaching/payment-exemption.js';
export const exemptionLabel=()=>paymentExemptionCopy(getLanguage()).label;

export function exemptionBadge(client){
 const state=client.paymentExemption;if(!state?.enabled&&!state?.pending)return null;
 return e('span',{class:'status-text '+(state.pending?'status-pending':'status-success'),'data-payment-exemption':'true'},paymentExemptionCopy(getLanguage()).label+(state.pending?'…':''));
}
export function paymentExemptionCard(ctx,client,state=client.paymentExemption){
 const copy=paymentExemptionCopy(getLanguage()),active=state?.enabled,pending=state?.pending;
 const card=e('section',{class:'workspace-card panelbody payment-exemption-card'},e('h2',{},copy.title));
 if(active||pending)card.append(exemptionBadge({...client,paymentExemption:state}),p(pending?copy.pending:copy.enabled,'field-note'));
 card.append(button(pending?copy.retry:active?copy.remove:copy.add,async()=>{
  try{
   if(!pending&&!await ctx.confirmPanel(active?copy.removeTitle:copy.applyTitle,p(active?copy.removeBody:copy.applyBody),active?copy.remove:copy.apply))return;
   await ctx.mutate('admin/billing/payment-exemption',{clientId:client.id,enabled:!active,version:state?.version||0},active?copy.removed:copy.added);
  }catch(error){try{await ctx.refresh?.({fresh:true});}catch{}const messages={payment_exemption_unsettled_payment:copy.unsettled,payment_exemption_pending:copy.pending,payment_exemption_changed:copy.changed};if(messages[error.code])error.message=messages[error.code];ctx.error(error);}
 },'secondary'));
 return card;
}
