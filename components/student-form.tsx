"use client";

import { useState } from "react";
import Link from "next/link";
import { FileUp } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { HouseCrest } from "@/components/house-crest";
import { repo } from "@/lib/repo";
import { GRADES, houseVars } from "@/lib/config";
import { canImportCsv } from "@/lib/permissions";
import type { Student } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { Field, Segmented } from "@/components/ui/field";
import { BIG_BUTTON } from "@/components/ui/kit";
import { cn } from "@/lib/utils";

export function StudentForm({
  submitLabel = "Add student",
  onSaved,
  onNavigate,
}: {
  submitLabel?: string;
  onSaved: (student: Student) => void | Promise<void>;
  /** Called before following a link out of the sheet (CSV import). */
  onNavigate?: () => void;
}) {
  const { houses, session } = useSession();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [grade, setGrade] = useState<string>("7");
  const [houseId, setHouseId] = useState("");
  // The house list can resolve after mount — derive the default instead
  // of snapshotting it, so a student is never saved houseless.
  const effectiveHouseId = houseId || houses[0]?.id || "";
  const [studentNumber, setStudentNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setError("First and last name are required.");
      return;
    }
    if (!/^\d{6}$/.test(studentNumber)) {
      setError("Student number must be exactly 6 digits.");
      return;
    }
    setSaving(true);
    try {
      const student = await repo.addStudent(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          grade: Number(grade),
          houseId: effectiveHouseId,
          studentNumber,
        },
        { pending: true }
      );
      await onSaved(student);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add student.");
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="First name" htmlFor="student-first">
          {/* No autoFocus: iOS scrolls unpredictably when the keyboard opens
              during the sheet's entry transition. */}
          <Input
            id="student-first"
            placeholder="Mateo"
            autoComplete="off"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
        </Field>
        <Field label="Last name" htmlFor="student-last">
          <Input
            id="student-last"
            placeholder="Ruiz"
            autoComplete="off"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </Field>
      </div>

      <Field
        label="Student number"
        htmlFor="student-number"
        hint="6 digits — matches the ID card barcode."
      >
        <Input
          id="student-number"
          placeholder="341902"
          inputMode="numeric"
          maxLength={6}
          value={studentNumber}
          onChange={(e) => setStudentNumber(e.target.value.replace(/\D/g, ""))}
          className="tabular-nums"
        />
      </Field>

      <Field label="Grade">
        <Segmented
          ariaLabel="Grade"
          value={grade}
          onChange={setGrade}
          options={GRADES.map((g) => ({ value: String(g), label: String(g) }))}
        />
      </Field>

      <Field label="House">
        <div
          role="radiogroup"
          aria-label="House"
          className="grid grid-cols-4 gap-1.5"
        >
          {houses.map((h) => {
            const on = h.id === effectiveHouseId;
            return (
              <button
                key={h.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setHouseId(h.id)}
                style={{
                  ...houseVars(h.color),
                  background: on
                    ? `color-mix(in srgb, ${h.color} 28%, transparent)`
                    : undefined,
                }}
                className={cn(
                  "flex min-w-0 flex-col items-center gap-1 rounded-2xl px-1 pb-2 pt-2.5 text-xs transition-colors",
                  on ? "text-house font-bold" : "bg-well font-semibold text-ink-2"
                )}
              >
                <HouseCrest
                  house={h}
                  size={40}
                  className={on ? undefined : "opacity-55"}
                />
                <span className="max-w-full truncate">{h.name}</span>
              </button>
            );
          })}
        </div>
      </Field>

      {error && <p className="text-sm font-medium text-danger">{error}</p>}

      <button
        type="button"
        className={BIG_BUTTON}
        onClick={submit}
        disabled={saving}
      >
        {submitLabel}
      </button>

      <div className="flex flex-col items-center gap-2 text-center text-xs text-ink-3">
        <p>
          Students added here show as{" "}
          <span className="font-semibold text-warn">pending</span> until the
          next roster sync.
        </p>
        {canImportCsv(session.role) && (
          <Link
            href="/students/import"
            onClick={onNavigate}
            className="inline-flex items-center gap-1.5 rounded-full bg-field px-3.5 py-2 text-[13px] font-bold text-ink-soft hover:bg-raised-2/60"
          >
            <FileUp className="h-4 w-4" />
            Import from CSV
          </Link>
        )}
      </div>
    </div>
  );
}
