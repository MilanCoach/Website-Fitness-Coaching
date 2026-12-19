const DAY=86400000;
export class BillingRuleError extends Error{constructor(code,field){super(code);this.code=code;this.field=field;}}
const invalid=(code,field)=>{throw new BillingRuleError(code,field);};
export const isoDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
export const addDays=(date,days)=>{if(!isoDate(date)||!Number.isInteger(days))invalid('invalid_date');return new Date(Date.parse(date)+days*DAY).toISOString().slice(0,10);};
export const daysBetween=(a,b)=>{if(!isoDate(a)||!isoDate(b))invalid('invalid_date');return Math.round((Date.parse(b)-Date.parse(a))/DAY);};
export const monthEnd=date=>{if(!isoDate(date))invalid('invalid_date');const [year,month]=date.split('-').map(Number);return new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);};
export function monthAnchor(start,offset=0){if(!isoDate(start)||!Number.isInteger(offset))invalid('invalid_start_date');const [y,m,d]=start.split('-').map(Number),point=new Date(Date.UTC(y,m-1+offset,1));point.setUTCDate(Math.min(d,new Date(Date.UTC(point.getUTCFullYear(),point.getUTCMonth()+1,0)).getUTCDate()));return point.toISOString().slice(0,10);}
export const cycleAnchor=(start,offset=0,offer={})=>offer.billingCycleDays===30?addDays(start,offset*30):monthAnchor(start,offset);
export function periodAt(start,date,offer={}){if(!isoDate(start)||!isoDate(date))invalid('invalid_date');if(offer.billingCycleDays===30){const index=Math.floor(daysBetween(start,date)/30),from=cycleAnchor(start,index,offer),until=addDays(from,30);return {index,start:from,end:addDays(until,-1),until};}const [sy,sm]=start.split('-').map(Number),[y,m]=date.split('-').map(Number);let index=(y-sy)*12+m-sm;if(monthAnchor(start,index)>date)index--;const from=monthAnchor(start,index),until=monthAnchor(start,index+1);return {index,start:from,end:addDays(until,-1),until};}
export function euroMinor(value,{allowZero=true}={}){const text=String(value??'').trim();if(!/^\d{1,5}(?:[.,]\d{1,2})?$/.test(text))invalid('invalid_price');const number=Math.round(Number(text.replace(',','.'))*100);if(!Number.isSafeInteger(number)||number>1000000||number<(allowZero?0:1))invalid('invalid_price');return number;}
export function normaliseOffer(input={}){
 const monthlyMinor=input.monthlyMinor===undefined?20000:Number(input.monthlyMinor),promotionalMinor=input.promotionalMinor===undefined||input.promotionalMinor===null||input.promotionalMinor===''?null:Number(input.promotionalMinor),promotionalMonths=input.promotionalMonths===undefined||input.promotionalMonths===null||input.promotionalMonths===''?null:Number(input.promotionalMonths),assessmentMinor=input.assessmentMinor===undefined?5000:Number(input.assessmentMinor);
 for(const value of [monthlyMinor,assessmentMinor,...(promotionalMinor===null?[]:[promotionalMinor])])if(!Number.isSafeInteger(value)||value<0||value>1000000)invalid('invalid_price');
 if(assessmentMinor>5000)invalid('assessment_exceeds_contract_cap');
 if(promotionalMinor!==null&&promotionalMinor>monthlyMinor)invalid('promotion_above_regular_price');
 if(promotionalMonths!==null&&(!Number.isInteger(promotionalMonths)||promotionalMonths<1||promotionalMonths>120||promotionalMinor===null))invalid('invalid_promotion_duration');
 if(input.billingCycleDays!==undefined&&input.billingCycleDays!==null&&input.billingCycleDays!==30)invalid('invalid_billing_cycle');
 return {monthlyMinor,promotionalMinor,promotionalMonths,assessmentMinor,currency:'eur',...(input.billingCycleDays===30?{billingCycleDays:30}:{})};
}
export const feeForPeriod=(offer,index)=>{offer=normaliseOffer(offer);return offer.promotionalMinor!==null&&(offer.promotionalMonths===null||index<offer.promotionalMonths)?offer.promotionalMinor:offer.monthlyMinor;};
export function firstInvoiceParts(offer){const total=feeForPeriod(offer,0),assessment=Math.min(normaliseOffer(offer).assessmentMinor,total);return {total,assessment,support:total-assessment};}
export const offerText=offer=>{offer=normaliseOffer(offer);const format=amount=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(amount/100),unit=offer.billingCycleDays===30?' every 30 days':' per month',period=offer.billingCycleDays===30?' paid 30-day cycle':' paid month';return offer.promotionalMinor===null?format(offer.monthlyMinor)+unit:offer.promotionalMonths===null?format(offer.promotionalMinor)+unit:format(offer.promotionalMinor)+unit+' for '+offer.promotionalMonths+period+(offer.promotionalMonths===1?'':'s')+', then '+format(offer.monthlyMinor)+unit;};
export function calendarBlocks(start,end){
 if(!isoDate(start)||!isoDate(end)||end<start||daysBetween(start,end)>366)invalid('invalid_pause_dates');const blocks=[];let date=start;
 while(date<=end){const day=Number(date.slice(8));if(day!==1&&day!==16)invalid('pause_requires_calendar_halves');const finish=day===1?date.slice(0,8)+'15':monthEnd(date);if(finish>end)invalid('pause_requires_calendar_halves');blocks.push({start:date,end:finish,days:daysBetween(date,finish)+1});date=addDays(finish,1);}
 return blocks;
}
export function entitlementYear(coachingStart,date){const start=new Date(coachingStart),current=new Date(date);let year=current.getUTCFullYear()-start.getUTCFullYear();if(monthAnchor(coachingStart,year*12)>date)year--;return year;}
export function pauseCreditPlan({coachingStart,start,end,offer,existing=[],healthException=false,shortNoticeApproved=false,noticeDate,priceChanges=[]}){
 if(offer?.billingCycleDays===30)return thirtyDayPause({coachingStart,start,end,offer,existing,healthException,shortNoticeApproved,noticeDate,priceChanges});
 if(!isoDate(coachingStart))invalid('invalid_start_date');offer=normaliseOffer(offer);const blocks=calendarBlocks(start,end);
 if(start<coachingStart)invalid('pause_before_coaching');if(!healthException&&start<monthAnchor(coachingStart,1))invalid('pause_during_first_month');
 if(noticeDate&&(!isoDate(noticeDate)||!shortNoticeApproved&&daysBetween(noticeDate,start)<14))invalid('pause_requires_notice_or_agreement');
 const active=existing.filter(pause=>pause.state!=='cancelled');for(const pause of active)if(start<=pause.end&&end>=pause.start)invalid('pause_overlaps_existing');
 if(!healthException){const use=new Map();for(const pause of active.filter(pause=>!pause.healthException))for(const block of calendarBlocks(pause.start,pause.end)){const year=entitlementYear(coachingStart,block.start);use.set(year,(use.get(year)||0)+1);}for(const block of blocks){const year=entitlementYear(coachingStart,block.start);use.set(year,(use.get(year)||0)+1);if(use.get(year)>2)invalid('annual_pause_allowance_exceeded');}}
 const allocation=new Map();
 for(const block of blocks){const segments=[];let cursor=block.start;while(cursor<=block.end){const period=periodAt(coachingStart,cursor),last=period.end<block.end?period.end:block.end;const change=priceChanges.filter(change=>change.effectiveDate<=period.start).sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate)).at(-1),fee=change?feeForPeriod(change.offer,periodAt(change.effectiveDate,period.start).index):feeForPeriod(offer,period.index);segments.push({period,from:cursor,through:last,days:daysBetween(cursor,last)+1,fee});cursor=addDays(last,1);}
  const exact=segments.map(segment=>(block.start.endsWith('-01')?Math.ceil(segment.fee/2):Math.floor(segment.fee/2))*segment.days/block.days),rounded=exact.map(Math.floor),target=Math.round(exact.reduce((sum,value)=>sum+value,0));let remainder=target-rounded.reduce((sum,value)=>sum+value,0);const order=exact.map((value,index)=>({index,remainder:value-rounded[index]})).sort((a,b)=>b.remainder-a.remainder||a.index-b.index);for(const {index}of order){if(!remainder)break;rounded[index]++;remainder--;}
  segments.forEach((segment,index)=>{const key=segment.period.start,entry=allocation.get(key)||{periodStart:key,periodEnd:segment.period.end,amount:0,blocks:[]};entry.amount+=rounded[index];entry.blocks.push({start:segment.from,end:segment.through,amount:rounded[index]});allocation.set(key,entry);});
 }
 const periods=[...allocation.values()].sort((a,b)=>a.periodStart.localeCompare(b.periodStart));return {start,end,halfMonths:blocks.length,totalCredit:periods.reduce((sum,entry)=>sum+entry.amount,0),periods,currency:'eur',billingDatesUnchanged:true};
}
export function cancellationPlan({coachingStart,receivedDate,requestedDate,pauses=[],extraordinary=false,offer={}}){
 if(!isoDate(coachingStart)||!isoDate(receivedDate)||requestedDate&&!isoDate(requestedDate))invalid('invalid_cancellation_date');
 const current=receivedDate<coachingStart?periodAt(coachingStart,coachingStart,offer):periodAt(coachingStart,receivedDate,offer),limit=monthAnchor(receivedDate,1),ordinaryEnd=current.index>0&&limit<current.end?limit:current.end;
 if(extraordinary)return {receivedDate,requestedDate:requestedDate||receivedDate,requiresReview:true,reason:'extraordinary'};
 if(requestedDate&&requestedDate<ordinaryEnd)invalid('cancellation_before_paid_period_end');const end=requestedDate||ordinaryEnd;
 const ranges=pauses.filter(pause=>pause.state!=='cancelled'&&pause.end>=receivedDate).sort((a,b)=>a.start.localeCompare(b.start));
 for(let index=0;index<ranges.length;index++){const first=ranges[index];if(first.start>end)break;let covered=first.end;for(const following of ranges.slice(index+1)){if(following.start>addDays(covered,1))break;if(following.end>covered)covered=following.end;}if(covered>=end){const endsImmediately=receivedDate>=first.start;return {receivedDate,endDate:endsImmediately?receivedDate:first.start,exclusiveDate:endsImmediately?receivedDate:first.start,ordinaryEnd,endsImmediately,reason:'wholly_paused',requiresNoResumptionConfirmation:true};}}
 return {receivedDate,endDate:end,exclusiveDate:addDays(end,1),ordinaryEnd,endsImmediately:false,reason:'ordinary'};
}
export function berlinTimestamp(date,time='00:00'){
 if(!isoDate(date)||!/^\d{2}:\d{2}$/.test(time))invalid('invalid_date');const [hours,minutes]=time.split(':').map(Number);if(hours>23||minutes>59)invalid('invalid_time');const wanted=Date.parse(date+'T'+time+':00Z'),format=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});let instant=wanted;for(let i=0;i<3;i++){const parts=Object.fromEntries(format.formatToParts(new Date(instant)).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));const local=Date.parse(parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute+':'+parts.second+'Z');instant+=wanted-local;}return Math.floor(instant/1000);
}
export const cycleTimestamp=(start,index,offer={})=>offer.billingCycleDays===30?berlinTimestamp(start,'12:00')+index*30*86400:berlinTimestamp(monthAnchor(start,index),'12:00');
function thirtyDayPause({coachingStart,start,end,offer,existing,healthException,shortNoticeApproved,noticeDate,priceChanges}){
 if(!isoDate(coachingStart)||!isoDate(start)||!isoDate(end)||end<start||daysBetween(start,end)>366)invalid('invalid_pause_dates');
 const days=daysBetween(start,end)+1;
 if(!healthException&&![15,30].includes(days))invalid('pause_requires_15_or_30_days');
 if(start<coachingStart)invalid('pause_before_coaching');
 if(!healthException&&start<cycleAnchor(coachingStart,1,offer))invalid('pause_during_first_cycle');
 if(noticeDate&&(!isoDate(noticeDate)||!shortNoticeApproved&&daysBetween(noticeDate,start)<14))invalid('pause_requires_notice_or_agreement');
 const active=existing.filter(p=>p.state!=='cancelled');for(const p of active)if(start<=p.end&&end>=p.start)invalid('pause_overlaps_existing');
 if(!healthException){
  const usage=new Map();
  for(const p of [...active.filter(p=>!p.healthException),{start,end}])for(let day=p.start;day<=p.end;day=addDays(day,1)){const year=entitlementYear(coachingStart,day);usage.set(year,(usage.get(year)||0)+1);if(usage.get(year)>30)invalid('annual_pause_allowance_exceeded');}
 }
 const segments=[];let cursor=start;
 while(cursor<=end){const period=periodAt(coachingStart,cursor,offer),last=period.end<end?period.end:end,change=priceChanges.filter(c=>c.effectiveDate<=period.start).sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate)).at(-1),fee=change?feeForPeriod(change.offer,periodAt(change.effectiveDate,period.start,offer).index):feeForPeriod(offer,period.index);segments.push({period,from:cursor,through:last,exact:fee*daysBetween(cursor,addDays(last,1))/30});cursor=addDays(last,1);}
 const target=Math.round(segments.reduce((n,s)=>n+s.exact,0));let remainder=target-segments.reduce((n,s)=>n+Math.floor(s.exact),0);
 const rounded=segments.map(s=>Math.floor(s.exact));for(const {i} of segments.map((s,i)=>({i,f:s.exact-rounded[i]})).sort((a,b)=>b.f-a.f||a.i-b.i)){if(!remainder)break;rounded[i]++;remainder--;}
 const periods=segments.map((s,i)=>({periodStart:s.period.start,periodEnd:s.period.end,amount:rounded[i],blocks:[{start:s.from,end:s.through,amount:rounded[i]}]}));
 return {start,end,days,halfMonths:days/15,totalCredit:target,periods,currency:'eur',billingDatesUnchanged:true};
}
