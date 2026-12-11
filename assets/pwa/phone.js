// Device policy, independent of viewport width and orientation.
export function isPhone(userAgent='',{mobile=null,maxTouchPoints=0}={}){
 if(/iPad|Tablet|Kindle|Silk|PlayBook|Nexus (?:7|9|10)|SM-T\w*/i.test(userAgent)||/Macintosh/i.test(userAgent)&&maxTouchPoints>1)return false;
 if(/Android/i.test(userAgent))return /Mobile/i.test(userAgent);
 if(/iPhone|iPod|Windows Phone/i.test(userAgent))return true;
 return mobile===true&&!/Macintosh|Windows NT|CrOS|X11/i.test(userAgent);
}
export function phoneLanding(website='https://milangrubor.com'){
 const root=document.querySelector('#portal')||document.body;
 root.replaceChildren();const section=document.createElement('section');section.className='portal-login mobile-only';
 const title=document.createElement('h1');title.textContent='Available only on mobile devices';
 const text=document.createElement('p');text.textContent='Open MG Coaching on your phone to access your coaching app.';
 const nav=document.createElement('nav');nav.className='portal-login-footer';nav.setAttribute('aria-label','Contract options');
 for(const [label,path]of [['Cancel contract','/cancel'],['Withdraw from contract','/cancel#withdraw']]){const link=document.createElement('a');link.textContent=label;link.href=website+path;link.className='button secondary';nav.append(link);}
 section.append(title,text,nav);root.append(section);document.title='Mobile devices only | MG Coaching';
}
