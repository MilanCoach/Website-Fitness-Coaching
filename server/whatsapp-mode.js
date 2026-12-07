export const automaticWhatsApp=env=>env.WHATSAPP_DELIVERY_MODE==='api';
export const whatsappMode=env=>automaticWhatsApp(env)?'api':'manual';
export const whatsappMessage=(phone,message)=>({phone,message,whatsappUrl:'https://wa.me/'+phone.replace(/\D/g,'')+'?text='+encodeURIComponent(message)});
