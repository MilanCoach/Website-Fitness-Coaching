import {isPhone} from '../assets/pwa/phone.js';
export {isPhone};
export function phoneRequest(request){return isPhone(request.headers.get('User-Agent')||'',{mobile:request.headers.get('Sec-CH-UA-Mobile')==='?1'});}
export function mobileOnlyPage(website){
 const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Mobile devices only | MG Coaching</title><link rel="stylesheet" href="/assets/onboarding/onboarding.css"><link rel="stylesheet" href="/assets/theme.css"><link rel="stylesheet" href="/assets/planner/planner.css"><script src="/assets/theme.js"></script></head><body><main class="planner"><section class="portal-login mobile-only"><h1>Available only on mobile devices</h1><p>Open MG Coaching on your phone to access your coaching app.</p><nav class="portal-login-footer" aria-label="Contract options"><a class="button secondary" href="'+escape(website)+'/cancel">Cancel contract</a><a class="button secondary" href="'+escape(website)+'/cancel#withdraw">Withdraw from contract</a></nav></section></main></body></html>';
}
