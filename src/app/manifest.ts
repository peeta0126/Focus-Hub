import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Focus Hub",
    short_name: "Focus Hub",
    description: "적으면 일정과 할 일로 나눠 담아주는 나만의 계획 공간",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#D9ECFD",
    theme_color: "#D9ECFD",
    lang: "ko-KR",
    categories: ["productivity", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
