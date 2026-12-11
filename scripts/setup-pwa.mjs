import path from 'node:path';
import {access,copyFile,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {configFile,command,installSecrets,root,args} from './platform-config.mjs';

// This command is run by the owner on one explicitly selected environment.
// It never changes DNS, Worker names, databases, buckets or billing settings.
const config=await configFile(),vars=config.data.vars||{},website=vars.DOMAIN_PUBLIC_ORIGIN||vars.ONBOARDING_ORIGIN,app=vars.DOMAIN_APP_ORIGIN;
if(!['https://milangrubor.com','https://sandbox.milangrubor.com'].includes(website)||!app||new URL(app).protocol!=='https:'||new URL(app).pathname!=='/')throw new Error('Complete the domain preparation in this configuration first. Set its exact DOMAIN_PUBLIC_ORIGIN and DOMAIN_APP_ORIGIN.');
const expected=website==='https://milangrubor.com'?'https://app.milangrubor.com':'https://sandbox.app.milangrubor.com';if(app!==expected)throw new Error('The app origin does not match this environment.');
if(!config.data.d1_databases?.some(row=>row.binding==='ONBOARDING_DB')||!config.data.r2_buckets?.some(row=>row.binding==='ONBOARDING_FILES'))throw new Error('Use the existing configuration with its client database and file bucket.');
const wrangler=path.join(root,'node_modules/wrangler/bin/wrangler.js'),updates=[];
if(!args.includes('--plan')){
 const directory=path.join(root,'.pwa-checkpoints');await mkdir(directory,{recursive:true,mode:0o700});const backup=path.join(directory,path.basename(config.file)+'.before-pwa');try{await access(backup);}catch{await copyFile(config.file,backup);}
 const listed=await command(process.execPath,[wrangler,'secret','list','--config',config.file],{capture:true});let secrets;try{secrets=JSON.parse(listed);}catch{throw new Error('Could not verify existing Worker secret names. No signing key was changed.');}
 const exists=secrets.some(row=>row.name==='PWA_OFFLINE_PRIVATE_JWK');
 if(exists&&!vars.PWA_OFFLINE_PUBLIC_JWK)throw new Error('A signing secret already exists but its public key is missing from this configuration. Restore the matching public JWK; do not generate a replacement silently.');
 if(!exists){
  const checkpoint=path.join(directory,path.basename(config.file)+'.pending-signing-key.json');let privateJWK;
  try{privateJWK=JSON.parse(await readFile(checkpoint,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);privateJWK=await crypto.subtle.exportKey('jwk',keys.privateKey);await writeFile(checkpoint,JSON.stringify(privateJWK),{mode:0o600,flag:'wx'});}
  const {d,...publicJWK}=privateJWK;publicJWK.key_ops=['verify'];
  if(vars.PWA_OFFLINE_PUBLIC_JWK){const configured=JSON.parse(vars.PWA_OFFLINE_PUBLIC_JWK);if(configured.x!==publicJWK.x||configured.y!==publicJWK.y)throw new Error('The pending signing key does not match this configuration. Restore the correct signing secret.');}
  await config.set([[['vars','PWA_OFFLINE_PUBLIC_JWK'],JSON.stringify(publicJWK)]]);
  await installSecrets(config,{PWA_OFFLINE_PRIVATE_JWK:JSON.stringify(privateJWK)});await rm(checkpoint);
 }
 await command(process.execPath,[wrangler,'d1','migrations','apply','ONBOARDING_DB','--remote','--config',config.file]);
 updates.push([['vars','DOMAIN_LEGACY_CLIENT_ORIGIN'],vars.DOMAIN_LEGACY_CLIENT_ORIGIN||vars.CLIENT_PORTAL_ORIGIN],[['vars','CLIENT_PORTAL_ORIGIN'],app],[['vars','DOMAIN_MIGRATION_STAGE'],'pwa'],[['assets','run_worker_first'],true]);
 await config.set(updates);
}
console.log(JSON.stringify({configuration:config.file,worker:config.data.name,website,installation:website+'/app',app,stage:args.includes('--plan')?'Read-only plan':'Prepared for the next deployment',next:['npm run build','npx wrangler deploy --dry-run --config '+path.basename(config.file),'npx wrangler deploy --config '+path.basename(config.file)],notes:['Keep the existing Worker, data bindings, billing, mail DNS and test/live isolation.','Existing test passkeys on workers.dev stay on that origin. Create a passkey on the app origin using a coach-verified setup invitation.','After deploying sandbox, perform the airplane-mode test on an actual supported phone.']},null,2));
