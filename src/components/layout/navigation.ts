import type { IconName } from "@/components/common/Icon";

/** Fixed menu. The library below it is set up by each person (see src/lib/preferences.ts). */
export const primaryNavigation: { href: string; label: string; icon: IconName; group: string }[] = [
  { href: "/", label: "대시보드", icon: "home", group: "워크스페이스" },
  { href: "/tasks", label: "할 일", icon: "tasks", group: "워크스페이스" },
  { href: "/planner", label: "캘린더", icon: "calendar", group: "워크스페이스" },
  { href: "/goals", label: "목표", icon: "target", group: "성장과 기록" },
  { href: "/habits", label: "습관", icon: "habit", group: "성장과 기록" },
  { href: "/notes", label: "노트", icon: "note", group: "성장과 기록" },
];
