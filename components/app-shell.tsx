"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarDays,
  ChartBar,
  Check,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Plus,
  QrCode,
  Sparkles,
  Trophy,
  Users,
  X,
} from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import {
  PageHeaderContext,
  TOP_CONTROL,
  type PageHeader,
} from "@/components/page-header";
import { HouseCrest } from "@/components/house-crest";
import { ScannerSheet } from "@/components/scanner-sheet";
import { SheetDepthOutlet } from "@/components/ui/sheet";
import { APP_NAME, houseShades, houseVars } from "@/lib/config";
import { ROLE_LABELS } from "@/lib/permissions";
import { applyThemePref, readThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Other routes that belong to this section. */
  also?: string[];
}

function navFor(role: Role): NavItem[] {
  const houses: NavItem = {
    href: "/leaderboard",
    label: "Houses",
    icon: Trophy,
    also: ["/houses"],
  };
  switch (role) {
    case "student":
      return [
        { href: "/pass", label: "Pass", icon: QrCode },
        { href: "/points", label: "My points", icon: Sparkles },
        houses,
      ];
    case "house_director":
      return [
        { href: "/events", label: "Events", icon: CalendarDays },
        { href: "/students", label: "Students", icon: Users },
        houses,
        { href: "/reports", label: "Reports", icon: ChartBar },
      ];
    default:
      return [
        { href: "/events", label: "Events", icon: CalendarDays },
        { href: "/students", label: "Students", icon: Users },
        houses,
      ];
  }
}

function isActive(item: NavItem, pathname: string) {
  return [item.href, ...(item.also ?? [])].some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

/**
 * Two-line menu glyph drawn to match Nucleo Core outline (2px, square
 * caps). The Nucleo set in assets/nucleo has no menu icon.
 */
function MenuGlyph({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
    >
      <path d="M3 8H21" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
      <path d="M3 16H21" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { session, currentStudent, currentStaff, houseById, signOut } =
    useSession();
  const pathname = usePathname();
  const [pageHeader, setPageHeader] = useState<PageHeader | null>(null);
  const headerCtx = useMemo(() => ({ set: setPageHeader }), []);
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Standalone launch quirk: iOS sizes the layout viewport too short until
  // the first scroll gesture. The page often isn't scrollable at rest, so a
  // plain scrollTo is a no-op — make it scrollable for one invisible frame,
  // nudge, and restore. Runs twice in case the first fires too early.
  useEffect(() => {
    if (!window.matchMedia("(display-mode: standalone)").matches) return;
    const nudge = () => {
      const body = document.body;
      const prevMinHeight = body.style.minHeight;
      body.style.minHeight = "calc(100vh + 2px)";
      window.scrollTo(0, 1);
      requestAnimationFrame(() => {
        window.scrollTo(0, 0);
        body.style.minHeight = prevMinHeight;
      });
    };
    nudge();
    const t = setTimeout(nudge, 400);
    return () => clearTimeout(t);
  }, []);

  // A forced theme set by the inline script runs before Next has written
  // the theme-color metas; re-apply once they exist.
  useEffect(() => {
    applyThemePref(readThemePref());
  }, []);

  const closeMenu = useCallback((restoreFocus = true) => {
    setMenuOpen(false);
    if (restoreFocus) requestAnimationFrame(() => toggleRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [menuOpen, closeMenu]);

  const nav = navFor(session.role);
  const detail = Boolean(pageHeader?.backHref);
  const bare = Boolean(pageHeader?.bare);

  // The scanner's docked bar shows on section screens and on event detail
  // (where it's the scan control); other detail screens keep a clean stage.
  const isEventDetail = /^\/events\/[^/]+$/.test(pathname);
  const showOperatingBar = !detail || isEventDetail;

  // Who's signed in, for the menu's account block.
  const accountHouse = currentStaff
    ? currentStaff.houseId
      ? houseById(currentStaff.houseId)
      : undefined
    : currentStudent
      ? houseById(currentStudent.houseId)
      : undefined;
  const accountName =
    currentStaff?.name ??
    (currentStudent
      ? `${currentStudent.firstName} ${currentStudent.lastName}`
      : "Not signed in");
  const accountRole =
    session.role === "student"
      ? currentStudent
        ? `Grade ${currentStudent.grade}`
        : ROLE_LABELS.student
      : ROLE_LABELS[session.role];

  return (
    <PageHeaderContext.Provider value={headerCtx}>
      {/* Black stage behind the page: visible only while a sheet scales the
          page back (the depth effect); fully covered at rest. The top
          controls, menu and scanner bar live OUTSIDE the outlet — a
          transformed ancestor would re-anchor their fixed positioning to
          the page instead of the viewport. */}
      <div className="bg-black">
        <SheetDepthOutlet>
          <div className="flex min-h-dvh flex-col bg-page">
            {pageHeader && !bare && (
              <TopBar header={pageHeader} />
            )}
            <main
              className={cn(
                "flex-1",
                bare ? "pb-0" : "pb-[calc(32px+var(--dock-lift,0px))]",
                // No registered header (loading, gated screens): still clear
                // the pinned menu toggle.
                !pageHeader && "pt-[calc(var(--sat)+64px)]"
              )}
            >
              {children}
            </main>
          </div>
        </SheetDepthOutlet>
      </div>

      {/* Keeps scrolled content out from under the status bar in the
          home-screen app (0px tall in a browser tab). */}
      {!bare && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[var(--sat)] bg-page"
        />
      )}

      {/* Pinned top controls: identical position on every screen. */}
      <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--sat)+10px)] z-40">
        <div className="mx-auto flex w-full max-w-md items-center justify-between px-4">
          {detail && pageHeader?.backHref ? (
            <Link
              href={pageHeader.backHref}
              aria-label="Back"
              className={cn(TOP_CONTROL, "pointer-events-auto")}
            >
              <ChevronLeft className="h-5 w-5" />
            </Link>
          ) : (
            <span />
          )}
          {detail ? (
            pageHeader?.actions ? (
              <div className="pointer-events-auto flex items-center gap-2">
                {pageHeader.actions}
              </div>
            ) : (
              <span />
            )
          ) : (
            <button
              ref={toggleRef}
              type="button"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              aria-controls="app-menu"
              onClick={() => setMenuOpen(true)}
              className={cn(
                TOP_CONTROL,
                "pointer-events-auto",
                bare && "bg-white/10 text-white hover:bg-white/20"
              )}
            >
              <MenuGlyph className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              key="menu-scrim"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => closeMenu()}
              className="fixed inset-0 z-[55] bg-[var(--scrim)]"
            />
            <motion.div
              key="menu-panel"
              id="app-menu"
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
              initial={{ opacity: 0, scale: 0.94, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -4, transition: { duration: 0.14 } }}
              transition={{ type: "spring", stiffness: 520, damping: 38 }}
              style={{ transformOrigin: "calc(100% - 38px) 22px" }}
              className="fixed inset-x-0 top-[calc(var(--sat)+2px)] z-[56] mx-auto w-full max-w-md px-2"
            >
              <div
                className="flex flex-col gap-3.5 rounded-[30px] bg-card p-2 pb-3.5"
                style={{ boxShadow: "var(--float-shadow)" }}
              >
                <div className="flex h-11 items-center justify-between pl-3">
                  <span className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-2">
                    {APP_NAME}
                  </span>
                  <button
                    ref={closeRef}
                    type="button"
                    aria-label="Close menu"
                    onClick={() => closeMenu()}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-raised text-ink transition-colors hover:bg-raised-2"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <nav aria-label="Sections" className="flex flex-col gap-[2px]">
                  {nav.map((item) => {
                    const active = isActive(item, pathname);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => closeMenu(false)}
                        className={cn(
                          "flex h-14 items-center gap-3.5 rounded-[18px] px-4 text-[17px] text-ink transition-colors",
                          active
                            ? "bg-raised font-extrabold"
                            : "font-semibold hover:bg-raised/60"
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-[22px] w-[22px] shrink-0",
                            active ? "text-ink" : "text-ink-2"
                          )}
                        />
                        <span className="flex-1">{item.label}</span>
                        {active && <Check className="h-[18px] w-[18px] text-ink-2" />}
                      </Link>
                    );
                  })}
                </nav>

                <section
                  aria-label="Your account"
                  className="flex flex-col gap-3.5 rounded-3xl p-4"
                  style={{
                    ...houseVars(accountHouse?.color),
                    background: accountHouse
                      ? houseShades(accountHouse.color).deep
                      : "#292524",
                  }}
                >
                  <div className="flex items-center gap-3.5">
                    {accountHouse && (
                      <HouseCrest
                        house={accountHouse}
                        size={60}
                        style={{ margin: "-4px -2px" }}
                      />
                    )}
                    <div className="flex min-w-0 flex-col gap-[3px]">
                      {accountHouse && (
                        <span className="text-house-tint text-[11px] font-bold uppercase tracking-[0.18em]">
                          {accountHouse.name} House
                        </span>
                      )}
                      <span className="truncate text-[19px] font-black tracking-[-0.01em] text-white">
                        {accountName}
                      </span>
                      <span className="text-[13px] text-white/70">{accountRole}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href="/dev"
                      onClick={() => closeMenu(false)}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.12] text-sm font-bold text-white transition-colors hover:bg-white/20"
                    >
                      Account
                      <ChevronRight className="h-3.5 w-3.5 [--nucleo-stroke-width:2.2]" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-white/[0.06] px-4 text-sm font-bold text-white/75 transition-colors hover:bg-white/10"
                    >
                      <LogOut className="h-[15px] w-[15px]" />
                      Sign out
                    </button>
                  </div>
                </section>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <ScannerSheet showBar={showOperatingBar} />
    </PageHeaderContext.Provider>
  );
}

