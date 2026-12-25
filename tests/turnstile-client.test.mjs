import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const source=await readFile(new URL('../assets/turnstile.js',import.meta.url),'utf8');
function client(t,{theme='oled',failure=null}={}){
 const dom=new JSDOM('<!doctype html><main></main>',{url:'https://sandbox.app.example/client',runScripts:'outside-only'}),w=dom.window,widgets=[],warnings=[];
 w.document.documentElement.dataset.theme=theme;
 w.fetch=async()=>Response.json({siteKey:'public-fixture-key'});
 w.console.warn=(...args)=>warnings.push(args);
 w.turnstile={
  render(slot,options){
   // Reject the invalid settings that otherwise only surface in the provider.
   assert.ok(['light','dark','auto'].includes(options.theme));
   assert.notEqual(options['refresh-expired'],'manual');
   assert.equal(Object.hasOwn(options,'refresh-timeout'),false);
   widgets.push({slot,options,removed:false});return widgets.length-1;
  },
  execute(id){queueMicrotask(()=>failure?widgets[id].options['error-callback'](failure):widgets[id].options.callback('fixture-token-'+id));},
  remove(id){widgets[id].removed=true;}
 };
 w.eval(source);t.after(()=>w.close());
 return {w,widgets,warnings,setFailure:value=>{failure=value;},challenge:()=>w.CoachingTurnstile.challenge('checkin',w.document.querySelector('main'))};
}

test('check-in challenges support invisible widgets and every application theme',async t=>{
 for(const [theme,expected]of [['oled','dark'],['black','dark'],['dark','dark'],['light','light'],['system','auto'],['','auto']]){
  const f=client(t,{theme});assert.equal(await f.challenge(),'fixture-token-0');
  assert.equal(f.widgets[0].options.theme,expected);assert.equal(f.widgets[0].options.action,'checkin');
  assert.equal(f.widgets[0].removed,true);assert.equal(f.w.document.querySelector('.turnstile-slot'),null);
 }
});

test('a provider rejection exposes its code as text, cleans up and allows a fresh check',async t=>{
 const f=client(t,{failure:'110200'});
 await assert.rejects(f.challenge(),{code:'turnstile_client_error',providerCode:'110200'});
 assert.match(f.warnings[0][0],/"action":"checkin"/);assert.match(f.warnings[0][0],/"code":"110200"/);
 assert.match(f.warnings[0][0],/sandbox\.app\.example/);assert.equal(f.warnings[0][0].includes('fixture-token'),false);
 assert.equal(f.widgets[0].removed,true);assert.equal(f.w.document.querySelector('.turnstile-slot'),null);
 f.setFailure(null);assert.equal(await f.challenge(),'fixture-token-1');assert.equal(f.widgets.length,2);
});
