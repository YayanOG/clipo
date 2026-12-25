import type { AccentColor, ThemeMode } from "../types/ipc";
import { ACCENT_ORDER } from "./palettes";

export const THEME_MODE_KEY = "clipo-theme-mode";
export const ACCENT_KEY = "clipo-accent";

const VALID_MODES: ThemeMode[] = ["light", "dark", "amoled", "system"];

export function isValidThemeMode(value: string | null): value is ThemeMode {
  return value !== null && VALID_MODES.includes(value as ThemeMode);
}

export function isValidAccentColor(value: string | null): value is AccentColor {
  return value !== null && ACCENT_ORDER.includes(value as AccentColor);
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveEffectiveScheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "amoled" || mode === "dark") return "dark";
  if (mode === "light") return "light";
  return getSystemPrefersDark() ? "dark" : "light";
}

export function readStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_MODE_KEY);
    if (isValidThemeMode(raw)) return raw;
  } catch {
    // Ignore storage access errors
  }
  return "system";
}

export function readStoredAccentColor(): AccentColor {
  try {
    const raw = localStorage.getItem(ACCENT_KEY);
    if (isValidAccentColor(raw)) return raw;
  } catch {
    // Ignore storage access errors
  }
  return "blue";
}

export function applyTheme(
  mode: ThemeMode,
  accent: AccentColor,
  persist = true
): void {
  const root = document.documentElement;
  root.dataset.themeMode = mode;
  root.dataset.accent = accent;

  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  const content =
    mode === "amoled" ? "dark" : mode === "system" ? "light dark" : mode;
  if (meta) {
    meta.content = content;
  }

  if (persist) {
    try {
      if (mode === "system") {
        localStorage.removeItem(THEME_MODE_KEY);
      } else {
        localStorage.setItem(THEME_MODE_KEY, mode);
      }
      localStorage.setItem(ACCENT_KEY, accent);
    } catch {
      // Ignore storage errors
    }
  }
}

export function getNextQuickThemeMode(current: ThemeMode): ThemeMode {
  if (current === "light") return "dark";
  if (current === "dark") return "amoled";
  if (current === "amoled") return "system";
  return getSystemPrefersDark() ? "light" : "dark";
}
