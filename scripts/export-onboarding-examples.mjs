import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

// Portable, offline examples from the same form components and PDF generator.
const root=fileURLToPath(new URL('../',import.meta.url)),output=process.argv[2];
if(!output||!path.isAbsolute(output))throw new Error('Provide an absolute destination for the two HTML examples.');
await mkdir(output,{recursive:true});
const mime=file=>file.endsWith('.svg')?'image/svg+xml':file.endsWith('.ttf')?'font/ttf':file.endsWith('.woff2')?'font/woff2':file.endsWith('.png')?'image/png':'application/octet-stream';
async function inlineCSS(name){
 const filename=path.join(root,name),source=await readFile(filename,'utf8'),matches=[...source.matchAll(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/g)];let result=source;
 for(const match of matches){if(/^(?:data:|https?:|#)/.test(match[2]))continue;const local=match[2].startsWith('/')?path.join(root,match[2]):path.resolve(path.dirname(filename),match[2]);try{result=result.replace(match[0],'url(data:'+mime(local)+';base64,'+(await readFile(local)).toString('base64')+')');}catch(error){if(error.code!=='ENOENT')throw error;}}
 return result;
}
const styles=(await Promise.all(['assets/onboarding/onboarding.css','assets/theme.css','assets/coaching/platform.css','assets/planner/planner.css','assets/brand.css','assets/onboarding/oled.css'].map(inlineCSS))).join('\n');
const assets={};for(const file of ['templates/contract-map.json','templates/questionnaire-map.json','templates/contract.pdf','templates/questionnaire.pdf','fonts/sans.ttf','fonts/sans-bold.ttf','fonts/serif.ttf','fonts/serif-bold.ttf','fonts/garamond.ttf','fonts/garamond-bold.ttf'])assets['/assets/onboarding/'+file]=(await readFile(path.join(root,'assets/onboarding',file))).toString('base64');
const library=await readFile(path.join(root,'assets/vendor/libphonenumber-max.js'),'utf8'),theme=await readFile(path.join(root,'assets/theme.js'),'utf8'),escapeScript=source=>source.replace(/<\/script/gi,'<\\/script');
const clientFiles=await build({entryPoints:[path.join(root,'assets/client-files.js')],bundle:true,format:'iife',platform:'browser',minify:true,write:false,plugins:[{name:'local-image-inspector',setup(b){b.onResolve({filter:/^\/assets\/coaching\/image-structure\.js$/},()=>({path:path.join(root,'assets/coaching/image-structure.js')}));}}]});
for(const kind of ['contract','questionnaire']){
 const bundle=await build({entryPoints:[path.join(root,'assets/onboarding/app.js')],bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true,write:false,logLevel:'silent',plugins:[{name:'portable-example',setup(b){
  b.onResolve({filter:/vendor\/onboarding-example-pdf\.js$/},()=>({path:path.join(root,'assets/onboarding/example-pdf-entry.js')}));
  b.onResolve({filter:/\.\.\/(?:admin\/app|coaching\/(?:terms|cancellation|billing-portal)|check-in\/app)\.js$/},args=>({path:args.path,namespace:'unused-public-route'}));
  b.onLoad({filter:/.*/,namespace:'unused-public-route'},()=>({contents:'export const startAdmin=()=>{},startTerms=()=>{},startCancellation=()=>{},startPortal=()=>{},startCheckin=()=>{};',loader:'js'}));
  b.onLoad({filter:/assets\/onboarding\/app\.js$/},async args=>({contents:(await readFile(args.path,'utf8')).replace("const EXAMPLE=location.pathname.startsWith('/onboarding/example/');","const EXAMPLE=true;").replace("let path=location.pathname.replace(/\\/$/,'');","let path='/onboarding/example/"+kind+"';").replaceAll('history.replaceState(', '__portableHistory(').replace("const app=document.querySelector('#app');","const __portableHistory=()=>{};const app=document.querySelector('#app');"),loader:'js'}));
  b.onLoad({filter:/assets\/onboarding\/example-session\.js$/},async args=>({contents:(await readFile(args.path,'utf8')).replaceAll('location.origin',"'https://preview.milangrubor.local'"),loader:'js'}));
 }}]});
 const markup=await readFile(path.join(root,'onboarding.html'),'utf8'),body=markup.slice(markup.indexOf('<body>')+6,markup.indexOf('</body>')).replace(/<noscript>[\s\S]*?<\/noscript>/,'');
 const loader='const __assets='+JSON.stringify(assets)+`;window.fetch=async input=>{const key=new URL(typeof input==='string'?input:input.url,'https://preview.milangrubor.local').pathname;const encoded=__assets[key];if(!encoded)throw new Error('File unavailable.');const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));return new Response(bytes);};`;
 const html='<!doctype html><html lang="en" data-theme="dark"'+(kind==='contract'?' data-document-design="oled"':'')+'><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#000000"><title>'+ (kind==='contract'?'Your coaching contract':'Your onboarding questionnaire')+' | Milan Grubor Coaching</title><style>'+styles+'</style></head><body>'+body+'<script>'+escapeScript(theme)+'</script><script>'+escapeScript(library)+'</script><script>'+escapeScript(clientFiles.outputFiles[0].text)+'</script><script>'+escapeScript(loader)+'</script><script>'+escapeScript(bundle.outputFiles[0].text)+'</script></body></html>';
 const file=path.join(output,kind==='contract'?'MG-Coaching-Contract-Example.html':'MG-Coaching-Questionnaire-Example.html');await writeFile(file,html);console.log(path.basename(file)+' · '+Buffer.byteLength(html)+' bytes');
}
