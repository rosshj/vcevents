"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
} from "framer-motion";
import {
  CameraOff,
  Check,
  CheckDouble,
  QrCode,
  RefreshCw,
  Search,
  TriangleAlert,
  Undo2,
  X,
} from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { SlidingSegmented } from "@/components/sliding-segmented";
import { StudentIdentity } from "@/components/identity";
import {
  CheckInPill,
  HereMark,
  StudentGroup,
  StudentRow,
  studentMeta,
} from "@/components/student-row";
import { useThemeColor } from "@/components/use-theme-color";
import { canOperate } from "@/lib/permissions";
import { relativeTime } from "@/lib/format";
import { repo } from "@/lib/repo";
import { decodePassPayload } from "@/lib/qr";
import type { House, SchoolEvent, Student } from "@/lib/types";
import { useStudentSheet } from "@/components/student-sheet";
import { cn } from "@/lib/utils";
import {
  CHECKIN_MADE_EVENT,
  DATA_CHANGED_EVENT,
  type CheckinMadeDetail,
} from "@/lib/data-events";
import { houseShades } from "@/lib/config";

/**
 * The check-in sheet. Expanded, it handles every way of checking someone
 * in — the camera is one mode (Scan), name/number lookup the other
 * (Search). Minimized (tap or swipe the grabber down), the same black
 * surface tucks into a bar docked 28px from the bottom: live dot, event,
 * count, and a round QR button that brings the scanner back. On an event
 * detail page before operating starts, the bar shows idle ("Ready to
 * scan") and its button starts the session.
 *
 * The black surface is ONE persistent element whose box is driven by a
 * continuous `progress` motion value (0 = bar, 1 = sheet): pans scrub it
 * with the finger, releases and taps spring it. At rest it renders
 * CSS-anchored so sneaky iOS viewport resizes can't drift it.
 */

/** Geometry of the docked bar — the surface and its content layer share it. */
const BAR_GEOM = "left-4 right-4 bottom-7 mx-auto h-[68px] max-w-md";

/** Height the docked bar claims above the screen bottom, plus a 12px gap. */
const DOCK_LIFT = "80px";

/**
 * The expanded sheet is a phone-width column: full-bleed on phones, a
 * centered 480px column on desktop instead of a viewport-wide camera.
 */
const SHEET_MAX_W = 480;
const SHEET_GEOM = "inset-y-0 left-0 right-0 mx-auto w-full max-w-[480px]";

const RESULT_CAP = 60;

/** Camera panel backdrop before the video paints (and behind verdicts). */
const CAMERA_BG =
  "radial-gradient(70% 45% at 28% 18%, rgba(96,84,72,0.5), rgba(96,84,72,0) 70%), radial-gradient(55% 55% at 78% 78%, rgba(48,42,38,0.8), rgba(48,42,38,0) 70%), linear-gradient(180deg, #1a1715 0%, #0f0d0c 100%)";

/** Neutral verdict panel; confirmed/already-in panels mix in the house. */
const PANEL = "#171412";

type ScanMode = "scan" | "search";

interface ScannerContextValue {
  expanded: boolean;
  mode: ScanMode;
  setMode: (mode: ScanMode) => void;
  expand: (mode?: ScanMode) => void;
  collapse: () => void;
  /** Event a detail page offers for scanning before operating starts. */
  prospectEventId: string | null;
  setProspect: (eventId: string | null) => void;
}

const ScannerContext = createContext<ScannerContextValue | null>(null);

export function useScanner(): ScannerContextValue {
  const ctx = useContext(ScannerContext);
  if (!ctx) throw new Error("useScanner must be used within ScannerProvider");
  return ctx;
}

