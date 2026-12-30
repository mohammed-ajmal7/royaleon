"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { ArenaFeedback } from "./ArenaFeedback";
import { Moon, SoundOff, SoundOn, Sun } from "./GameGlyphs";

type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
  customCursor: boolean;
  toggleCustomCursor: () => void;
  sound: boolean;
  toggleSound: () => void;
  effects: boolean;
  toggleEffects: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggleTheme: () => {},
  customCursor: true,
  toggleCustomCursor: () => {},
  sound: true,
  toggleSound: () => {},
  effects: true,
  toggleEffects: () => {},
});

export function useThemeControl() {
  return useContext(ThemeContext);
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#050f2e" : "#17479f");
}

function applyCursorPreference(enabled: boolean) {
  document.documentElement.dataset.royaleonCursor = enabled ? "on" : "off";
}

function readSavedTheme(): Theme {
  try {
    return window.localStorage.getItem("royaleon-theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

const CURSOR_KEY = "royaleon-custom-cursor";
const SOUND_KEY = "royaleon-sound";
const EFFECTS_KEY = "royaleon-battle-effects";

/** Battle feedback is on until the player switches it off. */
function readSwitch(key: string): boolean {
  try {
    return window.localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}

function saveSwitch(key: string, enabled: boolean) {
  try {
    window.localStorage.setItem(key, enabled ? "on" : "off");
  } catch {
    // Keep the preference in memory for this session.
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [customCursor, setCustomCursor] = useState<boolean>(true);
  const [sound, setSound] = useState(true);
  const [effects, setEffects] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // The head bootstrap applies the saved theme before paint. Read that exact
    // value so the button label and the rendered palette cannot disagree.
    const bootstrapped = document.documentElement.dataset.theme;
    const next: Theme = bootstrapped === "light" ? "light" : readSavedTheme();
    const nextCursor = readSwitch(CURSOR_KEY);
    applyTheme(next);
    applyCursorPreference(nextCursor);
    setTheme(next);
    setCustomCursor(nextCursor);
    setSound(readSwitch(SOUND_KEY));
    setEffects(readSwitch(EFFECTS_KEY));
    setReady(true);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.effects = effects ? "on" : "off";
  }, [effects]);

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
    saveSwitch(CURSOR_KEY, next);
  }

  function toggleSound() {
    setSound(!sound);
    saveSwitch(SOUND_KEY, !sound);
  }

  function toggleEffects() {
    setEffects(!effects);
    saveSwitch(EFFECTS_KEY, !effects);
  }

  useEffect(() => {
    function syncFromOtherTab(event: StorageEvent) {
      if (event.key === "royaleon-theme") {
        const next: Theme = event.newValue === "light" ? "light" : "dark";
        applyTheme(next);
        setTheme(next);
      } else if (event.key === CURSOR_KEY) {
        const next = event.newValue !== "off";
        applyCursorPreference(next);
        setCustomCursor(next);
      } else if (event.key === SOUND_KEY) {
        setSound(event.newValue !== "off");
      } else if (event.key === EFFECTS_KEY) {
        setEffects(event.newValue !== "off");
      }
    }
    window.addEventListener("storage", syncFromOtherTab);
    return () => window.removeEventListener("storage", syncFromOtherTab);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, customCursor, toggleCustomCursor, sound, toggleSound, effects, toggleEffects }}>
      {children}
      {ready && (
        <>
          <button
            type="button"
            className="ri-theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "light" ? "Switch to Night arena theme" : "Switch to Day arena theme"}
            aria-pressed={theme === "dark"}
            title={theme === "light" ? "Night arena" : "Day arena"}
          >
            {theme === "light" ? <Moon size={22} /> : <Sun size={22} />}
            <span>{theme === "light" ? "Night arena" : "Day arena"}</span>
          </button>
          <button
            type="button"
            className="ri-theme-toggle ri-sound-toggle"
            onClick={toggleSound}
            aria-label="Sound effects"
            aria-pressed={sound}
            title={sound ? "Sound on" : "Sound off"}
          >
            {sound ? <SoundOn size={26} /> : <SoundOff size={26} />}
          </button>
          <ArenaFeedback sound={sound} effects={effects} />
        </>
      )}
    </ThemeContext.Provider>
  );
}
