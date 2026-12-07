const themeKey = 'blog-platform-theme';

export function bindThemeChoices(group) {
  const root = document.documentElement;
  const buttons = group.querySelectorAll('button[data-theme-choice]');

  function applyTheme(theme) {
    const activeTheme = theme === 'dark' ? 'dark' : 'light';
    root.dataset.theme = activeTheme;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === activeTheme));
    }
  }

  function restoreTheme() {
    try { applyTheme(localStorage.getItem(themeKey)); }
    catch { applyTheme(root.dataset.theme); }
  }

  restoreTheme();

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const theme = button.dataset.themeChoice;
      applyTheme(theme);
      try { localStorage.setItem(themeKey, theme); } catch {}
    });
  }

  window.addEventListener('storage', event => {
    if (event.key === themeKey || event.key === null) restoreTheme();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) restoreTheme();
  });
}
