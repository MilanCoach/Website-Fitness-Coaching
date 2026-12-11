import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pwaRoute} from '../server/pwa-routing.js';
const env={DOMAIN_MIGRATION_STAGE:'pwa',DOMAIN_PUBLIC_ORIGIN:'https://milangrubor.com',DOMAIN_APP_ORIGIN:'https://app.milangrubor.com',CLIENT_PORTAL_ORIGIN:'https://app.milangrubor.com',DOMAIN_ADMIN_ORIGIN:'https://admin.milangrubor.com',DOMAIN_LEGACY_CLIENT_ORIGIN:'https://old.workers.dev',DOMAIN_WWW_ORIGIN:'https://www.milangrubor.com',ASSETS:{fetch:async request=>new Response(await readFile(new URL('../'+(new URL(request.url).pathname==='/client.html'?'client.html':'app.html'),import.meta.url)),{headers:{'Content-Type':'text/html'}})}};
test('the download guide and installed app use separate origins and old client links preserve fragment inheritance',async()=>{
 const page=await pwaRoute(new Request('https://milangrubor.com/app'),env);assert.match(await page.text(),/Add to Home Screen/);
 const app=await pwaRoute(new Request('https://app.milangrubor.com/',{headers:{'User-Agent':'Mozilla/5.0 (iPhone) Mobile Safari'}}),env),html=await app.text();assert.match(html,/data-mg-app="true"/);assert.match(html,/manifest.webmanifest/);assert.match(app.headers.get('Content-Security-Policy'),/worker-src 'self'/);
 const old=await pwaRoute(new Request('https://milangrubor.com/client?x=1'),env);assert.equal(old.headers.get('Location'),'https://app.milangrubor.com/?x=1');assert.equal(old.headers.get('Cache-Control'),'no-store');
 assert.equal(await pwaRoute(new Request('https://old.workers.dev/client'),env),null);
});
test('the app manifest is scoped to the app and the app host never exposes admin or Mac-sync APIs',async()=>{
 const manifest=await (await pwaRoute(new Request('https://app.milangrubor.com/manifest.webmanifest',{headers:{'User-Agent':'Mozilla/5.0 (Android) Mobile Chrome'}}),env)).json();assert.equal(manifest.name,'MG Coaching');assert.equal(manifest.start_url,'/');assert.equal(manifest.scope,'/');assert.ok(manifest.icons.some(icon=>icon.purpose==='maskable'));
 for(const path of ['/admin','/api/onboarding/admin/clients','/api/onboarding/sync/status'])assert.equal((await pwaRoute(new Request('https://app.milangrubor.com'+path),env)).status,404);
 assert.equal((await pwaRoute(new Request('https://app.milangrubor.com/api/book',{method:'POST'}),env)).status,404);
 assert.equal((await pwaRoute(new Request('https://app.milangrubor.com/check-in'),env)).headers.get('Location'),'https://milangrubor.com/check-in');
 assert.equal(await pwaRoute(new Request('https://app.milangrubor.com/api/security-config'),env),null);
 assert.equal((await pwaRoute(new Request('https://milangrubor.com/client',{method:'POST'}),env)).status,421);
 assert.equal(await pwaRoute(new Request('https://app.milangrubor.com/',{headers:{'User-Agent':'Mozilla/5.0 (iPhone) Mobile Safari'}}),{...env,DOMAIN_MIGRATION_STAGE:'public'}),null);
});
