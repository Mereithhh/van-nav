import { useEffect, useRef, useState } from "react";
import { applyTheme, decodeTheme, initTheme, ThemeMode } from "../../utils/theme";
import "./index.css";

interface DarkSwitchProps {
  showGithub: boolean;
  defaultTheme?: string;
  hideThemeSwitch?: boolean;
  disableTimeBasedTheme?: boolean;
}

const DarkSwitch = ({
  showGithub,
  defaultTheme,
  hideThemeSwitch = false,
  disableTimeBasedTheme = false,
}: DarkSwitchProps) => {
  const [theme, setTheme] = useState<ThemeMode>(() => initTheme(defaultTheme));
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Sync with server defaultTheme if user has not manually picked a theme yet
  useEffect(() => {
    if (!localStorage.getItem("theme") && defaultTheme) {
      if (defaultTheme === "dark" || defaultTheme === "light" || defaultTheme === "auto") {
        setTheme(defaultTheme);
      }
    }
  }, [defaultTheme]);

  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const applyCurrent = (src: string) => {
      const realTheme = decodeTheme(theme, disableTimeBasedTheme);
      applyTheme(realTheme, src, true);
    };

    applyCurrent("setTheme");

    if (theme === "auto") {
      if (!disableTimeBasedTheme) {
        timerRef.current = setInterval(() => applyCurrent("autoThemeTimer"), 60000);
      }
      const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
      const onMediaChange = () => applyCurrent("prefersColorScheme");
      if (mq) {
        if (mq.addEventListener) {
          mq.addEventListener("change", onMediaChange);
        } else if (mq.addListener) {
          mq.addListener(onMediaChange);
        }
      }
      return () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (mq) {
          if (mq.removeEventListener) {
            mq.removeEventListener("change", onMediaChange);
          } else if (mq.removeListener) {
            mq.removeListener(onMediaChange);
          }
        }
      };
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [theme, disableTimeBasedTheme]);

  if (hideThemeSwitch) {
    return null;
  }

  const lightIcon = (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="currentColor" aria-label="light icon" width={20} height={20}>
      <path d="M952 552h-80a40 40 0 0 1 0-80h80a40 40 0 0 1 0 80zM801.88 280.08a41 41 0 0 1-57.96-57.96l57.96-58a41.04 41.04 0 0 1 58 58l-58 57.96zM512 752a240 240 0 1 1 0-480 240 240 0 0 1 0 480zm0-560a40 40 0 0 1-40-40V72a40 40 0 0 1 80 0v80a40 40 0 0 1-40 40zm-289.88 88.08-58-57.96a41.04 41.04 0 0 1 58-58l57.96 58a41.04 41.04 0 0 1-57.96 57.96zM192 512a40 40 0 0 1-40 40H72a40 40 0 0 1 0-80h80a40 40 0 0 1 40 40zm30.12 231.92a41 41 0 0 1 57.96 57.96l-57.96 58a41.04 41.04 0 0 1-58-58l58-57.96zM512 832a40 40 0 0 1 40 40v80a40 40 0 0 1-80 0v-80a40 40 0 0 1 40-40zm289.88-88.08 58 57.96a41.04 41.04 0 0 1-58 58l-57.96-58a41 41 0 0 1 57.96-57.96z" />
    </svg>
  );
  const darkIcon = (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="currentColor" aria-label="dark icon" width={20} height={20}>
      <path d="M524.8 938.667h-4.267a439.893 439.893 0 0 1-313.173-134.4 446.293 446.293 0 0 1-11.093-597.334A432.213 432.213 0 0 1 366.933 90.027a42.667 42.667 0 0 1 45.227 9.386 42.667 42.667 0 0 1 10.24 42.667 358.4 358.4 0 0 0 82.773 375.893 361.387 361.387 0 0 0 376.747 82.774 42.667 42.667 0 0 1 54.187 55.04 433.493 433.493 0 0 1-99.84 154.88 438.613 438.613 0 0 1-311.467 128z" />
    </svg>
  );
  const autoIcon = (
    <svg xmlns="http://www.w3.org/2000/svg" width={20} height={20} viewBox="0 0 1024 1024" fill="currentColor" aria-label="auto icon">
      <path d="M512 992C246.92 992 32 777.08 32 512S246.92 32 512 32s480 214.92 480 480-214.92 480-480 480zm0-840c-198.78 0-360 161.22-360 360 0 198.84 161.22 360 360 360s360-161.16 360-360c0-198.78-161.22-360-360-360zm0 660V212c165.72 0 300 134.34 300 300 0 165.72-134.28 300-300 300z" />
    </svg>
  );

  const handleSwitch = () => {
    const next: ThemeMode = theme === "light" ? "dark" : theme === "dark" ? "auto" : "light";
    localStorage.setItem("theme", next);
    setTheme(next);
  };

  return (
    <div
      className={`theme-switch-box ${showGithub ? "" : "hide-github"}`}
      onClick={handleSwitch}
      title={`切换主题（当前：${theme === "light" ? "浅色" : theme === "dark" ? "深色" : "自动"}）`}
    >
      {theme === "light" ? lightIcon : theme === "dark" ? darkIcon : autoIcon}
    </div>
  );
};

export default DarkSwitch;
