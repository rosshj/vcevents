"use client";

import Link from "next/link";
import { Check } from "@/components/nucleo";
import { cn } from "@/lib/utils";

/**
 * Student rows, one component for every list of people: the directory,
 * filtered lists, the nudge lists, scanner search results. A list (or a
 * section of one) is a single rounded group of rows 2px apart — no
 * dividers, no chevrons, no student numbers.
 */
export function StudentGroup({
  children,
  tiles = false,
  className,
}: {
  children: React.ReactNode;
  /** Separate tiles 6px apart (activity feeds) instead of one group. */
  tiles?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col",
        tiles
          ? "gap-1.5 [&>*]:rounded-[20px]"
          : "gap-[2px] overflow-hidden rounded-[22px]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function StudentRow({
  color,
  name,
  meta,
  right,
  onClick,
  href,
  surface = "card",
  rightInteractive = false,
  className,
}: {
  /** House colour for the dot. */
  color?: string;
  name: React.ReactNode;
  /** "Grade N · House" line. */
  meta?: React.ReactNode;
  /** Optional status on the right: a Check in pill or ✓ Here. */
  right?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  /** The scanner's black surface uses a lighter translucent fill. */
  surface?: "card" | "scanner";
  /**
   * `right` holds its own button (undo): only the name area takes
   * `onClick`, so buttons never nest.
   */
  rightInteractive?: boolean;
  className?: string;
}) {
  const main = (
    <>
      <span
        aria-hidden
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: color ?? "#a8a29e" }}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "truncate text-[15px] font-semibold",
            surface === "scanner" ? "text-[#f5f5f4]" : "text-ink"
          )}
        >
          {name}
        </span>
        {meta && (
          <span
            className={cn(
              "truncate text-xs",
              surface === "scanner" ? "text-[#a8a29e]" : "text-ink-2"
            )}
          >
            {meta}
          </span>
        )}
      </span>
    </>
  );
  const body = (
    <>
      {main}
      {right}
    </>
  );
  const cls = cn(
    "flex w-full items-center gap-3 px-4 py-[11px] text-left",
    surface === "scanner" ? "bg-white/[0.07]" : "bg-card",
    (onClick || href) &&
      (surface === "scanner"
        ? "transition-colors hover:bg-white/10"
        : "transition-colors hover:bg-raised"),
    className
  );
  if (onClick && rightInteractive) {
    return (
      <div
        className={cn(
          cls,
          surface === "scanner" ? "hover:bg-white/[0.07]" : "hover:bg-card"
        )}
      >
        <button
          type="button"
          onClick={onClick}
          className="-my-[11px] -ml-4 flex min-w-0 flex-1 items-center gap-3 py-[11px] pl-4 text-left"
        >
          {main}
        </button>
        {right}
      </div>
    );
  }
  if (href) {
    return (
      <Link href={href} className={cls}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

/** Green "✓ Here": already checked in to the event in hand. */
export function HereMark({ onScanner = false }: { onScanner?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-[5px] text-[13px] font-bold",
        onScanner ? "text-[#6ee7b7]" : "text-live"
      )}
    >
      <Check className="h-3.5 w-3.5 [--nucleo-stroke-width:2.6]" />
      Here
    </span>
  );
}

/** The row's "Check in" pill. */
export function CheckInPill({
  onClick,
  label,
  onScanner = false,
}: {
  onClick: () => void;
  /** Accessible name, e.g. "Check in Liam Tremblay". */
  label?: string;
  onScanner?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "-my-0.5 -mr-1.5 h-9 shrink-0 rounded-full px-3.5 text-[13px] font-bold transition-transform active:scale-[0.97]",
        onScanner ? "bg-[#e7e5e4] text-[#0c0a09]" : "bg-prim text-prim-fg"
      )}
    >
      Check in
    </button>
  );
}

/** "Grade 9 · Limerick" (+ pending), the standard second line. */
export function studentMeta(
  grade: number,
  houseName: string | undefined,
  extra?: React.ReactNode
): React.ReactNode {
  return (
    <>
      Grade {grade}
      {houseName && <> · {houseName}</>}
      {extra}
    </>
  );
}
