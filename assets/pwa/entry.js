import {isPhone} from './phone.js';
import {desktopFrameParent,mountDesktopApp,connectDesktopFrame} from './desktop.js';
const phone=isPhone(navigator.userAgent,{mobile:navigator.userAgentData?.mobile,maxTouchPoints:navigator.maxTouchPoints});
if(!phone&&!desktopFrameParent())mountDesktopApp();
else{
 connectDesktopFrame();
 await import('../planner/client.js');
}
