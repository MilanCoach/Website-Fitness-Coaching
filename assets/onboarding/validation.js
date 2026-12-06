export const NO_POSTCODE=new Set('AE AG AO AW BF BI BJ BO BS BW BZ CD CF CG CI CK CM CW DJ DM ER FJ GA GD GH GM GQ GY HK IE JM KE KI KM KN KP LC ML MO MR MS MU MW NR NU PA QA RW SB SC SL SO SR SS ST SX SY TF TG TK TL TO TT TV TZ UG VU YE ZW'.split(' ').filter(code=>!['IE','KE','MU','TZ','UG','ZM','GH'].includes(code)));
const postal={DE:/^\d{5}$/,FR:/^\d{5}$/,RS:/^\d{5}$/,US:/^\d{5}(?:-\d{4})?$/,GB:/^(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})$/i,CA:/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\s?\d[ABCEGHJ-NPRSTV-Z]\d$/i,IE:/^[AC-FHKNPRTV-Y]\d[A-Z\d]\s?[A-Z\d]{4}$/i,NL:/^[1-9]\d{3}\s?[A-Z]{2}$/i,PL:/^\d{2}-\d{3}$/,PT:/^\d{4}-\d{3}$/,SE:/^\d{3}\s?\d{2}$/,CZ:/^\d{3}\s?\d{2}$/,SK:/^\d{3}\s?\d{2}$/,GR:/^\d{3}\s?\d{2}$/,RO:/^\d{6}$/,MT:/^[A-Z]{3}\s?\d{4}$/i,JP:/^\d{3}-?\d{4}$/,BR:/^\d{5}-?\d{3}$/,IN:/^[1-9]\d{5}$/,CN:/^\d{6}$/,IL:/^\d{7}$/,IS:/^\d{3}$/};
for(const country of 'AT BE CH DK NO HU LU SI AU NZ'.split(' '))postal[country]=/^\d{4}$/;
for(const country of 'IT ES FI HR BA ME MK AL BG EE LT LV UA TR'.split(' '))postal[country]=country==='UA'?/^\d{5}$/:['MK','AL','BG','LV'].includes(country)?/^\d{4}$/:/^\d{5}$/;
postal.LV=/^(?:LV-)?\d{4}$/i;postal.LT=/^(?:LT-)?\d{5}$/i;
export const validPersonName=value=>typeof value==='string'&&value.trim().length>=2&&value.trim().length<=200&&/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]*$/u.test(value.trim())&&/\p{L}/u.test(value);
export function identityProblem(value){
 if(!validPersonName(value.name))return {field:'name',message:'Enter your full name using letters.'};
 if(typeof value.street!=='string'||value.street.trim().length<3||value.street.length>300||!/[\p{L}]/u.test(value.street)||! /^[\p{L}\p{M}\d][\p{L}\p{M}\d .,’'\/\-#°º()&]{2,299}$/u.test(value.street.trim()))return {field:'street',message:'Enter your street and house number, where applicable.'};
 if(typeof value.city!=='string'||value.city.trim().length<2||value.city.length>150||!/[\p{L}]/u.test(value.city)||! /^[\p{L}\p{M}\d][\p{L}\p{M}\d .,’'\-]{1,149}$/u.test(value.city.trim()))return {field:'city',message:'Enter a valid town or city.'};
 const code=(value.postcode||'').trim();
 if(!NO_POSTCODE.has(value.country)&&(!code||!(postal[value.country]||/^[\p{L}\d][\p{L}\d -]{1,11}$/u).test(code)))return {field:'postcode',message:'Enter a valid postcode for the selected country.'};
 if(code.length>12)return {field:'postcode',message:'Check the postcode.'};
 return null;
}
export function questionnaireCompletion(answers,sections,permissions={health:true}){
 let total=0,completed=0;
 for(const section of sections){if(section.id==='health'&&!permissions.health)continue;
  for(const field of section.fields){if(['unlimitedDays','unlimitedTime','noSessionPreference'].includes(field.id)||field.showIf&&answers[field.showIf]!==(field.showValue||'Yes'))continue;total++;
   let value=answers[field.id];
   if(field.id==='sessions'&&answers.noSessionPreference||field.id==='sessionMinutes'&&answers.unlimitedTime){completed++;continue;}
   if(field.id==='heightCm'&&answers.heightUnit==='ft-in')value=answers.heightFeet;
   if(field.id==='weightKg'&&answers.weightUnit==='lb')value=answers.weightLb;
   if(Array.isArray(value)?value.length>0:field.type==='checkbox'?value===true:value!==undefined&&value!==null&&String(value).trim()!=='')completed++;
  }
 }
 return {total,completed,ratio:total?completed/total:1};
}

export function validEmailAddress(value){
 if(typeof value!=='string'||value.length>254||/\s/.test(value))return false;
 const pieces=value.split('@');if(pieces.length!==2)return false;const [local,domain]=pieces;
 if(!local||local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..')||!/^[-A-Za-z0-9!#$%&'*+/=?^_`{|}~.]+$/.test(local))return false;
 const labels=domain.split('.');return labels.length>1&&labels.every(label=>/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))&&(/^[A-Za-z]{2,63}$/.test(labels.at(-1))||/^xn--[a-z0-9-]+$/i.test(labels.at(-1)));
}
