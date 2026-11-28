"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Pencil, Trophy, Undo2 } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { METHOD_META } from "@/components/method-meta";
import { useStudentSheet } from "@/components/student-sheet";
import { useEventSheet } from "@/components/event-sheet";
import { useScanner } from "@/components/scanner-sheet";
import { Screen } from "@/components/guard";
import { TOP_CONTROL, usePageHeader } from "@/components/page-header";
import { HouseCrest } from "@/components/house-crest";
import { ArrivalsChart, chartHouseOrder } from "@/components/report-charts";
import { StudentGroup, StudentRow, studentMeta } from "@/components/student-row";
import {
  LiveDot,
  Panel,
  SectionLabel,
  Tile,
  TileChevron,
  TileText,
} from "@/components/ui/kit";
import {
  canAwardPoints,
  canManageEvents,
  canUndoCheckin,
  canViewEvents,
} from "@/lib/permissions";
import { repo } from "@/lib/repo";
import {
  daysUntil,
  eventTiming,
  formatClockShort,
  formatEventDate,
  formatTime,
  relativeTime,
} from "@/lib/format";
import { houseVars } from "@/lib/config";
import type { Checkin, House, SchoolEvent, Student } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DATA_CHANGED_EVENT } from "@/lib/data-events";

interface CheckinRow {
  checkin: Checkin;
  student: Student | null;
}

/** Arrivals bucketed by time; bucket size picked to land ≤ 9 bars. */
function arrivalBuckets(
  times: number[]
): { label: string; arrivals: number }[] {
  if (times.length === 0) return [];
  const min = Math.min(...times);
  const max = Math.max(...times);
  const sizes = [15, 30, 60, 120].map((m) => m * 60_000);
  const size = sizes.find((s) => (max - min) / s <= 8) ?? sizes[3];
  const start = Math.floor(min / size) * size;
  const buckets = Array.from(
    { length: Math.floor((max - start) / size) + 1 },
    (_, i) => ({ t: start + i * size, count: 0 })
  );
  for (const t of times) buckets[Math.floor((t - start) / size)].count += 1;
  return buckets.map((b) => ({
    label: formatClockShort(b.t),
    arrivals: b.count,
  }));
}

