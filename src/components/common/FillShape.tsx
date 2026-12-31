import type { CSSProperties } from "react";

/** A shape that fills up from the bottom: the theme's character, or a plain circle. `part` is 0 to 1. */
export function FillShape({ part }: { part: number }) {
  return <i className={part ? "fill-shape" : "fill-shape none"} style={{ "--empty": `${Math.round((1 - part) * 100)}%` } as CSSProperties} aria-hidden="true" />;
}

/** One shape per item, the finished ones filled. */
export function FillShapes({ done, total }: { done: number; total: number }) {
  return <div className="fill-shapes" role="img" aria-label={`${total}개 중 ${done}개 완료`}>{Array.from({ length: total }, (_, index) => <FillShape key={index} part={index < done ? 1 : 0} />)}</div>;
}
