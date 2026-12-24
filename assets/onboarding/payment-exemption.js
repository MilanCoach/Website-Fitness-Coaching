import {getLanguage,localeFor} from '../i18n/core.js';
import {paymentExemptionCopy} from '../coaching/payment-exemption.js';

export function applyContractExemption(ctx,controls){
 if(!ctx.view.snapshot.paymentExempt)return;
 const apply=()=>{
  const copy=paymentExemptionCopy(getLanguage()),form=controls.form,recurring=form.querySelector('#stripe-recurring');
  if(recurring){recurring.required=false;recurring.disabled=true;recurring.checked=false;recurring.closest('label').hidden=true;}
  ctx.state.stripeRecurringConsent=false;ctx.state.paymentMethodPreference='none';
  let notice=form.querySelector('[data-exemption-notice]');
  if(!notice){notice=document.createElement('p');notice.className='field-note';notice.dataset.exemptionNotice='true';form.querySelector('.order-summary')?.before(notice);}
  notice.textContent=copy.enabled;
  const money=new Intl.NumberFormat(localeFor(getLanguage()),{style:'currency',currency:'EUR'}).format(0);
  for(const id of ['summary-price','order-price','order-first-payment']){const item=form.querySelector('#'+id);if(item)item.textContent=money;}
  const parts=form.querySelector('#order-first-parts');if(parts)parts.textContent=copy.contractNotice;
  const note=form.querySelector('.submit-note');if(note)note.textContent=copy.contractNotice;
  controls.submit.textContent=copy.submit;controls.submitText=copy.submit;
 };
 const refresh=controls.refresh;controls.refresh=()=>{refresh();apply();};apply();
}
