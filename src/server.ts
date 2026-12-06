import type {
  Attribute,
  CookieOptions,
  HtmlThemeProps,
  ThemeScriptOptions,
} from "./types.js";

export const COLOR_SCHEME_MEDIA = "(prefers-color-scheme: dark)";
export const DEFAULT_THEMES = ["light", "dark"] as const;
export const COLOR_SCHEMES = ["light", "dark"] as const;
export const DEFAULT_STORAGE_KEY = "theme";

const DEFAULT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function normalizeAttributes(attribute: Attribute | Attribute[] | undefined): Attribute[] {
  if (!attribute) return ["class"];
  return Array.isArray(attribute) ? attribute : [attribute];
}

export function isValidTheme(
  candidate: string | null | undefined,
  themes: readonly string[] = DEFAULT_THEMES,
  enableSystem = true,
): candidate is string {
  if (!candidate) return false;
  if (enableSystem && candidate === "system") return true;
  return themes.includes(candidate);
}

/**
 * Parse a persisted theme preference from a Cookie header string (e.g. inside a TanStack Start loader or server function).
 */
export function parseThemeCookie(
  cookieHeader: string | null | undefined,
  options?: {
    storageKey?: string;
    themes?: readonly string[];
    enableSystem?: boolean;
  },
): string | undefined {
  if (!cookieHeader) return undefined;
  const key = options?.storageKey ?? DEFAULT_STORAGE_KEY;
  const themes = options?.themes ?? DEFAULT_THEMES;
  const enableSystem = options?.enableSystem ?? true;

  const prefix = `${encodeURIComponent(key)}=`;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    const raw = trimmed.slice(prefix.length);
    try {
      const decoded = decodeURIComponent(raw);
      return isValidTheme(decoded, themes, enableSystem) ? decoded : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Serialize a Set-Cookie / `document.cookie` string for persisting the theme preference.
 */
export function serializeThemeCookie(
  theme: string,
  options?: CookieOptions & { storageKey?: string },
): string {
  const key = encodeURIComponent(options?.storageKey ?? DEFAULT_STORAGE_KEY);
  const val = encodeURIComponent(theme);
  const maxAge = options?.maxAge ?? DEFAULT_COOKIE_MAX_AGE;
  const path = options?.path ?? "/";
  const sameSite = options?.sameSite ?? "Lax";

  const segments = [`${key}=${val}`, `Max-Age=${maxAge}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (options?.domain) segments.push(`Domain=${options.domain}`);
  if (options?.secure) segments.push("Secure");
  return segments.join("; ");
}

/**
 * Build SSR props for `<html {...props} suppressHydrationWarning>` when rendering from a server-read theme cookie.
 * Returns an empty object when `theme` is `"system"` or `undefined` (letting the inline script resolve OS preference).
 */
export function getHtmlThemeProps(
  theme: string | undefined,
  options?: {
    attribute?: Attribute | Attribute[];
    enableColorScheme?: boolean;
    value?: Record<string, string>;
  },
): HtmlThemeProps {
  if (!theme || theme === "system") return {};
  const attrs = normalizeAttributes(options?.attribute);
  const enableColorScheme = options?.enableColorScheme ?? true;
  const mapped = options?.value?.[theme] ?? theme;
  const props: HtmlThemeProps = {};

  for (const attr of attrs) {
    if (attr === "class") {
      props.className = props.className ? `${props.className} ${mapped}` : mapped;
    } else {
      props[attr] = mapped;
    }
  }

  if (enableColorScheme && (theme === "light" || theme === "dark")) {
    props.style = { colorScheme: theme };
  }

  return props;
}

/**
 * Generate a minimal, XSS-safe inline JavaScript snippet that resolves and applies the theme
 * synchronously before first paint (for TanStack Router `<ScriptOnce>` or custom `<head>` injection).
 */
export function getThemeScript(options: ThemeScriptOptions = {}): string {
  const attrs = normalizeAttributes(options.attribute);
  const storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;
  const storage = options.storage ?? "localStorage";
  const enableSystem = options.enableSystem ?? true;
  const enableColorScheme = options.enableColorScheme ?? true;
  const themes = options.themes ?? [...DEFAULT_THEMES];
  const defaultTheme = options.defaultTheme ?? (enableSystem ? "system" : themes[0] ?? "light");
  const forcedTheme = options.forcedTheme ?? null;
  const valueMap = options.value ?? null;
  const classValues = valueMap ? Object.values(valueMap) : themes;

  const args = escapeScriptJson([
    attrs,
    storageKey,
    storage,
    defaultTheme,
    forcedTheme,
    themes,
    classValues,
    enableSystem,
    enableColorScheme,
    valueMap,
  ]);

  return `(function(a,k,st,dt,ft,ts,cv,es,ec,vm){try{var d=document.documentElement,c=d.classList,t=ft;if(!t){if(st==='cookie'||st==='both'){var p=encodeURIComponent(k)+'=',m=document.cookie.split(';');for(var i=0;i<m.length;i++){var s=m[i].trim();if(s.indexOf(p)===0){t=decodeURIComponent(s.slice(p.length));break}}}if(!t&&(st==='localStorage'||st==='both')){try{t=localStorage.getItem(k)}catch(e){}}if(!t||(ts.indexOf(t)===-1&&!(es&&t==='system'))){t=dt}}var r=t==='system'?(window.matchMedia('${COLOR_SCHEME_MEDIA}').matches?'dark':'light'):t;var v=vm&&vm[r]?vm[r]:r;for(var j=0;j<a.length;j++){var x=a[j];if(x==='class'){for(var n=0;n<cv.length;n++)c.remove(cv[n]);if(v)c.add(v)}else if(v){d.setAttribute(x,v)}else{d.removeAttribute(x)}}if(ec&&(r==='light'||r==='dark'))d.style.colorScheme=r}catch(e){}}).apply(null,${args})`;
}
