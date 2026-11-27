"use client";

/**
 * Status-bar tint lab — an on-device test page, not part of the product.
 *
 * Each button applies exactly one technique for tinting the area behind the
 * iOS clock/battery (and Safari's top bar), so a screenshot shows which ones
 * the current iOS / Safari build honours. Everything is applied imperatively
 * to the document (head, <html>, <body>, and elements appended to <body>)
 * and is undone by Reset and when leaving the page.
 *
 * Fixed elements are appended to <body> on purpose: AppShell wraps pages in
 * Silk outlets that may carry a transform, which would turn `position:
 * fixed` descendants into merely absolute ones.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const COLORS = [
  { name: "Red", value: "#e11d48" },
  { name: "Near-black", value: "#0c0a09" },
  { name: "Blue", value: "#2563eb" },
] as const;

const LAB_ATTR = "data-status-bar-lab";
const TRANSITION = "background-color 400ms linear";

type TechniqueId =
  | "meta"
  | "meta-reinsert"
  | "root-bg"
  | "fixed-thin"
  | "fixed-tall"
  | "fixed-tall-alpha"
  | "fixed-scrim-alpha"
  | "fixed-scrim-opacity"
  | "sticky";

const TECHNIQUES: {
  id: TechniqueId;
  group: string;
  label: string;
  hint: string;
}[] = [
  {
    id: "meta",
    group: "A · theme-color meta",
    label: "A1 · Set meta content",
    hint: "Changes content on the existing <meta name=theme-color>.",
  },
  {
    id: "meta-reinsert",
    group: "A · theme-color meta",
    label: "A2 · Remove + re-insert meta",
    hint: "Detaches the meta, sets content, re-appends it next frame.",
  },
  {
    id: "root-bg",
    group: "B · page background",
    label: "B · html + body background",
    hint: "Inline background-color on <html> and <body>. Page content stays white; watch the bars and overscroll.",
  },
  {
    id: "fixed-thin",
    group: "C · fixed element, opaque",
    label: "C1 · Fixed strip, thin",
    hint: "position:fixed top strip, height safe-area-inset-top + 6px (only 6px in a Safari tab).",
  },
  {
    id: "fixed-tall",
    group: "C · fixed element, opaque",
    label: "C2 · Fixed strip, 120px",
    hint: "Same, 120px tall. Covers the top of this page.",
  },
  {
    id: "fixed-tall-alpha",
    group: "D · fixed element, translucent",
    label: "D1 · Fixed strip 120px, 40% black",
    hint: "background rgba(0,0,0,.4). Ignores the colour picker.",
  },
  {
    id: "fixed-scrim-alpha",
    group: "D · fixed element, translucent",
    label: "D2 · Full-screen scrim, rgba 40%",
    hint: "position:fixed inset:0, rgba(0,0,0,.4), no children — a sheet backdrop.",
  },
  {
    id: "fixed-scrim-opacity",
    group: "D · fixed element, translucent",
    label: "D3 · Full-screen scrim, opacity .4",
    hint: "Opaque black with opacity:.4 — how the Silk backdrop dims today.",
  },
  {
    id: "sticky",
    group: "E · sticky header",
    label: "E · Sticky header",
    hint: "A position:sticky top:0 bar at the top of this page.",
  },
];

interface EnvInfo {
  displayMode: string;
  navigatorStandalone: string;
  userAgent: string;
  safeArea: string;
  viewport: string;
  themeMetas: string;
  statusBarStyle: string;
  rootBg: string;
}

function readEnv(): EnvInfo {
  const modes = ["standalone", "fullscreen", "minimal-ui", "browser"];
  const displayMode =
    modes.find((m) => window.matchMedia(`(display-mode: ${m})`).matches) ??
    "unknown";
  const nav = navigator as Navigator & { standalone?: boolean };

  // env() can't be read directly; resolve it through a throwaway element.
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;pointer-events:none;" +
    "padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const safeArea = `top ${cs.paddingTop} · bottom ${cs.paddingBottom}`;
  probe.remove();

  const metas = Array.from(
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  );
  const statusBar = document.querySelector<HTMLMetaElement>(
    'meta[name="apple-mobile-web-app-status-bar-style"]'
  );
  const vv = window.visualViewport;

  return {
    displayMode,
    navigatorStandalone:
      nav.standalone === undefined ? "undefined" : String(nav.standalone),
    userAgent: navigator.userAgent,
    safeArea,
    viewport: `inner ${window.innerWidth}×${window.innerHeight} · visual ${
      vv ? `${Math.round(vv.width)}×${Math.round(vv.height)}` : "n/a"
    } · scrollY ${Math.round(window.scrollY)}`,
    themeMetas:
      metas.length === 0
        ? "none"
        : metas
            .map(
              (m) =>
                `${m.content}${m.media ? ` [${m.media}]` : ""}`
            )
            .join(", "),
    statusBarStyle: statusBar?.content ?? "not set",
    rootBg: `html ${getComputedStyle(document.documentElement).backgroundColor} · body ${getComputedStyle(document.body).backgroundColor}`,
  };
}

interface Originals {
  metas: { el: HTMLMetaElement; content: string }[];
  createdMeta: HTMLMetaElement | null;
  htmlBg: string;
  bodyBg: string;
  htmlTransition: string;
  bodyTransition: string;
}

export default function StatusBarLabPage() {
  const [color, setColor] = useState<string>(COLORS[0].value);
  const [nudge, setNudge] = useState(false);
  const [animate, setAnimate] = useState(false);
  const [remount, setRemount] = useState(false);
  const [active, setActive] = useState<string>("none (page defaults)");
  const [detail, setDetail] = useState<string>("");
  const [sticky, setSticky] = useState<string | null>(null);
  const [env, setEnv] = useState<EnvInfo | null>(null);

  const originals = useRef<Originals | null>(null);
  const timers = useRef<number[]>([]);

  const refreshEnv = useCallback(() => {
    // Two frames later, so computed styles reflect what was just applied.
    const id = requestAnimationFrame(() => {
      const id2 = requestAnimationFrame(() => setEnv(readEnv()));
      timers.current.push(id2);
    });
    timers.current.push(id);
  }, []);

  /** Put the document back exactly as this page found it. */
  const restore = useCallback(() => {
    timers.current.forEach((id) => {
      cancelAnimationFrame(id);
      clearTimeout(id);
    });
    timers.current = [];

    document.querySelectorAll(`[${LAB_ATTR}]`).forEach((el) => el.remove());

    const o = originals.current;
    if (!o) return;
    o.metas.forEach(({ el, content }) => {
      if (!el.isConnected) document.head.appendChild(el);
      el.content = content;
    });
    o.createdMeta?.remove();
    o.createdMeta = null;
    const root = document.documentElement;
    const body = document.body;
    root.style.backgroundColor = o.htmlBg;
    body.style.backgroundColor = o.bodyBg;
    root.style.transition = o.htmlTransition;
    body.style.transition = o.bodyTransition;
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    originals.current = {
      metas: Array.from(
        document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      ).map((el) => ({ el, content: el.content })),
      createdMeta: null,
      htmlBg: root.style.backgroundColor,
      bodyBg: body.style.backgroundColor,
      htmlTransition: root.style.transition,
      bodyTransition: body.style.transition,
    };
    refreshEnv();
    const onChange = () => refreshEnv();
    window.addEventListener("resize", onChange);
    window.addEventListener("orientationchange", onChange);
    return () => {
      window.removeEventListener("resize", onChange);
      window.removeEventListener("orientationchange", onChange);
      restore();
    };
  }, [refreshEnv, restore]);

  /** The meta tag the lab drives: the first existing one, else its own. */
  const themeMeta = useCallback((): HTMLMetaElement => {
    const o = originals.current;
    const existing = o?.metas[0]?.el ?? o?.createdMeta;
    if (existing) return existing;
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
    if (o) o.createdMeta = meta;
    return meta;
  }, []);

  const doNudge = useCallback(() => {
    // Down a pixel, then back two frames later, so Safari sees real scrolls
    // rather than a pair that cancels out within one frame.
    const id = requestAnimationFrame(() => {
      window.scrollBy(0, 1);
      const id2 = requestAnimationFrame(() => {
        const id3 = requestAnimationFrame(() => window.scrollBy(0, -1));
        timers.current.push(id3);
      });
      timers.current.push(id2);
    });
    timers.current.push(id);
  }, []);

  const applyFixed = useCallback(
    (id: TechniqueId): string => {
      const translucent = id !== "fixed-thin" && id !== "fixed-tall";
      const background =
        id === "fixed-scrim-opacity"
          ? "#000000"
          : translucent
            ? "rgba(0, 0, 0, 0.4)"
            : color;

      // The lab keeps at most one fixed element; find it in the DOM.
      let el = document.querySelector<HTMLDivElement>(`body > [${LAB_ATTR}]`);
      const reuse = el !== null && el.getAttribute(LAB_ATTR) === id && !remount;
      if (!reuse) {
        el?.remove();
        el = document.createElement("div");
        el.setAttribute(LAB_ATTR, id);
        el.setAttribute("aria-hidden", "true");
        const fullScreen =
          id === "fixed-scrim-alpha" || id === "fixed-scrim-opacity";
        el.style.cssText = [
          "position:fixed",
          "top:0",
          "left:0",
          "right:0",
          fullScreen
            ? "bottom:0"
            : id === "fixed-thin"
              ? "height:calc(env(safe-area-inset-top) + 6px)"
              : "height:120px",
          "z-index:2147483000",
          // Buttons underneath must stay tappable.
          "pointer-events:none",
          id === "fixed-scrim-opacity" ? "opacity:0.4" : "",
          animate ? `transition:${TRANSITION}, opacity 400ms linear` : "",
        ]
          .filter(Boolean)
          .join(";");
      }
      const target = el as HTMLDivElement;

      if (reuse) {
        target.style.transition = animate
          ? `${TRANSITION}, opacity 400ms linear`
          : "";
        target.style.backgroundColor = background;
        return animate
          ? "Recoloured the EXISTING element with a 400ms transition (no DOM insert)."
          : "Recoloured the EXISTING element in place (style change only, no DOM insert).";
      }

      if (animate) {
        // Enter transparent, then fade in — like a sheet backdrop does.
        target.style.backgroundColor =
          id === "fixed-scrim-opacity" ? background : "rgba(0, 0, 0, 0)";
        if (id === "fixed-scrim-opacity") target.style.opacity = "0";
        document.body.appendChild(target);
        const raf = requestAnimationFrame(() => {
          const raf2 = requestAnimationFrame(() => {
            target.style.backgroundColor = background;
            if (id === "fixed-scrim-opacity") target.style.opacity = "0.4";
          });
          timers.current.push(raf2);
        });
        timers.current.push(raf);
        return "Inserted a NEW element transparent, then faded it in over 400ms.";
      }

      target.style.backgroundColor = background;
      document.body.appendChild(target);
      return "Inserted a NEW element already at its final colour.";
    },
    [animate, color, remount]
  );

  const apply = useCallback(
    (id: TechniqueId) => {
      const technique = TECHNIQUES.find((t) => t.id === id);
      let what = "";

      if (id === "meta") {
        themeMeta().content = color;
        what = "Set content on the existing theme-color meta.";
      } else if (id === "meta-reinsert") {
        const meta = themeMeta();
        const parent = meta.parentNode ?? document.head;
        meta.remove();
        meta.content = color;
        const raf = requestAnimationFrame(() => parent.appendChild(meta));
        timers.current.push(raf);
        what = "Detached the theme-color meta, re-appended it one frame later.";
      } else if (id === "root-bg") {
        const root = document.documentElement;
        const body = document.body;
        const o = originals.current;
        root.style.transition = animate ? TRANSITION : (o?.htmlTransition ?? "");
        body.style.transition = animate ? TRANSITION : (o?.bodyTransition ?? "");
        root.style.backgroundColor = color;
        body.style.backgroundColor = color;
        what = animate
          ? "Animated html + body background-color over 400ms."
          : "Set html + body background-color.";
      } else if (id === "sticky") {
        setSticky(color);
        what = "Rendered a sticky header at the top of the page.";
      } else {
        what = applyFixed(id);
      }

      if (nudge) {
        doNudge();
        what += " Then nudged scroll by 1px and back.";
      }
      const swatch =
        id.includes("alpha") || id.includes("opacity") ? "40% black" : color;
      setActive(`${technique?.label ?? id} → ${swatch}`);
      setDetail(what);
      refreshEnv();
    },
    [animate, applyFixed, color, doNudge, nudge, refreshEnv, themeMeta]
  );

  const reset = useCallback(() => {
    restore();
    setSticky(null);
    setActive("none (page defaults)");
    setDetail("Reset: metas, html/body background and lab elements restored.");
    refreshEnv();
  }, [refreshEnv, restore]);

  const groups = Array.from(new Set(TECHNIQUES.map((t) => t.group)));

  return (
    <div className="min-h-[160dvh]">
      {sticky && (
        <div
          className="sticky top-0 z-30 -mt-[calc(env(safe-area-inset-top)+0.5rem)] flex h-[calc(env(safe-area-inset-top)+3.5rem)] items-end justify-center pb-3 text-sm font-semibold text-white"
          style={{ backgroundColor: sticky }}
        >
          Sticky header ({sticky})
        </div>
      )}

      {/* pt-32 keeps the context panel clear of the 120px fixed strips. */}
      <div className="mx-auto w-full max-w-md space-y-5 px-4 pt-32">
        {/* Context first, so a screenshot of the top of the page is enough. */}
        <section className="space-y-2 rounded-3xl bg-stone-900 p-4 text-stone-100">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-400">
            Status-bar lab
          </p>
          <p className="text-lg font-extrabold leading-tight">
            Active: {active}
          </p>
          {detail && <p className="text-sm text-stone-300">{detail}</p>}
          <p className="text-sm text-stone-300">
            Options: nudge {nudge ? "ON" : "off"} · animate{" "}
            {animate ? "ON" : "off"} · remount {remount ? "ON" : "off"}
          </p>
          <dl className="space-y-1 pt-1 text-xs text-stone-300">
            <Row label="display-mode" value={env?.displayMode ?? "…"} />
            <Row
              label="navigator.standalone"
              value={env?.navigatorStandalone ?? "…"}
            />
            <Row label="safe-area inset" value={env?.safeArea ?? "…"} />
            <Row label="viewport" value={env?.viewport ?? "…"} />
            <Row label="theme-color metas" value={env?.themeMetas ?? "…"} />
            <Row
              label="status-bar-style meta"
              value={env?.statusBarStyle ?? "…"}
            />
            <Row label="computed bg" value={env?.rootBg ?? "…"} />
            <Row label="user agent" value={env?.userAgent ?? "…"} />
          </dl>
        </section>

        <button
          onClick={reset}
          className="w-full rounded-full bg-stone-900 px-5 py-4 text-base font-bold text-white shadow-soft active:scale-[0.98]"
        >
          Reset
        </button>

        <section className="space-y-2">
          <Heading>Test colour</Heading>
          <div className="grid grid-cols-3 gap-2">
            {COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => setColor(c.value)}
                className={cn(
                  "rounded-full px-3 py-3.5 text-sm font-bold text-white",
                  color === c.value
                    ? "ring-4 ring-stone-900/30 ring-offset-2"
                    : "opacity-70"
                )}
                style={{ backgroundColor: c.value }}
              >
                {c.name}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <Heading>Options (apply to the next tap)</Heading>
          <Toggle
            on={nudge}
            onToggle={() => setNudge((v) => !v)}
            label="F · Nudge scroll afterwards"
            hint="scrollBy(0,1) then scrollBy(0,-1): does a scroll force a re-sample?"
          />
          <Toggle
            on={animate}
            onToggle={() => setAnimate((v) => !v)}
            label="G · Animate over 400ms"
            hint="CSS transition on background-color. Affects B, C, D."
          />
          <Toggle
            on={remount}
            onToggle={() => setRemount((v) => !v)}
            label="Remount fixed element"
            hint="Off: a second tap recolours the existing element. On: removes it and inserts a fresh one."
          />
        </section>

        {groups.map((group) => (
          <section key={group} className="space-y-2">
            <Heading>{group}</Heading>
            {TECHNIQUES.filter((t) => t.group === group).map((t) => (
              <button
                key={t.id}
                onClick={() => apply(t.id)}
                className="block w-full rounded-full bg-stone-900/5 px-5 py-3.5 text-left active:bg-stone-900/10"
              >
                <span className="block text-base font-bold text-stone-900">
                  {t.label}
                </span>
                <span className="block text-xs text-stone-500">{t.hint}</span>
              </button>
            ))}
          </section>
        ))}

        <button
          onClick={reset}
          className="w-full rounded-full bg-stone-900 px-5 py-4 text-base font-bold text-white shadow-soft active:scale-[0.98]"
        >
          Reset
        </button>

        <p className="px-1 pb-4 text-xs text-stone-500">
          The page is deliberately taller than the screen so you can also
          scroll by hand after applying a technique. Leaving the page restores
          everything.
        </p>
      </div>
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="px-1 text-xs font-medium uppercase tracking-wide text-stone-500">
      {children}
    </h2>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-32 shrink-0 text-stone-400">{label}</dt>
      <dd className="min-w-0 flex-1 break-words font-mono text-stone-100">
        {value}
      </dd>
    </div>
  );
}

function Toggle({
  on,
  onToggle,
  label,
  hint,
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
  hint: string;
}) {
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      className={cn(
        "flex w-full items-center gap-3 rounded-full px-5 py-3.5 text-left",
        on ? "bg-stone-900 text-white" : "bg-stone-900/5 text-stone-900"
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold">{label}</span>
        <span
          className={cn("block text-xs", on ? "text-stone-300" : "text-stone-500")}
        >
          {hint}
        </span>
      </span>
      <span className="shrink-0 text-sm font-bold">{on ? "ON" : "off"}</span>
    </button>
  );
}
