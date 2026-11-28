"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import { Check, Undo2, UserCheck } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { StudentIdentity } from "@/components/identity";
import { repo } from "@/lib/repo";
import { formatShortDate } from "@/lib/format";
import type { Checkin, SchoolEvent, Student } from "@/lib/types";
import { BOTTOM_SHEET_IDS, BottomSheet } from "@/components/ui/sheet";
import { BIG_BUTTON, SectionLabel } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";
import { StudentForm } from "@/components/student-form";
import { DATA_CHANGED_EVENT, announceCheckin } from "@/lib/data-events";
import { houseVars } from "@/lib/config";
import { canUndoCheckin } from "@/lib/permissions";
import { cn } from "@/lib/utils";

interface StudentSheetContextValue {
  openStudent: (studentId: string) => void;
  /** Opens the "add student" form in a sheet. */
  openAddStudent: () => void;
}

const StudentSheetContext = createContext<StudentSheetContextValue | null>(
  null
);

export function useStudentSheet(): StudentSheetContextValue {
  const ctx = useContext(StudentSheetContext);
  if (!ctx) {
    throw new Error("useStudentSheet must be used within StudentSheetProvider");
  }
  return ctx;
}

interface HistoryRow {
  checkin: Checkin;
  event: SchoolEvent | null;
}

/**
 * The student card: the sheet sizes to its content and wears the
 * student's house. Crest-led identity, a big Check in (to the event being
 * run), then their check-ins.
 */
