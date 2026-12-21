import {normalizeLanguage} from '../assets/i18n/core.js';
import {publicReviewedMessage} from './email-policy.js';
import { EMAIL_TEMPLATES } from "./email-templates.js";

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "{": "&#123;", "}": "&#125;" };
const escapeText = value => value.replace(/[&<>"'{}]/g, character => entities[character]).replace(/\r?\n/g, "<br>");

export function templateMessage(templateKey, { to, reply, data = {} },env={}) {
  const reviewed=publicReviewedMessage(templateKey,{to,reply,data},env);if(reviewed!==undefined){if(!reviewed)return null;const owner=['enquiryOwner','bookingOwner','bookingRescheduledOwner'].includes(templateKey);if(owner||normalizeLanguage(data.language)!=='en')return reviewed;let ids={};try{ids=JSON.parse(env.ONBOARDING_PLUNK_TEMPLATES||'{}');}catch{}const canonical={enquiryReceipt:'website-request received',bookingConfirmation:'booking-confirmation',bookingReminder:'booking-reminder',bookingRescheduledGuest:'booking-rescheduled confirmation',bookingCancelledGuest:'booking-cancellation confirmation',newsletterConfirmation:'newsletter-confirm subscription'}[templateKey];return{template:ids[canonical]||EMAIL_TEMPLATES[templateKey],...reviewed,data:Object.fromEntries(Object.entries(data).map(([key,value])=>[key,{value:typeof value==='string'?escapeText(value):value,persistent:false}]))};}
  const template = EMAIL_TEMPLATES[templateKey];
  if (!template) throw new TypeError("Unknown email template");
  return {
    template,
    to,
    ...(reply ? { reply } : {}),
    data: Object.fromEntries(Object.entries(data).map(([key, value]) => [
      key, { value: typeof value === "string" ? escapeText(value) : value, persistent: false }
    ]))
  };
}
