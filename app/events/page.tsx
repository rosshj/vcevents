"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Trophy } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { useEventSheet } from "@/components/event-sheet";
import { usePageChrome } from "@/components/page-header";
import { Guard, Screen } from "@/components/guard";
import { ScrollEdgeFades } from "@/components/scroll-edge-fades";
import {
  DateTile,
  LiveDot,
  SectionLabel,
  Tile,
  TileChevron,
  TileMeta,
  TileText,
  TileTitle,
  Tiles,
} from "@/components/ui/kit";
import { canManageEvents, canViewEvents } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import {
  daysUntil,
  eventTiming,
  formatEventDate,
  weekdayShort,
  type EventTiming,
} from "@/lib/format";
import type { House, SchoolEvent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DATA_CHANGED_EVENT } from "@/lib/data-events";

interface EventRow {
  event: SchoolEvent;
  checkins: number;
  awarded: number;
  timing: EventTiming;
  /** houseId -> check-in count, for the race bar and fingerprint strips. */
  houseCounts: Record<string, number>;
}

interface HubData {
  rows: EventRow[];
  schoolSize: number;
}

async function fetchData(): Promise<HubData> {
  const [events, students] = await Promise.all([
    repo.listEvents(),
    repo.listStudents(),
  ]);
  const houseOf = new Map(students.map((s) => [s.id, s.houseId]));
  const rows = await Promise.all(
    events.map(async (event) => {
      const [checkins, awards] = await Promise.all([
        repo.listCheckins(event.id),
        repo.listAwards(event.id),
      ]);
      const houseCounts: Record<string, number> = {};
      for (const c of checkins) {
        const houseId = houseOf.get(c.studentId);
        if (houseId) houseCounts[houseId] = (houseCounts[houseId] ?? 0) + 1;
      }
      return {
        event,
        checkins: checkins.length,
        awarded: awards.reduce((sum, a) => sum + a.points, 0),
        timing: eventTiming(event.date),
        houseCounts,
      };
    })
  );
  return { rows, schoolSize: students.length };
}

function countdownLabel(date: string): string {
  const d = daysUntil(date);
  if (d <= 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d <= 7) return `${weekdayShort(date)} · in ${d} days`;
  return `in ${d} days`;
}

/** Today's event, promoted out of the list: the live scoreboard. */
function TodayHero({ row, houses }: { row: EventRow; houses: House[] }) {
  const { event, checkins, houseCounts } = row;
  // "0 checked in" before the first scan reads like a failed event; the
  // card only claims to be live once someone has actually checked in.
  const started = checkins > 0;
  const leader = houses.reduce(
    (best, h) =>
      (houseCounts[h.id] ?? 0) > (best ? houseCounts[best.id] ?? 0 : 0)
        ? h
        : best,
    null as House | null
  );

  return (
    <Link
      href={`/events/${event.id}`}
      className="flex flex-col gap-2.5 rounded-[28px] bg-card p-[18px] transition-[filter] hover:brightness-105"
    >
      <span className="flex items-center gap-2">
        <LiveDot on={started} />
        <span
          className={cn(
            "text-[11px] font-extrabold uppercase tracking-[0.08em]",
            started ? "text-live" : "text-ink-2"
          )}
        >
          {started ? "Happening now" : "Today"}
        </span>
      </span>
      <span className="text-[22px] font-black leading-[1.15] tracking-[-0.02em] text-ink">
        {event.name}
      </span>
      <span className="flex items-baseline gap-2">
        <span className="text-[40px] font-black leading-none tabular-nums text-ink">
          {checkins}
        </span>
        <span className="text-[15px] text-ink-2">checked in</span>
      </span>
      {leader && started ? (
        <span className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
          <span
            aria-hidden
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: leader.color }}
          />
          {leader.name} leads
        </span>
      ) : (
        <span className="text-sm font-semibold text-ink-2">
          Doors not open yet · tap to start scanning
        </span>
      )}
    </Link>
  );
}

/** No event today: the next one takes the hero slot with its countdown. */
function NextUpHero({ row }: { row: EventRow }) {
  const { event } = row;
  return (
    <Link
      href={`/events/${event.id}`}
      className="flex flex-col gap-3 rounded-[28px] bg-card p-[18px] transition-[filter] hover:brightness-105"
    >
      <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-2">
        Next up
      </span>
      <span className="flex items-center gap-3.5">
        <DateTile date={event.date} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-xl font-black tracking-[-0.02em] text-ink">
            {event.name}
          </span>
          <span className="text-sm text-ink-2">
            {formatEventDate(event.date)} · {countdownLabel(event.date)}
          </span>
        </span>
      </span>
      {event.tier === "major" && (
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-soft">
          <Trophy className="h-3.5 w-3.5" />
          {event.pointsPool.toLocaleString()} points at stake
        </span>
      )}
    </Link>
  );
}

