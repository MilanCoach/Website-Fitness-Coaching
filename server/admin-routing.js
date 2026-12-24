import {clientWebsiteOrigin} from './client-address.js';
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const aliases = new Set(['/admin', '/admin/', '/admin.html', '/onboarding/admin', '/onboarding/preview']);
const error = (code, status) => Response.json({code}, {status, headers});

// Rewrites stay inside the same origin. The normal administrator API continues
// validating Cloudflare Access and its existing application-session cookies.
export async function administratorRoute(request, env, handle) {
  if (!env.DOMAIN_ADMIN_ORIGIN) return null;
  let admin;
  try {
    const url = new URL(env.DOMAIN_ADMIN_ORIGIN);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error();
    admin = url.origin;
  } catch { return error('administrator_domain_configuration_required', 503); }
  const url = new URL(request.url), read = ['GET','HEAD'].includes(request.method);
  const redirect = () => new Response(null, {status:302, headers:{...headers, Location:admin + '/' + url.search}});
  if (url.origin !== admin) {
    if ([env.DOMAIN_PUBLIC_ORIGIN, env.DOMAIN_WWW_ORIGIN].includes(url.origin) && aliases.has(url.pathname)) {
      return read ? redirect() : error('use_administrator_origin', 421);
    }
    return null;
  }
  if(/^\/(?:onboarding\/(?:contract|questionnaire|guardian|download|payment|verify-whatsapp)|check-in|cancel)(?:\/|$)/.test(url.pathname))return read?new Response(null,{status:302,headers:{...headers,Location:clientWebsiteOrigin(env)+url.pathname+url.search}}):error('use_public_origin',421);
  if (aliases.has(url.pathname)) return read ? redirect() : error('use_administrator_origin', 421);
  if (url.pathname === '/' || url.pathname === '/onboarding/signed-out') {
    if (!read) return error('invalid_request', 405);
    const internal = new URL(url); if (url.pathname === '/') internal.pathname = '/admin';
    const response = await handle(new Request(internal, request));
    if (request.method === 'HEAD' || !response.ok || !response.headers.get('Content-Type')?.includes('text/html')) return response;
    const html = (await response.text()).replace(/<html(?=[\s>])/i, '<html data-mg-administrator="true"');
    const updated = new Headers(response.headers);
    for (const [name,value] of Object.entries(headers)) updated.set(name,value);
    updated.delete('Content-Length'); updated.delete('ETag'); updated.delete('Content-Encoding');
    return new Response(html, {status:response.status, statusText:response.statusText, headers:updated});
  }
  if (url.pathname.startsWith('/assets/') || ['/favicon.svg','/api/security-config','/api/status','/onboarding/signed-out'].includes(url.pathname) ||
      /^\/api\/onboarding\/admin(?:\/|$)/.test(url.pathname)) return handle(request);
  return new Response('Not found', {status:404, headers});
}
