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
  const price=form.querySelector('.agreement-facts dd:not([data-start-date])');if(price)price.textContent=money+' · '+copy.label;
  for(const item of [...form.querySelectorAll('.order-summary dd')].slice(0,3))item.textContent=money;
  const note=form.querySelector('.submit-note');if(note)note.textContent=copy.contractNotice;
  controls.submit.textContent=copy.submit;controls.submitText=copy.submit;
 };
 const refresh=controls.refresh;controls.refresh=()=>{refresh();apply();};apply();
}
