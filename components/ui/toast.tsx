"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Sheet } from "@silk-hq/components";
import { Check, TriangleAlert } from "@/components/nucleo";
import { cn } from "@/lib/utils";

/**
 * Transient confirmations, on Silk.
 *
 * A toast is a Sheet travelling from the top: `inertOutside={false}` and
 * no `<Sheet.Backdrop>` keep the page fully interactive underneath, and
 * `nativeEdgeSwipePrevention={false}` matters more than it looks — the
 * default drops a 28px-wide strip down the left edge of the screen that
 * would swallow taps on whatever is behind it.
 *
 * Top placement is deliberate: the bottom of the screen belongs to the
 * docked scanner bar and bottom actions, and a toast must never cover the
 * scan control.
 */

export interface ToastAction {
  label: string;
  /** Run on tap. The toast dismisses itself first. */
  onPress: () => void | Promise<void>;
}

export interface ToastOptions {
  message: string;
  tone?: "neutral" | "success" | "warning";
  action?: ToastAction;
  /** Milliseconds on screen; actions get longer by default. */
  duration?: number;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<(ToastOptions & { id: number }) | null>(
    null
  );
  const [presented, setPresented] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(0);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const toast = useCallback((options: ToastOptions) => {
    clearTimer();
    // Replace rather than queue: check-in feedback is only useful while
    // it's the most recent thing that happened.
    setCurrent({ ...options, id: nextId.current++ });
    setPresented(true);
    const ms = options.duration ?? (options.action ? 6000 : 3000);
    timer.current = setTimeout(() => setPresented(false), ms);
  }, []);

  useEffect(() => clearTimer, []);

  const runAction = async () => {
    const action = current?.action;
    clearTimer();
    setPresented(false);
    await action?.onPress();
  };

  const tone = current?.tone ?? "neutral";

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <Sheet.Root
        license="non-commercial"
        presented={presented}
        onPresentedChange={setPresented}
        sheetRole="status"
      >
        <Sheet.Portal>
          <Sheet.View
            className="z-[60]"
            contentPlacement="top"
            tracks="top"
            inertOutside={false}
            nativeEdgeSwipePrevention={false}
            swipeDismissal
          >
            <Sheet.Content className="mx-auto w-full max-w-md px-4 pt-[calc(var(--sat)+10px)]">
              <div
                className={cn(
                  "flex items-center gap-3 rounded-[20px] py-2.5 pl-4 pr-2.5",
                  tone === "success" && "bg-[#064e3b] text-[#ecfdf5]",
                  tone === "warning" && "bg-[#78350f] text-[#fffbeb]",
                  tone === "neutral" && "bg-[#292524] text-[#f5f5f4]"
                )}
                style={{ boxShadow: "0 16px 40px -12px rgba(0,0,0,0.9)" }}
              >
                {tone !== "neutral" && (
                  <span
                    aria-hidden
                    className={cn(
                      "shrink-0",
                      tone === "success" ? "text-[#a7f3d0]" : "text-[#fcd34d]"
                    )}
                  >
                    {tone === "success" ? (
                      <Check className="h-[18px] w-[18px] [--nucleo-stroke-width:2.6]" />
                    ) : (
                      <TriangleAlert className="h-[18px] w-[18px]" />
                    )}
                  </span>
                )}
                <Sheet.Title className="min-h-8 min-w-0 flex-1 truncate py-1.5 text-[15px] font-bold leading-5">
                  {current?.message}
                </Sheet.Title>
                {current?.action && (
                  <button
                    onClick={runAction}
                    className="h-8 shrink-0 rounded-full bg-[rgba(236,253,245,0.14)] px-3 text-xs font-bold hover:bg-[rgba(236,253,245,0.22)]"
                  >
                    {current.action.label}
                  </button>
                )}
              </div>
            </Sheet.Content>
          </Sheet.View>
        </Sheet.Portal>
      </Sheet.Root>
    </ToastContext.Provider>
  );
}
