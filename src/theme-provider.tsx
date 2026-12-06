"use client";

import * as React from "react";
import { ScriptOnce, useRouter } from "@tanstack/react-router";
import {
  COLOR_SCHEME_MEDIA,
  COLOR_SCHEMES,
  DEFAULT_STORAGE_KEY,
  DEFAULT_THEMES,
  getThemeScript,
  isValidTheme,
  parseThemeCookie,
  serializeThemeCookie,
} from "./server.js";
import type {
  Attribute,
  CookieOptions,
  ResolvedSystemTheme,
  StorageMode,
  ThemeProviderProps,
  UseThemeProps,
} from "./types.js";

const ThemeContext = React.createContext<UseThemeProps | undefined>(undefined);
const DEFAULT_THEME_LIST: string[] = [...DEFAULT_THEMES];
const isServer = typeof window === "undefined";

function getSystemTheme(media?: MediaQueryList | MediaQueryListEvent): ResolvedSystemTheme {
  const query = media ?? (isServer ? undefined : window.matchMedia(COLOR_SCHEME_MEDIA));
  return query?.matches ? "dark" : "light";
}

function readStoredTheme(
  storage: StorageMode,
  storageKey: string,
  themes: readonly string[],
  enableSystem: boolean,
): string | undefined {
  if (isServer) return undefined;
  if (storage === "cookie" || storage === "both") {
    const fromCookie = parseThemeCookie(document.cookie, {
      storageKey,
      themes,
      enableSystem,
    });
    if (fromCookie) return fromCookie;
  }
  if (storage === "localStorage" || storage === "both") {
    try {
      const fromStorage = window.localStorage.getItem(storageKey);
      if (isValidTheme(fromStorage, themes, enableSystem)) return fromStorage;
    } catch {
      // Storage may be unavailable in restricted contexts.
    }
  }
  return undefined;
}

function writeStoredTheme(
  theme: string,
  storage: StorageMode,
  storageKey: string,
  cookieOptions?: CookieOptions,
): void {
  if (isServer) return;
  if (storage === "localStorage" || storage === "both") {
    try {
      window.localStorage.setItem(storageKey, theme);
    } catch {
      // Ignore quota or privacy mode errors.
    }
  }
  if (storage === "cookie" || storage === "both") {
    try {
      const secure =
        cookieOptions?.secure ??
        (typeof location !== "undefined" && location.protocol === "https:");
      document.cookie = serializeThemeCookie(theme, {
        ...cookieOptions,
        secure,
        storageKey,
      });
    } catch {
      // Ignore cookie write errors.
    }
  }
}

function disableTransitions(nonce?: string): () => void {
  const style = document.createElement("style");
  if (nonce) style.setAttribute("nonce", nonce);
  style.appendChild(
    document.createTextNode(
      "*,*::before,*::after{-webkit-transition:none!important;-moz-transition:none!important;-o-transition:none!important;-ms-transition:none!important;transition:none!important}",
    ),
  );
  document.head.appendChild(style);
  return () => {
    void window.getComputedStyle(document.body).opacity;
    requestAnimationFrame(() => {
      style.remove();
    });
  };
}

interface ThemeScriptComponentProps {
  script: string;
  nonce?: string;
}

const ThemeScript = React.memo(function ThemeScript({ script, nonce }: ThemeScriptComponentProps) {
  const router = useRouter({ warn: false });
  if (router) {
    return <ScriptOnce>{script}</ScriptOnce>;
  }
  if (!isServer) return null;
  return (
    <script
      nonce={nonce}
      dangerouslySetInnerHTML={{
        __html: `${script};document.currentScript?.remove()`,
      }}
    />
  );
});

const defaultContext: UseThemeProps = {
  setTheme: () => {},
  themes: [],
};

/**
 * Read and update the active theme inside a `<ThemeProvider>`.
 */
