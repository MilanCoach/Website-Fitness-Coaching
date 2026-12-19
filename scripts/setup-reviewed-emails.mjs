import {writeFile,mkdir} from 'node:fs/promises';
import {REVIEWED_EMAILS} from '../server/email-copy.js';
import {configFile,secretQuestion,installSecrets} from './platform-config.mjs';
const directory=new URL('../emails/reviewed/',import.meta.url);await mkdir(directory,{recursive:true});
for(const [key,spec]of Object.entries(REVIEWED_EMAILS))await writeFile(new URL(key.replace(/[^a-zA-Z0-9_-]+/g,'-')+'.html',directory),spec.body);
if(!process.argv.includes('--upload')){console.log('Prepared 17 reviewed email templates. Run npm run setup:reviewed-emails -- --upload to update Plunk. No messages are sent.');process.exit(0);}
const config=await configFile(),apiKey=process.env.PLUNK_API_KEY||await secretQuestion('Plunk secret project key (hidden)'),from=process.env.MAIL_FROM||config.data.vars?.MAIL_FROM||'milan@milangrubor.com';
if(!apiKey?.startsWith('sk_'))throw new Error('Use the Plunk secret project key.');
async function call(path,options={}){const response=await fetch('https://next-api.useplunk.com'+path,{...options,headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},signal:AbortSignal.timeout(20000)});const result=await response.json();if(!response.ok)throw new Error('Plunk returned HTTP '+response.status);return result;}
const templates=[];let page=1,totalPages=1;
do{const result=await call('/templates?page='+page+'&pageSize=100');templates.push(...(result.data||[]));totalPages=result.totalPages||1;page++;}while(page<=totalPages);
const ids={};
for(const [kind,spec]of Object.entries(REVIEWED_EMAILS)){
 const name='Milan Coaching: '+kind,matches=templates.filter(t=>t.id===spec.id||t.name===name);if(matches.length>1)throw new Error('Duplicate template identity: '+name);
 const fields={name,subject:spec.subject,body:spec.body,from,fromName:'Milan Grubor',replyTo:from,type:'TRANSACTIONAL',description:'MG reviewed email set v6. App delivery policy controls attachments, privacy and deduplication.'};
 if(matches.length){await call('/templates/'+matches[0].id,{method:'PATCH',body:JSON.stringify(fields)});ids[kind]=matches[0].id;}
 else{const result=await call('/templates',{method:'POST',body:JSON.stringify(fields)});const id=result.id||result.data?.id;if(!id)throw new Error('No template ID returned. Check Plunk before retrying.');ids[kind]=id;}
}
await writeFile(new URL('../onboarding-plunk-templates.json',import.meta.url),JSON.stringify(ids,null,2)+'\n');
await config.set([[["vars","ONBOARDING_PLUNK_TEMPLATES"],JSON.stringify(ids)]]);await installSecrets(config,{PLUNK_API_KEY:apiKey});
console.log('Updated 17 reviewed templates. No emails sent. Deploy the application and migration to activate the new send paths. Retired IDs are no longer called by the app.');
