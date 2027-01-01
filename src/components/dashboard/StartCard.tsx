"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

const DISMISSED_KEY = "focus-hub:start-card-closed:v1";
const CHANGED = "focus-hub:start-card-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

/** Three first steps for a new account. Gone once the first two are done or the person closes it. */
export function StartCard({ wrote, hasHabit }: { wrote: boolean; hasHabit: boolean }) {
  const closed = useSyncExternalStore(subscribe, () => localStorage.getItem(DISMISSED_KEY) === "1", () => true);
  if (closed || (wrote && hasHabit)) return null;
  const close = () => { localStorage.setItem(DISMISSED_KEY, "1"); window.dispatchEvent(new Event(CHANGED)); };
  return <section className="card card-pad start-card" aria-label="시작하기">
    <div className="card-header"><h2 className="card-title">이렇게 시작해보세요</h2><button type="button" className="card-action" onClick={close}>닫기</button></div>
    <ol>
      <li className={wrote ? "done" : ""}><strong>위 칸에 편하게 적기</strong><span>문장이나 카톡 공지를 넣고 정리를 누르면 일정과 할 일로 나눠줘요.</span></li>
      <li className={hasHabit ? "done" : ""}><strong><Link href="/habits">매일 할 습관 만들기</Link></strong><span>물 마시기처럼 작은 것부터 하나 만들어보세요.</span></li>
      <li><strong><Link href="/settings">화면 고르기</Link></strong><span>구름, 토끼, 개구리 중에서 마음에 드는 화면을 골라보세요.</span></li>
    </ol>
  </section>;
}
