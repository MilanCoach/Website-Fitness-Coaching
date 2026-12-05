import { readFile,writeFile } from 'node:fs/promises';
import { parse,modify,applyEdits } from 'jsonc-parser';
import { createInterface } from 'node:readline/promises';
const args=process.argv.slice(2),option=name=>args[args.indexOf(name)+1];
const file=new URL('../wrangler.jsonc',import.meta.url);let text=await readFile(file,'utf8');const config=parse(text);
const existingDatabase=config.d1_databases?.find(item=>item.binding==='ONBOARDING_DB');
const existingBucket=config.r2_buckets?.find(item=>item.binding==='ONBOARDING_FILES');
const id=args.includes('--database-id')?option('--database-id'):existingDatabase?.database_id||'';
const bucket=args.includes('--bucket')?option('--bucket'):existingBucket?.bucket_name||'milan-coaching-client-files';
let origin=args.includes('--origin')?option('--origin'):config.vars?.ONBOARDING_ORIGIN||'';
if(!origin&&process.stdin.isTTY){const prompt=createInterface({input:process.stdin,output:process.stdout});try{origin=(await prompt.question('Full website URL: ')).trim().replace(/\/$/,'');}finally{prompt.close();}}
if(!/^[a-f0-9-]{36}$/i.test(id)||!/^https:\/\/[^/]+$/.test(origin)||!/^[a-z0-9-]{3,63}$/.test(bucket))throw new Error('Create the ONBOARDING_DB and ONBOARDING_FILES bindings first, then enter the full HTTPS website URL.');
const update=(path,value)=>{text=applyEdits(text,modify(text,path,value,{formattingOptions:{insertSpaces:true,tabSize:2}}));};
const databases=(config.d1_databases||[]).filter(d=>d.binding!=='ONBOARDING_DB');databases.push({binding:'ONBOARDING_DB',database_name:existingDatabase?.database_name||'milan-coaching-clients',database_id:id,migrations_dir:'migrations/onboarding'});update(['d1_databases'],databases);
const buckets=(config.r2_buckets||[]).filter(b=>b.binding!=='ONBOARDING_FILES');buckets.push({binding:'ONBOARDING_FILES',bucket_name:bucket,jurisdiction:'eu'});update(['r2_buckets'],buckets);
update(['keep_vars'],true);update(['vars','ONBOARDING_ORIGIN'],origin);
if(Object.hasOwn(config.vars||{},'ONBOARDING_CONTENT_APPROVED'))update(['vars','ONBOARDING_CONTENT_APPROVED'],undefined);
await writeFile(file,text);console.log('Onboarding configured for '+origin);
