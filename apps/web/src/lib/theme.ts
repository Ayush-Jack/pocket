export type ThemePreference = 'light' | 'dark' | 'system'

export const THEME_STORAGE_KEY = 'pocket-theme'
export const THEME_CHANGE_EVENT = 'pocket-theme-change'

/**
 * Runs in <head> before first paint so a dark-mode user never sees a light flash. It sets
 * data-theme (resolved light/dark) and data-theme-pref on <html>, follows the OS while the
 * preference is "system", and syncs other tabs. Stored per browser in localStorage.
 */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,m=window.matchMedia('(prefers-color-scheme: dark)');function a(){var p=null;try{p=localStorage.getItem('${THEME_STORAGE_KEY}')}catch(e){}if(p!=='light'&&p!=='dark')p='system';d.setAttribute('data-theme',p==='system'?(m.matches?'dark':'light'):p);d.setAttribute('data-theme-pref',p);window.dispatchEvent(new Event('${THEME_CHANGE_EVENT}'))}a();m.addEventListener('change',a);window.addEventListener('storage',function(e){if(e.key==='${THEME_STORAGE_KEY}')a()});window.__pocketTheme=a}catch(e){}})()`

declare global {
  interface Window {
    __pocketTheme?: () => void
  }
}

export function readThemePreference(): ThemePreference {
  const value = typeof document === 'undefined' ? null : document.documentElement.getAttribute('data-theme-pref')
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // Private mode without storage: the choice still applies to this page.
  }
  const root = document.documentElement
  const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (animate) root.classList.add('theme-fade')
  if (window.__pocketTheme) window.__pocketTheme()
  else root.setAttribute('data-theme-pref', preference)
  if (animate) window.setTimeout(() => root.classList.remove('theme-fade'), 500)
}
