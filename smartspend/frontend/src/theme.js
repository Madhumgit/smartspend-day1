const THEME_KEY = "smartspend_theme";

export function getStoredTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null;
  }
}

export function applyTheme(theme) {
  const value = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = value;
  try {
    localStorage.setItem(THEME_KEY, value);
  } catch {
    /* storage unavailable */
  }
  return value;
}

export function initTheme() {
  const theme = getStoredTheme() || "dark";
  document.documentElement.dataset.theme = theme;
  return theme;
}

export function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
