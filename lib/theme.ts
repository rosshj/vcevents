/**
 * Appearance: follow the system, or force light/dark. The choice lives in
 * localStorage and is applied as `data-theme` on <html> by an inline script
 * in the root layout before first paint (see THEME_SCRIPT), so there is no
 * flash of the wrong theme. globals.css keys every token off it.
 */
export type ThemePref = "system" | "light" | "dark";

export const THEME_KEY = "vc-theme";

/** Page colours per mode; must match --page in globals.css. */
export const PAGE_LIGHT = "#ffffff";
export const PAGE_DARK = "#0c0a09";

export function readThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/**
 * Point the theme-color metas at the forced mode's page colour, or back at
 * their media-matched defaults for "system". Kept in sync with the inline
 * copy in THEME_SCRIPT.
 */
function syncThemeColorMetas(pref: ThemePref) {
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((m) => {
      const media = m.getAttribute("media") ?? "";
      const natural = media.includes("dark") ? PAGE_DARK : PAGE_LIGHT;
      m.content =
        pref === "dark" ? PAGE_DARK : pref === "light" ? PAGE_LIGHT : natural;
    });
}

export function applyThemePref(pref: ThemePref) {
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Private mode: the choice just won't persist.
  }
  const root = document.documentElement;
  if (pref === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", pref);
  syncThemeColorMetas(pref);
}

/** Inline, synchronous, before paint. Mirrors applyThemePref. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark")return;document.documentElement.setAttribute("data-theme",t);var c=t==="dark"?"${PAGE_DARK}":"${PAGE_LIGHT}";var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)m[i].content=c;}catch(e){}})()`;

/** The page colour actually in effect right now. */
export function currentPageColor(): string {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue("--page")
    .trim();
  return v || PAGE_LIGHT;
}
