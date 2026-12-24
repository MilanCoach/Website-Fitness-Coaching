import {normaliseOffer,feeForPeriod,firstInvoiceParts,offerText} from '../coaching/billing-rules.js';
import { monthlyPeriod } from './schema.js';
export function contractText(text,snapshot,identity={}) {
 const p=snapshot.provider,period=monthlyPeriod(snapshot.startDate,0,snapshot.offer||{}),offer=normaliseOffer(snapshot.offer||{monthlyMinor:snapshot.monthlyFee||20000}),parts=firstInvoiceParts(offer),money=value=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(value/100);
 const values={
  'Half cycle fee':money(feeForPeriod(offer,0)/2),'Full cycle fee':money(feeForPeriod(offer,0)),'Regular monthly fee':money(offer.monthlyMinor),'Monthly fee':money(feeForPeriod(offer,0)),'Initial payment':money(parts.total),'Assessment amount':money(parts.assessment),'First support amount':money(parts.support),'Price offer terms':offerText(offer),
  'Client full name':identity.name,'Client street and house number':identity.street,
  'Client postcode and city':[identity.postcode,identity.city].filter(Boolean).join(' '),
  'Client country of residence':identity.country,'Client email':identity.email,'Client telephone':identity.phone,
  'Client WhatsApp number':identity.whatsappPhone||identity.phone,'Coaching language':({en:'English',fr:'Français',de:'Deutsch',sr:'Srpski'})[identity.coachingLanguage||'en'],'Price':money(feeForPeriod(offer,0)),'Client full postal address':[identity.street,identity.postcode,identity.city,identity.country].filter(Boolean).join(', '),
  'Provider street and house number':p.street,'Provider postcode and city':p.postcodeCity,
  'Agreed start date':snapshot.startDate,'Initial term end date':period.end,
  'Contract conclusion date':identity.concludedAt||(snapshot.formation==='provider_acceptance_v1'?'[Pending provider acceptance]':'[Recorded on submission]'),
  'Client-data backup providers, protection and deletion cycle':p.backups,
  'Insurer name':p.insurer,'Insurer postal address':p.insurerAddress,'Insurance territorial scope':p.insuranceScope,
  'SEPA creditor identifier':p.creditorId,'Mandate reference':identity.mandateReference
 };
 return text.replace(/«([^»]+)»/g,(_,key)=>values[key]||'[To be completed before invitations]').replace(/on page 1/g,'in the client details');
}

export function pricedClauseHint(key,snapshot,fallback){
 const offer=normaliseOffer(snapshot.offer||{monthlyMinor:snapshot.monthlyFee||20000}),parts=firstInvoiceParts(offer),fee=feeForPeriod(offer,0),money=value=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(value/100);
 if(key==='4.2')return 'The '+money(parts.assessment)+' assessment and starting plan are included in your first '+money(parts.total)+' payment. They are not an additional onboarding charge.';
 if(offer.billingCycleDays===30&&key==='6.1')return 'You can pause for 30 days per year: one 30-day block or two 15-day blocks, starting on agreed dates. A 15-day pause reduces the applicable cycle fee by half.';
 if(offer.billingCycleDays===30&&key==='6.6')return 'At '+money(fee)+' every 30 days, a 15-day pause reduces fees by '+money(fee/2)+' and a 30-day pause by '+money(fee)+'. The reduction uses the agreed price for the paused days.';
 if(key==='6.1')return 'Calendar half-months mean the 1st–15th or the 16th–month-end. At a monthly fee of '+money(fee)+', a calendar half-month pause gives a reduction of approximately '+money(Math.ceil(fee/2))+'. The agreed price for the pause period is used.';
 if(key==='6.6')return 'At a monthly fee of '+money(fee)+', both agreed calendar halves reduce fees by '+money(fee)+'. One half gives approximately '+money(Math.ceil(fee/2))+'. Credits already applied to the same period are taken into account in any refund. Half-cent amounts are rounded so both halves total the full monthly fee.';
 return fallback;
}
