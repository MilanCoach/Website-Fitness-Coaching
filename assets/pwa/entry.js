import {isPhone} from './phone.js';
import {desktopFrameParent,mountDesktopApp,connectDesktopFrame} from './desktop.js';
export async function startInterface(){
const phone=isPhone(navigator.userAgent,{mobile:navigator.userAgentData?.mobile,maxTouchPoints:navigator.maxTouchPoints});
if(!phone&&!desktopFrameParent())mountDesktopApp();
else{
 connectDesktopFrame();
 const {startClient}=await import('../planner/client.js');await startClient();
}
}
if(document.documentElement.dataset.mgInterfaceManaged!=='true')void startInterface();
