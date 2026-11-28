"use client";

import { useEffect } from "react";

/**
 * Tints the browser chrome to match the screen — house colour on the pass,
 * black on the scanner, the page colour elsewhere. Sets every theme-color
 * meta (the layout emits one per colour scheme) and the <html>/<body>
 * background: newer iOS Safari derives its glass toolbar from the page's
 * top edge, and overscroll exposes the root background, so the meta alone
 * isn't enough (see docs/status-bar-findings.md). Restores exactly what was
 * there before, so light/dark defaults and a forced theme survive.
 */
export function useThemeColor(color: string | null) {
  useEffect(() => {
    if (!color) return;
    let metas = Array.from(
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    );
    let created: HTMLMetaElement | null = null;
    if (metas.length === 0) {
      created = document.createElement("meta");
      created.name = "theme-color";
      document.head.appendChild(created);
      metas = [created];
    }
    const prev = metas.map((m) => m.content);
    metas.forEach((m) => (m.content = color));
    // Paint html AND body: Safari's status-bar backdrop is derived from the
    // page canvas, and different iOS versions read it from different places.
    const root = document.documentElement;
    const body = document.body;
    const prevRootBg = root.style.backgroundColor;
    const prevBodyBg = body.style.backgroundColor;
    root.style.backgroundColor = color;
    body.style.backgroundColor = color;
    return () => {
      metas.forEach((m, i) => (m.content = prev[i]));
      created?.remove();
      root.style.backgroundColor = prevRootBg;
      body.style.backgroundColor = prevBodyBg;
    };
  }, [color]);
}
