"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
  customCursor: boolean;
  toggleCustomCursor: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  toggleTheme: () => {},
  customCursor: true,
  toggleCustomCursor: () => {},
});

export function useThemeControl() {
  return useContext(ThemeContext);
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#081427" : "#f7f8fa");
}

function applyCursorPreference(enabled: boolean) {
  document.documentElement.dataset.royaleonCursor = enabled ? "on" : "off";
}

function readSavedTheme(): Theme {
  try {
    return window.localStorage.getItem("royaleon-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function readSavedCursor(): boolean {
  try {
    return window.localStorage.getItem("royaleon-custom-cursor") !== "off";
  } catch {
    return true;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [customCursor, setCustomCursor] = useState<boolean>(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // The head bootstrap applies the saved theme before paint. Read that exact
    // value so the button label and the rendered palette cannot disagree.
    const bootstrapped = document.documentElement.dataset.theme;
    const next: Theme = bootstrapped === "dark" ? "dark" : readSavedTheme();
    const nextCursor = readSavedCursor();
    applyTheme(next);
    applyCursorPreference(nextCursor);
    setTheme(next);
    setCustomCursor(nextCursor);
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

  function toggleCustomCursor() {
    const next = !customCursor;
    applyCursorPreference(next);
    setCustomCursor(next);
    try {
      window.localStorage.setItem("royaleon-custom-cursor", next ? "on" : "off");
    } catch {
      // Keep preference in memory for this session
    }
  }

  useEffect(() => {
    function syncFromOtherTab(event: StorageEvent) {
      if (event.key === "royaleon-theme") {
        const next: Theme = event.newValue === "dark" ? "dark" : "light";
        applyTheme(next);
        setTheme(next);
      } else if (event.key === "royaleon-custom-cursor") {
        const next = event.newValue !== "off";
        applyCursorPreference(next);
        setCustomCursor(next);
      }
    }
    window.addEventListener("storage", syncFromOtherTab);
    return () => window.removeEventListener("storage", syncFromOtherTab);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, customCursor, toggleCustomCursor }}>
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
    </ThemeContext.Provider>
  );
}
