"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";

/** Height of one letter on the rail. */
const STEP = 18;
const PAD = 8;

/**
 * A–Z index for the student directory: a pill track anchored to the
 * bottom of the screen (28px up, or 12px above the docked scanner bar),
 * within thumb reach. Dragging along it scrubs through sections with a
 * 56px letter bubble; a tap jumps straight to one.
 */
export function AlphabetRail({
  letters,
  active,
  onJump,
}: {
  letters: string[];
  /** The section currently at the top of the list. */
  active: string | null;
  onJump: (letter: string) => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const letterAt = (clientY: number): string | null => {
    const rail = railRef.current;
    if (!rail || letters.length === 0) return null;
    const box = rail.getBoundingClientRect();
    const idx = Math.floor((clientY - box.top - PAD) / STEP);
    return letters[Math.min(letters.length - 1, Math.max(0, idx))];
  };

  const scrub = (clientY: number) => {
    const letter = letterAt(clientY);
    if (!letter || letter === dragging) return;
    setDragging(letter);
    onJump(letter);
  };

  const end = () => {
    draggingRef.current = false;
    setDragging(null);
  };

  if (letters.length < 3) return null;

  const shown = dragging ?? active;
  const shownIdx = shown ? letters.indexOf(shown) : -1;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-30 transition-[bottom] duration-300"
      style={{ bottom: "calc(28px + var(--dock-lift, 0px))" }}
    >
      <div className="relative mx-auto w-full max-w-md">
        <AnimatePresence>
          {dragging && shownIdx >= 0 && (
            <motion.div
              key="bubble"
              aria-hidden
              initial={{ opacity: 0, scale: 0.8, x: 8 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.8, x: 8 }}
              transition={{ type: "spring", stiffness: 500, damping: 32 }}
              className="absolute right-[52px] flex h-14 w-14 items-center justify-center rounded-full bg-prim text-[28px] font-black text-prim-fg"
              style={{
                bottom:
                  PAD + (letters.length - 1 - shownIdx) * STEP + STEP / 2 - 28,
                boxShadow: "0 12px 32px -8px rgba(0,0,0,0.6)",
              }}
            >
              {dragging}
            </motion.div>
          )}
        </AnimatePresence>
        <div
          ref={railRef}
          role="navigation"
          aria-label="Jump to letter"
          onPointerDown={(e) => {
            draggingRef.current = true;
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            scrub(e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            e.preventDefault();
            scrub(e.clientY);
          }}
          onPointerUp={end}
          onPointerCancel={end}
          className="pointer-events-auto absolute bottom-0 right-1 flex w-7 touch-none select-none flex-col items-center rounded-full bg-card/90 py-2 backdrop-blur-sm"
        >
          {letters.map((l) => {
            const on = l === shown;
            return (
              <button
                key={l}
                type="button"
                tabIndex={-1}
                aria-label={`Jump to ${l}`}
                onClick={() => onJump(l)}
                className={cn(
                  "flex h-[18px] items-center justify-center rounded-full text-[11px] leading-none",
                  on
                    ? "w-[22px] bg-prim font-extrabold text-prim-fg"
                    : "w-full font-bold text-ink-3"
                )}
              >
                {l}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
