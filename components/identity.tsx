"use client";

import { HouseCrest } from "@/components/house-crest";
import { houseVars } from "@/lib/config";
import type { House } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The one identity block for every place a single student is the subject:
 * scanner verdicts, the student card, the pass. Crest, "<HOUSE> HOUSE" in
 * the house tint, name, grade.
 */
export function StudentIdentity({
  name,
  grade,
  house,
  crestSize = 76,
  onDark = false,
  paleLabel = false,
  labelClassName,
  gradeClassName,
  className,
}: {
  name: string;
  grade: number;
  house: House | undefined;
  crestSize?: number;
  /** On a dark or house-coloured surface: the tint reads in either mode. */
  onDark?: boolean;
  /** Palest tint for the house label (on the house-coloured pass page). */
  paleLabel?: boolean;
  labelClassName?: string;
  gradeClassName?: string;
  className?: string;
}) {
  return (
    <div
      className={cn("flex flex-col items-center text-center", className)}
      style={houseVars(house?.color)}
    >
      <HouseCrest house={house} size={crestSize} />
      <p
        className={cn(
          "mt-2.5 text-xs font-bold uppercase tracking-[0.18em]",
          paleLabel
            ? "text-[var(--house-pale)]"
            : onDark
              ? "text-house-tint"
              : "text-house",
          labelClassName
        )}
      >
        {house?.name ?? "No"} House
      </p>
      <p
        className={cn(
          "mt-1 text-[28px] font-black leading-[1.1] tracking-[-0.02em]",
          onDark ? "text-white" : "text-ink"
        )}
      >
        {name}
      </p>
      <p
        className={cn(
          "mt-1 text-[15px] font-semibold",
          onDark ? "text-[#a8a29e]" : "text-ink-2",
          gradeClassName
        )}
      >
        Grade {grade}
      </p>
    </div>
  );
}
