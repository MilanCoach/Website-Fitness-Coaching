import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {WORKSPACE_STYLES} from '../assets/admin/workspace-styles.js';
import {interfaceBootstrapSource} from '../assets/interface-loader.js';
import {loadWorkspaceStyles} from '../assets/admin/workspace.js';

test('interface preload and workspace startup use the same stylesheet order, including the final audit overrides',()=>{
 const match=interfaceBootstrapSource.match(/for\(const href of (\[.*?\])\)/);assert.ok(match);const initial=Array.from(vm.runInNewContext(match[1]));assert.deepEqual(initial,WORKSPACE_STYLES);assert.equal(initial.at(-1),'/assets/admin/workspace-layout.css');assert.equal(initial.at(-2),'/assets/admin/design-fidelity.css');assert.equal(initial.at(-3),'/assets/admin/audit-workspace.css');assert.ok(initial.includes('/assets/admin/coach-workspace.css'));
});
test('a stylesheet that never fires load fails within a bound, removes its failed node, and can retry',async t=>{
 const dom=new JSDOM('<!doctype html><html><head></head><body></body></html>',{url:'https://coaching.example/admin'}),saved=new Map();for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,Node:dom.window.Node})){saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});}t.after(()=>{dom.window.close();for(const [key,value]of saved){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}});
 await assert.rejects(loadWorkspaceStyles({timeoutMs:15}),/Workspace styles could not be loaded/);assert.equal(document.head.querySelectorAll('link').length,0);
 const append=document.head.append.bind(document.head);document.head.append=(...nodes)=>{append(...nodes);for(const node of nodes)queueMicrotask(()=>node.dispatchEvent(new dom.window.Event('load')));};await loadWorkspaceStyles({timeoutMs:1000});assert.equal(document.head.querySelectorAll('link').length,WORKSPACE_STYLES.length);await loadWorkspaceStyles({timeoutMs:15});assert.equal(document.head.querySelectorAll('link').length,WORKSPACE_STYLES.length);
});
