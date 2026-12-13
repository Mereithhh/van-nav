export type ThemeMode = "auto" | "light" | "dark";

export function decodeAuto(disableTimeBased = false) {
  const d = new Date().getHours();
  const night = !disableTimeBased && (d > 18 || d < 8);
  if (typeof window === "undefined") {
    return night ? "auto-dark" : "auto-light";
  }
  const prefersDark =
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (night || prefersDark) {
    return "auto-dark";
  }
  return "auto-light";
}

export const decodeTheme = (t: ThemeMode, disableTimeBased = false) => {
  if (t === "auto") {
    return decodeAuto(disableTimeBased);
  }
  return t;
};

export const applyTheme = (t: string, source: string, disableLog: boolean) => {
  const bodyEl = document.querySelector("body");
  if (!bodyEl) return;
  const isLight = t.includes("light");
  bodyEl.classList.toggle("dark-mode", !isLight);
  if (!disableLog) {
    console.log(`[Apply Theme][${source}] ${t}`);
  }
};

export const initTheme = (defaultTheme?: string): ThemeMode => {
  if (typeof localStorage === "undefined") {
    return (defaultTheme as ThemeMode) || "auto";
  }
  const stored = localStorage.getItem("theme");
  if (stored === "dark" || stored === "light" || stored === "auto") {
    return stored;
  }
  if (defaultTheme === "dark" || defaultTheme === "light" || defaultTheme === "auto") {
    return defaultTheme;
  }
  return "auto";
};
