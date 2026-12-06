"use client";

export { ThemeProvider, useTheme } from "./theme-provider.js";
export { ThemeScope, useThemeScope } from "./theme-scope.js";
export { observeTheme } from "./observe-theme.js";
export {
  getHtmlThemeProps,
  getThemeScript,
  parseThemeCookie,
  serializeThemeCookie,
} from "./server.js";
export type {
  Attribute,
  CookieOptions,
  DataAttribute,
  HtmlThemeProps,
  ResolvedSystemTheme,
  StorageMode,
  ThemeProviderProps,
  ThemeScopeProps,
  ThemeScriptOptions,
  UseThemeProps,
} from "./types.js";
