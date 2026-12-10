import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const code=await readFile(new URL('../assets/calendar.js',import.meta.url),'utf8');
function fixture(){
  const dom=new JSDOM('<div id="calendar"><p>Choose a call type.</p></div>',{runScripts:'outside-only',url:'https://coaching.example/application.html'});
  const {window}=dom,requests=[],selections=[];
  let now=Date.parse('2030-01-03T10:00:00Z');
  window.Date.now=()=>now;window.matchMedia=()=>({matches:true});
  window.CoachAPI={preview:false,releaseHold:async()=>({ok:true}),availability:(start,end,zone,token)=>new Promise((resolve,reject)=>requests.push({start,end,zone,token,resolve,reject}))};
  window.eval(code);
  const host=window.document.getElementById('calendar'),calendar=new window.CoachCalendar(host,value=>selections.push(value));
  calendar.month=new window.Date(2030,0,1);
  const slots=['2030-01-04T12:00:00.000Z'];
  return {dom,host,calendar,requests,selections,slots,setNow:value=>{now=value;},now:()=>now};
}

test('opening both call types during a preload shares one request, reuses fresh results and refreshes older slots in the background',async()=>{
  const f=fixture();try{
    const first=f.calendar.load(),second=f.calendar.load(),third=f.calendar.load();assert.equal(f.requests.length,1);
    f.requests[0].resolve({slots:f.slots});await Promise.all([first,second,third]);
    assert.equal(f.host.querySelectorAll('.calendar-time-button').length,1);
    await f.calendar.load();assert.equal(f.requests.length,1);
    f.setNow(f.now()+60001);const refresh=f.calendar.load();assert.equal(f.requests.length,2);
    assert.equal(f.host.querySelectorAll('.calendar-time-button').length,1,'Old slots stay visible during the refresh');
    f.requests[1].resolve({slots:[]});await refresh;
    assert.equal(f.host.querySelectorAll('.calendar-time-button').length,0);assert.match(f.host.textContent,/No available times/);
  }finally{f.dom.window.close();}
});

test('a late response for the previous month cannot replace the current month or its booking range',async()=>{
  const f=fixture();try{
    const january=f.calendar.load();f.calendar.month.setMonth(1);const february=f.calendar.load(true);
    const range={windowStart:'2030-02-01T00:00:00Z',windowEnd:'2030-03-01T00:00:00Z'};
    f.requests[1].resolve({slots:['2030-02-04T12:00:00.000Z'],...range});await february;
    f.requests[0].resolve({slots:f.slots,windowStart:'2030-01-01T00:00:00Z',windowEnd:'2030-02-01T00:00:00Z'});await january;
    assert.match(f.host.querySelector('.calendar-month-title').textContent,/February/);
    assert.equal(f.calendar.rangeStart,range.windowStart);assert.equal(f.calendar.rangeEnd,range.windowEnd);
    assert.equal(f.calendar.slots[0],'2030-02-04T12:00:00.000Z');
  }finally{f.dom.window.close();}
});

test('a failed preload can be retried and a response arriving after reset leaves the original calendar alone',async()=>{
  const f=fixture();try{
    const failed=f.calendar.load();f.requests[0].reject(new Error('Please try again.'));await failed;
    assert.match(f.host.textContent,/Please try again/);assert.equal(f.host.dataset.state,'error');
    const retry=f.calendar.load();assert.equal(f.requests.length,2);f.requests[1].resolve({slots:f.slots});await retry;
    assert.equal(f.host.dataset.state,'ready');
    const late=f.calendar.load(true);f.calendar.reset();f.requests[2].resolve({slots:f.slots});await late;
    assert.equal(f.host.innerHTML,'<p>Choose a call type.</p>');assert.equal(f.calendar.selected,null);
  }finally{f.dom.window.close();}
});
