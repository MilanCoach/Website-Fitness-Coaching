(() => {
 const path=location.pathname;
 if(!/\/onboarding\/(?:example\/)?(?:contract|payment|download)(?:\/|$)/.test(path))return;
 document.documentElement.dataset.documentDesign='oled';
 const sync=()=>document.querySelector('meta[name=theme-color]')?.setAttribute('content',document.documentElement.dataset.theme==='light'?'#f7f8fa':'#000000');
 sync();new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
})();
