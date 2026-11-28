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
import { AnimatePresence, motion } from "framer-motion";
import { Drawer } from "@base-ui/react/drawer";
import {
  CameraOff,
  Check,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
  TriangleAlert,
  Undo2,
} from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { GradeFilter, SlidingSegmented } from "@/components/grade-filter";
import { useThemeColor } from "@/components/use-theme-color";
import { canOperate } from "@/lib/permissions";
import { relativeTime } from "@/lib/format";
import { repo } from "@/lib/repo";
import { decodePassPayload } from "@/lib/qr";
import type { SchoolEvent, Student } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { DATA_CHANGED_EVENT } from "@/lib/data-events";
import { houseInk } from "@/lib/config";

/**
 * The check-in sheet. Expanded, it handles every way of checking someone
 * in — the camera is one mode (Scan), name/number lookup the other
 * (Search). Swiped down (or minimized), the same dark surface tucks into
 * a mini-bar docked above the tab bar — swipe the bar up to bring it
 * back. On an event detail page before operating starts, the bar shows
 * idle ("Ready to scan") and tapping it starts the session.
 *
 * On Base UI Drawer: a non-modal drawer with two snap points — the
 * docked bar and the full sheet. Swipes scrub between them and taps flip
 * `expanded`, which the snap point follows. Gestures never dismiss it;
 * `visible` alone decides whether it's mounted, so the bar is the floor.
 */

/**
 * Clearance under the docked bar: the tab bar and its bottom inset. The
 * bar sits this far up from the viewport's bottom edge.
 */
const BAR_CLEARANCE = "calc(max(env(safe-area-inset-bottom),1rem) + 4.6rem)";

/** Snap point used until the bar has been measured (56px bar + ~90px clearance). */
const BAR_SNAP_FALLBACK = 146;

/** Shared curve for the surface morph and the drawer's own travel. */
const EASE = "cubic-bezier(0.32,0.72,0,1)";

/** How long the drawer takes to travel between snap points. */
const TRAVEL_MS = 450;

/**
 * 0 at the docked bar, 1 at full height, read off the popup's own
 * position: the drawer publishes its translation as CSS variables, and
 * tan(atan2(y, x)) turns the two lengths into a plain ratio. Everything
 * that morphs — surface shape, colour, content crossfades — derives from
 * this, so it follows the finger mid-swipe and the drawer's own
 * transition when snapping.
 */
const PROGRESS_VARS = {
  "--ty": "calc(var(--drawer-snap-point-offset) + var(--drawer-swipe-movement-y))",
  "--p": "clamp(0, calc(1 - tan(atan2(var(--ty), var(--bar-offset)))), 1)",
} as React.CSSProperties;

