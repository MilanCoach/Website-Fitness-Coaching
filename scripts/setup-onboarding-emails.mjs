import { writeFile, mkdir } from 'node:fs/promises';
import {configFile,secretQuestion,installSecrets} from './platform-config.mjs';
import { INTAKE_EMAILS, emailHTML } from '../server/onboarding-mail.js';

const directory=new URL('../emails/onboarding/',import.meta.url);await mkdir(directory,{recursive:true});
for(const kind of Object.keys(INTAKE_EMAILS))await writeFile(new URL(kind+'.html',directory),emailHTML(kind,{},true));
if(!process.argv.includes('--upload')){console.log('Prepared '+Object.keys(INTAKE_EMAILS).length+' HTML templates in emails/onboarding/. To create or update these in Plunk, run npm run setup:onboarding-emails -- --upload. The key is entered privately.');process.exit(0);}
const config=await configFile(),apiKey=process.env.PLUNK_API_KEY||await secretQuestion('Plunk secret project key (hidden)'),from=process.env.MAIL_FROM||config.data.vars?.MAIL_FROM||'milan@milangrubor.com';
if(!apiKey?.startsWith('sk_'))throw new Error('Set PLUNK_API_KEY to your secret project key in this terminal. Do not put it in Git.');
async function call(path,options={}){
 const response=await fetch('https://next-api.useplunk.com'+path,{...options,headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},signal:AbortSignal.timeout(20000)});
 const data=await response.json();if(!response.ok)throw new Error('Plunk returned HTTP '+response.status);return data;
}
const templates=[];let page=1,totalPages=1;
do{const result=await call('/templates?page='+page+'&pageSize=100');templates.push(...(result.data||[]));totalPages=result.totalPages||1;page++;}while(page<=totalPages);
const ids={};
for(const [kind,spec]of Object.entries(INTAKE_EMAILS)){
 const name='Milan Coaching: '+kind,matches=templates.filter(t=>t.name===name);if(matches.length>1)throw new Error('Duplicate template name in Plunk: '+name);
 if(matches.length){await call('/templates/'+matches[0].id,{method:'PATCH',body:JSON.stringify({subject:spec.subject,body:emailHTML(kind,{},true),from,fromName:'Milan Grubor Coaching',replyTo:from,type:'TRANSACTIONAL'})});ids[kind]=matches[0].id;continue;}
 const result=await call('/templates',{method:'POST',body:JSON.stringify({name,subject:spec.subject,body:emailHTML(kind,{},true),from,fromName:'Milan Grubor Coaching',replyTo:from,type:'TRANSACTIONAL',description:'Client onboarding — operational variables must be send-only; no health answers.'})});
 const id=result.id||result.data?.id;if(!id)throw new Error('Plunk did not return a template ID; check the project before retrying.');ids[kind]=id;
}
await writeFile(new URL('../onboarding-plunk-templates.json',import.meta.url),JSON.stringify(ids,null,2)+'\n');
await config.set([[["vars","ONBOARDING_PLUNK_TEMPLATES"],JSON.stringify(ids)]]);await installSecrets(config,{PLUNK_API_KEY:apiKey});console.log('Created or updated '+Object.keys(ids).length+' Plunk templates and configured them for this website. Deploy the updated configuration.');
