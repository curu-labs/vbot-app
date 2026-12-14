const themeKey = 'vbot.desktop.theme';
type Theme = 'dark' | 'light';

function applyTheme(theme: Theme) {
  for (const element of [document.documentElement, document.body]) {
    element.classList.remove('dark', 'light', 'vscode-dark', 'vscode-light',
      'vscode-high-contrast', 'vscode-high-contrast-light');
    element.classList.add(theme, 'vcoder-desktop');
  }
  document.documentElement.style.colorScheme = theme;
}

export function initDesktopTheme() {
  let theme: Theme = 'dark';
  try {
    if (localStorage.getItem(themeKey) === 'light') theme = 'light';
  } catch {
    // Storage may be disabled in a webview.
  }
  applyTheme(theme);
}

export function toggleDesktopTheme() {
  const theme = document.body.classList.contains('dark') ? 'light' : 'dark';
  applyTheme(theme);
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // Keep the selection for this window.
  }
}
