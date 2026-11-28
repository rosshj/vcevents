"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string | number | null> {
  value: T;
  label: string;
}

/**
 * Sliding segmented control (Scan / Search). The active chip slides
 * between options on a spring. The `dark` variant sits on the scanner's
 * black surface. Scrolls horizontally inside the
 * track when the options don't fit the screen.
 */
export function SlidingSegmented<T extends string | number | null>({
  options,
  value,
  onChange,
  label,
  variant = "light",
  className,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group. */
  label: string;
  variant?: "light" | "dark";
  className?: string;
}) {
  const id = useId();
  const dark = variant === "dark";
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "flex gap-1 overflow-x-auto rounded-2xl p-1",
        dark ? "bg-white/[0.08]" : "bg-card",
        className
      )}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={String(opt.value ?? "all")}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative h-10 flex-1 whitespace-nowrap rounded-xl px-3 text-center text-sm transition-colors",
              active
                ? cn("font-bold", dark ? "text-[#0c0a09]" : "text-prim-fg")
                : dark
                  ? "font-semibold text-[#a8a29e] hover:bg-white/10"
                  : "font-semibold text-ink-2 hover:bg-raised/60"
            )}
          >
            {active && (
              <motion.span
                layoutId={`${id}-active`}
                className={cn(
                  "absolute inset-0 rounded-xl",
                  dark ? "bg-[#e7e5e4]" : "bg-prim"
                )}
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
