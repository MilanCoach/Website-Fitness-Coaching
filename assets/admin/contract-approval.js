import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {ageOn} from '../onboarding/schema.js';
import {el as e,button,paragraph as p} from '../coaching/ui.js';
export function acceptOfferButton(ctx,client){
 return button(client.contract.contract_state==='provider_acceptance_sending'?_mgText("Retry acceptance email"):_mgText("Accept offer & email contract"),async()=>{
  try{
   const detail=await ctx.api('admin/client',{clientId:client.id}),minor=detail.identity?.birthDate&&ageOn(detail.identity.birthDate,Date.now())<18;
   const authority=e('input',{type:'checkbox'}),body=e('div',{},p(_mgFormat("Accept {value1}’s submitted offer on its existing terms. The acceptance email will include the completed contract PDF. Payment setup becomes available after that email is sent.", {value1: client.name})),p(_mgFormat("Agreed coaching start: {value1}", {value1: detail.snapshot.startDate})),p(_mgAdminText('Confirm that the country, proposed start and service scope are suitable.')));
   if(minor)body.append(e('label',{class:'choice'},authority,e('span',{},_mgAdminText('I have checked every required guardian approval and verified their authority.'))));
   if(!await ctx.confirmPanel(_mgText("Accept this coaching offer?"),body,_mgText("Accept & send")))return;
   if(minor&&!authority.checked)throw new Error(_mgText("Confirm the guardian authority check before accepting."));
   await ctx.mutate('admin/accept-contract',{id:client.contract.id,confirm:true,guardianAuthorityConfirmed:authority.checked},_mgText("Acceptance queued with the completed contract attachment."));
  }catch(error){ctx.error(error);}
 },'primary');
}
