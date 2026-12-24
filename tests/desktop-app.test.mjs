import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {desktopFrameParent,mountDesktopApp,connectDesktopFrame,navigateAppPage} from '../assets/pwa/desktop.js';
import {pwaFixture,origin} from './pwa-fixture.mjs';

test('setup consumption and language changes in the app update the desktop address bar',()=>{
 const dom=new JSDOM('<!doctype html><html lang="en"><body class="mg-client"><main id="portal"></main></body></html>',{url:origin+'/?lang=fr#setup=one-use-invitation'});
 try{
  const frame=mountDesktopApp(dom.window),inner=frame.contentWindow;
  assert.equal(desktopFrameParent(inner),dom.window);
  assert.equal(desktopFrameParent(dom.window),null);
  assert.equal(dom.window.document.querySelectorAll('iframe').length,1);
  inner.document.open();inner.document.write('<!doctype html><html><head><title>MG Coaching</title></head><body></body></html>');inner.document.close();
  inner.document.documentElement.lang='fr';inner.document.title='MG Coaching';
  const dispose=connectDesktopFrame(inner);
  inner.history.replaceState(null,'','/');
  assert.equal(dom.window.location.hash,'');
  assert.equal(dom.window.location.search,'');
  assert.equal(dom.window.document.documentElement.lang,'fr');
  inner.history.replaceState(null,'','/?lang=de#view=training');
  assert.equal(dom.window.location.href,inner.location.href);
  dispose();
 }finally{dom.window.close();}
});

test('payment navigation leaves the desktop frame and ordinary phone navigation stays local',()=>{
 const visited=[],host={location:{origin,assign:url=>visited.push(['host',url])}};
 const win={parent:host,frameElement:{id:'mg-desktop-app'},location:{origin,assign:url=>visited.push(['app',url])}};
 navigateAppPage('https://billing.stripe.com/test',win);
 win.parent=win;
 navigateAppPage('/onboarding/payment',win);
 assert.deepEqual(visited,[['host','https://billing.stripe.com/test'],['app','/onboarding/payment']]);
 win.parent={location:{origin:'https://unrelated.example'}};
 assert.equal(desktopFrameParent(win),null);
});

test('desktop API access still requires a valid client session',async()=>{
 const f=await pwaFixture();f.env.DOMAIN_MIGRATION_STAGE='pwa';
 const desktop={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/144.0.0.0'};
 await assert.rejects(f.planner.client(new Request(origin+'/api/onboarding/client/bootstrap',{headers:desktop}),f.env,'bootstrap',{},origin),{code:'client_sign_in_required',status:401});
 const request=new Request(origin+'/api/onboarding/client/bootstrap',{headers:{...desktop,cookie:'mg_client=test-session'}});
 const result=await f.planner.client(request,f.env,'bootstrap',{},origin);
 assert.equal(result.status,200);assert.equal((await result.json()).profile.clientId,'client-a');
});
