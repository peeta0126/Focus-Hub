import type { IconName } from "@/components/common/Icon";

/** Highlighter colors a category can have; the values are in globals.css under [data-hl]. */
export const HIGHLIGHTS = [
  { id: "blue", name: "파랑" },
  { id: "pink", name: "분홍" },
  { id: "red", name: "빨강" },
  { id: "orange", name: "주황" },
  { id: "yellow", name: "노랑" },
  { id: "green", name: "초록" },
  { id: "mint", name: "민트" },
  { id: "purple", name: "보라" },
  { id: "gray", name: "회색" },
] as const;
export type HighlightId = (typeof HIGHLIGHTS)[number]["id"];

export const LIBRARY_ICONS = ["bookmark", "code", "book", "note", "star", "heart", "film", "cart", "plane", "wallet"] as const satisfies readonly IconName[];
export type LibraryIcon = (typeof LIBRARY_ICONS)[number];

export interface Category { name: string; color: HighlightId }
export interface LibraryItem { id: string; name: string; icon: LibraryIcon }
export interface Preferences { categories: Category[]; library: LibraryItem[] }

export const CATEGORY_LIMIT = 15;
export const LIBRARY_LIMIT = 12;
export const NAME_LIMIT = 12;

/** Library pages with their own form. Taking one out of the menu keeps its records. */
export const BUILT_IN_LIBRARY: LibraryItem[] = [
  { id: "cs", name: "CS 학습", icon: "code" },
  { id: "resources", name: "자료 모음", icon: "bookmark" },
];

/** Accounts made from this day on start with the general library only; older ones keep the menu they know. */
const GENERAL_LIBRARY_SINCE = "2027-01-02";

export const DEFAULT_PREFERENCES: Preferences = {
  categories: [
    { name: "일정", color: "blue" },
    { name: "개인", color: "green" },
    { name: "과제", color: "orange" },
    { name: "시험", color: "pink" },
    { name: "몰입", color: "purple" },
  ],
  library: BUILT_IN_LIBRARY,
};

/** Key inside the account's user_metadata. It travels in the session cookie, so entries are short tuples. */
export const PREFERENCES_KEY = "focus_hub";

function rows(value: unknown): string[][] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((row): row is string[] => Array.isArray(row) && row.every((cell) => typeof cell === "string"));
}

export function readPreferences(metadata: unknown, createdAt?: string): Preferences {
  const saved = (metadata as Record<string, unknown> | null | undefined)?.[PREFERENCES_KEY] as { c?: unknown; l?: unknown } | undefined;
  const categories = rows(saved?.c)?.filter(([name]) => name).slice(0, CATEGORY_LIMIT)
    .map(([name, color]): Category => ({ name, color: HIGHLIGHTS.find((item) => item.id === color)?.id ?? "blue" }));
  const library = rows(saved?.l)?.filter(([id, name]) => id && name).slice(0, LIBRARY_LIMIT)
    .map(([id, name, icon]): LibraryItem => ({ id, name, icon: LIBRARY_ICONS.find((item) => item === icon) ?? "bookmark" }));
  return { categories: categories?.length ? categories : DEFAULT_PREFERENCES.categories, library: library ?? (createdAt && createdAt >= GENERAL_LIBRARY_SINCE ? BUILT_IN_LIBRARY.filter((item) => item.id !== "cs") : DEFAULT_PREFERENCES.library) };
}

export function packPreferences({ categories, library }: Preferences) {
  return { [PREFERENCES_KEY]: { c: categories.map((item) => [item.name, item.color]), l: library.map((item) => [item.id, item.name, item.icon]) } };
}

/** Color of a category, or undefined (the theme's own color) for one that is not in the list. */
export function categoryColor(categories: Category[], name: string): HighlightId | undefined {
  return categories.find((item) => item.name === name)?.color;
}

/** Category for a new item: the usual one while it exists, otherwise the first. */
export function defaultCategory(names: string[], usual: string): string {
  return names.includes(usual) ? usual : names[0] ?? usual;
}

/** Choices for a select. A value that is no longer in the list stays selectable. */
export function categoryChoices(categories: Category[], current?: string): string[] {
  const names = categories.map((item) => item.name);
  return current && !names.includes(current) ? [current, ...names] : names;
}

export function libraryHref(id: string) {
  return BUILT_IN_LIBRARY.some((item) => item.id === id) ? `/${id}` : `/library/${id}`;
}

/** Records of a page the person made live in `resources`, marked with this category. */
export const LIBRARY_CATEGORY_PREFIX = "library:";
export const libraryCategory = (id: string) => `${LIBRARY_CATEGORY_PREFIX}${id}`;
