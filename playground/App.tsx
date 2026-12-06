import { useEffect, useRef, useState } from "react";
import { observeTheme, ThemeProvider, ThemeScope, useTheme, useThemeScope } from "tsr-themes";

function ScopeCard({ title }: { title: string }) {
  const scope = useThemeScope();
  const ref = useRef<HTMLDivElement>(null);
  const [redraws, setRedraws] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return observeTheme(el, () => setRedraws((n) => n + 1));
  }, []);

  return (
    <div ref={ref} className="card">
      <strong>{title}</strong>
      <p className="meta">
        Nearest scope: <code>{scope ?? "document"}</code> · observer redraws:{" "}
        <code>{redraws}</code>
      </p>
    </div>
  );
}

function DemoBody() {
  const { theme, resolvedTheme, systemTheme, setTheme, themes } = useTheme();
  const [nestedScope, setNestedScope] = useState<"light" | "dark">("dark");

  return (
    <main className="page">
      <section className="card">
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>tsr-themes</h1>
          <p className="meta" style={{ marginTop: 6 }}>
            Zero-FOUC theming for TanStack Start &amp; TanStack Router.
          </p>
        </div>

        <div className="row" role="group" aria-label="Document theme">
          {themes.map((option) => (
            <button
              key={option}
              type="button"
              className="btn"
              data-active={theme === option}
              onClick={() => setTheme(option)}
            >
              {option}
            </button>
          ))}
        </div>

        <p className="meta">
          Preference: <code>{theme ?? "…"}</code> · Resolved: <code>{resolvedTheme ?? "…"}</code> ·
          System: <code>{systemTheme ?? "…"}</code>
        </p>
      </section>

      <div className="grid-2">
        <ThemeScope theme="light">
          <ScopeCard title="Always-light ThemeScope" />
        </ThemeScope>
        <ThemeScope theme={nestedScope}>
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>Interactive ThemeScope</strong>
              <button
                type="button"
                className="btn"
                onClick={() => setNestedScope((v) => (v === "dark" ? "light" : "dark"))}
              >
                Toggle scope ({nestedScope})
              </button>
            </div>
            <ScopeCard title="Observed child" />
          </div>
        </ThemeScope>
      </div>
    </main>
  );
}

export function App() {
  return (
    <ThemeProvider
      attribute={["class", "data-theme"]}
      storage="both"
      disableTransitionOnChange
    >
      <DemoBody />
    </ThemeProvider>
  );
}
