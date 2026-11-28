"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Edge fades for screens that scroll with the window (the Students list),
 * matching the scanner list's masked edges. Each fade shows only while
 * more content hides beyond that edge.
 *
 * Status bar safety (docs/status-bar-findings.md): Safari tints from a
 * fixed element's background-color only. These overlays paint with
 * background-image and keep a transparent background-color, stay mounted
 * (adding/removing fixed elements triggers a re-sample) and toggle only
 * opacity, which the sampler ignores.
 */
export function ScrollEdgeFades() {
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useEffect(() => {
    const update = () => {
      const doc = document.documentElement;
      const top = window.scrollY > 2;
      const bottom =
        window.scrollY + window.innerHeight < doc.scrollHeight - 2;
      setEdges((e) =>
        e.top === top && e.bottom === bottom ? e : { top, bottom }
      );
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(document.body);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      ro?.disconnect();
    };
  }, []);

  return (
    <>
      {/* Below the status-bar strip, under the pinned top controls. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none fixed inset-x-0 top-[var(--sat)] z-20 h-7 bg-transparent bg-linear-to-b from-page to-transparent transition-opacity duration-200",
          edges.top ? "opacity-100" : "opacity-0"
        )}
      />
      {/* Reaches up past the docked scanner bar when it's showing; the
          A–Z rail (z-30) and the bar sit above it. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none fixed inset-x-0 bottom-0 z-20 bg-transparent bg-linear-to-t from-page to-transparent transition-opacity duration-200",
          edges.bottom ? "opacity-100" : "opacity-0"
        )}
        style={{ height: "calc(40px + var(--sab, 0px) + var(--dock-lift, 0px))" }}
      />
    </>
  );
}
