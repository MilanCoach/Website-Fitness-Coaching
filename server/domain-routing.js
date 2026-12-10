// Temporary aliases while the public website moves ahead of the PWA.
// The PWA release owns the final app routing and passkey migration.
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};

function origin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid domain origin');
  return url.origin;
}

const unavailable = code => Response.json({code}, {status:503,headers});
const destinationURL = (base, pathname, search) => {
  const url = new URL(base);
  // Assign paths, rather than resolving them: //example.net is a path here.
  url.pathname = pathname;
  url.search = search;
  return url;
};

export function domainRoute(request, env = {}) {
  if (env.DOMAIN_MIGRATION_STAGE !== 'public') return null;
  let website, app, admin, legacy;
  try {
    website = origin(env.DOMAIN_PUBLIC_ORIGIN);
    app = origin(env.DOMAIN_APP_ORIGIN);
    admin = origin(env.DOMAIN_ADMIN_ORIGIN);
    legacy = origin(env.DOMAIN_LEGACY_CLIENT_ORIGIN);
  } catch { return unavailable('domain_configuration_required'); }
  const url = new URL(request.url);
  // The old origin remains a complete, unchanged client entry point.
  if (url.origin === legacy) return null;
  const www = env.DOMAIN_WWW_ORIGIN;
  const isClientPage = /^\/client(?:\.html|\/)?$/.test(url.pathname);
  const alias = url.origin === app || url.origin === admin || url.origin === www || (url.origin === website && isClientPage);
  if (!alias) return null;
  // Never replay an API call, upload or form body across origins.
  if (!['GET','HEAD'].includes(request.method)) return Response.json({code:'use_original_request_origin'}, {status:421,headers});
  if (url.origin === app && /^\/(?:api(?:\/|$)|assets(?:\/|$)|sw(?:[./-]|$)|service-worker|manifest(?:[./-]|$))/.test(url.pathname)) return unavailable('app_switch_pending');
  if (url.origin === admin && url.pathname.startsWith('/api/')) return Response.json({code:'use_administrator_page'}, {status:421,headers});
  let destination, status = 302;
  if (url.origin === www) {
    destination = destinationURL(website,url.pathname,url.search);
    status = 308;
  } else if (url.origin === admin) {
    destination = destinationURL(website,url.pathname === '/' ? '/admin' : url.pathname,url.search);
  } else {
    try { if (env.CLIENT_PORTAL_ORIGIN && origin(env.CLIENT_PORTAL_ORIGIN) !== legacy) return unavailable('domain_client_switch_incomplete'); }
    catch { return unavailable('domain_configuration_required'); }
    destination = destinationURL(legacy,url.pathname === '/' || isClientPage ? '/client' : url.pathname,url.search);
  }
  // An absent fragment in Location preserves the browser's original #setup /
  // #token fragment without ever sending its contents to this server.
  return new Response(null, {status,headers:{...headers,Location:destination.href}});
}
