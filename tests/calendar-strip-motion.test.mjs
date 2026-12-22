import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const sources = await Promise.all(['assets/calendar.js','assets/public/calendar-strip.js'].map(file => readFile(new URL('../' + file,import.meta.url),'utf8')));
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(reduced = false) {
  const dom = new JSDOM('<div class="public-strip-calendar"></div>',{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.com/application'});
  const w = dom.window, host = w.document.querySelector('div'), calls = {availability:0,releases:[],holds:[]};
  let now = 0, id = 0; const frames = new Map();
  w.performance.now = () => now;
  w.requestAnimationFrame = callback => {frames.set(++id,callback);return id;};
  w.cancelAnimationFrame = key => frames.delete(key);
  w.matchMedia = () => ({matches:reduced});
  Object.defineProperties(w.HTMLElement.prototype,{
    clientWidth:{configurable:true,get(){return this.matches('.date-strip,.calendar-scrollbar') ? 360 : 0;}},
    scrollWidth:{configurable:true,get(){return this.matches('.date-strip') ? this.children.length * 83 - 9 : 0;}},
    offsetLeft:{configurable:true,get(){return this.matches('.calendar-day') ? [...this.parentElement.children].indexOf(this) * 83 : 0;}}
  });
  w.HTMLElement.prototype.getBoundingClientRect = function() {
    const left = this.matches('.calendar-day') ? this.offsetLeft - this.parentElement.scrollLeft : 0;
    const width = this.matches('.calendar-day') ? 74 : this.clientWidth;
    return {left,right:left + width,width,top:0,bottom:90,height:90};
  };
  const slots = (year,month) => [1,5,12,20,28].map(day => new Date(year,month,day,12).toISOString());
  w.CoachAPI = {preview:false,availability:async start => {calls.availability++;const month=new Date(start);return {slots:slots(month.getFullYear(),month.getMonth())};},
    hold:async value => {calls.holds.push(value);return {holdToken:value.holdToken,expiresAt:Date.now()+900000};},
    releaseHold:async value => {calls.releases.push(value);}
  };
  for (const source of sources) w.eval(source);
  const calendar = new w.PublicStripCalendar(host,() => {});
  calendar.month = new Date(new Date().getFullYear()+1,0,1);calendar.slots=slots(calendar.month.getFullYear(),0);calendar.selectedDay=calendar.dayKey(calendar.slots[0]);calendar.render();
  const frame = elapsed => {now+=elapsed;const current=[...frames.values()];frames.clear();for(const callback of current)callback(now);};
  const pointer = (target,type,x) => {
    const event = new w.Event(type,{bubbles:true,cancelable:true});
    Object.assign(event,{button:0,pointerId:1,pointerType:'mouse',clientX:x});target.dispatchEvent(event);return event;
  };
  return {w,host,calendar,calls,frame,pointer,close:() => w.close()};
}

test('arrows glide through the same month without releasing a reserved time; only an edge changes month', async () => {
  const f = fixture();try {
    const c=f.calendar;await c.select(c.slots[0]);const token=c.holdToken, days=c.days;
    c.arrows[1].click();assert.equal(c.offset,0);assert.equal(c.days.scrollLeft,0);
    const target=c.motion.target;f.frame(100);assert.ok(c.days.scrollLeft>0 && c.days.scrollLeft<target);
    c.render();assert.equal(c.days,days);assert.equal(c.holdToken,token);
    f.frame(550);assert.equal(c.days.scrollLeft,target);assert.equal(c.holdToken,token);assert.equal(f.calls.releases.length,0);
    c.days.scrollLeft=c.maxScroll();c.updateRail();c.arrows[1].click();await tick();
    assert.equal(c.offset,1);assert.equal(f.calls.availability,1);assert.equal(c.holdToken,'');assert.equal(f.calls.releases.length,1);assert.equal(c.days.scrollLeft,0);
  }finally{f.close();}
});

test('backward month navigation enters from the end and date bounds still allow scrolling inside the last month', async () => {
  const f=fixture(true);try {
    const c=f.calendar;c.offset=1;c.month.setMonth(c.month.getMonth()+1);c.render();c.days.scrollLeft=0;c.navigate(-1);await tick();
    assert.equal(c.offset,0);assert.equal(c.days.scrollLeft,c.maxScroll());assert.equal(c.selectedDay,c.dayKey(c.slots.at(-1)));
    c.offset=11;c.render();c.days.scrollLeft=0;c.updateRail();assert.equal(c.arrows[1].disabled,false);
    c.days.scrollLeft=c.maxScroll();c.updateRail();assert.equal(c.arrows[1].disabled,true);
    c.navigate(1);assert.equal(c.offset,11);
  }finally{f.close();}
});

test('dragging has momentum, suppresses the release click, and keeps browsing position across booking updates', () => {
  const f=fixture();try {
    const c=f.calendar, first=c.days.firstElementChild, selected=c.selectedDay;
    f.pointer(first,'pointerdown',260);f.pointer(c.host,'pointermove',100);assert.equal(c.days.scrollLeft,160);
    f.pointer(c.host,'pointerup',100);assert.ok(c.motion.target>160);
    const accidental=new f.w.MouseEvent('click',{bubbles:true,cancelable:true});first.dispatchEvent(accidental);
    assert.equal(accidental.defaultPrevented,true);assert.equal(c.selectedDay,selected);assert.equal(f.calls.holds.length,0);
    f.frame(750);const left=c.days.scrollLeft;c.render();f.frame(16);assert.equal(c.days.scrollLeft,left);
    c.days.children[4].click();assert.equal(c.selectedDay,c.dayKey(c.slots[1]));
  }finally{f.close();}
});

test('the custom scrollbar maps thumb dragging and keyboard navigation to actual scroll position', () => {
  const f=fixture(true);try {
    const c=f.calendar;assert.equal(c.bar.getAttribute('aria-controls'),c.days.id);
    c.bar.dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));
    assert.equal(c.days.scrollLeft,c.maxScroll());assert.equal(Number(c.bar.getAttribute('aria-valuenow')),c.maxScroll());
    c.bar.dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));
    assert.equal(c.days.scrollLeft,0);
    f.pointer(c.thumb,'pointerdown',0);f.pointer(c.host,'pointermove',(c.bar.clientWidth-c.thumbWidth)/2);f.pointer(c.host,'pointerup',100);
    assert.equal(c.days.scrollLeft,c.maxScroll()/2);assert.equal(c.selected,null);assert.equal(c.motion,null);
  }finally{f.close();}
});

