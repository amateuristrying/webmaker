// Day / night theme, shared by the landing page and the editor.
// Loaded as a plain script in <head> so the page never flashes the wrong theme.
(() => {
  const KEY = 'webmaker-theme';
  const root = document.documentElement;

  const apply = (theme) => {
    root.dataset.theme = theme === 'light' ? 'light' : 'dark';
    const label = root.dataset.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode';
    document.querySelectorAll('.theme-toggle').forEach((b) => {
      b.title = label;
      b.setAttribute('aria-label', label);
    });
  };

  apply(localStorage.getItem(KEY));
  document.addEventListener('DOMContentLoaded', () => apply(root.dataset.theme));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.theme-toggle')) return;
    apply(root.dataset.theme === 'light' ? 'dark' : 'light');
    localStorage.setItem(KEY, root.dataset.theme);
  });
  // Keep other open Webmaker tabs in step.
  window.addEventListener('storage', (e) => e.key === KEY && apply(e.newValue));
})();
