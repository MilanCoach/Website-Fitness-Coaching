import {adminText as _mgAdminText} from './text.js';
import {ageOn} from '../onboarding/schema.js';
import {el as e,button,paragraph as p} from '../coaching/ui.js';
export function acceptOfferButton(ctx,client){
 return button(client.contract.contract_state==='provider_acceptance_sending'?'Retry acceptance email':'Accept offer & email contract',async()=>{
  try{
   const detail=await ctx.api('admin/client',{clientId:client.id}),minor=detail.identity?.birthDate&&ageOn(detail.identity.birthDate,Date.now())<18;
   const authority=e('input',{type:'checkbox'}),body=e('div',{},p('Accept '+client.name+'’s submitted offer on its existing terms. The acceptance email will include the completed contract PDF. Payment setup becomes available after that email is sent.'),p('Agreed coaching start: '+detail.snapshot.startDate),p(_mgAdminText('Confirm that the country, proposed start and service scope are suitable.')));
   if(minor)body.append(e('label',{class:'choice'},authority,e('span',{},_mgAdminText('I have checked every required guardian approval and verified their authority.'))));
   if(!await ctx.confirmPanel('Accept this coaching offer?',body,'Accept & send'))return;
   if(minor&&!authority.checked)throw new Error('Confirm the guardian authority check before accepting.');
   await ctx.mutate('admin/accept-contract',{id:client.contract.id,confirm:true,guardianAuthorityConfirmed:authority.checked},'Acceptance queued with the completed contract attachment.');
  }catch(error){ctx.error(error);}
 },'primary');
}