test('manual scrolling cancels an animation and reduced-motion navigation settles immediately', () => {
  const f=fixture();try {
    const c=f.calendar;c.navigate(1);f.frame(100);c.days.dispatchEvent(new f.w.WheelEvent('wheel',{deltaX:30}));const left=c.days.scrollLeft;
    f.frame(800);assert.equal(c.days.scrollLeft,left);assert.equal(c.motion,null);
  }finally{f.close();}
  const reduced=fixture(true);try {
    reduced.calendar.navigate(1);assert.ok(reduced.calendar.days.scrollLeft>0);assert.equal(reduced.calendar.motion,null);
  }finally{reduced.close();}
});

test('month transitions slide the physical rails and make the outgoing dates inaccessible', async () => {
  const f=fixture(), animations=[];try {
    f.w.HTMLElement.prototype.animate=function(keyframes,options){let resolve;const finished=new Promise(r=>{resolve=r;});const result={cancel:resolve,finished,finish:resolve};animations.push({element:this,keyframes,options,result});return result;};
    const c=f.calendar;c.days.scrollLeft=c.maxScroll();c.navigate(1);await tick();
    assert.equal(animations.length,2);assert.match(animations[0].keyframes[0].transform,/100%/);assert.match(animations[1].keyframes[1].transform,/-100%/);
    const ghost=c.host.querySelector('.date-strip-ghost');assert.ok(ghost);assert.equal(ghost.getAttribute('aria-hidden'),'true');assert.equal(ghost.id,'');assert.equal(ghost.querySelectorAll('button:not(:disabled)').length,0);
    assert.equal(c.host.querySelectorAll('#'+c.railId).length,1);animations[1].result.finish();await tick();assert.equal(ghost.isConnected,false);
  }finally{f.close();}
});
