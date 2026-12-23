export function administratorURL(env = {}) {
  const configured = env.DOMAIN_ADMIN_ORIGIN;
  const url = new URL(configured || env.ONBOARDING_ORIGIN || env.DOMAIN_PUBLIC_ORIGIN || 'https://milangrubor.com');
  if (configured && (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)) {
    throw new TypeError('Use an exact HTTPS administrator origin without a path.');
  }
  return configured ? url.origin + '/' : url.origin + '/admin';
}
