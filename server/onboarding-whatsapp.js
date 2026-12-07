import {automaticWhatsApp} from './whatsapp-mode.js';
import {fail} from './onboarding-core.js';
export async function sendDownloadCode(env,to,code,fetcher=globalThis.fetch){
 if(!automaticWhatsApp(env)||!env.SEVEN_API_KEY||!env.SEVEN_WHATSAPP_FROM||!env.SEVEN_WHATSAPP_TEMPLATE)fail('whatsapp_setup_required',503);
 const response=await fetcher('https://gateway.seven.io/api/waba/messages',{method:'POST',headers:{'X-Api-Key':env.SEVEN_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.SEVEN_WHATSAPP_FROM.replace(/\D/g,''),to:to.replace(/\D/g,''),type:'template',template:env.SEVEN_WHATSAPP_TEMPLATE,language:env.SEVEN_WHATSAPP_LANGUAGE||'en_US',components:{body:[{type:'text',text:code}],buttons:[{type:'button',sub_type:'url',index:0,parameters:[{type:'text',text:code}]}]}}),signal:AbortSignal.timeout(15000),redirect:'manual'});
 let result;try{result=await response.json();}catch{fail('whatsapp_delivery_failed',503);}
 if(!response.ok||result.success===false||result.error_code||result.error_message||result.sms_type&&String(result.success)!=='100'||result.messages?.some(message=>message.success===false||message.error))fail('whatsapp_delivery_failed',503);
 return true;
}
