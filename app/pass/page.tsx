"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useSession } from "@/components/session-provider";
import { Guard } from "@/components/guard";
import { usePageChrome } from "@/components/page-header";
import { StudentIdentity } from "@/components/identity";
import { useThemeColor } from "@/components/use-theme-color";
import { repo } from "@/lib/repo";
import { currentWindow, encodePassPayload, msLeftInWindow } from "@/lib/qr";
import type { SchoolEvent } from "@/lib/types";
import { houseShades } from "@/lib/config";

/** Online/offline, for the "works without signal" reassurance. */
function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/**
 * The student's pass: the one screen whose page wears the house colour.
 * The QR card sits exactly at the vertical centre; the identity block
 * hangs 40px above it, the refresh bar 14px below, the event line 22px
 * below that.
 */
function PassScreen() {
  const { currentStudent, houseById } = useSession();
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [windowNo, setWindowNo] = useState(() => currentWindow());
  const [msLeft, setMsLeft] = useState(() => msLeftInWindow());
  const [todaysEvent, setTodaysEvent] = useState<SchoolEvent | null>(null);
  const [eventLoaded, setEventLoaded] = useState(false);
  const online = useOnline();
  usePageChrome({ title: "Pass", bare: true });

  useEffect(() => {
    let cancelled = false;
    void repo.getTodaysEvent().then((e) => {
      if (cancelled) return;
      setTodaysEvent(e);
      setEventLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Tick: track seconds remaining and roll the window every 60s.
  useEffect(() => {
    const t = setInterval(() => {
      setMsLeft(msLeftInWindow());
      setWindowNo((prev) => {
        const now = currentWindow();
        return now !== prev ? now : prev;
      });
    }, 250);
    return () => clearInterval(t);
  }, []);

  // Regenerate the QR whenever the student or the time window changes.
  useEffect(() => {
    if (!currentStudent) return;
    let cancelled = false;
    void QRCode.toDataURL(encodePassPayload(currentStudent.id, windowNo), {
      width: 640,
      margin: 2,
      errorCorrectionLevel: "M",
    }).then((url) => {
      if (!cancelled) setQrUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [currentStudent, windowNo]);

  const house = currentStudent ? houseById(currentStudent.houseId) : undefined;
  const field = house ? houseShades(house.color).deep : "#1c1917";
  // The canvas (html/body) and the browser chrome take the same colour,
  // so iOS viewport mis-measures at standalone launch can't expose a seam.
  useThemeColor(currentStudent ? field : null);

  if (!currentStudent) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pt-[calc(var(--sat)+72px)] text-center text-sm text-ink-2">
        Pick a student on the Account page to see their pass.
      </div>
    );
  }

  const secondsLeft = Math.ceil(msLeft / 1000);

  return (
    <div
      data-dark-surface
      className="relative h-dvh min-h-[560px] w-full overflow-hidden text-white"
      style={{ backgroundColor: field }}
    >
      {/* Anchor at the exact vertical centre; everything hangs off the QR. */}
      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
        <div className="relative">
          <div className="absolute inset-x-0 bottom-full flex justify-center pb-10">
            <StudentIdentity
              onDark
              name={`${currentStudent.firstName} ${currentStudent.lastName}`}
              grade={currentStudent.grade}
              house={house}
              paleLabel
              gradeClassName="text-white/70"
              className="w-[90vw] max-w-md"
            />
          </div>

          <div
            key={windowNo}
            className="animate-pass-refresh rounded-[34px] bg-white p-3"
            style={{ width: "min(272px, 38dvh)" }}
          >
            {qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrUrl}
                alt="Your check-in QR code"
                className="block aspect-square w-full"
              />
            ) : (
              <div className="aspect-square w-full animate-pulse rounded-3xl bg-stone-100" />
            )}
          </div>

          <div className="absolute inset-x-0 top-full flex flex-col items-center pt-3.5">
            <div
              role="progressbar"
              aria-label={`Code refreshes in ${secondsLeft}s`}
              aria-valuemin={0}
              aria-valuemax={60}
              aria-valuenow={secondsLeft}
              className="h-1 w-[200px] overflow-hidden rounded-full bg-white/[0.14]"
            >
              <div
                className="h-full rounded-full bg-white/70 transition-[width] duration-300 ease-linear"
                style={{ width: `${(msLeft / 60000) * 100}%` }}
              />
            </div>
            <span className="sr-only">Code refreshes in {secondsLeft}s</span>
            <p className="mt-9 w-[90vw] max-w-md truncate px-4 text-center text-sm font-semibold text-white/80">
              {todaysEvent
                ? `${todaysEvent.name} · today`
                : eventLoaded
                  ? "No event today"
                  : " "}
            </p>
            {!online && (
              <p className="mt-1.5 text-xs font-medium text-white/60">
                Works without signal
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PassPage() {
  return (
    <Guard allow={(r) => r === "student"}>
      <PassScreen />
    </Guard>
  );
}
