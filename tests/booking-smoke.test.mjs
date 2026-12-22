import test from 'node:test';
import assert from 'node:assert/strict';
import {probeBookingService} from './booking-smoke-helpers.mjs';

const now = Date.parse('2030-01-05T12:00:00Z');
const ready = {calendar:true,durationMinutes:25,checks:{NYLAS_API_KEY:true,NYLAS_API_REGION:true,NYLAS_GRANT_ID:true,NYLAS_CONFIGURATION_ID:true}};

test('the deployed check catches the reported missing sandbox settings before querying availability', async () => {
  const paths = [];
  await assert.rejects(probeBookingService({now,request:async url => {paths.push(url.pathname);return Response.json({...ready,calendar:false,checks:{NYLAS_API_KEY:false,NYLAS_API_REGION:true,NYLAS_GRANT_ID:false,NYLAS_CONFIGURATION_ID:false}});}}), error => ['NYLAS_API_KEY','NYLAS_GRANT_ID','NYLAS_CONFIGURATION_ID'].every(name => error.message.includes(name)));
  assert.deepEqual(paths,['/api/status']);
});

test('configured settings do not mask a real availability 503', async () => {
  await assert.rejects(probeBookingService({now,request:async url => url.pathname === '/api/status' ? Response.json(ready) : Response.json({code:'service_unavailable'},{status:503})}),/\/api\/availability returned HTTP 503/);
});

test('the deployed probe performs only two GET requests and accepts a legitimately full calendar', async () => {
  const calls = [];
  const result = await probeBookingService({now,request:async (url,input) => {
    calls.push({url,input});
    return Response.json(url.pathname === '/api/status' ? ready : {slots:[],durationMinutes:25,timeZone:'Europe/Berlin'});
  }});
  assert.equal(result.availableSlots,0);assert.equal(calls.length,2);
  assert.ok(calls.every(({input}) => input.method === 'GET' && !input.body && input.redirect === 'error'));
  assert.equal(calls[1].url.searchParams.get('start'),new Date(now).toISOString());
  assert.equal(calls[1].url.searchParams.get('end'),new Date(now+7*86400000).toISOString());
});

test('blocked, malformed and unreachable services fail visibly without leaking response bodies', async () => {
  await assert.rejects(probeBookingService({request:async () => new Response('private response',{status:403})}),error => /HTTP 403/.test(error.message) && /not verified/.test(error.message) && !/private response/.test(error.message));
  await assert.rejects(probeBookingService({request:async () => new Response('<html>Not JSON</html>')}),/valid JSON/);
  await assert.rejects(probeBookingService({request:async () => {throw Object.assign(new Error('private network details'),{cause:{code:'ECONNREFUSED'}});}}),error => /ECONNREFUSED/.test(error.message) && !/private network details/.test(error.message));
  await assert.rejects(probeBookingService({now,request:async url => Response.json(url.pathname === '/api/status' ? ready : {slots:['invalid'],durationMinutes:25,timeZone:'Europe/Berlin'})}),/invalid booking response/);
});
