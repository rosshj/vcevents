"use client";

import { createContext, useContext, useEffect } from "react";

/**
 * What a screen asks the shell to draw at the top. Two variants share one
 * geometry so the controls never move between screens:
 *
 * - Section (no `backHref`): the section title, an optional subdued "+"
 *   right after it, and the menu toggle pinned top-right.
 * - Detail (`backHref`): a round back button pinned top-left, the title
 *   beside it with `subtitle` as a small line above, and `actions`
 *   (round icon buttons) pinned top-right in the menu toggle's place.
 *
 * `bare` screens (the pass) draw no header at all — only the menu toggle.
 */
export interface PageHeader {
  title: string;
  /** Set → detail variant. */
  backHref?: string;
  /** Section: line under the title. Detail: small line above it. */
  subtitle?: React.ReactNode;
  /** Detail only: round buttons on the right (memoize at the call site). */
  actions?: React.ReactNode;
  /** Section only: the "+" after the title. */
  onAdd?: () => void;
  /** Accessible name for the "+", e.g. "New event". */
  addLabel?: string;
  /** Detail only: keep the back button but draw no title (house page). */
  hideTitle?: boolean;
  /** No header: just the menu toggle, for full-bleed screens. */
  bare?: boolean;
}

export const PageHeaderContext = createContext<{
  set: (h: PageHeader | null) => void;
} | null>(null);

/**
 * Registers the app header for this screen. Cleans up on unmount.
 * Memoize `subtitle` / `actions` nodes at the call site.
 */
export function usePageChrome(header: PageHeader) {
  const ctx = useContext(PageHeaderContext);
  const set = ctx?.set;
  const { title, backHref, subtitle, actions, onAdd, addLabel, hideTitle, bare } =
    header;
  useEffect(() => {
    if (!set) return;
    set({ title, backHref, subtitle, actions, onAdd, addLabel, hideTitle, bare });
    return () => set(null);
  }, [set, title, backHref, subtitle, actions, onAdd, addLabel, hideTitle, bare]);
}

/** Detail variant: back button + title. */
export function usePageHeader(
  title: string,
  backHref: string,
  opts?: {
    actions?: React.ReactNode;
    subtitle?: React.ReactNode;
    hideTitle?: boolean;
  }
) {
  usePageChrome({
    title,
    backHref,
    actions: opts?.actions,
    subtitle: opts?.subtitle,
    hideTitle: opts?.hideTitle,
  });
}

/** The 44px round control used in the top bar (back, edit, menu). */
export const TOP_CONTROL =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card text-ink transition-colors hover:bg-raised";