export function ScannerProvider({ children }: { children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<ScanMode>("scan");
  const [prospectEventId, setProspect] = useState<string | null>(null);
  const expand = useCallback((m: ScanMode = "scan") => {
    setMode(m);
    setExpanded(true);
  }, []);
  const collapse = useCallback(() => setExpanded(false), []);
  const value = useMemo(
    () => ({
      expanded,
      mode,
      setMode,
      expand,
      collapse,
      prospectEventId,
      setProspect,
    }),
    [expanded, mode, expand, collapse, prospectEventId]
  );
  return (
    <ScannerContext.Provider value={value}>{children}</ScannerContext.Provider>
  );
}

type Overlay =
  | { kind: "success"; student: Student }
  | { kind: "duplicate"; student: Student; at: string }
  | { kind: "unknown"; code: string };

/** Shown in the footer for a moment after an undo. */
interface UndoNotice {
  name: string;
  at: number;
}

interface LastCheckin {
  student: Student;
  at: number;
  eventId: string;
  /** So the pill can undo exactly this check-in. */
  checkinId: string;
}

/** Footer pills: quick, with a slight settle — not a wobble. */
const FOOTER_SPRING = {
  type: "spring",
  stiffness: 520,
  damping: 22,
  mass: 0.9,
} as const;

/** Short feedback tones so operators don't have to look at the screen. */
function beep(kind: Overlay["kind"]) {
  try {
    const w = window as Window & { __vcAudio?: AudioContext };
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    const ctx = (w.__vcAudio ??= new Ctor());
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value =
      kind === "success" ? 880 : kind === "duplicate" ? 520 : 220;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch {
    // Audio is a nicety; never let it break scanning.
  }
}

export function ScannerSheet({ showBar }: { showBar: boolean }) {
  const { expanded, mode, setMode, expand, collapse, prospectEventId } =
    useScanner();
  const { ready, session, setActiveEventId } = useSession();
  // The shown event: the one being operated, else a detail page's
  // prospect.
  const [activeOp, setActiveOp] = useState<{
    event: SchoolEvent;
    operating: boolean;
  } | null>(null);
  // Keyed to their event so counts never carry over to the next one.
  const [tallyState, setTallyState] = useState<{
    eventId: string;
    count: number;
  } | null>(null);
  const [lastCheckin, setLastCheckin] = useState<LastCheckin | null>(null);
  const [undoNotice, setUndoNotice] = useState<UndoNotice | null>(null);

  const targetId = session.activeEventId ?? prospectEventId;

  // Resolve the shown event; clears when there's nothing to show or the
  // role loses operating rights.
  useEffect(() => {
    let cancelled = false;
    const operating = Boolean(session.activeEventId);
    const lookup =
      !ready || !targetId || !canOperate(session.role)
        ? Promise.resolve(null)
        : repo.getEvent(targetId);
    void lookup.then((e) => {
      if (cancelled) return;
      setActiveOp(e ? { event: e, operating } : null);
    });
    return () => {
      cancelled = true;
    };
  }, [ready, targetId, session.activeEventId, session.role]);

  const event = activeOp?.event ?? null;
  const operating = activeOp?.operating ?? false;

  // One live count shared by the sheet and the bar. Check-ins made
  // elsewhere (student card, search panel) announce themselves via
  // DATA_CHANGED_EVENT; camera scans bump it directly.
  useEffect(() => {
    if (!event) return;
    const refresh = () => {
      void repo
        .countCheckins(event.id)
        .then((count) => setTallyState({ eventId: event.id, count }));
    };
    refresh();
    window.addEventListener(DATA_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, refresh);
  }, [event]);

  const tally =
    event && tallyState?.eventId === event.id ? tallyState.count : null;
  const last =
    event && lastCheckin?.eventId === event.id ? lastCheckin : null;

  const eventId = event?.id ?? null;
  const onCheckin = useCallback(
    (student: Student, checkinId: string) => {
      setTallyState((s) => (s ? { ...s, count: s.count + 1 } : s));
      if (eventId)
        setLastCheckin({ student, at: Date.now(), eventId, checkinId });
      // Let live views (the events hub hero, event detail) refresh too.
      window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
    },
    [eventId]
  );

  // Undo the most recent check-in straight from the sheet — no need to
  // minimize and hunt for the row in the event's feed.
  // The confirmation stays inside the scanner's own footer: an app-wide
  // toast is a full-screen layer, and iOS Safari can paint it as a white
  // block over the live camera video.
  const undoLast = useCallback(async () => {
    if (!last) return;
    await repo.undoCheckin(last.checkinId);
    setTallyState((s) =>
      s ? { ...s, count: Math.max(0, s.count - 1) } : s
    );
    setLastCheckin(null);
    setUndoNotice({
      name: `${last.student.firstName} ${last.student.lastName}`,
      at: Date.now(),
    });
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
  }, [last]);

  useEffect(() => {
    if (!undoNotice) return;
    const t = setTimeout(() => setUndoNotice(null), 2500);
    return () => clearTimeout(t);
  }, [undoNotice]);

  // A check-in undone somewhere else (the student card) must take the
  // "last check-in" pill with it, or its Undo would point at nothing.
  useEffect(() => {
    if (!last) return;
    const verify = () => {
      void repo.listCheckins(last.eventId).then((checkins) => {
        if (!checkins.some((c) => c.id === last.checkinId)) {
          setLastCheckin((cur) =>
            cur?.checkinId === last.checkinId ? null : cur
          );
        }
      });
    };
    window.addEventListener(DATA_CHANGED_EVENT, verify);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, verify);
  }, [last]);

  const notice = undoNotice && !last ? undoNotice : null;

  // Check-ins made on the student card while the scanner is up land in
  // the scanner's footer (with Undo) instead of an app toast.
  useEffect(() => {
    if (!expanded || !eventId) return;
    const onMade = (e: Event) => {
      const { studentId, checkinId, eventId: evId } = (
        e as CustomEvent<CheckinMadeDetail>
      ).detail;
      if (evId !== eventId) return;
      e.preventDefault();
      void repo.getStudent(studentId).then((student) => {
        if (student)
          setLastCheckin({ student, at: Date.now(), eventId: evId, checkinId });
      });
    };
    window.addEventListener(CHECKIN_MADE_EVENT, onMade);
    return () => window.removeEventListener(CHECKIN_MADE_EVENT, onMade);
  }, [expanded, eventId]);

  const stop = () => {
    setActiveEventId(null);
    collapse();
  };

  // Opening an idle bar starts the operating session.
  const openSheet = () => {
    if (!operating && event) setActiveEventId(event.id);
    expand();
  };

  const visible = Boolean(event) && (expanded || showBar);
  const docked = visible && !expanded;

  // Lists and bottom-anchored furniture (the A–Z rail) clear the bar.
  useEffect(() => {
    const root = document.documentElement;
    if (docked) root.style.setProperty("--dock-lift", DOCK_LIFT);
    else root.style.removeProperty("--dock-lift");
    return () => {
      root.style.removeProperty("--dock-lift");
    };
  }, [docked]);

  return (
    <AnimatePresence>
      {visible && event && (
        <ScannerSurface
          key="scanner"
          event={event}
          expanded={expanded}
          operating={operating}
          mode={mode}
          onModeChange={setMode}
          tally={tally}
          lastCheckin={last}
          undoNotice={notice}
          onCheckin={onCheckin}
          onUndoLast={undoLast}
          onExpand={openSheet}
          onCollapse={collapse}
          onStop={stop}
        />
      )}
    </AnimatePresence>
  );
}

function ScannerThemeColor() {
  useThemeColor("#000000"); // the scanner surface
  return null;
}

const SPRING = { type: "spring", stiffness: 380, damping: 40 } as const;

interface SurfaceMetrics {
  barTop: number;
  barLeft: number;
  barWidth: number;
  barHeight: number;
  vw: number;
  vh: number;
}

function LiveDot({ on = true, size = 10 }: { on?: boolean; size?: number }) {
  return (
    <span
      className="relative inline-flex shrink-0"
      style={{ width: size, height: size }}
    >
      {on && (
        <span className="absolute inset-0 animate-ping rounded-full bg-[#34d399] opacity-60" />
      )}
      <span
        className={cn(
          "relative inline-flex h-full w-full rounded-full",
          on ? "bg-[#34d399]" : "bg-[#78716c]"
        )}
      />
    </span>
  );
}

/**
 * The persistent scanner UI: gesture wrapper + morphing surface + content
 * layers, mounted whenever there's something to show (sheet or bar).
 */
function ScannerSurface({
  event,
  expanded,
  operating,
  mode,
  onModeChange,
  tally,
  lastCheckin,
  undoNotice,
  onCheckin,
  onUndoLast,
  onExpand,
  onCollapse,
  onStop,
}: {
  event: SchoolEvent;
  expanded: boolean;
  operating: boolean;
  mode: ScanMode;
  onModeChange: (mode: ScanMode) => void;
  tally: number | null;
  lastCheckin: LastCheckin | null;
  undoNotice: UndoNotice | null;
  onCheckin: (student: Student, checkinId: string) => void;
  onUndoLast: () => void;
  onExpand: () => void;
  onCollapse: () => void;
  onStop: () => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef<SurfaceMetrics | null>(null);
  const [measured, setMeasured] = useState(false);
  const progress = useMotionValue(expanded ? 1 : 0);
  const panStart = useRef<number | null>(null);
  const panMoved = useRef(false);
  const expandedRef = useRef(expanded);
  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);

  // Measure the bar geometry (offset*, so entrance transforms don't skew
  // it) and the viewport. Only trusted for the DURATION of an interaction —
  // it's re-read right as each one starts, because iOS resizes the
  // viewport without telling anyone (see the nudge hack in AppShell). At
  // rest the surface is CSS-anchored instead, which can't drift.
  const readMetrics = useCallback(() => {
    const probe = probeRef.current;
    const wrapper = wrapperRef.current;
    if (!probe || !wrapper) return;
    metricsRef.current = {
      barTop: probe.offsetTop,
      barLeft: probe.offsetLeft,
      barWidth: probe.offsetWidth,
      barHeight: probe.offsetHeight,
      vw: wrapper.clientWidth,
      vh: wrapper.clientHeight,
    };
    progress.set(progress.get()); // recompute transforms with fresh metrics
  }, [progress]);

  useEffect(() => {
    const onMeasure = () => {
      readMetrics();
      setMeasured(true);
    };
    const raf = requestAnimationFrame(onMeasure);
    window.addEventListener("resize", onMeasure);
    // iOS reports some viewport changes only here, not on window resize.
    window.visualViewport?.addEventListener("resize", onMeasure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onMeasure);
      window.visualViewport?.removeEventListener("resize", onMeasure);
    };
  }, [readMetrics]);

  // Taps, buttons, and gesture releases flip `expanded`; the visual state
  // follows by springing progress to match — from wherever the finger
  // left it, so gestures hand off seamlessly.
  useEffect(() => {
    readMetrics();
    const controls = animate(progress, expanded ? 1 : 0, SPRING);
    return () => controls.stop();
  }, [expanded, progress, readMetrics]);

  // Post-drag clicks would re-trigger buttons under the finger; swallow
  // them in capture phase after any real pan.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const onClickCapture = (e: MouseEvent) => {
      if (panMoved.current) {
        e.preventDefault();
        e.stopPropagation();
        panMoved.current = false;
      }
    };
    el.addEventListener("click", onClickCapture, true);
    return () => el.removeEventListener("click", onClickCapture, true);
  }, []);

  // True whenever progress sits exactly at an endpoint — the surface then
  // renders CSS-anchored so a mid-flight iOS viewport resize can't leave
  // it hanging misaligned; the measured box takes over only in motion.
  const [resting, setResting] = useState(true);
  const restingRef = useRef(true);
  // The black canvas / status-bar tint applies only while the sheet
  // actually covers the screen — keyed to progress, not `expanded`, so
  // the page behind a still-growing surface keeps its own background,
  // and flips back the instant a collapse starts.
  const [covered, setCovered] = useState(expanded);
  const coveredRef = useRef(expanded);
  useMotionValueEvent(progress, "change", (p) => {
    const r = p <= 0 || p >= 1;
    if (r !== restingRef.current) {
      restingRef.current = r;
      setResting(r);
    }
    const c = p >= 1;
    if (c !== coveredRef.current) {
      coveredRef.current = c;
      setCovered(c);
    }
  });
  // Live context value (props freeze while this component animates out of
  // AnimatePresence): if the sheet is closing for any reason, restore the
  // page canvas right away instead of after the exit animation.
  const { expanded: liveExpanded } = useScanner();

  const m = metricsRef;
  const sheetRect = (mm: SurfaceMetrics) => {
    const width = Math.min(mm.vw, SHEET_MAX_W);
    return { width, left: (mm.vw - width) / 2 };
  };
  const top = useTransform(progress, (p) => (1 - p) * (m.current?.barTop ?? 0));
  const left = useTransform(progress, (p) => {
    const mm = m.current;
    if (!mm) return 0;
    return mm.barLeft + p * (sheetRect(mm).left - mm.barLeft);
  });
  const width = useTransform(progress, (p) => {
    const mm = m.current;
    if (!mm) return 0;
    return mm.barWidth + p * (sheetRect(mm).width - mm.barWidth);
  });
  const height = useTransform(progress, (p) => {
    const mm = m.current;
    return mm ? mm.barHeight + p * (mm.vh - mm.barHeight) : 0;
  });
  // Corners grow with the surface (native sheets keep device-radius
  // corners at full screen) rather than flattening out mid-morph.
  const radius = useTransform(progress, [0, 1], [24, 48]);
  // Content follows the surface's top edge; opacity hands over midway.
  const sheetY = useTransform(progress, (p) => (1 - p) * (m.current?.barTop ?? 0));
  const barY = useTransform(progress, (p) => -p * (m.current?.barTop ?? 0));
  const sheetContentOpacity = useTransform(progress, [0.55, 0.95], [0, 1]);
  const barContentOpacity = useTransform(progress, [0, 0.35], [1, 0]);

  return (
    <motion.div
      ref={wrapperRef}
      // Entering as the sheet: present from the bottom. Entering as the
      // bar (e.g. navigating to a section while operating): fade up.
      initial={expanded ? { y: "110%" } : { y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={
        expanded
          ? { y: "70%", opacity: 0, transition: { duration: 0.25 } }
          : { y: 24, opacity: 0, transition: { duration: 0.2 } }
      }
      transition={{ type: "spring", stiffness: 400, damping: 38 }}
      onTapStart={() => {
        panMoved.current = false;
      }}
      onPanStart={(e) => {
        // Scrollable regions (the search results) own their vertical
        // gesture; the sheet is dragged from anywhere else.
        if (
          (e.target as HTMLElement | null)?.closest?.("[data-scroll-region]")
        ) {
          panStart.current = null;
          return;
        }
        panMoved.current = false;
        readMetrics(); // fresh geometry the moment the finger takes over
        progress.stop();
        panStart.current = progress.get();
      }}
      onPan={(_, info) => {
        const mm = metricsRef.current;
        const start = panStart.current;
        if (!mm || start === null || mm.barTop <= 0) return;
        if (Math.abs(info.offset.y) > 8) panMoved.current = true;
        const p = start - info.offset.y / mm.barTop;
        progress.set(Math.min(1, Math.max(0, p)));
      }}
      onPanEnd={(_, info) => {
        if (panStart.current === null) return;
        panStart.current = null;
        const p = progress.get();
        const v = info.velocity.y;
        let target: boolean;
        if (v < -500) target = true;
        else if (v > 500) target = false;
        else target = expandedRef.current ? p > 0.8 : p > 0.2;
        if (target !== expandedRef.current) {
          if (target) onExpand();
          else onCollapse();
        } else {
          void animate(progress, target ? 1 : 0, SPRING);
        }
      }}
      data-dark-surface
      className="pointer-events-none fixed inset-0 z-50 text-[#f5f5f4]"
    >
      {covered && liveExpanded && <ScannerThemeColor />}

      {/* Invisible probe carrying the bar geometry, purely to measure. */}
      <div
        ref={probeRef}
        aria-hidden
        className={cn("pointer-events-none absolute opacity-0", BAR_GEOM)}
      />

      {measured && (
        <>
          {/* The morphing black surface — CSS-anchored at rest (immune to
              sneaky viewport resizes), measurement-driven while moving.
              The boxes coincide at the swap because metrics are re-read
              as each interaction starts. */}
          {resting ? (
            <div
              onClick={expanded ? undefined : onExpand}
              className={cn(
                "pointer-events-auto absolute touch-none bg-black",
                expanded
                  ? cn(SHEET_GEOM, "rounded-[48px]")
                  : cn(BAR_GEOM, "rounded-[24px]")
              )}
              style={{ boxShadow: "0 18px 44px -14px rgba(0,0,0,0.95)" }}
            />
          ) : (
            <motion.div
              style={{
                top,
                left,
                width,
                height,
                borderRadius: radius,
                boxShadow: "0 18px 44px -14px rgba(0,0,0,0.95)",
              }}
              className="pointer-events-auto absolute touch-none bg-black"
            />
          )}

          {/* Content layers ride the surface and crossfade over it. */}
          <AnimatePresence initial={false}>
            {expanded ? (
              <motion.div
                key="sheet-content"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.15 } }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                style={{ y: sheetY }}
                className={cn(
                  "pointer-events-auto absolute touch-none",
                  SHEET_GEOM
                )}
              >
                <motion.div
                  style={{ opacity: sheetContentOpacity }}
                  className="flex h-full min-h-0 flex-col"
                >
                  <SheetContent
                    event={event}
                    mode={mode}
                    onModeChange={onModeChange}
                    tally={tally}
                    lastCheckin={lastCheckin}
                    undoNotice={undoNotice}
                    onCheckin={onCheckin}
                    onUndoLast={onUndoLast}
                    onCollapse={onCollapse}
                    onStop={onStop}
                  />
                </motion.div>
              </motion.div>
            ) : (
              <motion.div
                key="bar-content"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.15 } }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                style={{ y: barY }}
                className={cn(
                  "pointer-events-auto absolute touch-none",
                  BAR_GEOM
                )}
              >
                <motion.div
                  style={{ opacity: barContentOpacity }}
                  onClick={onExpand}
                  className="flex h-full cursor-pointer items-center gap-3 pl-[18px] pr-2.5"
                >
                  <LiveDot on={operating} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-bold">
                      {event.name}
                    </span>
                    <span className="text-xs text-[#a8a29e]">
                      {operating ? (
                        <>
                          <span className="font-extrabold tabular-nums text-[#f5f5f4]">
                            {tally ?? "–"}
                          </span>{" "}
                          checked in
                        </>
                      ) : (
                        "Ready to scan"
                      )}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onExpand();
                    }}
                    aria-label={operating ? "Open scanner" : "Start scanning"}
                    className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full bg-[#10b981] text-[#022c22] transition-transform active:scale-95"
                  >
                    <QrCode className="h-6 w-6 [--nucleo-stroke-width:2.2]" />
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </motion.div>
  );
}

