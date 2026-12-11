import {isPhone,phoneLanding} from './phone.js';
const allowed=isPhone(navigator.userAgent,{mobile:navigator.userAgentData?.mobile,maxTouchPoints:navigator.maxTouchPoints});
if(allowed)await import('../planner/client.js');
else{
 let website=location.hostname.includes('sandbox')?'https://sandbox.milangrubor.com':'https://milangrubor.com';
 try{const response=await fetch('/pwa-config.json',{cache:'no-store'});if(response.ok)website=(await response.json()).websiteOrigin;}catch{}
 phoneLanding(website);
}
