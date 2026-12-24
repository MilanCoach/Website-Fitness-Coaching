import {normaliseQuestionnaireAnswers} from '../assets/onboarding/questionnaire-state.js';
import {normaliseOffer,offerText} from '../assets/coaching/billing-rules.js';
import {BUSINESS} from '../assets/business-details.js';
import {COUNTRY_CODES} from '../assets/onboarding/countries.js';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { CONTENT_VERSION, CLIENT_FIELDS, CONSENTS, QUESTIONNAIRE_SECTIONS, SEPA_COUNTRIES, ageOn, birthDateBounds } from '../assets/onboarding/schema.js';
import { CONTRACT_SECTIONS } from '../assets/onboarding/contract-content.js';
import { identityProblem, NO_POSTCODE, validPersonName, validEmailAddress } from '../assets/onboarding/validation.js';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

export const DAY=864e5;
export class IntakeError extends Error{constructor(code,status=400,field){super(code);this.code=code;this.status=status;this.field=field;}}
export const fail=(code,status,field)=>{throw new IntakeError(code,status,field);};
export const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
export const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
export const hashBytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
export const validEmail=validEmailAddress;
export const clean=(value,max=500)=>{
 if(typeof value!=='string'||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))fail('invalid_field',400);
 return value.trim();
};
export const tokenOK=token=>typeof token==='string'&&/^[a-f0-9]{64}$/.test(token);
export async function boundedBytes(request,limit){
 if(Number(request.headers.get('Content-Length'))>limit)fail('file_too_large',413);
 if(!request.body)fail('invalid_request');
 const reader=request.body.getReader(),parts=[];let total=0;
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();fail('file_too_large',413);}parts.push(value);}
 const result=new Uint8Array(total);let offset=0;for(const part of parts){result.set(part,offset);offset+=part.length;}return result;
}
export async function readJSON(request,limit=512*1024){
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))fail('invalid_request',415);
 try{const data=JSON.parse(new TextDecoder().decode(await boundedBytes(request,limit)));if(!data||typeof data!=='object'||Array.isArray(data))fail('invalid_request');return data;}catch(e){if(e instanceof IntakeError)throw e;fail('invalid_request');}
}
export async function secretMatches(supplied,expected){
 if(!expected||expected.length<24||typeof supplied!=='string'||supplied.length>512)return false;
 const a=await hash(supplied),b=await hash(expected);let difference=0;
 for(let i=0;i<a.length;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);return difference===0;
}
const keysets=new Map();
export const accessConfigured=env=>!!(env.ONBOARDING_ACCESS_ISSUER||env.ONBOARDING_ACCESS_AUD);
export async function verifyAdminAccessJWT(request,env,{now=Date.now(),keySet}={}){
 const issuer=env.ONBOARDING_ACCESS_ISSUER;if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer||'')||!env.ONBOARDING_ACCESS_AUD)fail('admin_setup_required',503);
 try{
  if(!keySet){if(!keysets.has(issuer))keysets.set(issuer,createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs')));keySet=keysets.get(issuer);}
  const assertion=request.headers.get('Cf-Access-Jwt-Assertion')||'';if(!assertion||assertion.length>8192)fail('unauthorised',401);
  const {payload}=await jwtVerify(assertion,keySet,{issuer,audience:env.ONBOARDING_ACCESS_AUD,algorithms:['RS256'],requiredClaims:['exp','iat','email'],currentDate:new Date(now),clockTolerance:5});
  const email=typeof payload.email==='string'?payload.email.toLowerCase():'',allowed=(env.ONBOARDING_ADMIN_EMAILS||env.MAIL_TO||'').toLowerCase().split(',').map(value=>value.trim());if(!email||!allowed.includes(email))fail('unauthorised',401);return email;
 }catch(error){if(error instanceof IntakeError)throw error;fail('unauthorised',401);}
}
export async function adminIdentity(request,env,{sync=false,login=false,now=Date.now()}={}){
 const bearer=request.headers.get('Authorization')?.replace(/^Bearer /,'')||'';
 if(sync){if(await secretMatches(bearer,env.ONBOARDING_SYNC_TOKEN))return 'Mac sync';fail('unauthorised',401);}
 if(env.ONBOARDING_REQUIRE_ACCESS==='true'&&!accessConfigured(env))fail('admin_setup_required',503);
 const accessOwner=accessConfigured(env)?await verifyAdminAccessJWT(request,env,{now}):null;
 if(!login){
  const token=request.headers.get('Cookie')?.split(';').map(part=>part.trim()).find(part=>part.startsWith('mg_admin='))?.slice(9);
  if(token){if(!tokenOK(token))fail('unauthorised',401);const session=await env.ONBOARDING_DB.prepare('SELECT owner FROM onboarding_admin_sessions WHERE token_hash=?1 AND expires_at>?2').bind(await hash(token),now).first();if(session&&(!accessOwner||session.owner===accessOwner))return session.owner;fail('unauthorised',401);}
 }
 if(accessOwner){if(login)return accessOwner;fail('unauthorised',401);}
 if(await secretMatches(bearer,env.ONBOARDING_ADMIN_PASSWORD))return env.MAIL_TO||'Service provider';fail('unauthorised',401);
}
export function services(env){if(!env.ONBOARDING_DB?.prepare||!env.ONBOARDING_FILES?.put)fail('onboarding_setup_required',503);return env.ONBOARDING_DB;}
export function provider(env){return {name:BUSINESS.displayName,street:env.COACH_STREET||BUSINESS.street,postcodeCity:env.COACH_POSTCODE_CITY||BUSINESS.postcodeCity,email:BUSINESS.coachingEmail,phone:env.COACH_PHONE||BUSINESS.phone,vatId:env.COACH_VAT_ID||BUSINESS.vatId,backups:env.COACH_BACKUP_POLICY||BUSINESS.backups,insurer:env.COACH_INSURER||BUSINESS.insurer,insurerAddress:env.COACH_INSURER_ADDRESS||BUSINESS.insurerAddress,insuranceScope:env.COACH_INSURANCE_SCOPE||BUSINESS.insuranceScope,taxNumber:env.COACH_TAX_NUMBER||''};}
export function readiness(env){
 const p=provider(env),missing=[];
 for(const [key,value] of Object.entries(p))if(!value&&key!=='taxNumber')missing.push(key);
 if(!env.PLUNK_API_KEY)missing.push('Plunk');if(!env.STRIPE_SECRET_KEY||!env.STRIPE_WEBHOOK_SECRET||!env.STRIPE_MONTHLY_PRICE_ID||!env.STRIPE_ASSESSMENT_PRICE_ID)missing.push('Stripe');
 if(!env.ONBOARDING_DB)missing.push('private_database');if(!env.ONBOARDING_FILES)missing.push('private_file_storage');
 if(!/^https:\/\/[^/]+$/.test(env.ONBOARDING_ORIGIN||''))missing.push('website_origin');
 return missing;
}
export async function snapshot(env,startDate,approvedBy,now,offerInput={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(startDate||'')||!Number.isFinite(Date.parse(startDate))||new Date(startDate).toISOString().slice(0,10)!==startDate)fail('invalid_start_date');
 const offer=normaliseOffer({monthlyMinor:env.WORKSPACE_DEFAULTS?.monthlyMinor??20000,assessmentMinor:env.WORKSPACE_DEFAULTS?.assessmentMinor??5000,...(offerInput&&typeof offerInput==='object'?offerInput:{}),billingCycleDays:30});if(offer.monthlyMinor>25000&&!provider(env).taxNumber&&!provider(env).vatId)fail('business_tax_number_required',409);const consents=CONSENTS.map(consent=>consent.id==='accept'?{...consent,label:'I have read the proposed coaching contract and confidentiality terms and offer to enter into them. If Milan accepts by email, I agree to pay '+offerText(offer)+' from the agreed coaching start date, with coaching continuing until cancelled.'}:consent);
 const result={version:CONTENT_VERSION,documentLayoutVersion:'master-2026-12-24',formation:'provider_acceptance_v1',offerValidityDays:7,provider:provider(env),startDate,offer,monthlyFee:offer.monthlyMinor,currency:'eur',paymentSystem:'stripe_only',responseHours:env.WORKSPACE_DEFAULTS?.responseHours||48,sections:env.WORKSPACE_DEFAULTS?.responseHours?JSON.parse(JSON.stringify(CONTRACT_SECTIONS).replaceAll('48-hour',env.WORKSPACE_DEFAULTS.responseHours+'-hour').replaceAll('within 48 hours','within '+env.WORKSPACE_DEFAULTS.responseHours+' hours')):CONTRACT_SECTIONS,consents,questionnaireSections:QUESTIONNAIRE_SECTIONS,preparedBy:approvedBy,preparedAt:now};
 return {...result,hash:await hash(JSON.stringify(result))};
}
export function validateIdentity(input,email,now){
 const result={};for(const field of CLIENT_FIELDS){result[field.id]=clean(input?.[field.id]||'',field.id==='street'?300:254);if(field.required&&!(field.id==='postcode'&&NO_POSTCODE.has(input.country))&&!result[field.id])fail('required_field',400,field.id);}
 result.email=result.email.toLowerCase();if(!validEmail(result.email)||result.email!==email.toLowerCase())fail('invited_email_required',400,'email');
 if(!COUNTRY_CODES.includes(result.country))fail('invalid_field',400,'country');
 const problem=identityProblem(result);if(problem)fail('invalid_address_or_name',400,problem.field);
 const telephone=parsePhoneNumberFromString(result.phone,{extract:false});if(!telephone?.isValid())fail('invalid_phone',400,'phone');result.phone=telephone.number;
 if(input.whatsappSame!==undefined&&typeof input.whatsappSame!=='boolean')fail('invalid_field',400,'whatsappSame');
 result.whatsappSame=input.whatsappSame!==false;
 result.whatsappPhone=result.whatsappSame?result.phone:result.whatsappPhone;
 const whatsapp=parsePhoneNumberFromString(result.whatsappPhone,{extract:false});if(!whatsapp?.isValid())fail('invalid_phone',400,'whatsappPhone');result.whatsappPhone=whatsapp.number;
 result.coachingLanguage=result.coachingLanguage||'en';
 if(!['en','fr','de','sr'].includes(result.coachingLanguage))fail('invalid_field',400,'coachingLanguage');
 const age=ageOn(result.birthDate,now),bounds=birthDateBounds(now);if(!Number.isFinite(age)||age<16||result.birthDate>bounds.max||result.birthDate<bounds.min)fail('invalid_birth_date',400,'birthDate');
 if(age<18&&(!validPersonName(result.guardianName)||!validEmail(result.guardianEmail)||result.guardianEmail.toLowerCase()===result.email))fail('guardian_details_required',400,'guardianEmail');
 return result;
}
export function validateContract(input,email,now,startDate,definitions=CONSENTS,sepaExceptionReason='',paymentExempt=false){
 const identity=validateIdentity(input.identity,email,now),consents={};for(const c of definitions){consents[c.id]=input.consents?.[c.id]===true;if(c.required&&!consents[c.id])fail('acceptance_required',400,c.id);}
 const method=paymentExempt?'none':input.paymentMethodPreference;if(!paymentExempt&&!['sepa_debit','card'].includes(method))fail('payment_method_required',400,'paymentMethodPreference');
 const berlinToday=new Date(now).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
 if(startDate<berlinToday)fail('start_date_passed',409);
 if(startDate<new Date(now+14*DAY).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})&&!consents.earlyStart)fail('early_start_or_later_date_required',400,'earlyStart');
 return {identity,consents,paymentRoute:method==='bank_transfer'?'bank_transfer':'stripe',paymentMethodPreference:method,stripeRecurringConsent:!paymentExempt&&input.stripeRecurringConsent===true,minor:ageOn(identity.birthDate,now)<18};
}
export function validIBAN(value){
 if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value))return false;
 let remainder=0;const rearranged=value.slice(4)+value.slice(0,4);
 for(const char of rearranged){const digits=/[A-Z]/.test(char)?String(char.charCodeAt(0)-55):char;for(const digit of digits)remainder=(remainder*10+Number(digit))%97;}
 return remainder===1;
}
export function validateAnswers(input,permissions,definitions=QUESTIONNAIRE_SECTIONS){
 const result={};if(!input||typeof input!=='object')fail('invalid_answers');
 input=normaliseQuestionnaireAnswers(input);
 if(definitions.some(section=>section.id==='starting')){
  const defer=input.discussHealth===true;
  for(const section of definitions)for(const field of section.fields){
   if(field.type==='derived')continue;
   if(field.id==='discussHealth'){result.discussHealth=defer;continue;}
   if(section.id==='health'&&defer){result[field.id]='';continue;}
   if((section.id==='health'||field.health)&&!permissions.health){if(input[field.id]!==undefined&&input[field.id]!=='')fail('health_consent_required',403,field.id);continue;}
   if(field.showIf&&input[field.showIf]!==field.showValue){result[field.id]='';continue;}
   if(field.id==='sessions'&&input.noSessionPreference===true||field.id==='sessionMinutes'&&input.unlimitedTime===true){result[field.id]='';continue;}
   let value=input[field.id];
   if(value===undefined||value===null||typeof value==='string'&&!value.trim()||Array.isArray(value)&&value.length===0){if(field.required)fail('required_field',400,field.id);result[field.id]='';continue;}
   if(field.type==='checkbox'){if(typeof value!=='boolean')fail('invalid_field',400,field.id);result[field.id]=value;}
   else if(field.type==='checks'){if(!Array.isArray(value)||value.length>field.options.length||value.some(v=>!field.options.includes(v)))fail('invalid_field',400,field.id);result[field.id]=[...new Set(value)];}
   else if(field.type==='radio'){if(!field.options.includes(value))fail('invalid_field',400,field.id);result[field.id]=value;}
   else if(['number','stepper'].includes(field.type)){value=Number(value);if(!Number.isFinite(value)||value<field.min||value>field.max||field.type==='stepper'&&!Number.isInteger(value))fail('invalid_field',400,field.id);result[field.id]=value;}
   else result[field.id]=clean(value,8000);
  }
  if(result.trainingLocation.includes('gym')&&!result.gym)fail('required_field',400,'gym');
  if(result.trainingLocation.includes('other')&&!result.elsewhere)fail('required_field',400,'elsewhere');
  if(result.trainingLocation.some(place=>['home','other'].includes(place))&&!result.trainingEquipment)fail('required_field',400,'trainingEquipment');
  if(!result.trainingLocation.includes('gym'))result.gym='';if(!result.trainingLocation.includes('other'))result.elsewhere='';
  result.heightUnit='cm';result.weightUnit='kg';return result;
 }
 if(permissions.health){
  if(input.heightUnit!==undefined&&!['cm','ft-in'].includes(input.heightUnit))fail('invalid_field',400,'heightUnit');
  if(input.weightUnit!==undefined&&!['kg','lb'].includes(input.weightUnit))fail('invalid_field',400,'weightUnit');
  if(input.heightUnit==='ft-in'){
   const feet=input.heightFeet,inches=input.heightInches;
   if(feet!==''&&feet!==undefined||inches!==''&&inches!==undefined){
    const f=Number(feet||0),i=Number(inches||0);
    if(!Number.isInteger(f)||f<0||f>8||!Number.isFinite(i)||i<0||i>=12)fail('invalid_field',400,'heightFeet');
    input.heightCm=Math.round((f*12+i)*2.54*10)/10;result.heightFeet=f;result.heightInches=i;
   }else input.heightCm='';
  }
  if(input.weightUnit==='lb'){
   if(input.weightLb!==''&&input.weightLb!==undefined){
    const pounds=Number(input.weightLb);if(!Number.isFinite(pounds))fail('invalid_field',400,'weightLb');
    input.weightKg=Math.round(pounds*0.45359237*10)/10;result.weightLb=pounds;
   }else input.weightKg='';
  }
  result.heightUnit=input.heightUnit||'cm';result.weightUnit=input.weightUnit||'kg';
 }
 for(const section of definitions){
  if(section.id==='health'&&!permissions.health)continue;
  for(const field of section.fields){
   if(field.showIf&&input[field.showIf]!==(field.showValue||'Yes')){result[field.id]='';continue;}
   if(field.id==='sessions'&&input.noSessionPreference===true||field.id==='sessionMinutes'&&input.unlimitedTime===true){result[field.id]='';continue;}
   const value=field.id==='availableDays'&&input.unlimitedDays===true&&field.type==='checks'?field.options:input[field.id];if(value===undefined||value===null||value===''){result[field.id]='';continue;}
   if(field.type==='checkbox'){if(typeof value!=='boolean')fail('invalid_field',400,field.id);result[field.id]=value;}
   else if(field.type==='checks'){if(!Array.isArray(value)||value.length>field.options.length||value.some(v=>!field.options.includes(v)))fail('invalid_field',400,field.id);result[field.id]=[...new Set(value)];}
   else if(field.type==='radio'){if(!field.options.includes(value))fail('invalid_field',400,field.id);result[field.id]=value;}
   else if(['number','stepper','measurement'].includes(field.type)){const number=Number(value);if(!Number.isFinite(number)||number<field.min||number>field.max||field.type==='stepper'&&!Number.isInteger(number))fail('invalid_field',400,field.id);result[field.id]=number;}
   else result[field.id]=clean(value,8000);
  }
 }
 return result;
}

export function allowedTestEmail(env,email){return env.BILLING_ENVIRONMENT!=='test'||env.ONBOARDING_TEST_RECIPIENTS==='*'||(env.ONBOARDING_TEST_RECIPIENTS||'').toLowerCase().split(',').map(value=>value.trim()).includes(String(email||'').toLowerCase());}
