import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {configFile,websiteOrigin,command,root,args} from './platform-config.mjs';
export async function repairClientPortal(){
 const config=await configFile(),origin=await websiteOrigin(config);
 const database=config.data.d1_databases?.find(item=>item.binding==='ONBOARDING_DB');
 if(!database)throw new Error('This configuration has no ONBOARDING_DB binding. Run the private-storage setup first.');
 console.log('Preparing client access for '+origin+' using '+database.database_name+'. Existing client records are retained.');
 await command(process.execPath,[path.join(root,'node_modules/wrangler/bin/wrangler.js'),'d1','migrations','apply','ONBOARDING_DB','--remote','--config',config.file]);
 await config.set([[['vars','CLIENT_PORTAL_ORIGIN'],origin]]);
 console.log('Database migrations applied and passkey origin set. Build and deploy this same configuration.');
 if(args.includes('--turnstile'))await command(process.execPath,[path.join(root,'scripts/setup-cloudflare-security.mjs'),'--turnstile-only','--config',config.file,'--origin',origin]);
 else if(!config.data.vars?.TURNSTILE_SITE_KEY)console.log('Turnstile still needs a matching site key and secret. Run npm run setup:security -- --turnstile-only --config '+path.basename(config.file)+'.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)repairClientPortal().catch(error=>{console.error(error.message);process.exitCode=1;});
