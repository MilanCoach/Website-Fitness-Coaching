#!/usr/bin/env node
import {generateKeyPairSync} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2),index=args.indexOf('--config'),config=index<0?null:args[index+1];
if(!config||!existsSync(config)){console.error('Choose the Worker configuration explicitly: npm run setup:notifications -- --config wrangler.jsonc');process.exit(1);}
const wrangler=fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url));
const secrets=JSON.parse(execFileSync(process.execPath,[wrangler,'secret','list','--config',config],{encoding:'utf8'}));
if(secrets.some(secret=>secret.name==='PUSH_VAPID_PRIVATE_KEY')&&!args.includes('--rotate')){console.log('Push keys are already configured. No keys changed. Use --rotate only when replacing existing subscriptions.');process.exit(0);}
const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=privateKey.export({format:'jwk'}),publicKey=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url');
const payload={PUSH_VAPID_PUBLIC_KEY:publicKey,PUSH_VAPID_PRIVATE_KEY:jwk.d,PUSH_VAPID_SUBJECT:'mailto:info@milangrubor.com'};
execFileSync(process.execPath,[wrangler,'secret','bulk','--config',config],{input:JSON.stringify(payload),stdio:['pipe','inherit','inherit']});
console.log('Push keys configured for '+config+'. The private key was passed directly to Cloudflare and was not saved to a file.');
