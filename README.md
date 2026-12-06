# tsr-themes

Zero-FOUC theming for **TanStack Start** & **TanStack Router** — native `<ScriptOnce>` SSR injection, Cookie SSR helpers, multi-attribute sync, and scoped themes with zero runtime dependencies.

[![npm version](https://img.shields.io/npm/v/tsr-themes)](https://www.npmjs.com/package/tsr-themes)
[![npm downloads](https://img.shields.io/npm/dm/tsr-themes)](https://www.npmjs.com/package/tsr-themes)
[![CI](https://github.com/loyep/tsr-themes/actions/workflows/ci.yml/badge.svg)](https://github.com/loyep/tsr-themes/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/tsr-themes)](./LICENSE)

---

## Features

- **Native TanStack Router `<ScriptOnce>`** — injects an XSS-safe blocking script during SSR with automatic CSP nonce pickup and self-cleanup before React 19 hydration (zero FOUC, zero hydration warnings).
- **Zero runtime dependencies** — pure ESM + strict `.d.ts` built with `tsdown` (Rolldown).
- **Drop-in `next-themes` ergonomics** — `ThemeProvider`, `useTheme()`, `systemTheme`, `resolvedTheme`, `forcedTheme`, `disableTransitionOnChange`, `enableColorScheme`, cross-tab `storage` sync, and optional View Transitions API.
- **Multi-attribute support** — target `"class"`, `"data-theme"`, any `data-*`, or an array like `["class", "data-theme"]`.
- **Cookie SSR helpers (`tsr-themes/server`)** — runtime-agnostic `parseThemeCookie`, `serializeThemeCookie`, `getHtmlThemeProps`, and `getThemeScript` for TanStack Start loaders and server functions (works even with JavaScript disabled).
- **Scoped themes (`<ThemeScope>`, `observeTheme`, `tsr-themes/tailwind.css`)** — nest light cards inside dark pages (or vice versa) with CSS `@scope`-aware Tailwind v4 `dark:` variants and Canvas/chart theme observation.

---

## Install

```bash
npm install tsr-themes
# or
pnpm add tsr-themes
# or
bun add tsr-themes
```

Peer dependencies: `react >= 18`, `react-dom >= 18`, and `@tanstack/react-router >= 1`.

---

## Quick Start (TanStack Start)

Wrap your root document in `src/routes/__root.tsx`:

```tsx
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { ThemeProvider } from "tsr-themes";

export const Route = createRootRoute({
  component: RootDocument,
});

function RootDocument() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider attribute={["class", "data-theme"]} defaultTheme="system">
          <Outlet />
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
```

Use `useTheme()` anywhere in your app:

```tsx
import { useTheme } from "tsr-themes";

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      Current: {theme ?? "…"}
    </button>
  );
}
```

---

## Cookie SSR Mode (Optional, Zero-JS FOUC-Free)

If you want the server to render the exact `<html class="dark" data-theme="dark">` attribute directly during SSR (so `theme` is defined on the very first render and works even with JavaScript disabled), persist with `storage="cookie"` (or `"both"`) and read the cookie in your root loader:

```tsx
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { ThemeProvider } from "tsr-themes";
import { getHtmlThemeProps, parseThemeCookie } from "tsr-themes/server";

const getInitialTheme = createServerFn({ method: "GET" }).handler(async () => {
  return parseThemeCookie(getRequestHeader("cookie"), { storageKey: "theme" });
});

export const Route = createRootRoute({
  loader: () => getInitialTheme(),
  component: RootDocument,
});

function RootDocument() {
  const initialTheme = Route.useLoaderData();
  const htmlProps = getHtmlThemeProps(initialTheme, {
    attribute: ["class", "data-theme"],
  });

  return (
    <html lang="en" {...htmlProps} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider
          initialTheme={initialTheme}
          storage="both"
          attribute={["class", "data-theme"]}
        >
          <Outlet />
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
```

---

## Scoped Themes & Tailwind CSS v4

Render an isolated light or dark section inside a page with `<ThemeScope>`:

```tsx
import { ThemeScope } from "tsr-themes";

export function PreviewCard() {
  return (
    <ThemeScope theme="light" className="rounded-xl bg-background p-4 text-foreground">
      Always renders in light mode, even inside a dark document.
    </ThemeScope>
  );
}
```

Import `tsr-themes/tailwind.css` in your global Tailwind CSS v4 stylesheet so `dark:` utilities stop at the nearest explicit scope boundary:

```css
@import "tailwindcss";
@import "tsr-themes/tailwind.css";
```

For Canvas, WebGL, or SVG charts that need to re-read CSS variables when an ancestor scope or OS theme changes:

```ts
import { observeTheme } from "tsr-themes";

const stop = observeTheme(canvasElement, () => redrawChart());
```

---

## API Reference

### `ThemeProvider`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `attribute` | `"class" \| \`data-${string}\` \| Attribute[]` | `"class"` | Attribute(s) synced on `<html>`. |
| `defaultTheme` | `string` | `"system"` (or `"light"`) | Fallback when no stored preference exists. |
| `initialTheme` | `string` | — | Server-read theme (e.g. via `parseThemeCookie`) for immediate SSR hydration. |
| `forcedTheme` | `string` | — | Locks active DOM theme without modifying stored preference. |
| `themes` | `string[]` | `["light", "dark"]` | Valid theme names (excluding `"system"`). |
| `enableSystem` | `boolean` | `true` | Enable `"system"` resolution via `prefers-color-scheme`. |
| `enableColorScheme` | `boolean` | `true` | Sync `document.documentElement.style.colorScheme`. |
| `storage` | `"localStorage" \| "cookie" \| "both"` | `"localStorage"` | Where user preference is read from and persisted to. |
| `storageKey` | `string` | `"theme"` | `localStorage` key and/or cookie name. |
| `cookieOptions` | `CookieOptions` | `{ maxAge: 31536000, path: "/", sameSite: "Lax" }` | Cookie serialization options. |
| `value` | `Record<string, string>` | — | Optional map from theme name to attribute/class value. |
| `disableTransitionOnChange` | `boolean` | `false` | Suppresses CSS transitions during theme swaps. |
| `viewTransition` | `boolean` | `false` | Uses `document.startViewTransition` when supported and motion is not reduced. |
| `enableScript` | `boolean` | `true` | Emit blocking anti-FOUC script during SSR. |
| `nonce` | `string` | — | Fallback CSP nonce when rendered outside TanStack `RouterProvider`. |

### `useTheme()`

Returns `{ theme, setTheme, resolvedTheme, systemTheme, forcedTheme, themes }`.

### `tsr-themes/server`

Zero-React, runtime-agnostic exports:
- `parseThemeCookie(cookieHeader, options?)`
- `serializeThemeCookie(theme, options?)`
- `getHtmlThemeProps(theme, options?)`
- `getThemeScript(options?)`

---

## Development

```bash
bun install
bun run dev       # Local Vite playground at http://127.0.0.1:5174
bun run check     # Typecheck, tsdown build, playground build, and Playwright SSR/hydration tests
bun run release patch
```

## License

[MIT License](./LICENSE)