/** The expanded sheet: mode switch + camera or search + the count. */
function SheetContent({
  event,
  mode,
  onModeChange,
  tally,
  lastCheckin,
  undoNotice,
  onCheckin,
  onUndoLast,
  onCollapse,
  onStop,
}: {
  event: SchoolEvent;
  mode: ScanMode;
  onModeChange: (mode: ScanMode) => void;
  tally: number | null;
  lastCheckin: LastCheckin | null;
  undoNotice: UndoNotice | null;
  onCheckin: (student: Student, checkinId: string) => void;
  onUndoLast: () => void;
  onCollapse: () => void;
  onStop: () => void;
}) {
  const { session, houseById } = useSession();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraState, setCameraState] = useState<"starting" | "on" | "error">(
    "starting"
  );
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [confirmingStop, setConfirmingStop] = useState(false);

  const overlayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScan = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const eventRef = useRef(event);
  const operatorRef = useRef(session.staffId);
  useEffect(() => {
    eventRef.current = event;
    operatorRef.current = session.staffId;
  }, [event, session.staffId]);

  // The page behind the sheet must not scroll while it's up.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // The iOS keyboard shrinks the *visual* viewport but not the layout
  // viewport this fixed sheet is sized to — without compensation the
  // bottom of the search list hides behind the keyboard. Track the
  // overlap and give the content that much bottom padding, so the panel
  // compresses above the keyboard and the list stays fully scrollable.
  const [keyboardInset, setKeyboardInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () =>
      setKeyboardInset(
        Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      );
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  const showOverlay = useCallback((o: Overlay) => {
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    setOverlay(o);
    beep(o.kind);
    const ms = o.kind === "success" ? 2000 : o.kind === "duplicate" ? 2500 : 3500;
    overlayTimer.current = setTimeout(() => setOverlay(null), ms);
  }, []);

  const handleCode = useCallback(
    async (text: string) => {
      const ev = eventRef.current;
      if (!ev) return;
      const scannedAt = Date.now();
      // The camera re-reads the same code many times a second — debounce it,
      // but let a *different* code through immediately (line speed!).
      if (
        text === lastScan.current.text &&
        scannedAt - lastScan.current.at < 3000
      ) {
        return;
      }
      lastScan.current = { text, at: scannedAt };

      let student: Student | null = null;
      let method: "qr" | "id_scan" = "id_scan";
      const pass = decodePassPayload(text);
      if (pass) {
        method = "qr";
        student = await repo.getStudent(pass.sid);
      } else {
        const digits = text.trim();
        if (/^\d{6}$/.test(digits)) {
          student = await repo.findStudentByNumber(digits);
        }
      }

      if (!student) {
        showOverlay({ kind: "unknown", code: text.slice(0, 40) });
        return;
      }

      const result = await repo.createCheckin({
        eventId: ev.id,
        studentId: student.id,
        method,
        operatorId: operatorRef.current ?? "unknown",
      });
      if (result.status === "created") {
        onCheckin(student, result.checkin.id);
        showOverlay({ kind: "success", student });
      } else {
        showOverlay({
          kind: "duplicate",
          student,
          at: result.checkin.createdAt,
        });
      }
    },
    [showOverlay, onCheckin]
  );

  // Wedge scanners are keyboards: catch fast keystrokes ending in Enter
  // anywhere on the sheet, so ID guns work with no on-screen affordance.
  const keyBuffer = useRef({ text: "", at: 0 });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      const at = Date.now();
      if (at - keyBuffer.current.at > 500) keyBuffer.current.text = "";
      keyBuffer.current.at = at;
      if (e.key === "Enter") {
        const code = keyBuffer.current.text.trim();
        keyBuffer.current.text = "";
        if (code.length >= 4) void handleCode(code);
      } else if (e.key.length === 1) {
        keyBuffer.current.text += e.key;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleCode]);

  // Camera + continuous decode, Scan mode only — Search pauses it. We
  // acquire the stream ourselves instead of letting zxing do it: iOS
  // Safari only autoplays when muted/playsinline are real DOM attributes
  // set before play(), and React's props don't guarantee that — the
  // symptom is hanging on "Starting camera…" forever.
  useEffect(() => {
    if (mode !== "scan") return;
    const video = videoRef.current;
    if (!video) return;
    setCameraState("starting");
    video.setAttribute("autoplay", "");
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    let controls: IScannerControls | null = null;
    let stream: MediaStream | null = null;
    let cancelled = false;
    // If nothing has happened after 12s (e.g. an unanswered permission
    // prompt that was dismissed), surface the fallback UI.
    const watchdog = setTimeout(() => {
      if (!cancelled) {
        setCameraState((s) => (s === "starting" ? "error" : s));
      }
    }, 12000);
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.QR_CODE,
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
        ]);
        const reader = new BrowserMultiFormatReader(hints, {
          delayBetweenScanAttempts: 150,
        });
        controls = await reader.decodeFromStream(stream, video, (result) => {
          if (result) void handleCode(result.getText());
        });
        if (cancelled) {
          controls.stop();
          return;
        }
        setCameraState("on");
      } catch {
        if (!cancelled) setCameraState("error");
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(watchdog);
      controls?.stop();
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      if (overlayTimer.current) clearTimeout(overlayTimer.current);
    };
    // Key on the id, not the object: a background refetch or an event
    // edit must not tear down and restart the camera mid-line.
  }, [event.id, handleCode, cameraAttempt, mode]);

  // Mode changes always clear feedback: a success/duplicate overlay left
  // behind while in Search would greet the return to Scan stale, with no
  // timer to dismiss it.
  const changeMode = (m: ScanMode) => {
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    setOverlay(null);
    onModeChange(m);
  };
  const goSearch = () => changeMode("search");
  const dismissOverlay = () => {
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    setOverlay(null);
  };

  // While typing in Search, the footer yields its space to the results.
  const chromeYields = keyboardInset > 0 && mode === "search";
  // Scan and Search share the footer: the latest check-in with its Undo,
  // then a brief confirmation once it's undone.
  const showLastPill = Boolean(lastCheckin) && !overlay;
  const showNotice = !showLastPill && Boolean(undoNotice) && !overlay;
  const footerKey = showLastPill
    ? `last-${lastCheckin?.checkinId}`
    : showNotice
      ? `undo-${undoNotice?.at}`
      : null;

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col transition-[padding] duration-200"
      style={{ paddingBottom: keyboardInset + (chromeYields ? 12 : 0) }}
    >
      {/* The grabber IS the minimize control: tap it, or swipe the sheet
          down, to tuck the scanner back into its bar. */}
      <div className="flex shrink-0 justify-center pt-[calc(var(--sat)+4px)]">
        <button
          type="button"
          onClick={onCollapse}
          aria-label="Minimize scanner"
          className="flex h-[26px] w-40 items-center justify-center rounded-full"
        >
          <span
            aria-hidden
            className="block h-1.5 w-10 rounded-full bg-white/[0.22]"
          />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-2.5 pb-3 pl-5 pr-4">
        <p className="min-w-0 flex-1 truncate text-lg font-bold">{event.name}</p>
        <button
          type="button"
          onClick={() => setConfirmingStop(true)}
          aria-label="Stop scanning for this event"
          aria-haspopup="dialog"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.08] transition-colors hover:bg-white/15"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <SlidingSegmented<ScanMode>
        label="Check-in method"
        options={[
          { value: "scan", label: "Scan" },
          { value: "search", label: "Search" },
        ]}
        value={mode}
        onChange={changeMode}
        variant="dark"
        className="mx-4 mb-2.5 shrink-0"
      />

      {mode === "scan" ? (
        <div
          className="relative mx-4 min-h-0 flex-1 overflow-hidden rounded-3xl"
          style={{ background: CAMERA_BG }}
        >
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-cover"
            muted
            playsInline
          />
          {cameraState === "on" && !overlay && (
            <div className="pointer-events-none absolute inset-0">
              <span className="absolute left-5 top-5 h-14 w-14 rounded-tl-3xl border-l-4 border-t-4 border-white/[0.38]" />
              <span className="absolute right-5 top-5 h-14 w-14 rounded-tr-3xl border-r-4 border-t-4 border-white/[0.38]" />
              <span className="absolute bottom-5 left-5 h-14 w-14 rounded-bl-3xl border-b-4 border-l-4 border-white/[0.38]" />
              <span className="absolute bottom-5 right-5 h-14 w-14 rounded-br-3xl border-b-4 border-r-4 border-white/[0.38]" />
              <p className="absolute inset-x-0 bottom-7 text-center text-sm font-medium text-white/55">
                Point at a pass
              </p>
            </div>
          )}
          {cameraState === "starting" && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-white/55">
              Starting camera…
            </div>
          )}
          {cameraState === "error" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
              <CameraOff className="h-10 w-10 text-white/50" />
              <p className="font-semibold">Camera unavailable</p>
              <p className="text-sm text-white/60">
                Allow camera access, or switch to Search to check students in
                by name or number.
              </p>
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => setCameraAttempt((a) => a + 1)}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[13px] font-bold hover:bg-white/15"
                >
                  <RefreshCw className="h-4 w-4" />
                  Try again
                </button>
                <button
                  type="button"
                  onClick={goSearch}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-[#e7e5e4] px-3.5 text-[13px] font-bold text-[#0c0a09]"
                >
                  <Search className="h-4 w-4" />
                  Search instead
                </button>
              </div>
            </div>
          )}

          {/* Verdicts replace the camera view, clipped to the panel. */}
          <AnimatePresence>
            {overlay && (
              <ScanVerdict
                key={
                  overlay.kind === "unknown"
                    ? `unknown-${overlay.code}`
                    : `${overlay.kind}-${overlay.student.id}`
                }
                overlay={overlay}
                house={
                  overlay.kind !== "unknown"
                    ? houseById(overlay.student.houseId)
                    : undefined
                }
                onSearch={goSearch}
                onUndo={
                  overlay.kind === "success" &&
                  lastCheckin?.student.id === overlay.student.id
                    ? () => {
                        dismissOverlay();
                        onUndoLast();
                      }
                    : undefined
                }
                onDismiss={dismissOverlay}
              />
            )}
          </AnimatePresence>
        </div>
      ) : (
        <SearchPanel event={event} onCheckin={onCheckin} />
      )}

      <div
        className={cn(
          "flex shrink-0 flex-col items-center px-4 pt-3.5 pb-[max(34px,var(--sab))]",
          chromeYields && "hidden"
        )}
      >
        {/* The slot opens smoothly (so the list or camera above eases
            rather than jumps), and each pill springs in with a slight
            settle. Swapping check-in → undo notice crossfades in place. */}
        <AnimatePresence initial={false}>
          {footerKey && (
            <motion.div
              key="footer-slot"
              className="w-full"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{
                height: { duration: 0.32, ease: [0.32, 0.72, 0, 1] },
                opacity: { duration: 0.18 },
              }}
            >
              <div className="relative pb-2.5">
                <AnimatePresence mode="popLayout">
                  <motion.div
                    key={footerKey}
                    initial={{ opacity: 0, y: 18, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: -8,
                      scale: 0.97,
                      transition: { duration: 0.16 },
                    }}
                    transition={FOOTER_SPRING}
                    className="w-full"
                  >
                    {showNotice && undoNotice ? (
                      <div
                        role="status"
                        className="flex w-full items-center gap-2.5 rounded-full bg-[rgba(245,158,11,0.14)] py-2.5 pl-[18px] pr-4"
                      >
                        <Undo2 className="h-4 w-4 shrink-0 text-[#fcd34d] [--nucleo-stroke-width:2.2]" />
                        <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#fcd34d]">
                          Undid check-in for {undoNotice.name}
                        </span>
                      </div>
                    ) : lastCheckin ? (
                      <div className="flex w-full items-center gap-2.5 rounded-full bg-[rgba(52,211,153,0.12)] py-2.5 pl-[18px] pr-2.5">
                        <Check className="h-4 w-4 shrink-0 text-[#6ee7b7] [--nucleo-stroke-width:2.6]" />
                        <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#6ee7b7]">
                          {lastCheckin.student.firstName}{" "}
                          {lastCheckin.student.lastName}
                        </span>
                        <button
                          type="button"
                          onClick={onUndoLast}
                          aria-label={`Undo check-in for ${lastCheckin.student.firstName} ${lastCheckin.student.lastName}`}
                          className="flex h-[30px] shrink-0 items-center gap-1 rounded-full bg-[rgba(52,211,153,0.16)] px-3 text-xs font-bold text-[#a7f3d0] hover:bg-[rgba(52,211,153,0.24)]"
                        >
                          <Undo2 className="h-3.5 w-3.5 [--nucleo-stroke-width:2.2]" />
                          Undo
                        </button>
                      </div>
                    ) : null}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <p className="text-[15px] text-white/55">
          <span className="text-[22px] font-black tabular-nums text-[#f5f5f4]">
            {tally ?? "–"}
          </span>
          &nbsp; checked in
        </p>
      </div>

      <AnimatePresence>
        {confirmingStop && (
          <StopConfirm
            eventName={event.name}
            onCancel={() => setConfirmingStop(false)}
            onConfirm={() => {
              setConfirmingStop(false);
              onStop();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** Ending a session is deliberate: ask once, right under the X. */
function StopConfirm({
  eventName,
  onCancel,
  onConfirm,
}: {
  eventName: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <>
      <motion.div
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onCancel}
        className="absolute inset-0 z-10 rounded-[48px] bg-black/60"
      />
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="stop-title"
        aria-describedby="stop-desc"
        initial={{ opacity: 0, scale: 0.95, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
        transition={{ type: "spring", stiffness: 520, damping: 38 }}
        style={{ transformOrigin: "calc(100% - 22px) 0" }}
        className="absolute inset-x-4 top-[calc(var(--sat)+84px)] z-20 rounded-3xl bg-[#1c1917] p-5"
      >
        <p id="stop-title" className="text-lg font-black tracking-tight">
          Stop scanning?
        </p>
        <p id="stop-desc" className="mt-1 text-sm text-[#a8a29e]">
          Ends check-in for {eventName} on this device. Check-ins so far are
          kept, and you can start again from the event.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 flex-1 rounded-full bg-white/[0.08] text-sm font-bold hover:bg-white/15"
          >
            Keep scanning
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className="h-11 flex-1 rounded-full bg-[#dc2626] text-sm font-bold text-white hover:bg-[#b91c1c]"
          >
            Stop scanning
          </button>
        </div>
      </motion.div>
    </>
  );
}

/** Search mode: name/number lookup, living inside the sheet. */
function SearchPanel({
  event,
  onCheckin,
}: {
  event: SchoolEvent;
  onCheckin: (student: Student, checkinId: string) => void;
}) {
  const { session, houseById } = useSession();
  const { openStudent } = useStudentSheet();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Student[]>([]);
  const [here, setHere] = useState<Set<string>>(() => new Set());

  // Pre-mark rows for students already checked in to this event. Rebuilt
  // from scratch so statuses never carry over from a previous event.
  // Also rebuilt on every data change, so an undo (footer pill or student
  // card) puts the row's Check in button back.
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void repo.listCheckins(event.id).then((checkins) => {
        if (cancelled) return;
        setHere(new Set(checkins.map((c) => c.studentId)));
      });
    };
    load();
    window.addEventListener(DATA_CHANGED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(DATA_CHANGED_EVENT, load);
    };
  }, [event.id]);

  // Debounced: no point sorting the full roster on every keystroke.
  useEffect(() => {
    let cancelled = false;
    const run = () => {
      const search = !query.trim()
        ? Promise.resolve([])
        : repo.searchStudents(query);
      void search.then((r) => {
        if (!cancelled) setResults(r);
      });
    };
    const t = setTimeout(run, query.trim() ? 200 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const shown = results.slice(0, RESULT_CAP);

  // Fade the list's edges only where more rows hide beyond them.
  const listRef = useRef<HTMLDivElement>(null);
  const [fades, setFades] = useState({ top: false, bottom: false });
  const updateFades = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const top = el.scrollTop > 2;
    const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
    setFades((f) => (f.top === top && f.bottom === bottom ? f : { top, bottom }));
  }, []);
  useEffect(() => {
    updateFades();
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateFades);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [updateFades, shown.length]);

  const checkIn = async (student: Student) => {
    const result = await repo.createCheckin({
      eventId: event.id,
      studentId: student.id,
      method: "manual",
      operatorId: session.staffId ?? "unknown",
    });
    if (result.status === "created") {
      beep("success");
      onCheckin(student, result.checkin.id);
    } else {
      beep("duplicate");
    }
    setHere((prev) => new Set(prev).add(student.id));
  };

  return (
    <div className="mx-4 flex min-h-0 flex-1 flex-col gap-2">
      <label
        className={cn(
          "flex h-[46px] shrink-0 items-center gap-2.5 rounded-2xl px-3.5 transition-colors",
          query ? "bg-white/[0.12]" : "bg-[#1c1917]"
        )}
      >
        <Search
          className={cn(
            "h-[18px] w-[18px] shrink-0",
            query ? "text-[#a8a29e]" : "text-[#78716c]"
          )}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or number"
          aria-label="Search students"
          className="h-full min-w-0 flex-1 bg-transparent text-base text-[#f5f5f4] placeholder:text-[#78716c] focus:outline-none focus-visible:outline-none"
          autoFocus
        />
      </label>
      <div
        ref={listRef}
        data-scroll-region
        onScroll={updateFades}
        className="scroll-fade mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2"
        style={
          {
            "--fade-top": fades.top ? "28px" : "0px",
            "--fade-bottom": fades.bottom ? "36px" : "0px",
          } as React.CSSProperties
        }
      >
        {shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-white/50">
            {query.trim()
              ? "No students match."
              : "Type a name or student number."}
          </p>
        ) : (
          <>
            {results.length > RESULT_CAP && (
              <p className="px-1 pb-2 text-[11px] text-white/40">
                Showing first {RESULT_CAP} of {results.length} — keep typing.
              </p>
            )}
            <StudentGroup>
              {shown.map((s) => {
                const house = houseById(s.houseId);
                const name = `${s.firstName} ${s.lastName}`;
                return (
                  <StudentRow
                    key={s.id}
                    surface="scanner"
                    color={house?.color}
                    name={name}
                    meta={studentMeta(s.grade, house?.name)}
                    onClick={() => openStudent(s.id)}
                    rightInteractive
                    right={
                      here.has(s.id) ? (
                        <HereMark onScanner />
                      ) : (
                        <CheckInPill
                          onScanner
                          label={`Check in ${name}`}
                          onClick={() => void checkIn(s)}
                        />
                      )
                    }
                  />
                );
              })}
            </StudentGroup>
          </>
        )}
      </div>
    </div>
  );
}

/** Checked in / already in / unknown, replacing the camera view. */
function ScanVerdict({
  overlay,
  house,
  onSearch,
  onUndo,
  onDismiss,
}: {
  overlay: Overlay;
  house: House | undefined;
  onSearch: () => void;
  onUndo?: () => void;
  onDismiss: () => void;
}) {
  const motionProps = {
    initial: { opacity: 0, scale: 0.97 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, transition: { duration: 0.1 } },
    transition: { type: "spring", stiffness: 600, damping: 40 },
  } as const;

  if (overlay.kind === "unknown") {
    return (
      <motion.div
        {...motionProps}
        role="status"
        onClick={onDismiss}
        className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 rounded-3xl p-8 text-center"
        style={{ background: PANEL }}
      >
        <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[rgba(220,38,38,0.16)]">
          <TriangleAlert className="h-9 w-9 text-[#fca5a5] [--nucleo-stroke-width:2.4]" />
        </div>
        <p className="mt-1.5 text-[28px] font-black leading-[1.1] tracking-[-0.02em]">
          Not a VC pass
        </p>
        <p className="sr-only">Code not recognized: {overlay.code}</p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSearch();
          }}
          className="mt-3.5 inline-flex h-[42px] items-center gap-1.5 rounded-full bg-[#e7e5e4] px-3.5 text-[13px] font-bold text-[#0c0a09]"
        >
          <Search className="h-4 w-4 [--nucleo-stroke-width:2.4]" />
          Search by name
        </button>
      </motion.div>
    );
  }

  const { student } = overlay;
  const isDup = overlay.kind === "duplicate";
  const panel = house
    ? `color-mix(in srgb, ${PANEL} 86%, ${houseShades(house.color).src})`
    : PANEL;
  return (
    <motion.div
      {...motionProps}
      role="status"
      onClick={onDismiss}
      className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 rounded-3xl p-8 text-center"
      style={{ background: panel }}
    >
      {isDup ? (
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[rgba(245,158,11,0.16)] px-3.5 text-[13px] font-extrabold tracking-[0.02em] text-[#fcd34d]">
          <CheckDouble className="h-[15px] w-[15px] [--nucleo-stroke-width:2.4]" />
          Already checked in · {relativeTime(overlay.at)}
        </span>
      ) : (
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[rgba(16,185,129,0.16)] px-3.5 text-[13px] font-extrabold tracking-[0.02em] text-[#6ee7b7]">
          <Check className="h-[15px] w-[15px] [--nucleo-stroke-width:2.6]" />
          Checked in
        </span>
      )}
      <StudentIdentity
        className="mt-3.5"
        onDark
        name={`${student.firstName} ${student.lastName}`}
        grade={student.grade}
        house={house}
      />
      {onUndo && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUndo();
          }}
          className="mt-3.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.08] px-3.5 text-[13px] font-bold hover:bg-white/15"
        >
          <Undo2 className="h-[15px] w-[15px] [--nucleo-stroke-width:2.2]" />
          Undo
        </button>
      )}
    </motion.div>
  );
}