/** "0:58" — hours:minutes since the first check-in. */
function elapsedLabel(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * The event's turnout card: total, share of school, the house split as
 * rounded segments, and a column per house — the leader on a raised tile.
 */
function EventSplit({
  byHouse,
  total,
  schoolSize,
}: {
  byHouse: { house: House; count: number }[];
  total: number;
  schoolSize: number;
}) {
  const pct = schoolSize > 0 ? Math.round((total / schoolSize) * 100) : null;
  const order = chartHouseOrder(byHouse.map((b) => b.house));
  const sorted = [...byHouse].sort(
    (a, b) =>
      b.count - a.count ||
      order.findIndex((h) => h.id === a.house.id) -
        order.findIndex((h) => h.id === b.house.id)
  );
  const leaderId = total > 0 ? sorted[0]?.house.id : undefined;
  return (
    <Panel className="gap-3 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-baseline gap-2">
          <span className="text-[44px] font-black leading-none tracking-[-0.02em] tabular-nums text-ink">
            {total}
          </span>
          <span className="text-[15px] font-semibold text-ink-2">checked in</span>
        </span>
        {pct != null && (
          <span className="text-[13px] font-semibold tabular-nums text-ink-3">
            {pct}% of school
          </span>
        )}
      </div>
      <div className="flex h-2 gap-1" aria-hidden>
        {total > 0 ? (
          sorted
            .filter((b) => b.count > 0)
            .map((b) => (
              <span
                key={b.house.id}
                className="rounded-full"
                style={{ flex: b.count, backgroundColor: b.house.color }}
              />
            ))
        ) : (
          <span className="flex-1 rounded-full bg-track" />
        )}
      </div>
      <div className="mt-0.5 grid grid-cols-4 gap-1">
        {sorted.map(({ house, count }) => {
          const lead = house.id === leaderId;
          return (
            <div
              key={house.id}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-2xl pb-2.5 pt-3",
                lead && "bg-raised"
              )}
              style={houseVars(house.color)}
            >
              <HouseCrest house={house} size={34} />
              <span className="text-xl font-black leading-none tabular-nums text-ink">
                {count}
              </span>
              <span
                className={cn(
                  "max-w-full truncate px-1 text-xs font-semibold leading-none",
                  lead ? "text-house" : "text-ink-2"
                )}
              >
                {house.name}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function EventDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { session, houses, houseById } = useSession();
  // Students reach this page from their own check-in history: they see
  // the scoreboard and recap, never the roster-level check-in feed.
  const isStaff = canViewEvents(session.role);
  const [event, setEvent] = useState<SchoolEvent | null>(null);
  const [rows, setRows] = useState<CheckinRow[] | null>(null);
  const [awarded, setAwarded] = useState(0);
  const [schoolSize, setSchoolSize] = useState(0);
  const [version, setVersion] = useState(0);
  // Ticks for the live feed's relative times and the elapsed clock.
  const [now, setNow] = useState(() => Date.now());
  const { openStudent } = useStudentSheet();
  const { openEditEvent } = useEventSheet();
  const { setProspect } = useScanner();

  const timing = event ? eventTiming(event.date) : null;
  const total = rows?.length ?? 0;
  const firstAt = useMemo(
    () =>
      rows && rows.length > 0
        ? Math.min(...rows.map((r) => new Date(r.checkin.createdAt).getTime()))
        : null,
    [rows]
  );

  const { role } = session;
  const headerActions = useMemo(
    () =>
      event && canManageEvents(role) ? (
        <button
          type="button"
          onClick={() => openEditEvent(event)}
          aria-label="Edit"
          className={TOP_CONTROL}
        >
          <Pencil className="h-[18px] w-[18px]" />
        </button>
      ) : undefined,
    [event, role, openEditEvent]
  );
  const elapsed = firstAt != null ? elapsedLabel(now - firstAt) : null;
  const headerSubtitle = useMemo(() => {
    if (!event) return undefined;
    if (timing === "today") {
      return elapsed ? (
        <span className="inline-flex items-center gap-1.5 text-live">
          <LiveDot />
          Live · {elapsed}
        </span>
      ) : (
        "Today · not started"
      );
    }
    if (timing === "future") {
      const d = daysUntil(event.date);
      return `${formatEventDate(event.date)} · in ${d} day${d === 1 ? "" : "s"}`;
    }
    return `${formatEventDate(event.date)} · Recap`;
  }, [event, timing, elapsed]);
  usePageHeader(event?.name ?? "Event", isStaff ? "/events" : "/points", {
    actions: headerActions,
    subtitle: headerSubtitle,
  });

  // Offer this event to the scanner bar ("Ready to scan") while viewing a
  // live or upcoming event. Keyed on id/date, not the object — refetches
  // must not churn the prospect.
  const evId = event?.id;
  const evDate = event?.date;
  useEffect(() => {
    if (!isStaff || !evId || !evDate || eventTiming(evDate) === "past") return;
    setProspect(evId);
    return () => setProspect(null);
  }, [isStaff, evId, evDate, setProspect]);

  useEffect(() => {
    if (!evDate || eventTiming(evDate) !== "today") return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [evDate]);

  const byHouse = useMemo(
    () =>
      houses.map((h) => ({
        house: h,
        count: rows?.filter((r) => r.student?.houseId === h.id).length ?? 0,
      })),
    [houses, rows]
  );

  // Refetch when the student card or scanner checks someone in.
  useEffect(() => {
    const bump = () => {
      setVersion((v) => v + 1);
      setNow(Date.now());
    };
    window.addEventListener(DATA_CHANGED_EVENT, bump);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, bump);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const e = await repo.getEvent(params.id);
      if (!e) {
        router.replace("/events");
        return;
      }
      const [checkins, awards, students] = await Promise.all([
        repo.listCheckins(e.id),
        repo.listAwards(e.id),
        repo.listStudents(),
      ]);
      // Join against the roster we already fetched — one lookup map
      // instead of a repo call per check-in.
      const byId = new Map(students.map((s) => [s.id, s]));
      const withStudents = checkins.map((checkin) => ({
        checkin,
        student: byId.get(checkin.studentId) ?? null,
      }));
      if (cancelled) return;
      setEvent(e);
      setRows(withStudents);
      setAwarded(awards.reduce((sum, a) => sum + a.points, 0));
      setSchoolSize(students.length);
    })();
    return () => {
      cancelled = true;
    };
  }, [params.id, router, version]);

  if (!event) {
    return (
      <Screen>
        <div className="h-48 animate-pulse rounded-[26px] bg-card" />
      </Screen>
    );
  }

  const past = timing === "past";
  const undo = async (checkinId: string) => {
    await repo.undoCheckin(checkinId);
    setVersion((v) => v + 1);
    // Same contract as every other write: tell live views (scanner bar
    // tally, events hub hero) the counts changed.
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
  };

  const leader = byHouse.reduce(
    (best, b) => (b.count > (best?.count ?? 0) ? b : best),
    null as (typeof byHouse)[number] | null
  );
  const feedRows = [...(rows ?? [])].sort((a, b) =>
    b.checkin.createdAt.localeCompare(a.checkin.createdAt)
  );

  // Recap extras.
  const buckets = past
    ? arrivalBuckets((rows ?? []).map((r) => new Date(r.checkin.createdAt).getTime()))
    : [];
  const peakBucket =
    past && total >= 3
      ? buckets.reduce((best, b) => (b.arrivals > best.arrivals ? b : best))
      : null;
  const methodCounts = { qr: 0, id_scan: 0, manual: 0 } as Record<
    Checkin["method"],
    number
  >;
  for (const r of rows ?? []) methodCounts[r.checkin.method] += 1;

  const canUndo = canUndoCheckin(session.role);

  return (
    <Screen className="flex flex-col gap-3">
      <EventSplit byHouse={byHouse} total={total} schoolSize={schoolSize} />

      {past && leader && leader.count > 0 && (
        <Tile className="bg-house-card" style={houseVars(leader.house.color)}>
          <Trophy className="text-house h-5 w-5 shrink-0" />
          <TileText
            title={
              <span className="text-house font-extrabold">
                {leader.house.name} won the day
              </span>
            }
            sub={
              <>
                {leader.count} check-ins
                {total > 0 && (
                  <> · {Math.round((leader.count / total) * 100)}% of turnout</>
                )}
              </>
            }
          />
        </Tile>
      )}

      {timing === "future" && event.tier === "major" && (
        <Tile>
          <Trophy className="h-5 w-5 shrink-0 text-ink-2" />
          <TileText
            title={`${event.pointsPool.toLocaleString()} points at stake`}
            sub="Major event"
          />
        </Tile>
      )}

      {canAwardPoints(session.role) ? (
        <Tile href={`/events/${event.id}/award`}>
          <Trophy className="h-5 w-5 shrink-0 text-ink-2" />
          <TileText
            title={awarded > 0 ? "Points awarded" : "Award points"}
            sub={
              awarded > 0
                ? `${awarded.toLocaleString()} of ${event.pointsPool.toLocaleString()} points`
                : `${event.pointsPool.toLocaleString()} points in the pool`
            }
          />
          <TileChevron />
        </Tile>
      ) : (
        past &&
        awarded > 0 && (
          <Tile>
            <Trophy className="h-5 w-5 shrink-0 text-ink-2" />
            <TileText
              title={`${awarded.toLocaleString()} points awarded`}
              sub={`of a ${event.pointsPool.toLocaleString()}-point pool`}
            />
          </Tile>
        )
      )}

      {past && buckets.length > 1 && (
        <Panel>
          <div className="flex items-baseline justify-between">
            <SectionLabel inCard>Arrivals</SectionLabel>
            {peakBucket && (
              <span className="text-xs font-semibold text-ink-2">
                Peak {peakBucket.label}
              </span>
            )}
          </div>
          <ArrivalsChart buckets={buckets} />
        </Panel>
      )}

      {past && total > 0 && (
        <Panel>
          <SectionLabel inCard>How they checked in</SectionLabel>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(METHOD_META) as (keyof typeof METHOD_META)[]).map((m) => {
              const meta = METHOD_META[m];
              return (
                <span
                  key={m}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-raised px-3 text-xs font-bold text-ink-soft"
                >
                  <meta.Icon className="h-3.5 w-3.5" />
                  {meta.label}
                  <span className="tabular-nums text-ink-2">
                    {Math.round((methodCounts[m] / total) * 100)}%
                  </span>
                </span>
              );
            })}
          </div>
        </Panel>
      )}

      {isStaff && (
        <div className="mt-1">
          <SectionLabel>{past ? "Check-ins" : "Latest"}</SectionLabel>
          {!rows ? (
            <div className="h-32 animate-pulse rounded-[22px] bg-card" />
          ) : feedRows.length === 0 ? (
            <p className="rounded-[20px] bg-card px-4 py-6 text-center text-sm text-ink-2">
              {timing === "today"
                ? "Nobody's checked in yet — open the scanner below to start."
                : "Nobody checked in."}
            </p>
          ) : (
            <StudentGroup tiles>
              {feedRows.map(({ checkin, student }) => {
                const house = student ? houseById(student.houseId) : undefined;
                const when = past
                  ? formatTime(checkin.createdAt)
                  : relativeTime(checkin.createdAt, now);
                return (
                  <StudentRow
                    key={checkin.id}
                    color={house?.color}
                    name={
                      student
                        ? `${student.firstName} ${student.lastName}`
                        : "(student removed)"
                    }
                    meta={student ? studentMeta(student.grade, house?.name) : undefined}
                    onClick={student ? () => openStudent(student.id) : undefined}
                    rightInteractive={canUndo}
                    className="min-h-[72px] py-2.5"
                    right={
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="text-[13px] font-semibold tabular-nums text-ink-2">
                          {when}
                        </span>
                        {canUndo && (
                          <button
                            type="button"
                            onClick={() => void undo(checkin.id)}
                            aria-label="Undo check-in"
                            title="Undo check-in"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-raised text-ink-2 transition-colors hover:bg-raised-2 hover:text-ink"
                          >
                            <Undo2 className="h-[15px] w-[15px]" />
                          </button>
                        )}
                      </span>
                    }
                  />
                );
              })}
            </StudentGroup>
          )}
        </div>
      )}
    </Screen>
  );
}

export default function EventDetailPage() {
  // Open to students too — their Points page links here for results.
  return <EventDetail />;
}
