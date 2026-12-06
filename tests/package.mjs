import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const root = resolve(import.meta.dir, "..");
const temp = mkdtempSync(join(tmpdir(), "tsr-themes-consumer-"));
const run = (command, args, cwd = temp) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

try {
  const [packed] = JSON.parse(
    run("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", temp], root),
  );
  const files = packed.files.map((file) => file.path);
  for (const file of [
    "dist/index.js",
    "dist/index.d.ts",
    "dist/server.js",
    "dist/server.d.ts",
    "dist/tailwind.css",
    "LICENSE",
    "README.md",
  ]) {
    assert.ok(files.includes(file), `Missing expected file in tarball: ${file}`);
  }
  assert.ok(
    files.every((file) => /^(dist\/.*\.(js|d\.ts|css)|LICENSE|README\.md|package\.json)$/.test(file)),
  );

  const devDeps = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).devDependencies;
  const deps = Object.fromEntries(
    ["react", "react-dom", "@types/react", "@types/react-dom", "@tanstack/react-router"].map(
      (name) => [name, devDeps[name]],
    ),
  );
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: { ...deps, [packed.name]: "file:./" + packed.filename },
    }),
  );
  run("bun", ["install", "--prefer-offline", "--ignore-scripts"]);
  copyFileSync(join(import.meta.dir, "consumer.tsx"), join(temp, "consumer.tsx"));
  writeFileSync(
    join(temp, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        module: "NodeNext",
        target: "ES2022",
        jsx: "react-jsx",
        strict: true,
        skipLibCheck: true,
        types: ["react", "react-dom"],
      },
      include: ["consumer.tsx"],
    }),
  );
  run("node", [join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json"]);

  // 1. Unit tests for tsr-themes/server in pure Node ESM
  run("node", [
    "--input-type=module",
    "-e",
    `
    import assert from "node:assert/strict";
    import {
      parseThemeCookie,
      serializeThemeCookie,
      getHtmlThemeProps,
      getThemeScript,
    } from "tsr-themes/server";

    assert.equal(parseThemeCookie("foo=1; theme=dark; bar=2"), "dark");
    assert.equal(parseThemeCookie("theme=invalid"), undefined);
    assert.equal(parseThemeCookie("theme=system"), "system");
    assert.equal(parseThemeCookie("theme=system", { enableSystem: false }), undefined);
    assert.equal(parseThemeCookie("app.theme=nord", { storageKey: "app.theme", themes: ["light", "dark", "nord"] }), "nord");

    const cookie = serializeThemeCookie("dark", { storageKey: "app.theme", secure: true });
    assert.equal(cookie, "app.theme=dark; Max-Age=31536000; Path=/; SameSite=Lax; Secure");

    const htmlProps = getHtmlThemeProps("dark", { attribute: ["class", "data-theme"] });
    assert.equal(htmlProps.className, "dark");
    assert.equal(htmlProps["data-theme"], "dark");
    assert.deepEqual(htmlProps.style, { colorScheme: "dark" });
    assert.deepEqual(getHtmlThemeProps("system"), {});

    const xssScript = getThemeScript({ storageKey: "</script><img onerror=alert(1)>" });
    assert.doesNotMatch(xssScript, /<\\/script>/i);
    assert.match(xssScript, /\\\\u003c/);
    `,
  ]);

  // 2. SSR render both standalone & RouterProvider modes
  const modes = ["default", "multiAttr", "forced", "cookieInit", "router"];
  const html = JSON.parse(
    run("node", [
      "--input-type=module",
      "-e",
      `
      import { createElement } from "react";
      import { renderToString } from "react-dom/server";
      import { StandaloneFixture, RouterFixture, createFixtureRouter } from "./consumer.js";

      async function renderMode(mode) {
        if (mode === "router") {
          const router = createFixtureRouter({ attribute: ["class", "data-theme"] });
          await router.load();
          return renderToString(createElement(RouterFixture, { router }));
        }
        const propsByMode = {
          default: {},
          multiAttr: { attribute: ["class", "data-theme"], storage: "both", disableTransitionOnChange: true },
          forced: { forcedTheme: "dark", attribute: "data-theme" },
          cookieInit: { initialTheme: "dark", storage: "cookie", attribute: ["class", "data-theme"] },
        };
        return renderToString(createElement(StandaloneFixture, propsByMode[mode]));
      }

      const modes = JSON.parse(process.argv[1]);
      const out = {};
      for (const mode of modes) out[mode] = await renderMode(mode);
      console.log(JSON.stringify(out));
      `,
      JSON.stringify(modes),
    ]),
  );

  // Verify SSR emits self-removing blocking script and cookieInit immediately renders dark state
  for (const mode of modes) {
    assert.match(html[mode], /<script>.*document\.currentScript/i, `Missing SSR script in ${mode}`);
  }
  assert.match(html.cookieInit, /dark\|dark\|/);

  // 3. Real Chromium hydration + FOUC + interactions + cross-tab + ThemeScope + observeTheme
  writeFileSync(
    join(temp, "hydrate.js"),
    `
    import { StrictMode, createElement } from "react";
    import { hydrateRoot } from "react-dom/client";
    import { StandaloneFixture, RouterFixture, createFixtureRouter } from "./consumer.js";

    const mode = location.pathname.slice(1);
    const propsByMode = {
      default: {},
      multiAttr: { attribute: ["class", "data-theme"], storage: "both", disableTransitionOnChange: true },
      forced: { forcedTheme: "dark", attribute: "data-theme" },
      cookieInit: { initialTheme: "dark", storage: "cookie", attribute: ["class", "data-theme"] },
    };

    const opts = {
      onRecoverableError(error) {
        window.dispatchEvent(new ErrorEvent("error", { message: error.message, error }));
      },
    };

    async function boot() {
      if (mode === "router") {
        const router = createFixtureRouter({ attribute: ["class", "data-theme"] });
        await router.load();
        hydrateRoot(
          document.getElementById("app"),
          createElement(StrictMode, null, createElement(RouterFixture, { router })),
          opts,
        );
        return;
      }
      hydrateRoot(
        document.getElementById("app"),
        createElement(StrictMode, null, createElement(StandaloneFixture, propsByMode[mode] ?? {})),
        opts,
      );
    }

    boot();
    `,
  );

  const bundle = await Bun.build({
    entrypoints: [join(temp, "hydrate.js")],
    target: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
  });
  if (!bundle.success) throw new AggregateError(bundle.logs, "Could not bundle consumer fixture");
  const script = await bundle.outputs[0].text();

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname.slice(1);
      if (path === "hydrate.js") {
        return new Response(script, { headers: { "Content-Type": "text/javascript" } });
      }
      return new Response(
        `<!doctype html><html><head><title>tsr-themes test</title></head><body><div id="app">${html[path] ?? ""}</div><script type="module" src="/hydrate.js"></script></body></html>`,
        { headers: { "Content-Type": "text/html" } },
      );
    },
  });

  try {
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext({ colorScheme: "dark" });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });

      const go = (mode) => page.goto(new URL(mode, server.url).href);
      const state = () => page.locator("#state").textContent();

      // Mode 1: RouterProvider + ScriptOnce zero-FOUC with system dark
      await go("router");
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), true);
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-theme")), "dark");
      assert.equal(await page.evaluate(() => document.documentElement.style.colorScheme), "dark");
      await page.waitForFunction(() => document.querySelector("#state")?.textContent === "system|dark|dark||light,dark,system");

      // OS media query live reaction (dark -> light)
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "light");
      assert.equal(await state(), "system|light|light||light,dark,system");

      // User switches to dark -> persisted & applied
      await page.getByRole("button", { name: "Set dark" }).click();
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-theme")), "dark");
      assert.equal(await page.evaluate(() => localStorage.getItem("theme")), "dark");

      // Reload with localStorage="dark" while OS is light -> zero FOUC
      await go("multiAttr");
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), true);
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-theme")), "dark");
      await page.getByRole("button", { name: "Set light" }).click();
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-theme")), "light");
      assert.match(await page.evaluate(() => document.cookie), /theme=light/);

      // Cross-tab storage event synchronization
      await page.evaluate(() => {
        localStorage.setItem("theme", "dark");
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: "theme",
            newValue: "dark",
            oldValue: "light",
          }),
        );
      });
      await page.waitForFunction(() => document.documentElement.getAttribute("data-theme") === "dark");

      // ThemeScope + observeTheme
      assert.equal(await page.locator("#scope-box").getAttribute("data-theme"), "light");
      const beforeScope = await page.locator("#scope").textContent();
      await page.getByRole("button", { name: "Toggle scope" }).click();
      assert.equal(await page.locator("#scope-box").getAttribute("data-theme"), "dark");
      await page.waitForFunction(
        (prev) => document.querySelector("#scope")?.textContent !== prev,
        beforeScope,
      );
      const afterScope = await page.locator("#scope").textContent();
      assert.match(afterScope ?? "", /^dark\|[1-9]\d*$/);

      // forcedTheme locks DOM to dark without overwriting localStorage
      await page.evaluate(() => localStorage.setItem("theme", "light"));
      await go("forced");
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-theme")), "dark");
      assert.equal(await page.evaluate(() => localStorage.getItem("theme")), "light");

      // cookieInit mode hydrates directly from initialTheme with zero errors
      await go("cookieInit");
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-theme")), "dark");

      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  } finally {
    server.stop(true);
  }

  console.log(
    `${packed.name}@${packed.version} passed tarball install, Node ESM, TypeScript, SSR, hydration, FOUC, cross-tab, forcedTheme, and ThemeScope checks (${packed.size} bytes).`,
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
