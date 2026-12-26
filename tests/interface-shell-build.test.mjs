import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import vm from 'node:vm';

const styles=['/assets/admin/design/styles.css','/assets/admin/design/workflows.css','/assets/admin/design/workspace.css','/assets/admin/workspace.css','/assets/admin/reminders.css','/assets/admin/applications.css','/assets/planner/nutrition/nutrition.css','/assets/planner/nutrition/addendum.css'];
const policy="default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'";

for(const options of [{keepNames:true,minify:false},{keepNames:true,minify:true},{keepNames:false,minify:true}]){
 test('the HTML bootstrap executes after server bundling '+JSON.stringify(options),async()=>{
  const output=await build({entryPoints:[new URL('../server/interface-shell.js',import.meta.url).pathname],bundle:true,format:'iife',globalName:'CompiledShell',platform:'browser',target:'es2022',write:false,...options});
  const server=vm.createContext({crypto,TextEncoder,btoa,Response});new vm.Script(output.outputFiles[0].text).runInContext(server);
  const html='<html lang="fr" data-mg-administrator><head>'+styles.map(href=>'<link rel="stylesheet" href="'+href+'">').join('')+'<script type="module" src="/assets/onboarding/app.js"></script></head><body><main>Loading</main></body></html>';
  const rendered=await server.CompiledShell.interfaceShell(new Response(html),policy),inline=rendered.html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash=createHash('sha256').update(inline).digest('base64');assert.ok(rendered.csp.includes("'sha256-"+hash+"'"));assert.ok(!rendered.csp.includes('unsafe-inline'));assert.ok(rendered.csp.includes("frame-ancestors 'none'"));
  const dom=new JSDOM(rendered.html,{url:'https://coaching.example/admin',runScripts:'outside-only'}),w=dom.window;
  try{
   if(w.document.readyState==='loading')await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
   for(const link of w.document.querySelectorAll('link[rel=stylesheet]'))Object.defineProperty(link,'sheet',{value:{}});
   let starts=0;const imports=[];w.mockInterfaceImport=async url=>{imports.push(url);return {startInterface:async()=>{starts++;w.document.body.textContent='Administrator sign in';}};};
   // Replace only the browser's module-fetch boundary. Everything else is the
   // actual inline script emitted by the compiled server, including helpers.
   let replacements=0;const executable=inline.replace(/\bimport\(([^)]+)\)/g,(_,argument)=>{replacements++;return 'window.mockInterfaceImport('+argument+')';});assert.equal(replacements,1);
   await new vm.Script(executable).runInContext(dom.getInternalVMContext());
   assert.equal(starts,1);assert.deepEqual(imports,['https://coaching.example/assets/onboarding/app.js']);assert.equal(w.document.documentElement.dataset.mgInterfaceManaged,'true');assert.equal(w.document.body.textContent,'Administrator sign in');assert.equal(w.document.querySelector('[role=alert]'),null);
  }finally{w.close();}
 });
}
