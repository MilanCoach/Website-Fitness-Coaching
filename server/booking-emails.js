import {normalizeLanguage} from '../assets/i18n/core.js';
import {localizedEmailSpec,emailValues} from './email-locale.js';
import {renderLiquid} from './email-copy.js';
import {publicReviewedMessage} from './email-policy.js';
export const BOOKING_EMAILS=Object.freeze({
  bookingVerification:{subject:'Confirm your booking',body:'<p>Hello {{guestName}},</p><p>Your selected time is held for one hour. Confirm your email to complete your booking.</p><p>{{bookingTime}}<br>{{contactLabel}}</p><p>If you did not request this booking, you can ignore this email.</p>',action:'Confirm my booking',secondaryAction:'Choose another time'},
  bookingExpired:{subject:'Your booking was not completed',body:'<p>Your booking was not completed. The selected time is no longer reserved.</p><p>You can choose another time with your details already filled in using the private link below. This retry link expires after 48 hours.</p>',action:'Choose another time'},
});

export function bookingEmailHTML(kind){
  const spec=BOOKING_EMAILS[kind];if(!spec)throw new TypeError('Unknown booking email');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="margin:0;background:#f7f8fa;color:#20242c;font:19px/1.6 Garamond,Georgia,serif"><div style="max-width:560px;margin:32px auto;padding:32px;background:#fff;border:1px solid #d5dae2;border-radius:10px"><p style="margin:0 0 24px;font-size:23px">Milan Grubor Coaching</p><h1 style="font-size:30px;line-height:1.25">'+spec.subject+'</h1>'+spec.body+'{% if hasPrimaryUrl %}<p style="margin-top:28px"><a href="{{primaryUrl}}" style="display:inline-block;padding:12px 20px;background:#2458ad;border-radius:6px;color:#fff;text-decoration:none">'+spec.action+'</a></p>{% endif %}'+(spec.secondaryAction?'{% if hasSecondaryUrl %}<p style="margin-top:24px;padding-top:20px;border-top:1px solid #d5dae2"><a href="{{secondaryUrl}}">'+spec.secondaryAction+'</a></p>{% endif %}':'')+'</div></body></html>';
}

const entities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','{':'&#123;','}':'&#125;'};
const escape=value=>String(value??'').replace(/[&<>"'{}]/g,c=>entities[c]).replace(/\r?\n/g,'<br>');
export function bookingTemplateMessage(env,message){
  const audio={whatsappAudioGuest:'bookingConfirmation',whatsappAudioOwner:'bookingOwner',audioRescheduledGuest:'bookingRescheduledGuest',audioRescheduledOwner:'bookingRescheduledOwner',audioCancelledGuest:'bookingCancelledGuest',audioCancelledOwner:'bookingCancelledOwner'}[message.templateKey];
  if(audio){const values=message.data||{},cancelled=message.templateKey.startsWith('audioCancelled'),data={audioCall:true,applicationId:values.applicationId,language:normalizeLanguage(values.language||message.language),recipientName:values.guestName,meetingTime:values.bookingTime,previousMeetingTime:values.bookingTime,durationMinutes:25,hasZoomUrl:false,hasDayBeforeReminder:false,hasRescheduleUrl:!!message.url,rescheduleUrl:message.url||'',hasClientCancelUrl:false,clientCancelUrl:'',reason:values.reason||'',inviteToReschedule:!!message.url};const result=publicReviewedMessage(audio,{to:message.to,data},env);if(result?.body&&!cancelled)result.body=result.body.replace('minutes · Zoom','minutes · WhatsApp audio').replace("I'll send the Zoom link to this e-mail address before the call.","I'll call you on WhatsApp.").replace("I'll send the new Zoom link to this e-mail address before the call.","I'll call you on WhatsApp.").replace('The old appointment and Zoom room have been cancelled, so please use the new link.','The old time is no longer scheduled.');return result;}
  if(!BOOKING_EMAILS[message.templateKey])return null;
  let templates;try{templates=JSON.parse(env.BOOKING_PLUNK_TEMPLATES||'{}');}catch{templates={};}
  const template=templates[message.templateKey],language=normalizeLanguage(message.data?.language||message.language);if(!template&&language==='en')return null;
  const values={...message.data,primaryUrl:message.url||'',secondaryUrl:message.secondaryUrl||'',hasPrimaryUrl:!!message.url,hasSecondaryUrl:!!message.secondaryUrl};
  if(language!=='en'){const spec=localizedEmailSpec({subject:BOOKING_EMAILS[message.templateKey].subject,body:bookingEmailHTML(message.templateKey)},language);return{to:message.to,subject:spec.subject,body:renderLiquid(spec.body,emailValues(values,language)),...(env.MAIL_FROM?{reply:env.MAIL_FROM}:{})};}
  return {to:message.to,template,...(env.MAIL_FROM?{reply:env.MAIL_FROM}:{}),data:Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{value:typeof value==='boolean'?value:escape(value),persistent:false}]))};
}