export function useTheme(): UseThemeProps {
  return React.useContext(ThemeContext) ?? defaultContext;
}

/**
 * Root theme provider designed for TanStack Start & TanStack Router.
 * Emits a zero-FOUC blocking script via TanStack Router's `<ScriptOnce>` during SSR,
 * synchronizes DOM attributes, OS preferences, storage/cookies, and cross-tab updates.
 */
export function ThemeProvider({
  children,
  themes: themesProp = DEFAULT_THEME_LIST,
  defaultTheme: defaultThemeProp,
  forcedTheme,
  initialTheme,
  enableSystem = true,
  enableColorScheme = true,
  disableTransitionOnChange = false,
  viewTransition = false,
  enableScript = true,
  storageKey = DEFAULT_STORAGE_KEY,
  storage = "localStorage",
  cookieOptions,
  attribute = "class",
  value,
  nonce,
}: ThemeProviderProps) {
  const parentContext = React.useContext(ThemeContext);
  if (parentContext) return <>{children}</>;

  // Stabilize inline array/object literals passed by consumers.
  const themesKey = themesProp.join("\0");
  const themes = React.useMemo(() => themesProp, [themesKey]);
  const attrsKey = Array.isArray(attribute) ? attribute.join("\0") : attribute;
  const attrs = React.useMemo<Attribute[]>(
    () => (Array.isArray(attribute) ? attribute : [attribute]),
    [attrsKey],
  );
  const valueKey = value ? JSON.stringify(value) : "";
  const valueMap = React.useMemo(() => value, [valueKey]);
  const attrValues = React.useMemo(
    () => (valueMap ? Object.values(valueMap) : themes),
    [valueMap, themes],
  );
  const cookieKey = cookieOptions ? JSON.stringify(cookieOptions) : "";
  const stableCookieOptions = React.useMemo(() => cookieOptions, [cookieKey]);

  const defaultTheme = defaultThemeProp ?? (enableSystem ? "system" : themes[0] ?? "light");
  const normalizedInitial = isValidTheme(initialTheme, themes, enableSystem)
    ? initialTheme
    : undefined;

  // Match SSR initial render identically to prevent React 19 hydration mismatches.
  // The inline <ScriptOnce> handles DOM attributes synchronously before first paint.
  const [theme, setThemeState] = React.useState<string | undefined>(normalizedInitial);
  const [systemTheme, setSystemTheme] = React.useState<ResolvedSystemTheme | undefined>(undefined);

  const applyThemeToDom = React.useCallback(
    (nextTheme: string | undefined, useViewTransition = false) => {
      if (isServer || !nextTheme) return;

      let resolved = nextTheme;
      if (nextTheme === "system" && enableSystem) {
        resolved = getSystemTheme();
      }

      const mapped = valueMap?.[resolved] ?? resolved;

      const mutate = () => {
        const cleanup = disableTransitionOnChange ? disableTransitions(nonce) : undefined;
        const root = document.documentElement;

        for (const attr of attrs) {
          if (attr === "class") {
            root.classList.remove(...attrValues);
            if (mapped) root.classList.add(mapped);
          } else if (mapped) {
            root.setAttribute(attr, mapped);
          } else {
            root.removeAttribute(attr);
          }
        }

        if (enableColorScheme) {
          const scheme = COLOR_SCHEMES.includes(resolved as ResolvedSystemTheme)
            ? resolved
            : COLOR_SCHEMES.includes(defaultTheme as ResolvedSystemTheme)
              ? defaultTheme
              : null;
          if (scheme) root.style.colorScheme = scheme;
          else root.style.removeProperty("color-scheme");
        }

        cleanup?.();
      };

      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const docWithVT = document as Document & {
        startViewTransition?: (cb: () => void) => unknown;
      };

      if (
        useViewTransition &&
        !prefersReducedMotion &&
        typeof docWithVT.startViewTransition === "function"
      ) {
        docWithVT.startViewTransition(mutate);
      } else {
        mutate();
      }
    },
    [
      attrs,
      attrValues,
      defaultTheme,
      disableTransitionOnChange,
      enableColorScheme,
      enableSystem,
      nonce,
      valueMap,
    ],
  );

  // Hydrate persisted client theme & OS preference after mount.
  React.useEffect(() => {
    const stored = readStoredTheme(storage, storageKey, themes, enableSystem);
    setThemeState(stored ?? normalizedInitial ?? defaultTheme);
    if (enableSystem) {
      setSystemTheme(getSystemTheme());
    }
  }, [defaultTheme, enableSystem, normalizedInitial, storage, storageKey, themes]);

  // Apply theme to DOM whenever active or forced theme changes.
  const activeTheme = forcedTheme ?? theme;
  React.useEffect(() => {
    applyThemeToDom(activeTheme, false);
  }, [activeTheme, applyThemeToDom]);

  // Subscribe to OS color scheme changes.
  React.useEffect(() => {
    if (!enableSystem) return;
    const media = window.matchMedia(COLOR_SCHEME_MEDIA);
    const handleMediaChange = (event: MediaQueryListEvent) => {
      const nextSystem = getSystemTheme(event);
      setSystemTheme(nextSystem);
      if ((forcedTheme ?? theme) === "system") {
        applyThemeToDom("system", false);
      }
    };
    media.addEventListener("change", handleMediaChange);
    return () => media.removeEventListener("change", handleMediaChange);
  }, [applyThemeToDom, enableSystem, forcedTheme, theme]);

  // Cross-tab localStorage synchronization.
  React.useEffect(() => {
    if (storage !== "localStorage" && storage !== "both") return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== storageKey) return;
      const next = isValidTheme(event.newValue, themes, enableSystem)
        ? event.newValue
        : defaultTheme;
      setThemeState(next);
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [defaultTheme, enableSystem, storage, storageKey, themes]);

  const setTheme = React.useCallback(
    (next: string | ((prev: string) => string)) => {
      setThemeState((current) => {
        const base = current ?? defaultTheme;
        const resolvedNext = typeof next === "function" ? next(base) : next;
        if (!isValidTheme(resolvedNext, themes, enableSystem)) return current;
        writeStoredTheme(resolvedNext, storage, storageKey, stableCookieOptions);
        if (!forcedTheme) {
          applyThemeToDom(resolvedNext, viewTransition);
        }
        return resolvedNext;
      });
    },
    [
      applyThemeToDom,
      defaultTheme,
      enableSystem,
      forcedTheme,
      stableCookieOptions,
      storage,
      storageKey,
      themes,
      viewTransition,
    ],
  );

  const script = React.useMemo(
    () =>
      enableScript
        ? getThemeScript({
            attribute: attrs,
            storageKey,
            storage,
            defaultTheme,
            forcedTheme,
            themes,
            enableSystem,
            enableColorScheme,
            value: valueMap,
          })
        : "",
    [
      attrs,
      defaultTheme,
      enableColorScheme,
      enableScript,
      enableSystem,
      forcedTheme,
      storage,
      storageKey,
      themes,
      valueMap,
    ],
  );

  const providerValue = React.useMemo<UseThemeProps>(() => {
    const resolvedTheme =
      activeTheme === "system" ? (enableSystem ? systemTheme : undefined) : activeTheme;
    return {
      theme,
      setTheme,
      forcedTheme,
      resolvedTheme,
      themes: enableSystem ? [...themes, "system"] : themes,
      systemTheme: enableSystem ? systemTheme : undefined,
    };
  }, [activeTheme, enableSystem, forcedTheme, setTheme, systemTheme, theme, themes]);

  return (
    <ThemeContext.Provider value={providerValue}>
      {enableScript ? <ThemeScript script={script} nonce={nonce} /> : null}
      {children}
    </ThemeContext.Provider>
  );
}
