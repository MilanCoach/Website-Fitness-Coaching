// A newer authenticated document takes ownership; an older document never
// reclaims it merely because it becomes visible again.
export function claimSession(scope,onReplaced,{win=window}={}){
 const key='mg-session-owner:'+scope,id=win.crypto?.randomUUID?.()||String(Math.random());let stamp=Date.now(),active=true,channel;
 try{stamp=Math.max(stamp,(JSON.parse(win.localStorage.getItem(key))?.stamp||0)+1);}catch{}
 const record={id,stamp},notify=value=>{if(active&&value?.id&&value.id!==id&&value.stamp>=stamp){active=false;onReplaced();}};
 const stored=event=>{if(event.key===key)try{notify(JSON.parse(event.newValue));}catch{}};
 const check=()=>{try{notify(JSON.parse(win.localStorage.getItem(key)));}catch{}};
 try{channel=new win.BroadcastChannel(key);channel.onmessage=event=>notify(event.data);}catch{}
 win.addEventListener('storage',stored);win.addEventListener('focus',check);win.document?.addEventListener('visibilitychange',check);
 try{win.localStorage.setItem(key,JSON.stringify(record));}catch{}channel?.postMessage(record);
 return {get active(){return active;},dispose(){active=false;channel?.close();win.removeEventListener('storage',stored);win.removeEventListener('focus',check);win.document?.removeEventListener('visibilitychange',check);}};
}
