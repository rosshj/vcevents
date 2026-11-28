"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, UserX } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { usePageChrome } from "@/components/page-header";
import { Guard, Screen } from "@/components/guard";
import { canViewReports } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import { GRADES } from "@/lib/config";
import { eventTiming, formatEventDate } from "@/lib/format";
import type { House, SchoolEvent } from "@/lib/types";
import {
  Panel,
  SectionLabel,
  Tile,
  TileChevron,
  TileMeta,
  TileText,
  Tiles,
} from "@/components/ui/kit";
import {
  chartHouseOrder,
  GradeParticipationBars,
  GradeRadar,
  HousePie,
} from "@/components/report-charts";
import { cn } from "@/lib/utils";

interface ReportData {
  totalStudents: number;
  participated: number;
  oneAndDone: number;
  totalCheckins: number;
  byGrade: { grade: number; total: number; participated: number }[];
  byHouse: { house: House; total: number; participated: number }[];
  houseCheckins: { house: House; count: number }[];
  gradeRates: Record<string, Record<number, number>>;
  pastEvents: { event: SchoolEvent; count: number }[];
}

function pct(part: number, total: number) {
  return total === 0 ? 0 : Math.round((part / total) * 100);
}

const SHORT_STOP = new Set([
  "welcome", "back", "grade", "night", "run", "assembly", "house", "the",
  "annual", "day", "open", "and", "of", "a",
]);

/** "Welcome Back BBQ" → "BBQ": a one-word axis label for an event. */
function shortEventLabel(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const pick =
    words.find((w) => !SHORT_STOP.has(w.toLowerCase()) && !/^\d+$/.test(w)) ??
    words[0] ??
    "";
  return pick.length > 7 ? pick.slice(0, 6) + "." : pick;
}

/** Check-ins per event as plain bars; today's (live) bar in green. */
function EventBars({
  events,
}: {
  events: { event: SchoolEvent; count: number; live: boolean }[];
}) {
  const max = Math.max(...events.map((e) => e.count), 1);
  return (
    <div className="flex h-[120px] items-end gap-2.5" role="list">
      {events.map(({ event, count, live }) => (
        <Link
          key={event.id}
          href={`/events/${event.id}`}
          role="listitem"
          aria-label={`${event.name}: ${count} check-ins`}
          title={event.name}
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
        >
          <span
            className={cn(
              "text-xs font-bold tabular-nums",
              live ? "text-live" : "text-ink-2"
            )}
          >
            {count}
          </span>
          <span
            className={cn(
              "w-full rounded-t",
              live ? "bg-[#10b981]" : "bg-[#a8a29e]"
            )}
            style={{ height: Math.max(2, Math.round((count / max) * 82)) }}
          />
          <span className="max-w-full truncate text-[11px] font-semibold text-ink-3">
            {shortEventLabel(event.name)}
          </span>
        </Link>
      ))}
    </div>
  );
}

