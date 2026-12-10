import {validateTargets} from './deploy-all.mjs';

export const addresses = {
  live:{website:'https://milangrubor.com',www:'https://www.milangrubor.com',app:'https://app.milangrubor.com',admin:'https://admin.milangrubor.com'},
  sandbox:{website:'https://sandbox.milangrubor.com',app:'https://sandbox.app.milangrubor.com',admin:'https://sandbox.admin.milangrubor.com'}
};

function httpsOrigin(value) {
  const url=new URL(value);
  if(url.protocol!=='https:'||url.pathname!=='/'||url.username||url.password||url.search||url.hash)throw new Error('Use an exact HTTPS origin without a path.');
  return url.origin;
}

export function prepareDomainConfig(source,environment) {
  const target=addresses[environment];
  if(!target)throw new Error('Choose live or sandbox.');
  if(!source.name||!source.d1_databases?.length||!source.assets)throw new Error('Use the existing Worker configuration with its storage and assets.');
  if(source.workers_dev===false)throw new Error('The old workers.dev address is disabled. Review existing client access before preparing domains.');
  if(source.vars?.DOMAIN_MIGRATION_STAGE&&source.vars.DOMAIN_MIGRATION_STAGE!=='public')throw new Error('The PWA switch is already in progress. Do not apply a public-stage configuration.');
  const config=structuredClone(source),vars=config.vars||={},oldWebsite=httpsOrigin(vars.ONBOARDING_ORIGIN),legacy=httpsOrigin(vars.DOMAIN_LEGACY_CLIENT_ORIGIN||vars.CLIENT_PORTAL_ORIGIN||oldWebsite);
  if(Object.values(target).includes(legacy))throw new Error('The client is already on an official domain. Review the PWA configuration before preparing a legacy-client stage.');
  const hosts=[...new Set([new URL(oldWebsite).hostname,new URL(legacy).hostname,...Object.values(target).map(value=>new URL(value).hostname),...String(vars.TURNSTILE_HOSTNAMES||'').split(',').map(value=>value.trim()).filter(Boolean),...(vars.TURNSTILE_HOSTNAME?[vars.TURNSTILE_HOSTNAME]:[])])].sort();
  config.vars={...vars,ONBOARDING_ORIGIN:target.website,CLIENT_PORTAL_ORIGIN:legacy,DOMAIN_MIGRATION_STAGE:'public',DOMAIN_PUBLIC_ORIGIN:target.website,DOMAIN_APP_ORIGIN:target.app,DOMAIN_ADMIN_ORIGIN:target.admin,DOMAIN_LEGACY_CLIENT_ORIGIN:legacy,TURNSTILE_HOSTNAMES:hosts.join(','),ONBOARDING_REQUIRE_ACCESS:'true',...(target.www?{DOMAIN_WWW_ORIGIN:target.www}:{})};
  config.keep_vars=true;
  config.workers_dev=true;
  // Every host must pass through domainRoute, including direct HTML requests.
  config.assets={...config.assets,run_worker_first:true};
  config.routes=[...(config.routes||(config.route?[config.route]:[]))];
  delete config.route;
  for(const value of Object.values(target)) {
    const hostname=new URL(value).hostname;
    const same=config.routes.filter(route=>(typeof route==='string'?route:route.pattern)===hostname);
    if(same.some(route=>typeof route==='string'||route.custom_domain!==true))throw new Error('An existing route conflicts with '+hostname+'. Review it before changing routing.');
    if(!same.length)config.routes.push({pattern:hostname,custom_domain:true});
  }
  const accessHosts=[...new Set([new URL(oldWebsite).hostname,new URL(legacy).hostname,new URL(target.website).hostname])];
  return {config,review:{environment,worker:source.name,website:target.website,installation:target.website+'/app',app:target.app,administrator:target.admin,legacyClient:legacy+'/client',clientOriginHeld:legacy,turnstileHosts:hosts,accessDestinations:accessHosts.flatMap(host=>[{type:'public',uri:host+'/admin'},{type:'public',uri:host+'/api/onboarding/admin'}]),customDomains:Object.values(target).map(value=>new URL(value).hostname),storage:{d1:source.d1_databases,r2:source.r2_buckets||[]}}};
}

export function prepareDomainPair(live,sandbox) {
  validateTargets(live,sandbox);
  if(live.account_id&&sandbox.account_id&&live.account_id!==sandbox.account_id)throw new Error('Use Workers in the Cloudflare account that owns milangrubor.com.');
  return [prepareDomainConfig(live,'live'),prepareDomainConfig(sandbox,'sandbox')];
}