function EventsScreen() {
  const { session, houses } = useSession();
  const { openNewEvent } = useEventSheet();
  const [data, setData] = useState<HubData | null>(null);
  const [version, setVersion] = useState(0);
  const [showPast, setShowPast] = useState(false);
  usePageChrome({
    title: "Events",
    onAdd: canManageEvents(session.role) ? openNewEvent : undefined,
    addLabel: "New event",
  });

  useEffect(() => {
    let cancelled = false;
    void fetchData().then((d) => {
      if (!cancelled) setData(d);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  // Creating events, manual check-ins, and camera scans all announce
  // themselves — the hero's live numbers ride along.
  useEffect(() => {
    const refetch = () => setVersion((v) => v + 1);
    window.addEventListener(DATA_CHANGED_EVENT, refetch);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, refetch);
  }, []);

  if (!data) {
    return (
      <Screen>
        <div className="h-48 animate-pulse rounded-[28px] bg-card" />
      </Screen>
    );
  }

  const { rows, schoolSize } = data;
  // Today's busiest event is the hero; any other today events lead the
  // coming-up list.
  const todayRows = rows
    .filter((r) => r.timing === "today")
    .sort((a, b) => b.checkins - a.checkins);
  const hero = todayRows[0] ?? null;
  const upcoming = rows
    .filter((r) => r.timing === "future")
    .sort((a, b) => a.event.date.localeCompare(b.event.date));
  const nextUp = hero ? null : upcoming[0] ?? null;
  const comingUp = [...todayRows.slice(1), ...(nextUp ? upcoming.slice(1) : upcoming)];
  const pastRows = rows
    .filter((r) => r.timing === "past")
    .sort((a, b) => b.event.date.localeCompare(a.event.date));

  return (
    <Screen className="flex flex-col gap-3">
      <ScrollEdgeFades />
      {hero && <TodayHero row={hero} houses={houses} />}
      {nextUp && <NextUpHero row={nextUp} />}

      {comingUp.length > 0 && (
        <div>
          <SectionLabel className="mt-1.5">Coming up</SectionLabel>
          <Tiles>
            {comingUp.map(({ event, timing }) => (
              <Tile key={event.id} href={`/events/${event.id}`}>
                <DateTile date={event.date} />
                <TileTitle>{event.name}</TileTitle>
                {timing === "today" && (
                  <TileMeta className="text-live">Today</TileMeta>
                )}
                <TileChevron />
              </Tile>
            ))}
          </Tiles>
        </div>
      )}

      {pastRows.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={showPast}
            onClick={() => setShowPast((v) => !v)}
            className="flex w-full items-center justify-between px-1 py-1 text-sm font-semibold text-ink-2 hover:text-ink"
          >
            {pastRows.length} past event{pastRows.length === 1 ? "" : "s"}
            <ChevronRight
              className={cn(
                "h-4 w-4 transition-transform",
                showPast && "rotate-90"
              )}
            />
          </button>
          {showPast && (
            <Tiles className="mt-2">
              {pastRows.map(({ event, checkins, awarded }) => {
                const pct =
                  schoolSize > 0 ? Math.round((checkins / schoolSize) * 100) : null;
                return (
                  <Tile key={event.id} href={`/events/${event.id}`}>
                    <DateTile date={event.date} muted />
                    <TileText
                      title={event.name}
                      sub={
                        <>
                          {checkins} checked in
                          {pct != null && checkins > 0 && <> · {pct}%</>}
                          {awarded > 0 ? (
                            <> · {awarded.toLocaleString()} pts awarded</>
                          ) : checkins > 0 ? (
                            <span className="text-warn"> · points not awarded</span>
                          ) : null}
                        </>
                      }
                    />
                    <TileChevron />
                  </Tile>
                );
              })}
            </Tiles>
          )}
        </div>
      )}

      {rows.length === 0 && (
        <p className="py-10 text-center text-sm text-ink-2">No events yet.</p>
      )}
    </Screen>
  );
}

export default function EventsPage() {
  return (
    <Guard allow={canViewEvents}>
      <EventsScreen />
    </Guard>
  );
}