function SheetBody({
  studentId,
  onClose,
  onHouseColor,
}: {
  studentId: string;
  onClose: () => void;
  /** Lets the provider tint the sheet surface once the house is known. */
  onHouseColor: (color: string | null) => void;
}) {
  const { session, houseById } = useSession();
  const { toast } = useToast();
  const [student, setStudent] = useState<Student | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [activeEvent, setActiveEvent] = useState<SchoolEvent | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await repo.getStudent(studentId);
      const [checkins, events] = await Promise.all([
        s ? repo.listCheckinsByStudent(s.id) : Promise.resolve([]),
        repo.listEvents(),
      ]);
      const eventById = new Map(events.map((e) => [e.id, e]));
      const withEvents = checkins.map((checkin) => ({
        checkin,
        event: eventById.get(checkin.eventId) ?? null,
      }));
      const active = session.activeEventId
        ? eventById.get(session.activeEventId) ?? null
        : null;
      if (cancelled) return;
      setStudent(s);
      setHistory(withEvents);
      setActiveEvent(active);
    })();
    return () => {
      cancelled = true;
    };
  }, [studentId, session.activeEventId]);

  const house = student ? houseById(student.houseId) : undefined;
  useEffect(() => {
    onHouseColor(house?.color ?? null);
  }, [house?.color, onHouseColor]);

  if (!student) {
    return (
      <div className="px-5 pb-10 pt-6">
        <div className="h-48 animate-pulse rounded-[26px] bg-raised" />
      </div>
    );
  }

  const name = `${student.firstName} ${student.lastName}`;
  const activeCheckin =
    activeEvent != null
      ? history?.find((h) => h.checkin.eventId === activeEvent.id)?.checkin ??
        null
      : null;
  const alreadyInActive = activeCheckin != null;
  const canUndo = canUndoCheckin(session.role);

  // Undo in place: the card flips back to "Check in" and every list
  // listening for data changes (scanner search, event feed) follows.
  const undoActive = async () => {
    if (!activeCheckin) return;
    await repo.undoCheckin(activeCheckin.id);
    setHistory((h) => h?.filter((r) => r.checkin.id !== activeCheckin.id) ?? h);
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
  };

  const checkInNow = async () => {
    if (!activeEvent) return;
    const result = await repo.createCheckin({
      eventId: activeEvent.id,
      studentId: student.id,
      method: "manual",
      operatorId: session.staffId ?? "unknown",
    });
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
    onClose();
    if (result.status === "created") {
      const checkinId = result.checkin.id;
      // Opened from the scanner: its footer shows the check-in and Undo.
      if (
        announceCheckin({
          studentId: student.id,
          checkinId,
          eventId: activeEvent.id,
        })
      ) {
        return;
      }
      toast({
        message: `${name} checked in`,
        tone: "success",
        action: {
          label: "Undo",
          onPress: async () => {
            await repo.undoCheckin(checkinId);
            window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
          },
        },
      });
    } else {
      toast({
        message: `${name} is already checked in`,
        tone: "warning",
      });
    }
  };

  return (
    <div style={houseVars(house?.color)}>
      <div className="flex justify-center pb-0.5 pt-2.5">
        <span
          aria-hidden
          className="block h-[5px] w-10 rounded-full bg-ink-3/40"
        />
      </div>
      <div className="px-5 pt-3.5">
        <StudentIdentity name={name} grade={student.grade} house={house} />
      </div>

      <div className="flex flex-col gap-[18px] px-5 pb-10 pt-[22px]">
        {activeEvent &&
          (alreadyInActive ? (
            <div className="flex flex-col gap-2">
              <div className="bg-house-raised flex h-[54px] w-full items-center justify-center gap-2 rounded-full text-base font-bold text-live">
                <Check className="h-[18px] w-[18px] [--nucleo-stroke-width:2.6]" />
                Here
              </div>
              <p className="truncate text-center text-xs text-ink-2">
                at {activeEvent.name}
              </p>
              {canUndo && (
                <button
                  type="button"
                  onClick={() => void undoActive()}
                  className="bg-house-raised mx-auto mt-1 flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold text-ink transition-[filter] hover:brightness-110"
                >
                  <Undo2 className="h-[15px] w-[15px] [--nucleo-stroke-width:2.2]" />
                  Undo check-in
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                className={cn(BIG_BUTTON, "bg-house-prim")}
                onClick={() => void checkInNow()}
              >
                <UserCheck />
                Check in
              </button>
              <p className="truncate text-center text-xs text-ink-2">
                to {activeEvent.name}
              </p>
            </div>
          ))}

        <div>
          {!history ? (
            <div className="h-24 animate-pulse rounded-[18px] bg-raised" />
          ) : (
            <>
              <SectionLabel>
                {history.length === 1
                  ? "1 check-in"
                  : `${history.length} check-ins`}
              </SectionLabel>
              {history.length === 0 ? (
                <p className="bg-house-raised rounded-[18px] px-4 py-3.5 text-[15px] font-semibold text-ink-2">
                  No check-ins yet
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {history.map(({ checkin, event }) => (
                    <Link
                      key={checkin.id}
                      href={event ? `/events/${event.id}` : "/events"}
                      onClick={onClose}
                      className="bg-house-raised flex items-center gap-3 rounded-[18px] px-4 py-3.5 transition-[filter] hover:brightness-110"
                    >
                      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
                        {event?.name ?? "(event removed)"}
                      </span>
                      {event && (
                        <span className="shrink-0 text-[13px] font-semibold text-ink-2">
                          {formatShortDate(event.date)}
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <p className="text-center text-xs text-ink-3">
          Student #{student.studentNumber}
          {student.pending && (
            <span className="font-semibold text-warn"> · pending</span>
          )}
        </p>
      </div>
    </div>
  );
}

/**
 * App-wide bottom sheet for students — open it from any screen (students
 * list, event check-ins, reports) without losing your place.
 */
export function StudentSheetProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState<string | null>(null);
  const [cardColor, setCardColor] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // Remount the form on every open so it never shows the previous run's
  // values or "Saved" state.
  const [addCount, setAddCount] = useState(0);

  const openStudent = useCallback((id: string) => {
    setStudentId(id);
    setOpen(true);
  }, []);
  const openAddStudent = useCallback(() => {
    setAddCount((n) => n + 1);
    setAddOpen(true);
  }, []);
  const closeStudent = useCallback(() => setOpen(false), []);

  return (
    <StudentSheetContext.Provider value={{ openStudent, openAddStudent }}>
      {/* The page nests through each sheet's Root so the depth outlet in
          AppShell can read their travel and scale the page back. */}
      <BottomSheet
        presented={open}
        onPresentedChange={setOpen}
        title="Student"
        componentId={BOTTOM_SHEET_IDS.student}
        flush
        fit
        surfaceClassName={cardColor ? "bg-house-card" : undefined}
        surfaceStyle={cardColor ? houseVars(cardColor) : undefined}
        content={
          studentId && (
            // Keyed so opening a second student never flashes the
            // previous student's card while the fetch resolves.
            <SheetBody
              key={studentId}
              studentId={studentId}
              onClose={closeStudent}
              onHouseColor={setCardColor}
            />
          )
        }
      >
        {/* Forms in a sheet: Silk's Scroll keeps the focused input above
            the on-screen keyboard. */}
        <BottomSheet
          presented={addOpen}
          onPresentedChange={setAddOpen}
          title="Add student"
          componentId={BOTTOM_SHEET_IDS.addStudent}
          content={
            <div className="flex flex-col gap-[18px] pb-4">
              <div className="flex items-center justify-between pt-1">
                <h2 className="text-[22px] font-black tracking-[-0.02em] text-ink">
                  Add student
                </h2>
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="text-sm font-semibold text-ink-2 hover:text-ink"
                >
                  Cancel
                </button>
              </div>
              <StudentForm
                key={addCount}
                onNavigate={() => setAddOpen(false)}
                onSaved={() => {
                  setAddOpen(false);
                  window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
                }}
              />
            </div>
          }
        >
          {children}
        </BottomSheet>
      </BottomSheet>
    </StudentSheetContext.Provider>
  );
}
