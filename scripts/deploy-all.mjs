import path from 'node:path';
import {access} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {configFile,command,root} from './platform-config.mjs';

export function deploymentClientOrigin(config) {
 const origin=new URL(config.vars?.CLIENT_PORTAL_ORIGIN||config.vars?.ONBOARDING_ORIGIN);
 if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.username||origin.password||origin.search||origin.hash)throw new Error('Use an exact HTTPS client origin without a path.');
 return origin.origin;
}

export function validateTargets(live,sandbox) {
 if(!live.name||!sandbox.name||live.name===sandbox.name)throw new Error('Live and sandbox must have different Worker names.');
 for(const binding of ['ONBOARDING_DB','ANALYTICS_DB']){
  const a=live.d1_databases?.find(item=>item.binding===binding),b=sandbox.d1_databases?.find(item=>item.binding===binding);
  if(!a?.database_id||!b?.database_id||a.database_id===b.database_id)throw new Error(binding+' must use separate live and sandbox databases.');
 }
 const a=live.r2_buckets?.find(item=>item.binding==='ONBOARDING_FILES'),b=sandbox.r2_buckets?.find(item=>item.binding==='ONBOARDING_FILES');
 if(!a?.bucket_name||!b?.bucket_name||a.bucket_name===b.bucket_name)throw new Error('Live and sandbox must use separate client file buckets.');
 if(sandbox.vars?.BILLING_ENVIRONMENT!=='test')throw new Error('The sandbox must have BILLING_ENVIRONMENT=test.');
 if(live.vars?.BILLING_ENVIRONMENT==='test')throw new Error('The live configuration cannot use test billing.');
 for(const config of [live,sandbox]){
  const origin=new URL(config.vars?.ONBOARDING_ORIGIN);
  if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.username||origin.password)throw new Error('Use an HTTPS website origin without a path.');
  deploymentClientOrigin(config);
 }
 if(live.vars.ONBOARDING_ORIGIN===sandbox.vars.ONBOARDING_ORIGIN)throw new Error('Live and sandbox must have different website origins.');
}

export async function deployAll() {
 if(process.argv.slice(2).length)throw new Error('npm run deploy updates both environments. Use deploy:live or deploy:test for a single Worker.');
 try{await access(path.join(root,'wrangler.test.jsonc'));}catch{await command(process.execPath,[path.join(root,'scripts/setup-test-environment.mjs')]);}
 const configs=[await configFile('wrangler.jsonc'),await configFile('wrangler.test.jsonc')];
 validateTargets(configs[0].data,configs[1].data);
 // Catch missing bindings before changing either environment. A valid Nylas key
 // on a different Worker does not make this deployment's calendar available.
 for(const config of configs)await command(process.execPath,[path.join(root,'scripts/booking-calendar.mjs'),'check','--config',config.file]);
 for(const config of configs)await config.set([[['vars','CLIENT_PORTAL_ORIGIN'],deploymentClientOrigin(config.data)],[['vars','ONBOARDING_REQUIRE_ACCESS'],'true']]);
 await command(process.execPath,[path.join(root,'scripts/build.mjs')]);
 const wrangler=path.join(root,'node_modules/wrangler/bin/wrangler.js');
 // Validate both bundles before changing either deployed Worker.
 for(const config of configs)await command(process.execPath,[wrangler,'deploy','--dry-run','--config',config.file]);
 for(const config of configs)await command(process.execPath,[wrangler,'d1','migrations','apply','ONBOARDING_DB','--remote','--config',config.file]);
 // Security values may be stored remotely because keep_vars preserves Dashboard settings.
 // The repair command imports those settings, then only asks for a security token if needed.
 await command(process.execPath,[path.join(root,'scripts/setup-security-both.mjs'),'--if-needed']);
 for(const config of configs){console.log('Deploying '+config.data.name+'…');await command(process.execPath,[wrangler,'deploy','--config',config.file]);}
 console.log('Live and sandbox updated. Each Worker keeps its own data, credentials and billing environment.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)deployAll().catch(error=>{console.error(error.message);process.exitCode=1;});
