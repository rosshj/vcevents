"use client";

import Link from "next/link";
import { ChevronRight } from "@/components/nucleo";
import { dayOfMonth, monthShort } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Small uppercase label that heads a list or card ("COMING UP"). */
export function SectionLabel({
  children,
  className,
  inCard = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** Inside a card: no side inset, no bottom margin of its own. */
  inCard?: boolean;
}) {
  return (
    <h2
      className={cn(
        "text-xs font-bold uppercase tracking-[0.06em] text-ink-2",
        inCard ? "m-0" : "mb-2 ml-1",
        className
      )}
    >
      {children}
    </h2>
  );
}

/** A stack of separate tiles, 6px apart — no divider lines. */
export function Tiles({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-1.5", className)}>{children}</div>;
}

const TILE =
  "flex min-h-[72px] items-center gap-3 rounded-[20px] bg-card px-4 py-2.5 text-left";

export function Tile({
  children,
  href,
  onClick,
  className,
  style,
}: {
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const cls = cn(
    TILE,
    (href || onClick) && "transition-[filter] hover:brightness-110",
    className
  );
  if (href)
    return (
      <Link href={href} className={cls} style={style}>
        {children}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls} style={style}>
        {children}
      </button>
    );
  return (
    <div className={cls} style={style}>
      {children}
    </div>
  );
}

/** One-line primary text that fills the row. */
export function TileTitle({ children }: { children: React.ReactNode }) {
  return (
    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
      {children}
    </span>
  );
}

/** Two-line text block: title + quiet second line. */
export function TileText({
  title,
  sub,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="truncate text-[15px] font-semibold text-ink">{title}</span>
      {sub && <span className="truncate text-xs text-ink-2">{sub}</span>}
    </span>
  );
}

/** Right-hand meta ("Sep 11", "+80"). */
export function TileMeta({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("shrink-0 text-[13px] font-semibold text-ink-2", className)}>
      {children}
    </span>
  );
}

export function TileChevron() {
  return <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" />;
}

/** iOS-calendar style date tile. */
export function DateTile({ date, muted }: { date: string; muted?: boolean }) {
  return (
    <span className="flex h-[46px] w-11 shrink-0 flex-col items-center justify-center rounded-[14px] bg-raised">
      <span
        className={cn(
          "text-[9.5px] font-extrabold tracking-[0.1em]",
          muted ? "text-ink-3" : "text-[var(--date-month)]"
        )}
      >
        {monthShort(date)}
      </span>
      <span
        className={cn(
          "text-lg font-black leading-[1.1]",
          muted ? "text-ink-2" : "text-ink"
        )}
      >
        {dayOfMonth(date)}
      </span>
    </span>
  );
}

/** Pulsing "live" dot. */
export function LiveDot({ size = 8, on = true }: { size?: number; on?: boolean }) {
  return (
    <span
      className="relative inline-flex shrink-0"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {on && (
        <span className="absolute inset-0 animate-ping rounded-full bg-live-dot opacity-60" />
      )}
      <span
        className={cn(
          "relative inline-flex h-full w-full rounded-full",
          on ? "bg-live-dot" : "bg-ink-3"
        )}
      />
    </span>
  );
}

/** A content card on the page (radius 26). */
export function Panel({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={cn("flex flex-col gap-3 rounded-[26px] bg-card px-[18px] py-4", className)}
      style={style}
    >
      {children}
    </div>
  );
}

/**
 * The screen's one bottom action, pinned 28px from the bottom (Save
 * points, Copy names). Render a <BottomActionSpacer/> at the end of the
 * page so the last row can scroll clear of it.
 */
export function BottomAction({ children }: { children: React.ReactNode }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-7 z-30">
      <div className="pointer-events-auto mx-auto w-full max-w-md px-4">{children}</div>
    </div>
  );
}

export function BottomActionSpacer() {
  return <div aria-hidden className="h-[72px]" />;
}

export const BIG_BUTTON =
  "flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-prim text-base font-bold text-prim-fg transition-transform active:scale-[0.98] disabled:opacity-60 [&_svg]:h-[18px] [&_svg]:w-[18px]";
