"use client";

import { useMemo, useState } from "react";
import { useSession } from "@/components/session-provider";
import { useStudentSheet } from "@/components/student-sheet";
import { HouseFilter } from "@/components/house-filter";
import { StudentGroup, StudentRow, studentMeta } from "@/components/student-row";
import { CopyNamesButton } from "@/components/share-list-button";
import { BottomAction, BottomActionSpacer } from "@/components/ui/kit";
import type { Student } from "@/lib/types";

/**
 * A report's list of students worth a nudge: the headline count, house
 * chips, one group of rows, and "Copy names" pinned at the bottom (it
 * copies what the chips are showing).
 */
export function NudgeList({
  students,
  caption,
  copyTitle,
  copyNote,
  extraMeta,
  empty,
}: {
  students: Student[] | null;
  /** Follows the big count: "students haven't checked in yet". */
  caption: (n: number) => string;
  copyTitle: string;
  copyNote: string;
  /** Appended to a row's "Grade · House" line. */
  extraMeta?: (s: Student) => React.ReactNode;
  empty: string;
}) {
  const { houseById } = useSession();
  const { openStudent } = useStudentSheet();
  const [house, setHouse] = useState<string | null>(null);
  const shown = useMemo(
    () =>
      (students ?? [])
        .filter((s) => !house || s.houseId === house)
        .sort((a, b) =>
          `${a.lastName} ${a.firstName}`.localeCompare(
            `${b.lastName} ${b.firstName}`
          )
        ),
    [students, house]
  );

  if (!students) {
    return <div className="h-48 animate-pulse rounded-[22px] bg-card" />;
  }

  return (
    <>
      <p className="mx-1 flex items-baseline gap-2.5">
        <span className="text-[44px] font-black leading-none tabular-nums text-ink">
          {shown.length}
        </span>
        <span className="text-[15px] text-ink-2">{caption(shown.length)}</span>
      </p>
      <HouseFilter value={house} onChange={setHouse} />
      {shown.length === 0 ? (
        <p className="rounded-[22px] bg-card px-4 py-8 text-center text-sm font-semibold text-ink-2">
          {empty}
        </p>
      ) : (
        <StudentGroup>
          {shown.map((s) => {
            const h = houseById(s.houseId);
            return (
              <StudentRow
                key={s.id}
                color={h?.color}
                name={`${s.firstName} ${s.lastName}`}
                meta={studentMeta(s.grade, h?.name, extraMeta?.(s))}
                onClick={() => openStudent(s.id)}
              />
            );
          })}
        </StudentGroup>
      )}
      <BottomActionSpacer />
      <BottomAction>
        <CopyNamesButton
          title={copyTitle}
          note={copyNote}
          students={shown}
          houseById={houseById}
        />
      </BottomAction>
    </>
  );
}
