"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Icon } from "@/components/common/Icon";
import { applyTheme, CHARACTER_THEMES, DAY_THEME_STORAGE_KEY, DEFAULT_THEME, isCharacterTheme, readTheme, THEME_STORAGE_KEY, type ThemePreference } from "@/lib/themes";

const themeEvent = "focus-hub-theme-change";
const plainThemes = [["light", "라이트", "sun"], ["dark", "다크", "moon"], ["system", "시스템", "system"]] as const;

function subscribe(onChange: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const update = () => { applyTheme(readTheme()); onChange(); };
  window.addEventListener("storage", update);
  window.addEventListener(themeEvent, update);
  media.addEventListener("change", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(themeEvent, update);
    media.removeEventListener("change", update);
  };
}

function select(value: ThemePreference) {
  localStorage.setItem(THEME_STORAGE_KEY, value);
  if (value === "light" || isCharacterTheme(value)) localStorage.setItem(DAY_THEME_STORAGE_KEY, value);
  window.dispatchEvent(new Event(themeEvent));
}

function useTheme() {
  return useSyncExternalStore(subscribe, readTheme, () => DEFAULT_THEME);
}

/** One button that goes to dark mode and back to the theme used before. */
export function ThemeToggle() {
  const theme = useTheme();
  const dark = theme === "dark";
  const toggle = () => {
    if (!dark) { select("dark"); return; }
    const day = localStorage.getItem(DAY_THEME_STORAGE_KEY);
    select(day === "light" || isCharacterTheme(day) ? day : DEFAULT_THEME);
  };
  return <button type="button" className="icon-button theme-toggle" onClick={toggle} aria-label={dark ? "밝은 테마로 전환" : "다크 모드로 전환"}><Icon name={dark ? "moon" : "sun"} /></button>;
}

export function ThemePicker() {
  const theme = useTheme();
  // The picker shows every theme's lettering, so it needs their fonts too.
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${CHARACTER_THEMES.map((item) => `family=${item.font}`).join("&")}&text=${encodeURIComponent(CHARACTER_THEMES.map((item) => item.name).join(""))}&display=swap`;
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
  return <fieldset className="theme-picker">
    <legend>화면 테마</legend>
    <div className="theme-characters">{CHARACTER_THEMES.map(({ id, name }) => <button key={id} type="button" className="theme-character" data-preview={id} onClick={() => select(id)} aria-pressed={theme === id}><span className="theme-character-art" aria-hidden="true" /><span className="theme-character-name">{name}</span></button>)}</div>
    <div className="theme-options">{plainThemes.map(([id, name, icon]) => <button key={id} type="button" className={theme === id ? "active" : ""} onClick={() => select(id)} aria-pressed={theme === id}><Icon name={icon} /><span>{name}</span></button>)}</div>
  </fieldset>;
}
