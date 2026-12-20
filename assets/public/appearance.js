(() => {
  const key = 'mg_public_theme';
  let choice = 'dark';
  try { choice = localStorage.getItem(key) || document.cookie.split('; ').find(x => x.startsWith('mg_theme='))?.split('=')[1] || choice; } catch {}
  const media = matchMedia('(prefers-color-scheme: dark)');
  function apply(value, persist = false) {
    choice = ['dark', 'light', 'system'].includes(value) ? value : 'dark';
    const resolved = choice === 'system' ? media.matches ? 'dark' : 'light' : choice;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', resolved === 'dark' ? '#090909' : '#eeede9');
    document.querySelectorAll('[data-theme-choice]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === choice)));
    if (persist) {
      try { localStorage.setItem(key, choice); document.cookie = 'mg_theme=' + resolved + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch {}
    }
  }
  media.addEventListener('change', () => { if (choice === 'system') apply(choice); });
  document.addEventListener('DOMContentLoaded', () => apply(choice));
  window.PublicAppearance = {set: value => apply(value, true)};
  apply(choice);
})();
