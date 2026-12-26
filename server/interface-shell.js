import {interfaceBootstrapSource} from '../assets/interface-loader.js';

export async function interfaceShell(source,csp){
 let html=await source.text();const pattern=/<script type="module" src="(\/assets\/(?:pwa\/entry|onboarding\/app)\.js)"><\/script>/;
 const match=html.match(pattern);if(!match)return {html,csp};
 const script='('+interfaceBootstrapSource+')('+JSON.stringify(match[1])+');';
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(script)));
 const hash=btoa(String.fromCharCode(...digest));
 html=html.replace(pattern,()=>'<script>'+script+'</script>');
 return {html,csp:csp.replace("script-src 'self'","script-src 'self' 'sha256-"+hash+"'")};
}
