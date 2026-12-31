"use client";

import { usePreferences } from "@/lib/usePreferences";

/** Page title of a library page: the name the person gave it. */
export function LibraryTitle({ id, fallback }: { id: string; fallback: string }) {
  const { library } = usePreferences();
  return <h1>{library.find((item) => item.id === id)?.name ?? fallback}</h1>;
}
