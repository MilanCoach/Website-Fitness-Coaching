import path from 'node:path';
import {readFile,mkdir,writeFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {parse,printParseErrorCode} from 'jsonc-parser';
import {root} from './platform-config.mjs';
import {prepareDomainPair} from './official-domain-plan.mjs';

export async function prepareDomains(directory=root,mode='plan') {
  if(!['plan','prepare'].includes(mode))throw new Error('Use plan (read only) or prepare (local files only). This command never deploys or changes DNS.');
  const files=['wrangler.jsonc','wrangler.test.jsonc'],sources=[];
  for(const filename of files) {
    let text;
    try{text=await readFile(path.join(directory,filename),'utf8');}
    catch(error){if(error.code!=='ENOENT')throw error;throw new Error('Missing '+filename+'. Use your existing local sandbox configuration. Do not create a replacement sandbox or copy live storage.');}
    const errors=[],config=parse(text,errors,{allowTrailingComma:true});
    if(errors.length)throw new Error(filename+': '+printParseErrorCode(errors[0].error));
    sources.push({filename,text,config,sha256:createHash('sha256').update(text).digest('hex')});
  }
  const prepared=prepareDomainPair(...sources.map(source=>source.config));
  const report={stage:'public',generatedAt:new Date().toISOString(),clientSwitch:'HELD_FOR_PWA_AND_PASSKEY_RELEASE',sourceConfigs:sources.map(({filename,sha256})=>({filename,sha256})),environments:prepared.map(item=>item.review),dnsRule:'Use exact Worker Custom Domains. Preserve all email and verification DNS records. No wildcard routes.',securityRule:'Extend the existing Access application destinations without changing its audience or policies. Extend existing Turnstile allowed domains without rotating its key or secret.',externalServicesRule:'Keep existing Stripe webhook URL and signing secret, existing Nylas callback configuration and Mac sync URL working. Their migration is a separate verified step.'};
  for(const environment of report.environments){console.log(environment.environment+': '+environment.worker);console.log('  Website: '+environment.website);console.log('  App alias: '+environment.app+' -> '+environment.legacyClient);console.log('  Admin alias: '+environment.administrator+' -> '+environment.website+'/admin');console.log('  Client sign-in remains on: '+environment.clientOriginHeld);}
  if(mode==='prepare') {
    const names=['wrangler.domains.live.jsonc','wrangler.domains.sandbox.jsonc','domain-setup-review.json'];
    for(const name of names){try{await access(path.join(directory,name));throw new Error(name+' already exists. Review or move the existing preparation before generating another.');}catch(error){if(error.code!=='ENOENT')throw error;}}
    const checkpoint=path.join(directory,'.domain-migration','source-'+Date.now());
    await mkdir(checkpoint,{recursive:true,mode:0o700});
    for(const source of sources)await writeFile(path.join(checkpoint,source.filename),source.text,{flag:'wx',mode:0o600});
    for(let i=0;i<prepared.length;i++)await writeFile(path.join(directory,names[i]),JSON.stringify(prepared[i].config,null,2)+'\n',{flag:'wx',mode:0o600});
    await writeFile(path.join(directory,names[2]),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log('Prepared local configuration copies. Original configurations, deployed Workers, data, DNS and secrets are unchanged.');
    console.log('Review domain-setup-review.json and DOMAIN-SETUP.txt before deployment.');
  } else console.log('Read-only plan complete. No local or Cloudflare settings changed.');
  return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2);
  if(args.length>1)throw new Error('Use plan or prepare without additional arguments.');
  prepareDomains(root,args[0]||'plan').catch(error=>{console.error(error.message);process.exitCode=1;});
}
