import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from "react";

export type DataAttribute = `data-${string}`;
export type Attribute = DataAttribute | "class";
export type StorageMode = "localStorage" | "cookie" | "both";
export type ResolvedSystemTheme = "light" | "dark";

export interface CookieOptions {
  /** Cookie max-age in seconds. Defaults to 1 year (31536000). */
  maxAge?: number;
  /** Cookie path. Defaults to "/". */
  path?: string;
  /** Optional cookie domain. */
  domain?: string;
  /** SameSite policy. Defaults to "Lax". */
  sameSite?: "Lax" | "Strict" | "None";
  /** Whether to include the Secure flag. Defaults to auto (true on HTTPS). */
  secure?: boolean;
}

export interface ThemeScriptOptions {
  /** HTML attribute(s) updated on `document.documentElement`. Defaults to `"class"`. */
  attribute?: Attribute | Attribute[];
  /** Storage key / cookie name. Defaults to `"theme"`. */
  storageKey?: string;
  /** Storage backend(s) to read from. Defaults to `"localStorage"`. */
  storage?: StorageMode;
  /** Default theme when no persisted preference exists. Defaults to `"system"` if `enableSystem` is true, else `"light"`. */
  defaultTheme?: string;
  /** Forced theme that overrides stored preference for this view. */
  forcedTheme?: string;
  /** List of valid theme names (excluding `"system"`). Defaults to `["light", "dark"]`. */
  themes?: string[];
  /** Enable `"system"` theme resolution via `prefers-color-scheme`. Defaults to `true`. */
  enableSystem?: boolean;
  /** Sync `document.documentElement.style.colorScheme`. Defaults to `true`. */
  enableColorScheme?: boolean;
  /** Optional mapping from theme name to DOM attribute/class value. */
  value?: Record<string, string>;
}

export interface ThemeProviderProps extends ThemeScriptOptions {
  children?: ReactNode;
  /**
   * Optional theme resolved on the server (e.g. via `parseThemeCookie` in a TanStack Start loader).
   * Eliminates hydration delay and makes `theme` immediately defined on the first render.
   */
  initialTheme?: string;
  /** Cookie serialization options when `storage` is `"cookie"` or `"both"`. */
  cookieOptions?: CookieOptions;
  /** Temporarily disable CSS transitions during theme swaps to avoid mixed-speed flashes. Defaults to `false`. */
  disableTransitionOnChange?: boolean;
  /** Wrap DOM theme swaps in `document.startViewTransition()` when supported and motion is not reduced. Defaults to `false`. */
  viewTransition?: boolean;
  /** Inject the anti-FOUC inline script during SSR via TanStack Router's `ScriptOnce`. Defaults to `true`. */
  enableScript?: boolean;
  /** Optional CSP nonce fallback when rendered outside a TanStack `RouterProvider`. */
  nonce?: string;
}

export interface UseThemeProps {
  /** Available theme names (includes `"system"` when `enableSystem` is true). */
  themes: string[];
  /** Active forced theme for the current route/provider, if any. */
  forcedTheme?: string;
  /** Update the active theme preference. */
  setTheme: (theme: string | ((prev: string) => string)) => void;
  /** Active user theme preference (`"light"`, `"dark"`, `"system"`, or a custom theme). */
  theme?: string;
  /** Resolved concrete theme applied to the DOM (`"light"`, `"dark"`, or custom theme). */
  resolvedTheme?: string;
  /** Current OS preference when `enableSystem` is enabled. */
  systemTheme?: ResolvedSystemTheme;
}

export interface HtmlThemeProps {
  className?: string;
  style?: CSSProperties;
  [key: DataAttribute]: string | undefined;
}

export interface ThemeScopeProps extends ComponentPropsWithoutRef<"div"> {
  /** Scoped theme for this subtree (`"light"`, `"dark"`, `"system"`, or a custom theme). */
  theme: string;
  /** HTML attribute(s) applied to the scope element. Defaults to `["class", "data-theme"]`. */
  attribute?: Attribute | Attribute[];
  /** Sync `style.colorScheme` on the scope element. Defaults to `true`. */
  enableColorScheme?: boolean;
  /** Optional mapping from theme name to DOM attribute/class value. */
  value?: Record<string, string>;
}
