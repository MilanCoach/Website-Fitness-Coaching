export function clientWebsiteOrigin(env={},fallback='https://milangrubor.com'){
 const url=new URL(env.DOMAIN_PUBLIC_ORIGIN||env.ONBOARDING_ORIGIN||fallback);
 if(url.hostname==='admin.milangrubor.com')return 'https://milangrubor.com';
 return url.origin;
}
export function normaliseClientMailLink(value,env={}){
 if(typeof value!=='string')return value;
 try{
  const url=new URL(value),publicOrigin=clientWebsiteOrigin(env);
  const known=new Set([env.DOMAIN_ADMIN_ORIGIN,env.ONBOARDING_ORIGIN,env.DOMAIN_PUBLIC_ORIGIN,'https://admin.milangrubor.com'].filter(Boolean).map(value=>new URL(value).origin));
  if(known.has(url.origin)&&/^\/(?:onboarding\/(?:contract|questionnaire|guardian|download|payment|verify-whatsapp)|check-in|cancel)(?:\/|$)/.test(url.pathname))return publicOrigin+url.pathname+url.search+url.hash;
 }catch{}
 return value;
}
