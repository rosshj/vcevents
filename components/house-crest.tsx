"use client";

import { CREST_IDS, houseShades } from "@/lib/config";
import type { House } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * A house's crest. The four founding houses ship artwork in public/crests;
 * houses created in the app get a plain shield in their colour with their
 * initials, so every house has *a* crest wherever one is shown.
 */
export function HouseCrest({
  house,
  size,
  className,
  style,
}: {
  house: Pick<House, "id" | "name" | "color"> | undefined;
  size: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (!house) {
    return (
      <span
        aria-hidden
        className={cn("inline-block shrink-0", className)}
        style={{ width: size, height: size, ...style }}
      />
    );
  }
  if (CREST_IDS.has(house.id)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/crests/${house.id}.svg`}
        alt={`${house.name} crest`}
        width={size}
        height={size}
        className={cn("shrink-0 select-none", className)}
        style={{ width: size, height: size, ...style }}
        draggable={false}
      />
    );
  }
  const s = houseShades(house.color);
  const initials = house.name.trim().slice(0, 2).toUpperCase() || "?";
  return (
    <svg
      role="img"
      aria-label={`${house.name} crest`}
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      style={style}
    >
      <path
        d="M24 3 41 8.5v13.2c0 10.2-6.8 18.6-17 23.3C13.8 40.3 7 31.9 7 21.7V8.5L24 3Z"
        fill={s.base}
        stroke={s.deep}
        strokeWidth="2"
      />
      <text
        x="24"
        y="29"
        textAnchor="middle"
        fontSize="14"
        fontWeight="900"
        fill={s.ink === s.base ? "#ffffff" : s.deep}
        fontFamily="var(--font-geist-sans), system-ui, sans-serif"
      >
        {initials}
      </text>
    </svg>
  );
}
