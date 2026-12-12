(()=>{
 const root=document.documentElement,key='mg_theme';
 const stored=()=>{try{return document.cookie.split('; ').find(item=>item.startsWith(key+'='))?.split('=')[1];}catch{return null;}};
 const apply=value=>{root.dataset.theme=value;root.style.colorScheme=value;document.querySelector('meta[name=theme-color]')?.setAttribute('content',value==='dark'?'#111111':'#f7f8fa');for(const button of document.querySelectorAll('[data-theme-toggle],#theme')){button.setAttribute('aria-label',value==='dark'?'Use light mode':'Use dark mode');button.setAttribute('aria-pressed',String(value==='dark'));}};
 const current=stored();apply(['dark','light'].includes(current)?current:'dark');
 const toggle=()=>{const value=root.dataset.theme==='dark'?'light':'dark';apply(value);try{document.cookie=key+'='+value+'; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');}catch{}};
 document.addEventListener('click',event=>{if(event.target.closest('[data-theme-toggle],#theme'))toggle();});
 const attach=()=>{const client=document.body?.classList.contains('mg-client');if(client||document.querySelector('[data-theme-toggle]:not(.theme-floating),#theme')||document.body?.classList.contains('management-body'))for(const floating of document.querySelectorAll('.theme-floating'))floating.remove();const target=document.querySelector('.header-actions');if(target&&!target.querySelector('[data-theme-toggle]')){const button=document.createElement('button');button.type='button';button.className='theme-toggle';button.dataset.themeToggle='true';button.textContent='◐';target.prepend(button);}if(!client&&!target&&!document.querySelector('[data-theme-toggle],#theme')&&document.body&&!document.body.classList.contains('management-body')){const button=document.createElement('button');button.type='button';button.className='theme-toggle theme-floating';button.dataset.themeToggle='true';button.textContent='◐';document.body.append(button);}apply(root.dataset.theme);};
 document.addEventListener('DOMContentLoaded',()=>{attach();new MutationObserver(attach).observe(document.body,{childList:true,subtree:true});});
 window.CoachingTheme={toggle,set:apply};
})();
