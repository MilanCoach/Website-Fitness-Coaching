import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {onQuantityIdle} from '../assets/planner/nutrition/input-idle.js';
test('quantity display commits after three quiet seconds and keeps the focused field intact',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const dom=new JSDOM('<input value="60">'),input=dom.window.document.querySelector('input');let commits=0;const dispose=onQuantityIdle(input,()=>commits++);input.focus();input.value='8';input.dispatchEvent(new dom.window.Event('input'));t.mock.timers.tick(2500);assert.equal(commits,0);input.value='80';input.dispatchEvent(new dom.window.Event('input'));t.mock.timers.tick(2999);assert.equal(commits,0);t.mock.timers.tick(1);assert.equal(commits,1);assert.equal(dom.window.document.activeElement,input);assert.equal(input.value,'80');dispose();dom.window.close();
});
test('invalid quantities do not commit, and blur cancels the pending duplicate',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const dom=new JSDOM('<input value="60">'),input=dom.window.document.querySelector('input');let commits=0;const dispose=onQuantityIdle(input,()=>commits++);input.setCustomValidity('Invalid');input.dispatchEvent(new dom.window.Event('input'));t.mock.timers.tick(4000);assert.equal(commits,0);input.setCustomValidity('');input.dispatchEvent(new dom.window.Event('input'));input.dispatchEvent(new dom.window.Event('blur'));assert.equal(commits,1);t.mock.timers.tick(4000);assert.equal(commits,1);dispose();dom.window.close();
});
