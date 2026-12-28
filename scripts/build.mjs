import {createHash} from 'node:crypto';
import { cp, mkdir, readdir, rm, readFile, writeFile } from "node:fs/promises";

import { fileURLToPath } from "node:url";

import path from "node:path";
import {build} from 'esbuild';

const root = fileURLToPath(new URL("../", import.meta.url));

const destination = path.join(root, "dist");

await rm(destination, {
  recursive: true,
  force: true
});

await mkdir(destination, {
  recursive: true
});

for (const name of await readdir(root)) {
  if (name.endsWith(".html") && !name.startsWith("qa-") || [ "assets", "site.config.js" ].includes(name)) await cp(path.join(root, name), path.join(destination, name), {
    recursive: true
  });
}

await cp(path.join(root,"node_modules/@simplewebauthn/browser/esm"),path.join(destination,"assets/vendor/simplewebauthn"),{recursive:true});
await cp(path.join(root,"node_modules/@simplewebauthn/browser/LICENSE.md"),path.join(destination,"assets/vendor/simplewebauthn-LICENSE.md"));
// A retry gets a fresh, complete module graph, including formerly failed static
// imports. Keep lazy, large vendor files external at their existing URLs.
for(const entry of ['assets/pwa/entry.js','assets/onboarding/app.js'])await build({entryPoints:[path.join(root,entry)],outfile:path.join(destination,entry),bundle:true,minify:true,format:'esm',platform:'browser',target:'es2022',legalComments:'eof',external:['/assets/*'],plugins:[{name:'keep-vendor-urls',setup(b){b.onResolve({filter:/\/vendor\/(?:pdf(?:\.worker)?\.mjs|onboarding-example-pdf\.js)$/},args=>({path:args.path.endsWith('onboarding-example-pdf.js')?'/assets/vendor/onboarding-example-pdf.js':'/assets/planner/nutrition/vendor/'+path.basename(args.path),external:true}));}}]});
await build({entryPoints:[path.join(root,'assets/onboarding/example-pdf-entry.js')],outfile:path.join(destination,'assets/vendor/onboarding-example-pdf.js'),bundle:true,minify:true,format:'esm',platform:'browser',target:'es2022',legalComments:'eof'});
console.log("Built public files in dist/.");

const pwaFiles=['/assets/read-session.js','/assets/view-state.js','/assets/session-drafts.js','/assets/session-owner.js','/assets/colour-system.css','/assets/colour-system.js','/','/client','/manifest.webmanifest','/assets/onboarding/onboarding.css','/assets/onboarding/oled.css','/assets/theme.css','/assets/theme.js','/assets/brand.css','/assets/mg-monogram.svg','/assets/coaching/ui.js','/assets/coaching/billing-rules.js','/assets/coaching/referral-copy.js','/assets/coaching/notification-model.js','/assets/coaching/referrals.css','/assets/client-files.js','/assets/turnstile.js'];
async function collect(directory){for(const file of await readdir(path.join(destination,directory),{withFileTypes:true})){const name=directory+'/'+file.name;if(file.isDirectory())await collect(name);else if(!name.endsWith('/sw.js')&&!name.endsWith('/install.js'))pwaFiles.push('/'+name);}}
await collect('assets/i18n');await collect('assets/training');await collect('assets/planner');await collect('assets/pwa');await collect('assets/check-in');await collect('assets/onboarding/fonts');pwaFiles.push('/assets/onboarding/drafts.js');
try{await collect('assets/fonts');}catch(error){if(error.code!=='ENOENT')throw error;}
pwaFiles.push('/assets/coaching/payment-exemption.js');
// Include filenames, worker logic and the server-rendered shell in the release
// identity. A worker-only fix must never write into the active release's cache.
pwaFiles.sort();
const worker=await readFile(path.join(destination,'assets/pwa/sw.js'),'utf8'),hash=createHash('sha256').update(worker);
for(const name of pwaFiles.filter(name=>name.startsWith('/assets/')))hash.update(name+'\0').update(await readFile(path.join(destination,name)));
for(const name of ['client.html','assets/interface-loader.js','server/interface-shell.js','server/pwa-routing.js'])hash.update(name+'\0').update(await readFile(path.join(root,name)));
await writeFile(path.join(destination,'assets/pwa/sw.js'),worker.replace('__PWA_BUILD__',hash.digest('hex').slice(0,16)).replace('__PWA_ASSETS__',JSON.stringify(pwaFiles)));
