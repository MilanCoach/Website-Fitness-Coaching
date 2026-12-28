import {isPhone} from './phone.js';
import {desktopFrameParent,mountDesktopApp,connectDesktopFrame} from './desktop.js';
import {startPWAUpdates} from './update.js';
export async function startInterface(){
const updates=document.documentElement.dataset.mgApp==='true'?startPWAUpdates():null;
updates?.setReady(false);
try{
const phone=isPhone(navigator.userAgent,{mobile:navigator.userAgentData?.mobile,maxTouchPoints:navigator.maxTouchPoints});
if(!phone&&!desktopFrameParent())mountDesktopApp();
else{
 connectDesktopFrame();
 const {startClient}=await import('../planner/client.js');await startClient();
}
}finally{updates?.setReady();}
}
if(document.documentElement.dataset.mgInterfaceManaged!=='true')void startInterface();
