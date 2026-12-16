// Capture the single-use browser event before the installation UI loads.
window.mgInstallation={prompt:null,installed:false};
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();window.mgInstallation.prompt=event;window.dispatchEvent(new Event('mg-install-state'));});
window.addEventListener('appinstalled',()=>{window.mgInstallation.prompt=null;window.mgInstallation.installed=true;window.dispatchEvent(new Event('mg-install-state'));});
