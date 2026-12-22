import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {configFile,command,root,option,question,secretQuestion,installSecrets} from './platform-config.mjs';
import {nylasConfigured} from '../server/nylas.js';

const fields = ['NYLAS_API_REGION','NYLAS_GRANT_ID','NYLAS_CONFIGURATION_ID'];
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value);

// Cloudflare secret values are deliberately unreadable. Presence is enough for
// this deployment check; the running booking API validates provider access.
export function calendarBindings(config, bindings = []) {
  if (config.vars?.NYLAS_API_KEY !== undefined) throw new Error('NYLAS_API_KEY must be an encrypted Worker secret. Remove it from vars before continuing.');
  const values = {}, encrypted = new Set();
  for (const binding of bindings) {
    if (binding.type === 'secret_text') encrypted.add(binding.name);
    if (config.keep_vars && binding.type === 'plain_text' && fields.includes(binding.name)) values[binding.name] = binding.text;
  }
  for (const name of fields) if (Object.hasOwn(config.vars || {},name)) values[name] = config.vars[name];
  const checks = {
    NYLAS_API_KEY:encrypted.has('NYLAS_API_KEY'),
    NYLAS_API_REGION:['eu','us'].includes(values.NYLAS_API_REGION) || encrypted.has('NYLAS_API_REGION') && !Object.hasOwn(values,'NYLAS_API_REGION'),
    NYLAS_GRANT_ID:validId(values.NYLAS_GRANT_ID) || encrypted.has('NYLAS_GRANT_ID') && !Object.hasOwn(values,'NYLAS_GRANT_ID'),
    NYLAS_CONFIGURATION_ID:validId(values.NYLAS_CONFIGURATION_ID) || encrypted.has('NYLAS_CONFIGURATION_ID') && !Object.hasOwn(values,'NYLAS_CONFIGURATION_ID')
  };
  return {values,checks,encrypted};
}

export async function remoteCalendarBindings(config, {request = fetch, run = command, environment = process.env} = {}) {
  const wrangler = path.join(root,'node_modules/wrangler/bin/wrangler.js');
  const token = environment.CLOUDFLARE_API_TOKEN || JSON.parse(await run(process.execPath,[wrangler,'auth','token','--json'],{capture:true,silentErrors:true})).token;
  if (!token) throw new Error('Run npx wrangler login before checking calendar settings.');
  async function api(endpoint, allowMissing = false) {
    const response = await request('https://api.cloudflare.com/client/v4/' + endpoint, {headers:{Authorization:'Bearer ' + token},signal:AbortSignal.timeout(20000),redirect:'error'});
    if (allowMissing && response.status === 404) return {bindings:[]};
    if (!response.ok) throw new Error('Cloudflare settings could not be read (HTTP ' + response.status + '). Check the account and API permissions.');
    const result = await response.json();
    if (result.success === false) throw new Error('Cloudflare settings could not be read.');
    return result.result;
  }
  let account = config.data.account_id || environment.CLOUDFLARE_ACCOUNT_ID;
  if (!account) {
    const accounts = await api('accounts');
    if (accounts.length !== 1) throw new Error('Set account_id in this Wrangler configuration to select the Cloudflare account.');
    account = accounts[0].id;
  }
  const settings = await api('accounts/' + encodeURIComponent(account) + '/workers/scripts/' + encodeURIComponent(config.data.name) + '/settings',true);
  return calendarBindings(config.data,settings.bindings || []);
}

export async function checkCalendar(config, dependencies) {
  const state = await remoteCalendarBindings(config,dependencies);
  const missing = Object.entries(state.checks).filter(([,ready]) => !ready).map(([name]) => name);
  if (missing.length) throw new Error('Booking is not configured for Worker ' + config.data.name + ': ' + missing.join(', ') + '. Run npm run setup:calendar -- --config ' + path.relative(root,config.file) + ' before deploying.');
  return state;
}

export async function verifyCalendarKey(values, key, request = fetch) {
  if (!nylasConfigured({...values,NYLAS_API_KEY:key})) throw new Error('Use region eu or us and valid Nylas grant/configuration IDs.');
  const host = values.NYLAS_API_REGION === 'eu' ? 'https://api.eu.nylas.com/v3' : 'https://api.us.nylas.com/v3';
  const response = await request(host + '/grants/' + values.NYLAS_GRANT_ID + '/scheduling/configurations/' + values.NYLAS_CONFIGURATION_ID, {
    headers:{Authorization:'Bearer ' + key,Accept:'application/json'},signal:AbortSignal.timeout(15000),redirect:'error'
  });
  // Never print provider responses: they can contain calendar and guest details.
  if (!response.ok) throw new Error('Nylas did not accept this key and calendar combination (HTTP ' + response.status + '). Check the application, region and IDs. No settings have been changed.');
  const result = await response.json();
  if (!result?.data) throw new Error('Nylas returned no calendar configuration. No settings have been changed.');
}

export async function setupCalendar(config, {readState = remoteCalendarBindings, ask = question, askSecret = secretQuestion, saveSecret = installSecrets, verify = verifyCalendarKey, environment = process.env, log = console.log} = {}) {
  const state = await readState(config), values = {...state.values};
  log('Calendar target: ' + config.data.name + ' · ' + (config.data.vars?.ONBOARDING_ORIGIN || 'origin not set'));
  for (const name of fields) {
    if (state.encrypted.has(name) && !Object.hasOwn(values,name) && !environment[name]) continue;
    values[name] = environment[name] || values[name] || await ask(name,name === 'NYLAS_API_REGION' ? 'eu' : '');
  }
  const needsKey = !state.checks.NYLAS_API_KEY;
  let key = '';
  if (needsKey) key = environment.NYLAS_API_KEY || await askSecret('Existing Nylas API key (hidden; no rotation required)');
  const effective = calendarBindings({...config.data,keep_vars:true,vars:{...config.data.vars,...values}},[
    ...[...state.encrypted].map(name => ({type:'secret_text',name})),
    ...(key ? [{type:'secret_text',name:'NYLAS_API_KEY'}] : [])
  ]);
  if (Object.values(effective.checks).some(ready => !ready)) throw new Error('Use region eu or us and valid Nylas grant/configuration IDs. No settings have been changed.');
  if (key) {
    if (fields.every(name => values[name])) await verify(values,key);
    await saveSecret(config,{NYLAS_API_KEY:key}); key = '';
  }
  await config.set([[['keep_vars'],true],...Object.entries(values).map(([name,value]) => [['vars',name],value])]);
  log(needsKey ? 'The key is installed on this Worker as an encrypted secret.' : 'The existing encrypted key was preserved.');
  log('Calendar IDs saved in ' + path.basename(config.file) + '. Deploy this configuration, then check /api/status and /api/availability.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const config = await configFile(option('--config','wrangler.test.jsonc'));
    if (process.argv[2] === 'setup') await setupCalendar(config);
    else { await checkCalendar(config); console.log('Calendar settings are present for Worker ' + config.data.name + '. This check does not test Nylas service health.'); }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
