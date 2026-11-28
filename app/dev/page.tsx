"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { LogOut, RefreshCw, TriangleAlert } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { repo } from "@/lib/repo";
import { encodePassPayload } from "@/lib/qr";
import { ROLE_LABELS } from "@/lib/permissions";
import type { Role, Student } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Screen } from "@/components/guard";
import { usePageHeader } from "@/components/page-header";
import { useFlags } from "@/components/flags-provider";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { SectionLabel } from "@/components/ui/kit";
import { HouseCrest } from "@/components/house-crest";
import { SlidingSegmented } from "@/components/sliding-segmented";
import { houseVars } from "@/lib/config";
import { applyThemePref, readThemePref, type ThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";

const ROLES: Role[] = [
  "house_director",
  "community_teacher",
  "house_executive",
  "student",
];

function StudentPicker({
  value,
  onPick,
  label = "Acting as student",
}: {
  value: string | null;
  onPick: (s: Student) => void;
  label?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Student[]>([]);
  const [selected, setSelected] = useState<Student | null>(null);
  const { houseById } = useSession();

  useEffect(() => {
    let cancelled = false;
    const lookup = value ? repo.getStudent(value) : Promise.resolve(null);
    void lookup.then((s) => {
      if (!cancelled) setSelected(s);
    });
    return () => {
      cancelled = true;
    };
  }, [value]);

  useEffect(() => {
    let cancelled = false;
    const search =
      query.trim().length < 2
        ? Promise.resolve([])
        : repo.searchStudents(query).then((r) => r.slice(0, 6));
    void search.then((r) => {
      if (!cancelled) setResults(r);
    });
    return () => {
      cancelled = true;
    };
  }, [query]);

  const house = selected ? houseById(selected.houseId) : undefined;

  return (
    <div className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-[0.06em] text-ink-2">
        {label}
      </p>
      {selected && (
        <div className="flex items-center gap-2 rounded-2xl bg-raised px-3.5 py-2.5 text-sm text-ink">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: house?.color }}
          />
          <span className="font-semibold">
            {selected.firstName} {selected.lastName}
          </span>
          <span className="text-ink-2">
            Gr. {selected.grade} · #{selected.studentNumber}
          </span>
        </div>
      )}
      <Input
        placeholder="Search name or student number…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="bg-raised"
      />
      {results.length > 0 && (
        <div className="flex flex-col gap-[2px] overflow-hidden rounded-2xl">
          {results.map((s) => (
            <button
              key={s.id}
              className="flex w-full items-center gap-2 bg-raised px-3 py-2.5 text-left text-sm text-ink hover:bg-raised-2"
              onClick={() => {
                onPick(s);
                setQuery("");
                setResults([]);
              }}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: houseById(s.houseId)?.color }}
              />
              <span className="font-medium">
                {s.firstName} {s.lastName}
              </span>
              <span className="ml-auto text-xs text-ink-2">
                Gr. {s.grade} · #{s.studentNumber}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CardSimulator() {
  const [student, setStudent] = useState<Student | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const barcodeRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!student) return;
    if (barcodeRef.current) {
      JsBarcode(barcodeRef.current, student.studentNumber, {
        format: "CODE128",
        displayValue: true,
        height: 64,
        margin: 8,
        fontSize: 14,
      });
    }
    let cancelled = false;
    void QRCode.toDataURL(encodePassPayload(student.id), {
      width: 240,
      margin: 1,
    }).then((url) => {
      if (!cancelled) setQrUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [student]);

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="font-bold text-ink">ID card simulator</h2>
        <p className="text-sm text-ink-2">
          Pick a student, then point a second device&apos;s scanner at this
          screen — the barcode plays the ID card, the QR plays their phone
          pass.
        </p>
      </div>
      <StudentPicker
        value={student?.id ?? null}
        onPick={setStudent}
        label="Student to render"
      />
      {student && (
        <div className="space-y-4 pt-2">
          <div className="rounded-2xl bg-white p-3">
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-stone-500">
              ID card barcode (Code 128)
            </p>
            <svg ref={barcodeRef} className="mx-auto w-full max-w-72" />
          </div>
          {qrUrl && (
            <div className="rounded-2xl bg-white p-3">
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-stone-500">
                Phone pass QR (current 60s window)
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt="Student pass QR" className="mx-auto h-48 w-48" />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

const APPEARANCE: { value: ThemePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * Account: who you are, appearance, and — while auth is mocked — the
 * developer tools (role switcher, ID card simulator, data reset).
 */
export default function DevPage() {
  const {
    ready,
    session,
    staff,
    currentStudent,
    currentStaff,
    houseById,
    setRole,
    setStudentId,
    setStaffId,
    signOut,
  } = useSession();
  const { devTools } = useFlags();
  const [resetting, setResetting] = useState(false);
  // Safe to read on first render: nothing below renders until the
  // session is ready (after hydration).
  const [theme, setTheme] = useState<ThemePref>(() =>
    typeof window === "undefined" ? "system" : readThemePref()
  );
  usePageHeader(
    "Account",
    session.role === "student" ? "/pass" : "/events"
  );

  const handleReset = useCallback(async () => {
    setResetting(true);
    await repo.resetData();
    window.location.href = "/";
  }, []);

  if (!ready) return null;

  const staffForRole = staff.filter((s) => s.role === session.role);
  const house = currentStaff
    ? currentStaff.houseId
      ? houseById(currentStaff.houseId)
      : undefined
    : currentStudent
      ? houseById(currentStudent.houseId)
      : undefined;
  const displayName =
    currentStaff?.name ??
    (currentStudent
      ? `${currentStudent.firstName} ${currentStudent.lastName}`
      : "Not signed in");

  return (
    <Screen className="flex flex-col gap-3">
      {/* Identity first — a profile screen that happens to carry dev
          tooling, not the other way round. */}
      <div
        className={cn(
          "flex items-center gap-3.5 rounded-[26px] p-4",
          house ? "bg-house-card" : "bg-card"
        )}
        style={houseVars(house?.color)}
      >
        {house && <HouseCrest house={house} size={52} />}
        <div className="flex min-w-0 flex-col gap-[3px]">
          <span className="truncate text-[17px] font-bold text-ink">
            {displayName}
          </span>
          <span className="truncate text-[13px] text-ink-2">
            {[house?.name, currentStudent && !currentStaff
              ? `Grade ${currentStudent.grade}`
              : ROLE_LABELS[session.role]]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      </div>

      <Card className="flex flex-col gap-3.5 p-4">
        <span className="text-[15px] font-bold text-ink">Appearance</span>
        <SlidingSegmented<ThemePref>
          label="Appearance"
          options={APPEARANCE}
          value={theme}
          onChange={(v) => {
            setTheme(v);
            applyThemePref(v);
          }}
          className="bg-page"
        />
      </Card>

      {!devTools && (
        <p className="px-1 text-xs text-ink-3">
          Signing in with Google SSO arrives with the backend; roles will come
          from the school directory.
        </p>
      )}

      {devTools && (
        <>
          <SectionLabel className="mt-3">Developer tools</SectionLabel>
          <p className="-mt-1 mb-1 px-1 text-xs text-ink-3">
            Mock auth — production uses Google SSO.
          </p>
          <Card className="space-y-3 p-4">
            <h2 className="font-bold text-ink">Role</h2>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={cn(
                    "rounded-2xl px-3 py-3 text-sm font-semibold transition-colors",
                    session.role === r
                      ? "bg-prim text-prim-fg"
                      : "bg-raised text-ink-soft hover:bg-raised-2"
                  )}
                >
                  {ROLE_LABELS[r]}
                </button>
              ))}
            </div>

            {session.role === "student" ? (
              <StudentPicker
                value={session.studentId}
                onPick={(s) => setStudentId(s.id)}
              />
            ) : (
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-[0.06em] text-ink-2">
                  Operating as
                </p>
                <Select
                  value={session.staffId ?? ""}
                  onChange={(e) => setStaffId(e.target.value)}
                  className="bg-raised"
                >
                  {staffForRole.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </Card>

          <CardSimulator />

          <Card className="space-y-3 p-4">
            <div className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <div>
                <h2 className="font-bold text-ink">Reset data</h2>
                <p className="text-sm text-ink-2">
                  Rebuilds the seeded houses, students, events, check-ins, and
                  point awards. Anything you added is lost.
                </p>
              </div>
            </div>
            <ConfirmButton
              label={resetting ? "Resetting…" : "Reset all data"}
              confirmLabel="Tap again to erase everything"
              icon={
                <RefreshCw className={cn("h-4 w-4", resetting && "animate-spin")} />
              }
              onConfirm={handleReset}
            />
          </Card>
        </>
      )}

      <button
        type="button"
        onClick={() => void signOut()}
        className="mx-auto mt-2 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold text-ink-2 hover:bg-card hover:text-ink"
      >
        <LogOut className="h-4 w-4" />
        Sign out
      </button>
    </Screen>
  );
}
