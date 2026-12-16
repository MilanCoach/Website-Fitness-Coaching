import {phoneRequest,mobileOnlyPage} from './phone-access.js';
const security={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const csp="default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src 'self' blob: https://challenges.cloudflare.com; style-src 'self'; font-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' https://challenges.cloudflare.com; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://checkout.stripe.com";
export async function pwaRoute(request,env){
 if(env.DOMAIN_MIGRATION_STAGE!=='pwa')return null;
 const url=new URL(request.url),app=env.DOMAIN_APP_ORIGIN,website=env.DOMAIN_PUBLIC_ORIGIN;
 if(!app||!website||env.CLIENT_PORTAL_ORIGIN!==app)return Response.json({code:'pwa_domain_configuration_required'},{status:503,headers:security});
 const get=['GET','HEAD'].includes(request.method),redirect=(destination,status=302)=>new Response(null,{status,headers:{...security,Location:destination}});
 if(url.origin===env.DOMAIN_WWW_ORIGIN)return get?redirect(website+url.pathname+url.search,308):Response.json({code:'use_original_request_origin'},{status:421,headers:security});
 if(url.origin===env.DOMAIN_ADMIN_ORIGIN)return get&&!url.pathname.startsWith('/api/')?redirect(website+(url.pathname==='/'?'/admin':url.pathname)+url.search):Response.json({code:'use_administrator_page'},{status:421,headers:security});
 if(url.origin===website&&/^\/client(?:\.html|\/)?$/.test(url.pathname))return get?redirect(app+'/'+url.search):Response.json({code:'use_original_request_origin'},{status:421,headers:security});
 if(url.origin===website&&['/app','/app/'].includes(url.pathname)&&get&&phoneRequest(request))return redirect(app+'/install'+url.search);
 if(url.origin===website&&['/app','/app/'].includes(url.pathname)||url.origin===app&&url.pathname==='/install'&&phoneRequest(request)){
  if(!get)return new Response(null,{status:405,headers:security});
  const source=await env.ASSETS.fetch(new Request(new URL('/app.html',url.origin)));return new Response(request.method==='HEAD'?null:source.body,{status:source.status,headers:{...security,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp}});
 }
 if([website,app].includes(url.origin)&&url.pathname==='/pwa-config.json')return Response.json({appOrigin:app,websiteOrigin:website,compatibility:'/assets/pwa/compatibility.json'},{headers:security});
 if(url.origin!==app)return null;
 if(!phoneRequest(request)&&(['/', '/client','/client/','/client.html','/install','/manifest.webmanifest'].includes(url.pathname)||url.pathname.startsWith('/api/onboarding/client/'))){
  if(url.pathname.startsWith('/api/'))return Response.json({code:'mobile_device_required'},{status:403,headers:security});
  return new Response(request.method==='HEAD'?null:mobileOnlyPage(website),{headers:{...security,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,Vary:'User-Agent, Sec-CH-UA-Mobile'}});
 }
 if(/^\/(?:admin(?:\/|$)|api\/onboarding\/(?:admin|sync)(?:\/|$))/.test(url.pathname))return new Response('Not found',{status:404,headers:security});
 if(['/','/client','/client/','/client.html'].includes(url.pathname)){
  if(!get)return new Response(null,{status:405,headers:security});
  const source=await env.ASSETS.fetch(new Request(new URL('/client.html',url.origin))),html=(await source.text()).replace('<title>Your portal | Milan Grubor</title>','<title>MG Coaching</title>').replace('<html lang="en">','<html lang="en" data-mg-app="true">').replace('</head>','<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/assets/pwa/icon-180.png"><script src="/assets/turnstile.js"></script><script src="/assets/client-files.js"></script><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="MG Coaching"><link rel="stylesheet" href="/assets/pwa/app.css"></head>');
  return new Response(request.method==='HEAD'?null:html,{status:source.status,headers:{...security,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,Vary:'User-Agent, Sec-CH-UA-Mobile','Permissions-Policy':'publickey-credentials-get=(self), publickey-credentials-create=(self)'}});
 }
 if(url.pathname==='/manifest.webmanifest')return Response.json({id:'/',name:'MG Coaching',short_name:'MG Coaching',description:'Your personal training and nutrition coaching.',start_url:'/',scope:'/',display:'standalone',background_color:'#000000',theme_color:'#000000',lang:'en',icons:[{src:'/assets/pwa/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'/assets/pwa/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},{src:'/assets/pwa/icon-maskable.png',sizes:'512x512',type:'image/png',purpose:'maskable'}]},{headers:{...security,'Content-Type':'application/manifest+json'}});
 if(url.pathname==='/sw.js'){const source=await env.ASSETS.fetch(new Request(new URL('/assets/pwa/sw.js',url.origin)));return new Response(request.method==='HEAD'?null:source.body,{status:source.status,headers:{...security,'Content-Type':'text/javascript','Service-Worker-Allowed':'/'}});}
 if(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/api/onboarding/client/')||['/api/status','/api/security-config','/api/onboarding/upload'].includes(url.pathname))return null;
 if(url.pathname.startsWith('/api/'))return new Response('Not found',{status:404,headers:security});
 if(get)return redirect(website+url.pathname+url.search);
 return new Response(null,{status:405,headers:security});
}
