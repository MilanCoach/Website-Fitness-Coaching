import {createServer} from 'node:http';
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {newSession,updateCase,reportHTML,escape} from './supervised-model.mjs';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const args=process.argv.slice(2),option=(key,fallback)=>args.find(x=>x.startsWith('--'+key+'='))?.slice(key.length+3)||fallback;
const origin=new URL(option('url','https://sandbox.milangrubor.com'));
if(origin.origin!=='https://sandbox.milangrubor.com'&&!(['localhost','127.0.0.1'].includes(origin.hostname)))throw new Error('Use sandbox.milangrubor.com or a local test build.');
const output=path.resolve(option('out',path.join(root,'qa-artifacts','supervised-'+new Date().toISOString().replaceAll(':','-'))));
const session=newSession();session.target=origin.origin;
await mkdir(path.join(output,'shots'),{recursive:true});
const save=async(portable=false)=>{
 await writeFile(path.join(output,'session.json'),JSON.stringify(session,null,2));
 const view=portable?structuredClone(session):session;
 if(portable)for(const item of view.cases)for(const image of item.images)image.file='data:image/png;base64,'+(await readFile(path.join(output,image.file))).toString('base64');
 await writeFile(path.join(output,'findings.html'),reportHTML(view));
};
await save();
if(args.includes('--plan')){console.log(JSON.stringify(session,null,2));process.exit(0);}

