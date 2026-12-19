import test from 'node:test';
import assert from 'node:assert/strict';
import {headingMotion,readingDuration} from '../assets/planner/guide-motion.js';

test('heading enlargement uses the available room and leaves divider and button clearance',()=>{
 const text={left:20,top:45,bottom:66,width:88,height:21},bounds={top:20,bottom:98,right:350},right=310;
 const motion=headingMotion({text,bounds,right}),centre=(text.top+text.bottom)/2-motion.lift;
 assert.ok(motion.scale>1.5);
 assert.ok(centre-text.height*motion.scale/2>=bounds.top+6-.001);
 assert.ok(centre+text.height*motion.scale/2<=bounds.bottom-6+.001);
 assert.ok(text.left+text.width*motion.scale<=right-6+.001);
});
test('long translated headings and tight spaces stay within the measured clearance',()=>{
 const motion=headingMotion({text:{left:20,top:45,bottom:66,width:270,height:21},bounds:{top:20,bottom:98,right:350},right:310});
 assert.ok(motion.scale>=1&&motion.scale<1.06);
 const tight=headingMotion({text:{left:20,top:45,bottom:66,width:88,height:21},bounds:{top:40,bottom:71,right:350}});
 assert.equal(tight.scale,1);
});
test('reading cues scale with the explanation instead of firing immediately',()=>{
 const first=readingDuration('This menu has all the important stuff.');
 const full=readingDuration('This menu has all the important stuff. If you ever need more help, the app guide has more detailed guides like these.');
 assert.ok(full>first+3000);assert.ok(full>6000&&full<9000);
});
