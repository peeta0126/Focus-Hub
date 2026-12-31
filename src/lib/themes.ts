/** Themes with a character and hand-drawn shapes. Colors and drawings live in src/app/themes.css and public/assets/themes. */
export const CHARACTER_THEMES = [
  { id: "cloud", name: "구름", color: "#D9ECFD", font: "Jua" },
  { id: "bunny", name: "토끼", color: "#FFDDE6", font: "Dongle:wght@700" },
  { id: "frog", name: "개구리", color: "#D3EFD0", font: "Gaegu:wght@700" },
] as const;

export type CharacterThemeId = (typeof CHARACTER_THEMES)[number]["id"];
export type ThemePreference = CharacterThemeId | "dark" | "light" | "system";

export const DEFAULT_THEME: ThemePreference = "cloud";
export const THEME_STORAGE_KEY = "focus-hub-theme";
/** The theme the dark-mode button goes back to. */
export const DAY_THEME_STORAGE_KEY = "focus-hub-day-theme";

export function isCharacterTheme(value: string | null): value is CharacterThemeId {
  return CHARACTER_THEMES.some((theme) => theme.id === value);
}

/**
 * Puts a theme on the page. Character themes are light themes with `data-character` on top.
 * It also runs as an inline script before the first paint, so it must not use anything outside its body.
 */
function applyToDocument(preference: string, characters: readonly { id: string; color: string; font: string }[]) {
  const root = document.documentElement;
  const character = characters.find((theme) => theme.id === preference);
  const dark = !character && (preference === "dark" || (preference === "system" && matchMedia("(prefers-color-scheme: dark)").matches));
  root.dataset.theme = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
  if (character) root.dataset.character = character.id;
  else delete root.dataset.character;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", character ? character.color : dark ? "#0c1018" : "#f6f8f6");
  // Only the chosen theme's fonts are downloaded.
  if (character && !document.getElementById(`theme-font-${character.id}`)) {
    const link = document.createElement("link");
    link.id = `theme-font-${character.id}`;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${character.font}&family=Gowun+Dodum&display=swap`;
    document.head.appendChild(link);
  }
}

export function applyTheme(preference: ThemePreference) {
  applyToDocument(preference, CHARACTER_THEMES);
}

/** Inline script for <head>: applies the saved theme before the first paint. */
export const themeScript = `(function(){var apply=${applyToDocument.toString()};var saved=null;try{saved=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}apply(saved||${JSON.stringify(DEFAULT_THEME)},${JSON.stringify(CHARACTER_THEMES)})})()`;

export function readTheme(): ThemePreference {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  return isCharacterTheme(saved) || saved === "dark" || saved === "light" || saved === "system" ? saved : DEFAULT_THEME;
}
