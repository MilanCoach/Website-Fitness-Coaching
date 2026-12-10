import path from 'node:path';
import {configFile,command,root,args,question,secretQuestion} from './platform-config.mjs';
import {deploymentClientOrigin} from './deploy-all.mjs';

const configs=[await configFile('wrangler.jsonc'),await configFile('wrangler.test.jsonc')],wrangler=path.join(root,'node_modules/wrangler/bin/wrangler.js'),conditional=args.includes('--if-needed');
let accountId=configs[0].data.account_id||process.env.CLOUDFLARE_ACCOUNT_ID,auth;
async function api(endpoint){
 auth||=process.env.CLOUDFLARE_API_TOKEN||JSON.parse(await command(process.execPath,[wrangler,'auth','token','--json'],{capture:true,silentErrors:true})).token;
 if(!auth)throw new Error('Sign in with npx wrangler login first.');
 const response=await fetch('https://api.cloudflare.com/client/v4/'+endpoint,{headers:{Authorization:'Bearer '+auth},signal:AbortSignal.timeout(20000),redirect:'error'}),result=await response.json();
 if(!response.ok||result.success===false)throw new Error('Cloudflare settings could not be read.');return result.result;
}
try{
 if(!accountId){const accounts=await api('accounts');if(accounts.length===1)accountId=accounts[0].id;}
 if(accountId)for(const config of configs){
  const settings=await api('accounts/'+accountId+'/workers/scripts/'+encodeURIComponent(config.data.name)+'/settings'),updates=[];
  for(const binding of settings.bindings||[])if(binding.type==='plain_text'&&/^(?:ONBOARDING_ACCESS_ISSUER|ONBOARDING_ACCESS_AUD|ONBOARDING_ADMIN_EMAILS|TURNSTILE_SITE_KEY)$/.test(binding.name)&&!config.data.vars?.[binding.name])updates.push([['vars',binding.name],binding.text]);
  if(updates.length)await config.set(updates);
 }
}catch{console.log('Remote security settings could not all be imported; local settings will be checked.');}
const needs=[];
for(const config of configs){
 const secrets=JSON.parse(await command(process.execPath,[wrangler,'secret','list','--config',config.file],{capture:true}));
 const ready=config.data.vars?.ONBOARDING_ACCESS_ISSUER&&config.data.vars?.ONBOARDING_ACCESS_AUD&&config.data.vars?.TURNSTILE_SITE_KEY&&secrets.some(item=>item.name==='TURNSTILE_SECRET_KEY');
 if(!conditional||!ready)needs.push(config);
}
if(needs.length){
 console.log('Passkey protection and matching Turnstile keys need setup for: '+needs.map(config=>config.data.name).join(', ')+'.');
 const email=await question('Administrator email',configs[0].data.vars?.ONBOARDING_ADMIN_EMAILS?.split(',')[0]||configs[0].data.vars?.MAIL_TO||'info@milangrubor.com');
 const previous=process.env.CLOUDFLARE_API_TOKEN;
 try{
  process.env.CLOUDFLARE_API_TOKEN=previous||await secretQuestion('Cloudflare security API token (hidden)');
  for(const config of needs)await command(process.execPath,[path.join(root,'scripts/setup-cloudflare-security.mjs'),'--config',config.file,'--origin',config.data.vars.ONBOARDING_ORIGIN,'--email',email,...(accountId?['--account-id',accountId]:[])]);
 }finally{if(previous===undefined)delete process.env.CLOUDFLARE_API_TOKEN;else process.env.CLOUDFLARE_API_TOKEN=previous;}
}
for(const original of configs){const config=await configFile(original.file);await config.set([[['vars','CLIENT_PORTAL_ORIGIN'],deploymentClientOrigin(config.data)],[['vars','ONBOARDING_REQUIRE_ACCESS'],'true']]);}
console.log('Both configurations have administrator passkey settings and Turnstile keys.');
