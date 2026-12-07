import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {verifyTurnstile} from '../server/turnstile.js';
test('Turnstile verifies inside the configured Workers runtime without unsupported redirect options',async()=>{
 const script=`const endpoint='https://challenges.cloudflare.com/turnstile/v0/siteverify';const fail=(code,status=400)=>{throw Object.assign(new Error(code),{code,status});};const verify=${verifyTurnstile.toString()};export default {async fetch(request){try{await verify(request,{TURNSTILE_SITE_KEY:'fixture',TURNSTILE_SECRET_KEY:'fixture-secret'},'token','onboarding',async(url,options)=>{const outgoing=new Request(url,options);if(outgoing.redirect!=='manual')throw new Error('Redirects must not be followed');return Response.json({success:true,hostname:'coaching.example',action:'onboarding'});});return Response.json({ok:true});}catch(error){return Response.json({ok:false,code:error.code||error.message},{status:503});}}};`;
 const runtime=new Miniflare(convertV4MiniflareOptions({modules:true,compatibilityDate:'2026-11-08',script}));try{const response=await runtime.dispatchFetch('https://coaching.example/');assert.equal(response.status,200,await response.clone().text());assert.deepEqual(await response.json(),{ok:true});}finally{await runtime.dispose();}
});