function ReportsScreen() {
  const { houses } = useSession();
  const [data, setData] = useState<ReportData | null>(null);
  usePageChrome({
    title: "Reports",
    subtitle: "This season",
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [students, events] = await Promise.all([
        repo.listStudents(),
        repo.listEvents(),
      ]);
      const perEvent = await Promise.all(
        events.map(async (event) => ({
          event,
          checkins: await repo.listCheckins(event.id),
        }))
      );
      const countByStudent = new Map<string, number>();
      for (const { checkins } of perEvent) {
        for (const c of checkins) {
          countByStudent.set(c.studentId, (countByStudent.get(c.studentId) ?? 0) + 1);
        }
      }
      const participatedIds = new Set(countByStudent.keys());
      const byGrade = GRADES.map((grade) => {
        const group = students.filter((s) => s.grade === grade);
        return {
          grade,
          total: group.length,
          participated: group.filter((s) => participatedIds.has(s.id)).length,
        };
      });
      const byHouse = houses.map((house) => {
        const group = students.filter((s) => s.houseId === house.id);
        return {
          house,
          total: group.length,
          participated: group.filter((s) => participatedIds.has(s.id)).length,
        };
      });
      const pastEvents = perEvent
        .filter(({ event }) => eventTiming(event.date) !== "future")
        .sort((a, b) => b.event.date.localeCompare(a.event.date))
        .map(({ event, checkins }) => ({ event, count: checkins.length }));
      const houseOf = new Map(students.map((s) => [s.id, s.houseId]));
      const checkinsByHouse = new Map<string, number>();
      let totalCheckins = 0;
      for (const { checkins } of perEvent) {
        for (const c of checkins) {
          totalCheckins++;
          const hid = houseOf.get(c.studentId);
          if (hid) checkinsByHouse.set(hid, (checkinsByHouse.get(hid) ?? 0) + 1);
        }
      }
      const orderedHouses = chartHouseOrder(houses);
      const houseCheckins = orderedHouses.map((house) => ({
        house,
        count: checkinsByHouse.get(house.id) ?? 0,
      }));
      const gradeRates: Record<string, Record<number, number>> = {};
      for (const house of houses) {
        gradeRates[house.id] = {};
        for (const grade of GRADES) {
          const cohort = students.filter(
            (s) => s.houseId === house.id && s.grade === grade
          );
          const active = cohort.filter((s) => participatedIds.has(s.id)).length;
          gradeRates[house.id][grade] = pct(active, cohort.length);
        }
      }
      if (cancelled) return;
      setData({
        totalStudents: students.length,
        participated: participatedIds.size,
        oneAndDone: [...countByStudent.values()].filter((n) => n === 1).length,
        totalCheckins,
        byGrade,
        byHouse,
        houseCheckins,
        gradeRates,
        pastEvents,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [houses]);

  if (!data) {
    return (
      <Screen>
        <div className="h-64 animate-pulse rounded-[26px] bg-card" />
      </Screen>
    );
  }

  const uninvolved = data.totalStudents - data.participated;
  const maxRate = Math.max(
    ...data.byHouse.map((h) => pct(h.participated, h.total)),
    1
  );
  const barEvents = [...data.pastEvents]
    .reverse()
    .slice(-6)
    .map(({ event, count }) => ({
      event,
      count,
      live: eventTiming(event.date) === "today",
    }));

  return (
    <Screen className="flex flex-col gap-2.5">
      <Panel className="p-[18px]">
        <span className="flex items-baseline gap-2.5">
          <span className="text-[44px] font-black leading-none text-ink">
            {pct(data.participated, data.totalStudents)}%
          </span>
          <span className="text-[15px] leading-snug text-ink-2">
            of students have come
            <br />
            to at least one event
          </span>
        </span>
      </Panel>

      {barEvents.length > 0 && (
        <Panel>
          <SectionLabel inCard>Check-ins per event</SectionLabel>
          <EventBars events={barEvents} />
        </Panel>
      )}

      <Panel>
        <SectionLabel inCard>By house</SectionLabel>
        {[...data.byHouse]
          .sort((a, b) => pct(b.participated, b.total) - pct(a.participated, a.total))
          .map((h) => {
            const rate = pct(h.participated, h.total);
            return (
              <div
                key={h.house.id}
                className="grid grid-cols-[92px_1fr_36px] items-center gap-2.5 text-[13px]"
              >
                <span className="flex min-w-0 items-center gap-[7px] font-semibold text-ink">
                  <span
                    aria-hidden
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: h.house.color }}
                  />
                  <span className="truncate">{h.house.name}</span>
                </span>
                <span className="h-2 overflow-hidden rounded bg-track">
                  <span
                    className="block h-full rounded"
                    style={{
                      width: `${(rate / maxRate) * 100}%`,
                      backgroundColor: h.house.color,
                    }}
                  />
                </span>
                <span className="text-right font-bold tabular-nums text-ink">
                  {rate}%
                </span>
              </div>
            );
          })}
      </Panel>

      <div className="mt-1.5">
        <SectionLabel>Worth a nudge</SectionLabel>
        <Tiles>
          <Tile href="/reports/uninvolved">
            <UserX className="h-5 w-5 shrink-0 text-ink-2" />
            <TileText title="Uninvolved students" sub="No check-ins this year" />
            <TileMeta className="text-ink">{uninvolved}</TileMeta>
            <TileChevron />
          </Tile>
          <Tile href="/reports/one-and-done">
            <ClipboardList className="h-5 w-5 shrink-0 text-ink-2" />
            <TileText
              title="One-and-done students"
              sub="Came once, haven't been back"
            />
            <TileMeta className="text-ink">{data.oneAndDone}</TileMeta>
            <TileChevron />
          </Tile>
        </Tiles>
      </div>

      <Panel className="mt-1.5">
        <SectionLabel inCard>Check-ins by house</SectionLabel>
        <HousePie rows={data.houseCheckins} total={data.totalCheckins} />
      </Panel>

      <Panel>
        <SectionLabel inCard>House engagement by grade</SectionLabel>
        <p className="-mt-1.5 text-xs text-ink-3">
          Share of each house&apos;s students in each grade who have checked in
          to at least one event this year.
        </p>
        <GradeRadar
          houses={data.houseCheckins.map((r) => r.house)}
          rates={data.gradeRates}
        />
      </Panel>

      <Panel>
        <SectionLabel inCard>Participation by grade</SectionLabel>
        <GradeParticipationBars byGrade={data.byGrade} />
      </Panel>

      <div className="mt-1.5">
        <SectionLabel>Event attendance</SectionLabel>
        <Tiles>
          {data.pastEvents.map(({ event, count }) => (
            <Tile key={event.id} href={`/events/${event.id}`}>
              <TileText title={event.name} sub={formatEventDate(event.date)} />
              <TileMeta className="text-ink">
                {count}{" "}
                <span className="font-normal text-ink-3">
                  ({pct(count, data.totalStudents)}%)
                </span>
              </TileMeta>
              <TileChevron />
            </Tile>
          ))}
        </Tiles>
      </div>

      <p className="px-1 pt-1 text-xs text-ink-3">
        {data.totalCheckins.toLocaleString()} check-ins across{" "}
        {data.pastEvents.length} events · {data.participated} of{" "}
        {data.totalStudents} students
      </p>
    </Screen>
  );
}

export default function ReportsPage() {
  return (
    <Guard allow={canViewReports}>
      <ReportsScreen />
    </Guard>
  );
}
