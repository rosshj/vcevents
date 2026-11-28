"use client";

import { useSession } from "@/components/session-provider";
import { cn } from "@/lib/utils";

/**
 * House filter chips. The row bleeds to both screen edges (negative side
 * margins equal to the page gutter, matching padding back) so chips scroll
 * off the edge instead of being clipped at the gutter. Chips stay neutral;
 * the house shows only as a dot.
 */
export function HouseFilter({
  value,
  onChange,
  className,
}: {
  value: string | null;
  onChange: (houseId: string | null) => void;
  className?: string;
}) {
  const { houses } = useSession();
  if (houses.length === 0) return null;
  const chip =
    "flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-[13px] text-[13px] font-semibold transition-colors";
  return (
    <div
      role="radiogroup"
      aria-label="Filter by house"
      className={cn(
        "no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4",
        className
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={value === null}
        onClick={() => onChange(null)}
        className={cn(
          chip,
          value === null
            ? "bg-prim text-prim-fg"
            : "bg-card text-ink-soft hover:bg-raised"
        )}
      >
        All
      </button>
      {houses.map((h) => {
        const active = value === h.id;
        return (
          <button
            key={h.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(active ? null : h.id)}
            className={cn(
              chip,
              active
                ? "bg-prim text-prim-fg"
                : "bg-card text-ink-soft hover:bg-raised"
            )}
          >
            <span
              aria-hidden
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: h.color }}
            />
            {h.name}
          </button>
        );
      })}
    </div>
  );
}