/** Stays true for `ms` after `value` turns false — long enough to fade out. */
function useLinger(value: boolean, ms: number): boolean {
  const [linger, setLinger] = useState(value);
  // Adjusted during render, the documented pattern for deriving from a
  // changed prop; the effect only schedules the release.
  if (value && !linger) setLinger(true);
  useEffect(() => {
    if (value) return;
    const t = setTimeout(() => setLinger(false), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return linger;
}

const RESULT_CAP = 60;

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
  | { kind: "duplicate"; student: Student }
  | { kind: "unknown"; code: string };

interface LastCheckin {
  student: Student;
  at: number;
  eventId: string;
  /** So the pill can undo exactly this check-in. */
  checkinId: string;
}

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

function formatElapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

export function ScannerSheet({ showBar }: { showBar: boolean }) {
  const { expanded, mode, setMode, expand, collapse, prospectEventId } =
    useScanner();
  const { ready, session, setActiveEventId } = useSession();
  const { toast } = useToast();
  // The shown event: the one being operated, else a detail page's
  // prospect. `operating` and `startedAt` travel with it so the elapsed
  // clock starts when scanning does, not when the page was opened.
  const [activeOp, setActiveOp] = useState<{
    event: SchoolEvent;
    startedAt: number;
    operating: boolean;
  } | null>(null);
  // Keyed to their event so counts never carry over to the next one.
  const [tallyState, setTallyState] = useState<{
    eventId: string;
    count: number;
  } | null>(null);
  const [schoolSize, setSchoolSize] = useState<number | null>(null);
  const [lastCheckin, setLastCheckin] = useState<LastCheckin | null>(null);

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
      const at = Date.now();
      setActiveOp((prev) => {
        if (!e) return null;
        // Same event, same operating state (e.g. re-resolved after an
        // edit): keep the clock. Starting or switching resets it.
        if (prev && prev.event.id === e.id && prev.operating === operating)
          return { event: e, startedAt: prev.startedAt, operating };
        return { event: e, startedAt: at, operating };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [ready, targetId, session.activeEventId, session.role]);

  const event = activeOp?.event ?? null;
  const operating = activeOp?.operating ?? false;

  // One live count shared by the sheet and the mini-bar. Check-ins made
  // elsewhere (student sheet, search panel) announce themselves via
  // DATA_CHANGED_EVENT; camera scans bump it directly.
  useEffect(() => {
    if (!event) return;
    const refresh = () => {
      void repo
        .countCheckins(event.id)
        .then((count) => setTallyState({ eventId: event.id, count }));
      void repo.listStudents().then((all) => setSchoolSize(all.length));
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
  const undoLast = useCallback(async () => {
    if (!last) return;
    await repo.undoCheckin(last.checkinId);
    setTallyState((s) =>
      s ? { ...s, count: Math.max(0, s.count - 1) } : s
    );
    setLastCheckin(null);
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
    toast({
      message: `Undid check-in for ${last.student.firstName} ${last.student.lastName}`,
      tone: "warning",
    });
  }, [last, toast]);

  const stop = () => {
    setActiveEventId(null);
    collapse();
  };

  // Tapping/swiping an idle bar starts the operating session.
  const openSheet = () => {
    if (!operating && event) setActiveEventId(event.id);
    expand();
  };

  const visible = Boolean(event) && (expanded || showBar);

  // The last event shown outlives `event` by one exit animation, so the
  // bar doesn't blank the moment operating stops. (State adjusted during
  // render — React's pattern for deriving from a changed prop.)
  const [shownEvent, setShownEvent] = useState<SchoolEvent | null>(null);
  if (event && event !== shownEvent) setShownEvent(event);

  return (
    <ScannerDrawer
      open={visible}
      event={shownEvent}
      expanded={expanded}
      operating={operating}
      mode={mode}
      onModeChange={setMode}
      tally={tally}
      schoolSize={schoolSize}
      startedAt={activeOp?.startedAt ?? null}
      lastCheckin={last}
      onCheckin={onCheckin}
      onUndoLast={undoLast}
      onExpand={openSheet}
      onCollapse={collapse}
      onStop={stop}
    />
  );
}

function ScannerThemeColor() {
  useThemeColor("#0c0a09"); // matches bg-stone-950
  return null;
}

/**
 * The persistent scanner UI: a two-snap-point drawer whose popup is a
 * transparent, phone-width column. Inside it, one dark surface morphs
 * continuously between the docked pill and the full sheet as a function
 * of the popup's position (`--p`), and the bar/sheet content layers
 * crossfade over it on the same progress.
 */
function ScannerDrawer({
  open,
  event,
  expanded,
  operating,
  mode,
  onModeChange,
  tally,
  schoolSize,
  startedAt,
  lastCheckin,
  onCheckin,
  onUndoLast,
  onExpand,
  onCollapse,
  onStop,
}: {
  open: boolean;
  event: SchoolEvent | null;
  expanded: boolean;
  operating: boolean;
  mode: ScanMode;
  onModeChange: (mode: ScanMode) => void;
  tally: number | null;
  schoolSize: number | null;
  startedAt: number | null;
  lastCheckin: LastCheckin | null;
  onCheckin: (student: Student, checkinId: string) => void;
  onUndoLast: () => void;
  onExpand: () => void;
  onCollapse: () => void;
  onStop: () => void;
}) {
  // The docked snap point is "px visible from the bottom": the bar plus
  // its clearance. Measured from a probe outside the drawer (a transformed
  // popup would re-anchor a fixed probe), and re-read on viewport changes
  // — iOS reports some only on visualViewport.
  const probeRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState({ snap: BAR_SNAP_FALLBACK, top: 0 });
  const barSnap = bar.snap;
  const measure = useCallback(() => {
    const probe = probeRef.current;
    if (!probe) return;
    const top = probe.getBoundingClientRect().top;
    const px = window.innerHeight - top;
    if (px > 0) setBar({ snap: Math.round(px), top: Math.round(top) });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [measure]);
  const snapPoints = useMemo(() => [barSnap, 1], [barSnap]);

  // A swipe past the bar asks to dismiss. Base UI reports snap point
  // `null`, we refuse the close in onOpenChange, and it then restores the
  // pre-swipe snap point — which, after a flick from full height, is
  // "expanded". Treat the attempt as a collapse and swallow that restore.
  const dismissAttempt = useRef(false);
  const handleSnapPointChange = (point: Drawer.Root.SnapPoint | null) => {
    if (point === null) {
      dismissAttempt.current = true;
      onCollapse();
      return;
    }
    if (dismissAttempt.current) {
      dismissAttempt.current = false;
      if (point === 1) return;
    }
    if (point === 1) onExpand();
    else onCollapse();
  };

  // The sheet body outlives `expanded` by one fade so it doesn't vanish
  // from a still-full surface; the camera stops when it unmounts.
  const sheetMounted = useLinger(expanded, 150);

  return (
    <>
      {/* Invisible probe carrying the bar geometry, purely to measure. */}
      <div
        ref={probeRef}
        aria-hidden
        className="pointer-events-none fixed inset-x-4 h-14 opacity-0"
        style={{ bottom: BAR_CLEARANCE }}
      />
      {/* Its own provider: the app-level one drives the page's depth
          effect, and a docked bar isn't a reason to recede the page. */}
      <Drawer.Provider>
        <Drawer.Root
          open={open}
          modal={false}
          disablePointerDismissal
          swipeDirection="down"
          snapPoints={snapPoints}
          snapPoint={expanded ? 1 : barSnap}
          onSnapPointChange={handleSnapPointChange}
          onOpenChange={(next, details) => {
            // Swipes past the bar and Escape collapse rather than dismiss —
            // the docked bar is the floor. Only `open` unmounts the drawer.
            if (!next) {
              details.cancel();
              onCollapse();
            }
          }}
        >
          <Drawer.Portal>
            <Drawer.Viewport className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center">
              <Drawer.Popup
                initialFocus={false}
                finalFocus={false}
                render={(props, state) => {
                  // Mid-swipe every morphing property snaps to `--p` each
                  // frame; between snap points it eases on the drawer's
                  // own clock, so shape and travel stay in step.
                  const travel = state.swiping
                    ? "duration-0 delay-0"
                    : `duration-[${TRAVEL_MS}ms]`;
                  return (
                    <div
                      {...props}
                      data-dark-surface
                      style={{
                        ...props.style,
                        ...PROGRESS_VARS,
                        "--bar-offset": `${bar.top}px`,
                        // The popup's own height, for the sheet body's
                        // fixed-size box inside the growing surface.
                        "--popup-h": `${bar.top + bar.snap}px`,
                      } as React.CSSProperties}
                      className={cn(
                        "pointer-events-none relative h-full w-full max-w-[480px] text-white outline-none",
                        "[transform:translateY(calc(var(--drawer-snap-point-offset)+var(--drawer-swipe-movement-y)))]",
                        `transition-transform duration-[${TRAVEL_MS}ms] ease-[${EASE}]`,
                        "data-starting-style:[transform:translateY(100%)]",
                        "data-ending-style:[transform:translateY(100%)] data-ending-style:duration-300"
                      )}
                    >
                      {open && state.expanded && !state.swiping && (
                        <ScannerThemeColor />
                      )}
                      <Drawer.Title className="sr-only">Check-in</Drawer.Title>

                      {/* The dark surface: pill at --p 0, sheet at 1. Corners
                          grow with it (native sheets keep device-radius
                          corners at full screen) rather than flattening.
                          Both content layers live inside it, so whatever
                          size it has mid-transition is what clips them — no
                          second timeline to keep in step. */}
                      <div
                        className={cn(
                          "pointer-events-auto absolute top-0 overflow-hidden shadow-float touch-none",
                          `transition-[left,right,height,border-radius,background-color] ease-[${EASE}]`,
                          travel
                        )}
                        style={{
                          left: "calc(1rem * (1 - var(--p)))",
                          right: "calc(1rem * (1 - var(--p)))",
                          height: "calc(3.5rem + (100% - 3.5rem) * var(--p))",
                          borderRadius: "calc(20px + 28px * var(--p))",
                          backgroundColor:
                            "color-mix(in srgb, #0c0a09 calc(var(--p) * 100%), #1c1917)",
                        }}
                      >
                      {event && (
                        <>
                          {/* Sheet body: fades in over the last stretch of
                              the rise, lingers one fade after collapse. It's
                              laid out at the popup's full size throughout
                              (offset back by the pill's inset), so nothing
                              reflows as the surface grows around it. */}
                          {sheetMounted && (
                            <div
                              className={cn(
                                "absolute top-0 flex flex-col touch-none",
                                // Mounts at 0 (@starting-style) so the first
                                // paint transitions in rather than appearing.
                                "opacity-(--sheet-opacity) starting:opacity-0"
                              )}
                              style={{
                                "--sheet-opacity": expanded
                                  ? "clamp(0, calc((var(--p) - 0.55) / 0.4), 1)"
                                  : "0",
                                left: "calc(-1rem * (1 - var(--p)))",
                                width: "calc(100% + 2rem * (1 - var(--p)))",
                                height: "var(--popup-h)",
                                // The fade is delayed; the geometry never is.
                                transition: state.swiping
                                  ? "none"
                                  : expanded
                                    ? `opacity 200ms ${EASE} 250ms, left ${TRAVEL_MS}ms ${EASE}, width ${TRAVEL_MS}ms ${EASE}`
                                    : `opacity 150ms ${EASE}, left ${TRAVEL_MS}ms ${EASE}, width ${TRAVEL_MS}ms ${EASE}`,
                              } as React.CSSProperties}
                            >
                              <SheetContent
                                event={event}
                                mode={mode}
                                onModeChange={onModeChange}
                                tally={tally}
                                schoolSize={schoolSize}
                                startedAt={startedAt}
                                lastCheckin={lastCheckin}
                                onCheckin={onCheckin}
                                onUndoLast={onUndoLast}
                                onCollapse={onCollapse}
                              />
                            </div>
                          )}

                          {/* Bar label: gone by a third of the rise, back
                              once the pill has re-formed. Inert while the
                              sheet is up so it's out of the tab order. */}
                          <div
                            inert={expanded}
                            className={cn(
                              "absolute inset-x-0 top-0 flex h-14 items-center gap-2 pl-4 pr-2 touch-none",
                              expanded ? "pointer-events-none" : "pointer-events-auto",
                              `transition-opacity ease-[${EASE}]`,
                              state.swiping
                                ? "duration-0 delay-0"
                                : expanded
                                  ? "duration-150 delay-0"
                                  : "duration-150 delay-[280ms]"
                            )}
                            style={{
                              opacity: "clamp(0, calc(1 - var(--p) / 0.35), 1)",
                            }}
                          >
                            <button
                              onClick={onExpand}
                              aria-label={
                                operating ? "Expand scanner" : "Start scanning"
                              }
                              className="flex h-full min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              {operating ? (
                                <span className="relative flex h-2.5 w-2.5 shrink-0">
                                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                                </span>
                              ) : (
                                <span className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-stone-500" />
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold leading-tight">
                                  {event.name}
                                </span>
                                <span className="block text-[11px] leading-tight text-white/60">
                                  {operating
                                    ? `Scanning · ${tally ?? "–"} checked in`
                                    : "Ready to scan · tap to start"}
                                </span>
                              </span>
                              <ChevronUp className="h-4 w-4 shrink-0 text-white/50" />
                            </button>
                            {operating && (
                              <button
                                onClick={onStop}
                                aria-label="Stop operating this event"
                                className="shrink-0 rounded-full bg-white/10 px-4 py-2.5 text-xs font-bold hover:bg-white/20"
                              >
                                Stop
                              </button>
                            )}
                          </div>
                        </>
                      )}
                      </div>
                    </div>
                  );
                }}
              />
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      </Drawer.Provider>
    </>
  );
}

/** The expanded sheet: mode switch + camera or search + shared session UI. */
function SheetContent({
  event,
  mode,
  onModeChange,
  tally,
  schoolSize,
  startedAt,
  lastCheckin,
  onCheckin,
  onUndoLast,
  onCollapse,
}: {
  event: SchoolEvent;
  mode: ScanMode;
  onModeChange: (mode: ScanMode) => void;
  tally: number | null;
  schoolSize: number | null;
  startedAt: number | null;
  lastCheckin: LastCheckin | null;
  onCheckin: (student: Student, checkinId: string) => void;
  onUndoLast?: () => void;
  onCollapse: () => void;
}) {
  const { session, houseById } = useSession();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraState, setCameraState] = useState<"starting" | "on" | "error">(
    "starting"
  );
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  // Ticks once a second for the elapsed stat and "just now" labels.
  const [now, setNow] = useState(() => Date.now());

  const overlayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScan = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const eventRef = useRef(event);
  const operatorRef = useRef(session.staffId);
  useEffect(() => {
    eventRef.current = event;
    operatorRef.current = session.staffId;
  }, [event, session.staffId]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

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
    const ms = o.kind === "success" ? 1500 : o.kind === "duplicate" ? 2000 : 3500;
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
        showOverlay({ kind: "duplicate", student });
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

  const lastHouse = lastCheckin
    ? houseById(lastCheckin.student.houseId)
    : undefined;
  const pct =
    schoolSize && tally != null
      ? Math.round((tally / schoolSize) * 100)
      : null;
  // While typing in Search, the glanceable chrome (last check-in, stats)
  // yields its space to the results list — otherwise the keyboard plus
  // that chrome squeeze the list to nothing.
  const chromeYields = keyboardInset > 0 && mode === "search";

  return (
    <div
      className="flex min-h-0 flex-1 flex-col transition-[padding] duration-200"
      style={{ paddingBottom: keyboardInset + (chromeYields ? 12 : 0) }}
    >
      {/* Grab handle — the sheet swipes down into the mini-bar. */}
      <div className="flex shrink-0 justify-center pt-[max(env(safe-area-inset-top),0.75rem)]">
        <span aria-hidden className="h-1.5 w-10 rounded-full bg-white/25" />
      </div>

      {/* Header — centered title, one quiet minimize affordance. */}
      <div className="relative shrink-0 px-14 pb-3 pt-3 text-center">
        <button
          onClick={onCollapse}
          className="absolute left-3 top-2 rounded-full bg-white/10 p-2 hover:bg-white/20"
          aria-label="Minimize scanner"
        >
          <ChevronDown className="h-5 w-5" />
        </button>
        <p className="truncate text-xl font-bold">{event.name}</p>
        <p className="mt-0.5 text-sm text-white/60">Checking in</p>
      </div>

      {/* Every check-in method lives here: camera or lookup. */}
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
        /* Camera viewport — a rounded panel, not full bleed. */
        <div className="relative mx-4 min-h-0 flex-1 overflow-hidden rounded-3xl bg-stone-900">
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-cover"
            muted
            playsInline
          />
          {cameraState === "on" && !overlay && (
            <div className="pointer-events-none absolute inset-0">
              <span className="absolute left-5 top-5 h-14 w-14 rounded-tl-3xl border-l-4 border-t-4 border-white/80" />
              <span className="absolute right-5 top-5 h-14 w-14 rounded-tr-3xl border-r-4 border-t-4 border-white/80" />
              <span className="absolute bottom-5 left-5 h-14 w-14 rounded-bl-3xl border-b-4 border-l-4 border-white/80" />
              <span className="absolute bottom-5 right-5 h-14 w-14 rounded-br-3xl border-b-4 border-r-4 border-white/80" />
              <p className="absolute inset-x-0 bottom-7 text-center text-sm font-medium text-white/80">
                Point at a pass or ID card
              </p>
            </div>
          )}
          {cameraState === "starting" && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">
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
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() => setCameraAttempt((a) => a + 1)}
                >
                  <RefreshCw className="h-4 w-4" />
                  Try camera again
                </Button>
                <Button variant="secondary" onClick={goSearch}>
                  <Search className="h-4 w-4" />
                  Search instead
                </Button>
              </div>
            </div>
          )}

          {/* Result overlays — clipped to the rounded panel. */}
          <AnimatePresence>
            {overlay && (
              <ScanOverlay
                key={
                  overlay.kind === "unknown"
                    ? `unknown-${overlay.code}`
                    : `${overlay.kind}-${overlay.student.id}`
                }
                overlay={overlay}
                houseColor={
                  overlay.kind !== "unknown"
                    ? houseById(overlay.student.houseId)?.color
                    : undefined
                }
                houseName={
                  overlay.kind !== "unknown"
                    ? houseById(overlay.student.houseId)?.name
                    : undefined
                }
                onSearch={goSearch}
                onDismiss={() => setOverlay(null)}
              />
            )}
          </AnimatePresence>
        </div>
      ) : (
        <SearchPanel event={event} onCheckin={onCheckin} />
      )}

      {/* Last check-in — constant height so the panel never jumps. */}
      <div className={cn("mx-4 mt-3 shrink-0", chromeYields && "hidden")}>
        {lastCheckin ? (
          <div className="flex items-center justify-between gap-3 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-5 py-3">
            <span className="flex min-w-0 items-center gap-2 font-bold text-emerald-300">
              <Check className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {lastCheckin.student.firstName} {lastCheckin.student.lastName}
                {lastHouse && <> · {lastHouse.name}</>}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-sm font-semibold text-emerald-300/90">
                {relativeTime(lastCheckin.at, now)}
              </span>
              {onUndoLast && (
                <button
                  onClick={onUndoLast}
                  aria-label={`Undo check-in for ${lastCheckin.student.firstName} ${lastCheckin.student.lastName}`}
                  className="flex items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-1 text-xs font-bold text-emerald-200 hover:bg-emerald-400/25"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </button>
              )}
            </span>
          </div>
        ) : (
          <div className="rounded-full border border-white/10 px-5 py-3 text-center text-sm text-white/40">
            Waiting for the first scan…
          </div>
        )}
      </div>

      {/* Session stats */}
      <div
        className={cn(
          "grid shrink-0 grid-cols-3 gap-2 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-4 text-center",
          chromeYields && "hidden"
        )}
      >
        <div>
          <p className="text-3xl font-black tabular-nums">{tally ?? "–"}</p>
          <p className="mt-0.5 text-sm text-white/50">checked in</p>
        </div>
        <div>
          <p className="text-3xl font-black tabular-nums">
            {pct != null ? `${pct}%` : "–"}
          </p>
          <p className="mt-0.5 text-sm text-white/50">of school</p>
        </div>
        <div>
          <p className="text-3xl font-black tabular-nums">
            {startedAt != null ? formatElapsed(now - startedAt) : "–"}
          </p>
          <p className="mt-0.5 text-sm text-white/50">elapsed</p>
        </div>
      </div>
    </div>
  );
}

/** Search mode: the manual page's lookup, living inside the sheet. */
function SearchPanel({
  event,
  onCheckin,
}: {
  event: SchoolEvent;
  onCheckin: (student: Student, checkinId: string) => void;
}) {
  const { session, houseById } = useSession();
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState<number | null>(null);
  const [results, setResults] = useState<Student[]>([]);
  const [statuses, setStatuses] = useState<
    Record<string, "created" | "duplicate">
  >({});

  // Pre-mark rows for students already checked in to this event. Rebuilt
  // from scratch so statuses never carry over from a previous event.
  useEffect(() => {
    let cancelled = false;
    void repo.listCheckins(event.id).then((checkins) => {
      if (cancelled) return;
      const next: Record<string, "created" | "duplicate"> = {};
      for (const c of checkins) next[c.studentId] = "duplicate";
      setStatuses(next);
    });
    return () => {
      cancelled = true;
    };
  }, [event.id]);

  // Debounced: no point sorting the full roster on every keystroke.
  useEffect(() => {
    let cancelled = false;
    const run = () => {
      const search =
        !query.trim() && grade === null
          ? Promise.resolve([])
          : repo.searchStudents(query, grade ?? undefined);
      void search.then((r) => {
        if (!cancelled) setResults(r);
      });
    };
    const t = setTimeout(run, query.trim() ? 200 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, grade]);

  const shown = results.slice(0, RESULT_CAP);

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
    setStatuses((prev) => ({
      ...prev,
      [student.id]: prev[student.id] === "created" ? "created" : result.status,
    }));
  };

  return (
    // The results list owns its vertical gesture — a drag here scrolls the
    // list rather than the sheet.
    <div
      data-base-ui-swipe-ignore
      className="mx-4 flex min-h-0 flex-1 flex-col gap-2.5 rounded-3xl bg-stone-900 p-3.5"
    >
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search name or student number…"
        className="border-transparent bg-white/10 text-white placeholder:text-white/40"
        autoFocus
      />
      <GradeFilter value={grade} onChange={setGrade} variant="dark" />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-auto">
        {shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-white/50">
            {query.trim() || grade !== null
              ? "No students match."
              : "Search by name or number, or pick a grade."}
          </p>
        ) : (
          <>
            {results.length > RESULT_CAP && (
              <p className="pb-1 text-[11px] text-white/40">
                Showing first {RESULT_CAP} of {results.length} — keep typing.
              </p>
            )}
            {shown.map((s) => {
              const status = statuses[s.id];
              const house = houseById(s.houseId);
              return (
                <div
                  key={s.id}
                  className="flex items-center gap-2.5 border-t border-white/5 py-2.5 first:border-t-0"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: house?.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">
                      {s.firstName} {s.lastName}
                    </p>
                    <p className="text-[11px] text-white/50">
                      Gr. {s.grade} · #{s.studentNumber} · {house?.name}
                    </p>
                  </div>
                  {status === "created" ? (
                    <span className="shrink-0 text-[11.5px] font-extrabold text-emerald-300">
                      ✓ Checked in
                    </span>
                  ) : status === "duplicate" ? (
                    <span className="shrink-0 text-[11.5px] font-extrabold text-amber-300">
                      Already in
                    </span>
                  ) : (
                    <button
                      onClick={() => void checkIn(s)}
                      className="shrink-0 rounded-full bg-white px-3.5 py-2 text-xs font-extrabold text-stone-900"
                    >
                      Check in
                    </button>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function ScanOverlay({
  overlay,
  houseColor,
  houseName,
  onSearch,
  onDismiss,
}: {
  overlay: Overlay;
  houseColor?: string;
  houseName?: string;
  onSearch: () => void;
  onDismiss: () => void;
}) {
  const motionProps = {
    initial: { opacity: 0, scale: 0.94 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, transition: { duration: 0.1 } },
    transition: { type: "spring", stiffness: 600, damping: 40 },
  } as const;

  if (overlay.kind === "unknown") {
    return (
      <motion.div
        {...motionProps}
        className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-red-700/95 px-8 text-center"
      >
        <TriangleAlert className="h-14 w-14" />
        <p className="text-2xl font-black">Code not recognized</p>
        <p className="break-all text-sm text-white/80">{overlay.code}</p>
        <Button variant="secondary" size="lg" className="mt-2" onClick={onSearch}>
          <Search className="h-4 w-4" />
          Search instead
        </Button>
        <button className="text-sm text-white/70 underline" onClick={onDismiss}>
          Keep scanning
        </button>
      </motion.div>
    );
  }

  const { student } = overlay;
  const isDup = overlay.kind === "duplicate";
  return (
    <motion.div
      {...motionProps}
      className={cn(
        "absolute inset-0 flex flex-col items-center justify-center gap-2 px-8 text-center",
        isDup ? "bg-amber-500/95 text-stone-900" : "bg-emerald-600/95 text-white"
      )}
      onClick={onDismiss}
    >
      <div
        className={cn(
          "flex h-16 w-16 items-center justify-center rounded-full",
          isDup ? "bg-stone-900/10" : "bg-white/20"
        )}
      >
        {isDup ? (
          <TriangleAlert className="h-9 w-9" />
        ) : (
          <Check className="h-10 w-10 stroke-[3]" />
        )}
      </div>
      {isDup && (
        <p className="text-lg font-bold uppercase tracking-wide">
          Already checked in
        </p>
      )}
      <p className="text-3xl font-black leading-tight">
        {student.firstName} {student.lastName}
      </p>
      <p
        className={cn(
          "text-lg font-semibold",
          isDup ? "text-stone-800" : "text-white/90"
        )}
      >
        Grade {student.grade}
      </p>
      {houseName && (
        <span
          className="mt-1 rounded-full px-4 py-1.5 text-sm font-bold text-white shadow"
          style={{ backgroundColor: houseColor && houseInk(houseColor) }}
        >
          {houseName}
        </span>
      )}
    </motion.div>
  );
}