const {chromium}=await import('playwright-core');
const launch={headless:false,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'})};
let browser;
try{browser=await chromium.launch(launch);}catch(error){throw new Error('Chrome could not open. Install Chrome or set CHROMIUM_PATH to an installed Playwright Chromium executable. '+error.message);}
// Separate contexts keep admin, client and disposable-inbox sessions apart.
// Login credentials/cookies, full network bodies and temp-inbox content are not traced.
const admin=await browser.newContext({viewport:{width:1440,height:950},acceptDownloads:true});
const client=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
const mail=await browser.newContext({viewport:{width:1100,height:850},acceptDownloads:true});
const control=await browser.newContext({viewport:{width:1100,height:900}});
const adminPage=await admin.newPage(),clientPage=await client.newPage(),mailPage=await mail.newPage();
const errors=[];const safeURL=value=>{try{const u=new URL(value);return u.origin+u.pathname;}catch{return '(no URL)';}};
const scrub=value=>String(value).replace(/https?:\/\/[^\s"'<>]+/g,safeURL).slice(0,1500);
for(const [name,context] of [['admin',admin],['client',client]]){
 const watch=page=>{page.on('pageerror',error=>errors.push({context:name,type:'pageerror',message:scrub(error.message),at:new Date().toISOString()}));page.on('console',message=>{if(message.type()==='error')errors.push({context:name,type:'console',message:scrub(message.text()),at:new Date().toISOString()});});page.on('response',response=>{if(response.status()>=400&&response.url().startsWith(origin.origin))errors.push({context:name,type:'http',status:response.status(),url:safeURL(response.url()),at:new Date().toISOString()});});};
 context.pages().forEach(watch);context.on('page',watch);
}
await Promise.allSettled([adminPage.goto(origin.origin+'/admin'),clientPage.goto(origin.origin+'/app/'),mailPage.goto('https://temp-mail.org/')]);
let busy=false,ended=false;const nonce=randomUUID();
const panel=()=>`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MG Coaching QA control</title><style>body{background:#111;color:#eee;font:16px/1.5 system-ui;max-width:950px;margin:32px auto;padding:0 20px}button,input,textarea,select{font:inherit;padding:10px;border:1px solid #777;border-radius:8px;background:#222;color:#eee}button{cursor:pointer}textarea{width:95%;min-height:110px}section{border-top:1px solid #444;padding:24px 0}nav{display:flex;flex-wrap:wrap;gap:10px}.result{white-space:pre-wrap}</style><h1>Supervised QA</h1><p>Use the separate dashboard, client and temporary-inbox windows. Sign in yourself. Complete each journey with synthetic test data, capture its checkpoints, then record its actual result. You control submissions, email links and codes.</p><p>This tool guides live checks and captures evidence. It does not automatically complete the listed workflows. The automated regression suite is separate.</p><nav><button data-action="focus" data-target="admin">Dashboard</button><button data-action="focus" data-target="client">Client</button><button data-action="focus" data-target="mail">Temporary inbox</button><button data-action="report">Open report</button></nav><section><label>Current journey <select id="case">${session.cases.map(c=>`<option value="${c.id}">${escape(c.title)}</option>`).join('')}</select></label><p id="steps"></p><p id="expected"></p><label>Observed result / reproduction steps / email receipt and attachment details<textarea id="notes"></textarea></label><p><label>Capture from <select id="target"><option value="admin">Dashboard</option><option value="client">Client</option><option value="mail">Temporary inbox (test mail only)</option></select></label></p><nav><button data-action="capture">Capture checkpoint</button><button data-action="offline">Client offline</button><button data-action="online">Client online</button><button data-action="width" data-width="320">320px</button><button data-action="width" data-width="390">390px</button><button data-action="width" data-width="768">768px</button><button data-action="width" data-width="1440">Desktop</button></nav><p>Record supervisor-confirmed outcome:</p><nav>${['passed','failed','blocked','skipped','not-run'].map(s=>`<button data-action="result" data-status="${s}">${s}</button>`).join('')}</nav><p class="result" id="result"></p></section><button data-action="finish">Finish and save report</button><p>Use the temporary inbox address for one complete onboarding journey. If it expires, create a new test identity; do not mark the interrupted journey passed. Keep the report private if it contains test access links or personal data.</p><script>
const nonce=${JSON.stringify(nonce)};let state=${JSON.stringify(session).replaceAll('<','\\u003c')};
const select=document.querySelector('#case'),notes=document.querySelector('#notes'),result=document.querySelector('#result');
function show(){const row=state.cases.find(x=>x.id===select.value);document.querySelector('#steps').textContent=row.steps;document.querySelector('#expected').textContent='Pass requires: '+row.expected;notes.value=row.notes;result.textContent='Recorded: '+row.status+' · '+row.images.length+' images';}select.onchange=show;show();
document.addEventListener('click',async event=>{const b=event.target.closest('button[data-action]');if(!b)return;const buttons=[...document.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);try{const r=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json','X-QA-Control':nonce},body:JSON.stringify({action:b.dataset.action,status:b.dataset.status,width:Number(b.dataset.width)||null,target:b.dataset.target||document.querySelector('#target').value,id:select.value,notes:notes.value})});const data=await r.json();if(!r.ok)throw Error(data.error||'Action failed');state=data.session;show();result.textContent=data.message+'\n'+result.textContent;}catch(e){result.textContent=e.message;}finally{buttons.forEach(x=>x.disabled=false);}});
</script>`;
const types={'.html':'text/html; charset=utf-8','.png':'image/png','.json':'application/json'};
const server=createServer(async(req,res)=>{
 const respond=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 if(req.headers.host!==new URL(base).host)return respond(403,{error:'Local QA host required'});
 const u=new URL(req.url,base);
 if(req.method==='GET'&&u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(panel());}
 if(req.method==='GET'&&(u.pathname==='/findings.html'||/^\/shots\/[a-z0-9-]+\.png$/.test(u.pathname))){try{const file=path.join(output,u.pathname.slice(1));await stat(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});return res.end(await readFile(file));}catch{return respond(404,{error:'Artifact not found'});}}
 if(req.method!=='POST'||u.pathname!=='/action')return respond(404,{error:'Unknown action'});
 if(req.headers['x-qa-control']!==nonce||req.headers.origin!==base)return respond(403,{error:'Local QA control required'});
 if(busy)return respond(409,{error:'Previous action is still running'});
 let body='';try{for await(const chunk of req){body+=chunk;if(body.length>30000)return respond(413,{error:'Notes are too large'});}const data=JSON.parse(body);busy=true;
 const contexts={admin,client,mail};const context=contexts[data.target]||admin;
 const page=context.pages().filter(p=>!p.isClosed()).at(-1);let message='Saved';
 if(ended&&data.action!=='report')throw new Error('Session is finished; start a new run to continue.');
 if(data.action==='result')updateCase(session,data.id,data.status,data.notes);
 else if(data.action==='focus'){await page.bringToFront();message='Window focused';}
 else if(data.action==='offline'||data.action==='online'){await client.setOffline(data.action==='offline');message='Client '+data.action;}
 else if(data.action==='width'){if(![320,390,768,1440].includes(data.width))throw new Error('Unsupported viewport');await page.setViewportSize({width:data.width,height:900});await page.bringToFront();message='Viewport changed';}
 else if(data.action==='capture'){
  const item=session.cases.find(x=>x.id===data.id);if(!item)throw new Error('Unknown case');item.notes=String(data.notes||'').slice(0,12000);
  const file='shots/'+item.id+'-'+randomUUID().slice(0,8)+'.png';
  const checks=await page.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,horizontalOverflow:document.documentElement.scrollWidth>innerWidth+2,brokenImages:[...document.images].filter(x=>x.currentSrc&&x.complete&&x.naturalWidth===0).length,observedControls:[...document.querySelectorAll('button,a,input,select,textarea,[role="button"]')].filter(e=>e.getClientRects().length).slice(0,200).map(e=>({tag:e.tagName.toLowerCase(),label:(e.getAttribute('aria-label')||e.getAttribute('placeholder')||e.getAttribute('title')||(['BUTTON','A'].includes(e.tagName)?e.textContent:'')||'').trim().slice(0,100)}))}));
  await page.screenshot({path:path.join(output,file),fullPage:true,timeout:20000});
  item.images.push({file,label:data.target+' · '+new Date().toISOString()});item.diagnostics.push({at:new Date().toISOString(),context:data.target,url:safeURL(page.url()),...checks,errors:errors.splice(0)});message='Screenshot and diagnostics saved';
 }else if(data.action==='report'){const report=await control.newPage();await report.goto(base+'/findings.html');message='Report opened';}
 else if(data.action==='finish'){session.completedAt=new Date().toISOString();ended=true;await client.setOffline(false);message='Portable report saved with images embedded. Close the QA browser windows or press Ctrl+C in Terminal to exit.';}
 else throw new Error('Unknown action');await save(ended);respond(200,{session,message});
 }catch(error){respond(400,{error:scrub(error.message)});}finally{busy=false;}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const controls=await control.newPage();await controls.goto(base);
console.log('QA controls: '+base+'\nEvidence: '+output+'\nSign in yourself and keep the temporary inbox open. No inbox API key is required.');
let closing=false;async function close(){if(closing)return;closing=true;await save(true);server.close();await browser.close().catch(()=>{});}
process.once('SIGINT',()=>{close().then(()=>process.exit(0));});
browser.on('disconnected',()=>{save(true).finally(()=>server.close());});
