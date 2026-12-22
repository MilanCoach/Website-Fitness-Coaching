import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarBindings,remoteCalendarBindings,checkCalendar,setupCalendar,verifyCalendarKey} from '../scripts/booking-calendar.mjs';

const vars = {NYLAS_API_REGION:'eu',NYLAS_GRANT_ID:'grant-example',NYLAS_CONFIGURATION_ID:'config-example'};
const keyBinding = {type:'secret_text',name:'NYLAS_API_KEY'};
const config = () => ({file:'/example/wrangler.test.jsonc',data:{name:'example-sandbox',account_id:'account-example',keep_vars:true,vars:{...vars,ONBOARDING_ORIGIN:'https://sandbox.example.com'}},async set(updates){this.updates=updates;}});

test('calendar checks distinguish an absent binding from provider key validity', () => {
  const ready = calendarBindings(config().data,[keyBinding]);
  assert.ok(Object.values(ready.checks).every(Boolean));
  assert.equal(calendarBindings(config().data).checks.NYLAS_API_KEY,false);
  const missing = calendarBindings({keep_vars:true,vars:{NYLAS_API_REGION:'eu'}});
  assert.deepEqual(missing.checks,{NYLAS_API_KEY:false,NYLAS_API_REGION:true,NYLAS_GRANT_ID:false,NYLAS_CONFIGURATION_ID:false});
  assert.throws(() => calendarBindings({vars:{NYLAS_API_KEY:'private-value'}}), /encrypted Worker secret/);
});

test('deployment checks respect remote preserved variables and local overrides', () => {
  const remote = [keyBinding,...Object.entries(vars).map(([name,text]) => ({type:'plain_text',name,text}))];
  assert.ok(Object.values(calendarBindings({keep_vars:true},remote).checks).every(Boolean));
  assert.equal(calendarBindings({keep_vars:false},remote).checks.NYLAS_GRANT_ID,false);
  assert.equal(calendarBindings({keep_vars:true,vars:{NYLAS_GRANT_ID:''}},remote).checks.NYLAS_GRANT_ID,false);
  const encrypted = Object.keys(vars).map(name => ({type:'secret_text',name}));
  assert.ok(Object.values(calendarBindings({keep_vars:true},[keyBinding,...encrypted]).checks).every(Boolean));
});

test('remote inspection targets the selected Worker and never queries Nylas or reads secret values', async () => {
  const calls = [], target = config();
  const state = await remoteCalendarBindings(target,{environment:{CLOUDFLARE_API_TOKEN:'private-cloudflare-token'},request:async (url,input) => {
    calls.push({url,input}); return Response.json({success:true,result:{bindings:[keyBinding]}});
  },run:async () => {throw new Error('No CLI auth needed when a token is supplied');}});
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/accounts\/account-example\/workers\/scripts\/example-sandbox\/settings$/);
  assert.ok(Object.values(state.checks).every(Boolean));
  await assert.rejects(checkCalendar(target,{environment:{CLOUDFLARE_API_TOKEN:'private'},request:async () => Response.json({success:true,result:{bindings:[]}})}),/example-sandbox: NYLAS_API_KEY/);
  await assert.rejects(remoteCalendarBindings(target,{environment:{CLOUDFLARE_API_TOKEN:'private'},request:async () => new Response('private response',{status:403})}),/HTTP 403/);
});

test('repair preserves an existing encrypted key and imports this Worker’s calendar IDs', async () => {
  const target = config(); target.data.vars = {NYLAS_API_REGION:'eu'};
  const bindings = [keyBinding,...Object.entries(vars).map(([name,text]) => ({type:'plain_text',name,text}))];
  const state = calendarBindings(target.data,bindings);
  await setupCalendar(target,{readState:async () => state,environment:{},log:() => {},ask:async () => {throw new Error('Present IDs must be preserved');},askSecret:async () => {throw new Error('Do not ask for a new key');},saveSecret:async () => {throw new Error('Do not rotate an existing key');}});
  assert.ok(target.updates.some(([keys,value]) => keys.join('.') === 'vars.NYLAS_GRANT_ID' && value === 'grant-example'));
  assert.ok(!target.updates.some(([keys]) => keys.includes('NYLAS_API_KEY')));
});

test('repair verifies a missing key against the selected Nylas configuration before any writes', async () => {
  const target = config(), order = [];
  await setupCalendar(target,{readState:async () => calendarBindings(target.data),environment:{NYLAS_API_KEY:'private-valid-key'},log:() => {},
    verify:async (values,key) => {order.push('verify'); assert.deepEqual(values,vars);assert.equal(key,'private-valid-key');},
    saveSecret:async (chosen,secrets) => {order.push('secret');assert.equal(chosen,target);assert.equal(secrets.NYLAS_API_KEY,'private-valid-key');}
  });
  assert.deepEqual(order,['verify','secret']);assert.ok(target.updates.length);
  const failed = config();
  await assert.rejects(setupCalendar(failed,{readState:async () => calendarBindings(failed.data),environment:{NYLAS_API_KEY:'bad-key'},log:() => {},verify:async () => {throw new Error('Nylas rejected the combination');},saveSecret:async () => {throw new Error('No writes after verification fails');}}),/Nylas rejected/);
  assert.equal(failed.updates,undefined);
});

test('key verification is read-only and redacts provider errors', async () => {
  let call;
  await verifyCalendarKey(vars,'private-key',async (url,input) => {call={url,input};return Response.json({data:{id:'config-example'}});});
  assert.equal(call.url,'https://api.eu.nylas.com/v3/grants/grant-example/scheduling/configurations/config-example');
  assert.equal(call.input.body,undefined);assert.equal(call.input.headers.Authorization,'Bearer private-key');
  await assert.rejects(verifyCalendarKey(vars,'private-key',async () => new Response('private-calendar-details',{status:401})), error => /HTTP 401/.test(error.message) && !/private/.test(error.message));
});
