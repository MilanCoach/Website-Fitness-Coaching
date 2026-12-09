import {configFile,websiteOrigin} from './platform-config.mjs';
const config=await configFile(),origin=await websiteOrigin(config);
async function probe(path,post=false){const response=await fetch(origin+path,{method:post?'POST':'GET',headers:post?{'Content-Type':'application/json',Origin:origin}:{},...(post?{body:'{}'}:{}),signal:AbortSignal.timeout(20000),redirect:'error'});let body;try{body=await response.json();}catch{body={};}return {status:response.status,body};}
try{
 const [security,passkey]=await Promise.all([probe('/api/security-config'),probe('/api/onboarding/client/auth-options',true)]);
 const configured=!!security.body.siteKey,signIn=passkey.status===200&&typeof passkey.body.options?.challenge==='string';
 console.log('Website: '+origin);console.log('Turnstile public key: '+(configured?'configured':'missing'));console.log('Passkey challenge endpoint: '+(signIn?'ready':passkey.body.code||'HTTP '+passkey.status));
 if(!configured)console.log('Configure this Worker’s Turnstile key and matching secret; this is unrelated to duplicate email addresses.');
 if(!signIn)console.log('Apply the client database migrations and use this exact origin for CLIENT_PORTAL_ORIGIN. Then redeploy the same configuration.');
 console.log('A working challenge endpoint still needs a browser passkey registration/sign-in check.');
 if(!configured||!signIn)process.exitCode=1;
}catch(error){console.error('Portal check failed: '+error.message);process.exitCode=1;}
