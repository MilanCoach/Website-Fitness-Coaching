import {writeFile,mkdir} from 'node:fs/promises';
import {configFile,secretQuestion,installSecrets,args} from './platform-config.mjs';
import {BOOKING_EMAILS,bookingEmailHTML} from '../server/booking-emails.js';

const directory=new URL('../emails/booking/',import.meta.url);
await mkdir(directory,{recursive:true});
for(const kind of Object.keys(BOOKING_EMAILS))await writeFile(new URL(kind+'.html',directory),bookingEmailHTML(kind));
if(!args.includes('--upload')){
  console.log('Prepared eight booking templates in emails/booking/. Run npm run setup:booking-emails -- --upload --both to create them in Plunk and configure both Workers.');
  process.exit(0);
}
const configs=args.includes('--both')?[await configFile('wrangler.jsonc'),await configFile('wrangler.test.jsonc')]:[await configFile()];
const apiKey=process.env.PLUNK_API_KEY||await secretQuestion('Plunk secret project key (hidden)');
if(!apiKey?.startsWith('sk_'))throw new Error('Use the Plunk secret project key, entered privately in this terminal.');
const from=process.env.MAIL_FROM||configs[0].data.vars?.MAIL_FROM;
if(!from)throw new Error('Configure MAIL_FROM with your verified Plunk sender address first.');
for(const config of configs)if(config.data.vars?.MAIL_FROM!==from)throw new Error('Both Workers must use the same verified sender for --both. Configure them separately if they use different Plunk projects.');
async function call(path,options={}){
  const response=await fetch('https://next-api.useplunk.com'+path,{...options,headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Plunk returned HTTP '+response.status+'. Check the Plunk project before running setup again.');
  return response.json();
}
const templates=[];let page=1,totalPages=1;
do{
  const result=await call('/templates?page='+page+'&pageSize=100');
  if(!Array.isArray(result.data))throw new Error('Plunk returned an unexpected template list.');
  templates.push(...result.data);totalPages=result.totalPages||1;page++;
}while(page<=totalPages);
const ids={};
for(const [kind,spec]of Object.entries(BOOKING_EMAILS)){
  const name='Milan Coaching booking: '+kind,matches=templates.filter(template=>template.name===name);
  if(matches.length>1)throw new Error('More than one template is named '+name+'. Review them in Plunk first.');
  // Reusing an existing template preserves edits made in the Plunk dashboard.
  if(matches.length){if(matches[0].type!=='TRANSACTIONAL')throw new Error(name+' must be transactional.');ids[kind]=matches[0].id;continue;}
  const result=await call('/templates',{method:'POST',body:JSON.stringify({name,subject:spec.subject,body:bookingEmailHTML(kind),from,fromName:'Milan Grubor Coaching',replyTo:from,type:'TRANSACTIONAL',description:'Booking email. Links, names and appointment details are send-only variables, never contact fields.'})});
  const id=result.id||result.data?.id;
  if(!id)throw new Error('Plunk did not return a template ID. Check the project before running setup again.');
  ids[kind]=id;
}
await writeFile(new URL('../booking-plunk-templates.json',import.meta.url),JSON.stringify(ids,null,2)+'\n');
for(const config of configs){
  await config.set([[["vars","BOOKING_PLUNK_TEMPLATES"],JSON.stringify(ids)]]);
  await installSecrets(config,{PLUNK_API_KEY:apiKey});
}
console.log('Eight editable Plunk booking templates are configured. Run npm run deploy to activate them on both Workers. Existing template edits were preserved.');
