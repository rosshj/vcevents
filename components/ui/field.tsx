"use client";

import { cn } from "@/lib/utils";

/** Labeled form field with an optional hint line — the app's form pattern. */
export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block text-[13px] font-semibold text-ink-2"
      >
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  sub?: string;
}

/** Segmented control on the page-colour track (mock: Grade picker). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  columns = options.length,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: SegmentedOption<T>[];
  columns?: number;
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="grid gap-1 rounded-2xl bg-well p-1"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex min-h-[38px] flex-col items-center justify-center rounded-xl px-2 py-1.5 text-center transition-colors",
            value === o.value ? "bg-prim" : "hover:bg-raised/60"
          )}
        >
          <span
            className={cn(
              "flex items-center justify-center gap-1.5 text-sm",
              value === o.value ? "font-bold text-prim-fg" : "font-semibold text-ink-2"
            )}
          >
            {o.label}
          </span>
          {o.sub && (
            <span
              className={cn(
                "block text-[11px]",
                value === o.value ? "text-prim-fg/70" : "text-ink-3"
              )}
            >
              {o.sub}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
