"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0c1220" : "#f7f8fa");
}

function readSavedTheme(): Theme {
  try {
    return window.localStorage.getItem("royaleon-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // The head bootstrap applies the saved theme before paint. Read that exact
    // value so the button label and the rendered palette cannot disagree.
    const bootstrapped = document.documentElement.dataset.theme;
    const next: Theme = bootstrapped === "dark" ? "dark" : readSavedTheme();
    applyTheme(next);
    setTheme(next);
    setReady(true);
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "light" ? "dark" : "light";
    // Update the document before React paints the new button state.
    applyTheme(next);
    setTheme(next);
    try {
      window.localStorage.setItem("royaleon-theme", next);
    } catch {
      // Keep the selected theme for this page session if storage is unavailable.
    }
  }

  useEffect(() => {
    function syncFromOtherTab(event: StorageEvent) {
      if (event.key !== "royaleon-theme") return;
      const next: Theme = event.newValue === "dark" ? "dark" : "light";
      applyTheme(next);
      setTheme(next);
    }
    window.addEventListener("storage", syncFromOtherTab);
    return () => window.removeEventListener("storage", syncFromOtherTab);
  }, []);

  return (
    <>
      {children}
      {ready && (
        <button
          type="button"
          className="ri-theme-toggle"
          onClick={toggleTheme}
          aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
          aria-pressed={theme === "dark"}
          title={theme === "light" ? "Dark theme" : "White theme"}
        >
          {theme === "light" ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
          <span>{theme === "light" ? "Dark" : "White"}</span>
        </button>
      )}
    </>
  );
}
