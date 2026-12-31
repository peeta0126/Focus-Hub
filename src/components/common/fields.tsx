"use client";

import { useId, useState, type ChangeEvent, type ReactNode } from "react";
import { addDaysToDateString } from "@/lib/date";

export interface Choice { value: string; label: string; /** Highlighter color of a category. */ hl?: string }

/** A few options, all in view, picked with one tap. Without `onChange` it keeps its own state for a plain form. */
export function ChoiceField({ label, name, options, value, defaultValue, onChange }: { label: string; name?: string; options: Choice[]; value?: string; defaultValue?: string; onChange?: (value: string) => void }) {
  const id = useId();
  return <fieldset className="field choice-field"><legend>{label}</legend><div className="choices">{options.map((option) => <label key={option.value} className="choice" data-hl={option.hl}>
    <input type="radio" name={name ?? id} value={option.value} {...(value === undefined ? { defaultChecked: option.value === defaultValue } : { checked: option.value === value })} onChange={(event) => onChange?.(event.target.value)} />
    {option.hl && <i className="category-dot" aria-hidden="true" />}<span>{option.label}</span>
  </label>)}</div></fieldset>;
}

/** A date with the usual picks beside it. */
export function DateField({ label, value, onChange, picks }: { label: ReactNode; value: string; onChange: (value: string) => void; picks: { label: string; date: string }[] }) {
  const id = useId();
  return <div className="field-group">
    <div className="field"><label htmlFor={id}>{label}</label><input id={id} type="date" className="input" value={value} onChange={(event) => onChange(event.target.value)} /></div>
    <div className="choices">{picks.map((pick) => <button key={pick.label} type="button" className="choice" aria-pressed={value === pick.date} onClick={() => onChange(pick.date)}>{pick.label}</button>)}</div>
  </div>;
}

export function dayPicks(today: string) {
  return [{ label: "오늘", date: today }, { label: "내일", date: addDaysToDateString(today, 1) }, { label: "일주일 뒤", date: addDaysToDateString(today, 7) }];
}

/** A small count changed with − and +. */
export function StepperField({ label, name, unit, min, max, defaultValue }: { label: string; name: string; unit: string; min: number; max: number; defaultValue: number }) {
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const set = (next: number) => setValue(Math.min(max, Math.max(min, next)));
  return <div className="field stepper-field"><label htmlFor={id}>{label}</label><div className="stepper">
    <button type="button" aria-label="하나 줄이기" disabled={value <= min} onClick={() => set(value - 1)}>−</button>
    <input id={id} name={name} type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => set(Math.round(Number(event.target.value)) || min)} /><span>{unit}</span>
    <button type="button" aria-label="하나 늘리기" disabled={value >= max} onClick={() => set(value + 1)}>+</button>
  </div></div>;
}

/** Fields most entries do not need. Starts open when one of them already holds something. */
export function MoreFields({ label, filled, children }: { label: string; filled: boolean; children: ReactNode }) {
  const [initiallyOpen] = useState(filled);
  return <details className="more-fields" open={initiallyOpen}><summary>{label} 더 적기</summary><div className="form-grid">{children}</div></details>;
}
