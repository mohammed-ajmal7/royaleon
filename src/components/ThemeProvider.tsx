"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("royaleon-theme");
      const next: Theme = saved === "dark" ? "dark" : "light";
      setTheme(next);
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
    } catch {
      document.documentElement.dataset.theme = "light";
      document.documentElement.style.colorScheme = "light";
    }
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    try {
      window.localStorage.setItem("royaleon-theme", next);
    } catch {
      // Theme still works for this session when storage is unavailable.
    }
  }

  return (
    <>
      {children}
      <button
        type="button"
        className="ri-theme-toggle"
        onClick={toggleTheme}
        aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
        aria-pressed={theme === "dark"}
        title={theme === "light" ? "Dark theme" : "White theme"}
      >
        {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
        <span>{theme === "light" ? "Dark" : "White"}</span>
      </button>
    </>
  );
}
