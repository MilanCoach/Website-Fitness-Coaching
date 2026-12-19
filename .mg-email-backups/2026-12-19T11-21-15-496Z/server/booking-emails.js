export const BOOKING_EMAILS=Object.freeze({
  bookingVerification:{subject:'Confirm your booking',body:'<p>Hello {{guestName}},</p><p>Your selected time is held for one hour. Confirm your email to complete your booking.</p><p>{{bookingTime}}<br>{{contactLabel}}</p><p>If you did not request this booking, you can ignore this email.</p>',action:'Confirm my booking',secondaryAction:'Choose another time'},
  bookingExpired:{subject:'Your booking was not completed',body:'<p>Your booking was not completed. The selected time is no longer reserved.</p><p>You can choose another time with your details already filled in using the private link below. This retry link expires after 48 hours.</p>',action:'Choose another time'},
  whatsappAudioGuest:{subject:'Your WhatsApp audio call is booked',body:'<p>Hello {{guestName}},</p><p>Your 25-minute call is confirmed for {{bookingTime}}.</p><p>Milan will call you on WhatsApp at {{phone}}.</p>',action:'Reschedule my call'},
  whatsappAudioOwner:{subject:'WhatsApp audio call booked',body:'<p>{{guestName}} ({{applicantEmail}})</p><p>{{bookingTime}}</p><p>Call them on WhatsApp: {{phone}}</p>{% if hasMessage %}<p>{{message}}</p>{% endif %}',action:'Manage this call'},
  audioRescheduledGuest:{subject:'WhatsApp audio call rescheduled',body:'<p>Hello {{guestName}},</p><p>Your new time is {{bookingTime}}.</p><p>Milan will call you on WhatsApp at {{phone}}.</p>',action:'Choose another time'},
  audioRescheduledOwner:{subject:'WhatsApp audio call rescheduled',body:'<p>{{guestName}} ({{applicantEmail}})</p><p>Your new time is {{bookingTime}}.</p><p>Call them on WhatsApp: {{phone}}</p>',action:'Manage this call'},
  audioCancelledGuest:{subject:'WhatsApp audio call cancelled',body:'<p>Hello {{guestName}},</p><p>Your WhatsApp audio call for {{bookingTime}} has been cancelled.</p>{% if hasReason %}<p>{{reason}}</p>{% endif %}',action:'Choose another time'},
  audioCancelledOwner:{subject:'WhatsApp audio call cancelled',body:'<p>The WhatsApp audio call with {{guestName}} ({{applicantEmail}}) for {{bookingTime}} has been cancelled.</p>{% if hasReason %}<p>{{reason}}</p>{% endif %}',action:'Manage this call'}
});

export function bookingEmailHTML(kind){
  const spec=BOOKING_EMAILS[kind];if(!spec)throw new TypeError('Unknown booking email');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="margin:0;background:#f7f8fa;color:#20242c;font:19px/1.6 Garamond,Georgia,serif"><div style="max-width:560px;margin:32px auto;padding:32px;background:#fff;border:1px solid #d5dae2;border-radius:10px"><p style="margin:0 0 24px;font-size:23px">Milan Grubor Coaching</p><h1 style="font-size:30px;line-height:1.25">'+spec.subject+'</h1>'+spec.body+'{% if hasPrimaryUrl %}<p style="margin-top:28px"><a href="{{primaryUrl}}" style="display:inline-block;padding:12px 20px;background:#2458ad;border-radius:6px;color:#fff;text-decoration:none">'+spec.action+'</a></p>{% endif %}'+(spec.secondaryAction?'{% if hasSecondaryUrl %}<p style="margin-top:24px;padding-top:20px;border-top:1px solid #d5dae2"><a href="{{secondaryUrl}}">'+spec.secondaryAction+'</a></p>{% endif %}':'')+'</div></body></html>';
}

const entities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','{':'&#123;','}':'&#125;'};
const escape=value=>String(value??'').replace(/[&<>"'{}]/g,c=>entities[c]).replace(/\r?\n/g,'<br>');
export function bookingTemplateMessage(env,message){
  if(!BOOKING_EMAILS[message.templateKey])return null;
  let templates;try{templates=JSON.parse(env.BOOKING_PLUNK_TEMPLATES||'{}');}catch{return null;}
  const template=templates[message.templateKey];if(!template)return null;
  const values={...message.data,primaryUrl:message.url||'',secondaryUrl:message.secondaryUrl||'',hasPrimaryUrl:!!message.url,hasSecondaryUrl:!!message.secondaryUrl};
  return {to:message.to,template,...(env.MAIL_FROM?{reply:env.MAIL_FROM}:{}),data:Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{value:typeof value==='boolean'?value:escape(value),persistent:false}]))};
}
