/** Google's "iCal 형식의 공개/비공개 주소". Anything else is refused, so the server never fetches an address of someone's choosing. */
const GOOGLE_FEED = /^\/calendar\/ical\/[^/]+\/(?:public|private-[A-Za-z0-9]+)\/(?:basic|full)\.ics$/;

export function googleFeedUrl(value: string): string | null {
  try {
    const url = new URL(value.trim().replace(/^webcal:/i, "https:"));
    const google = url.protocol === "https:" && url.host === "calendar.google.com" && !url.username && !url.password;
    return google && GOOGLE_FEED.test(url.pathname) ? `https://calendar.google.com${url.pathname}` : null;
  } catch {
    return null;
  }
}