/** The in-flow header; its controls are drawn pinned by AppShell. */
function TopBar({ header }: { header: PageHeader }) {
  if (header.backHref) {
    return (
      <header className="mx-auto flex w-full max-w-md items-start gap-3 px-4 pb-3 pt-[calc(var(--sat)+10px)]">
        {/* Room for the pinned back button. */}
        <span aria-hidden className="h-11 w-11 shrink-0" />
        <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5">
          {header.subtitle && (
            <p className="truncate text-xs font-semibold text-ink-2">
              {header.subtitle}
            </p>
          )}
          <h1
            className={cn(
              "text-[22px] font-black leading-[1.15] tracking-[-0.02em] text-ink",
              header.hideTitle && "sr-only"
            )}
          >
            {header.title}
          </h1>
        </div>
        {header.actions && <span aria-hidden className="h-11 w-11 shrink-0" />}
      </header>
    );
  }
  return (
    <header className="mx-auto w-full max-w-md pb-3.5 pl-5 pr-4 pt-[calc(var(--sat)+10px)]">
      <div className="flex h-11 items-center gap-2.5 pr-14">
        <h1 className="truncate text-[26px] font-black leading-none tracking-[-0.02em] text-ink">
          {header.title}
        </h1>
        {header.onAdd && (
          <button
            type="button"
            aria-label={header.addLabel ?? "Add"}
            onClick={header.onAdd}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            <Plus className="h-4 w-4 [--nucleo-stroke-width:2.2]" />
          </button>
        )}
      </div>
      {header.subtitle && (
        <p className="mt-0.5 text-sm text-ink-2">{header.subtitle}</p>
      )}
    </header>
  );
}
