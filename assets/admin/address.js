export function isAdministratorPage(document, location) {
  return document.documentElement.hasAttribute('data-mg-administrator') ||
    /^\/(?:admin(?:\/|$)|onboarding\/admin(?:\/|$))/.test(location.pathname);
}

export function administratorPath(location, document) {
  return location.pathname === '/' || document?.documentElement.hasAttribute('data-mg-administrator') ? '/' : '/admin';
}
