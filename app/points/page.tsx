"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Trophy } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { usePageChrome } from "@/components/page-header";
import { Guard, Screen } from "@/components/guard";
import { HouseCrest } from "@/components/house-crest";
import {
  DateTile,
  SectionLabel,
  Tile,
  TileChevron,
  TileMeta,
  TileText,
  TileTitle,
  Tiles,
} from "@/components/ui/kit";
import { repo } from "@/lib/repo";
import { eventTiming, formatShortDate, ordinal } from "@/lib/format";
import { houseShades, houseVars } from "@/lib/config";
import type { Checkin, SchoolEvent } from "@/lib/types";

interface Row {
  checkin: Checkin;
  event: SchoolEvent | null;
  /** What this event produced for the student's house. */
  outcome: { points: number; won: boolean };
}

function MyPoints() {
  const { currentStudent, houseById } = useSession();
  usePageChrome({ title: "My points" });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [standing, setStanding] = useState<{ rank: number; points: number } | null>(null);
  const [eventsSoFar, setEventsSoFar] = useState(0);
  const [nextEvent, setNextEvent] = useState<SchoolEvent | null>(null);

  useEffect(() => {
    if (!currentStudent) return;
    let cancelled = false;
    (async () => {
      const [checkins, events, board, awards, students] = await Promise.all([
        repo.listCheckinsByStudent(currentStudent.id),
        repo.listEvents(),
        repo.leaderboard(),
        repo.listAwards(),
        repo.listStudents(),
      ]);
      const eventById = new Map(events.map((e) => [e.id, e]));
      const houseOf = new Map(students.map((s) => [s.id, s.houseId]));
      const myHouse = currentStudent.houseId;

      // What each of my events actually produced for my house.
      const outcomes = new Map<string, { points: number; won: boolean }>();
      await Promise.all(
        checkins.map(async (c) => {
          const eventCheckins = await repo.listCheckins(c.eventId);
          const counts = new Map<string, number>();
          for (const ec of eventCheckins) {
            const hid = houseOf.get(ec.studentId);
            if (hid) counts.set(hid, (counts.get(hid) ?? 0) + 1);
          }
          const mine = counts.get(myHouse) ?? 0;
          const best = Math.max(...counts.values(), 0);
          outcomes.set(c.eventId, {
            points: awards
              .filter((a) => a.eventId === c.eventId && a.houseId === myHouse)
              .reduce((sum, a) => sum + a.points, 0),
            won: mine > 0 && mine === best,
          });
        })
      );

      const withEvents = checkins.map((checkin) => ({
        checkin,
        event: eventById.get(checkin.eventId) ?? null,
        outcome: outcomes.get(checkin.eventId) ?? { points: 0, won: false },
      }));
      const upcoming = events
        .filter((e) => eventTiming(e.date) === "future")
        .sort((a, b) => a.date.localeCompare(b.date));
      if (cancelled) return;
      // Newest event first (check-in list is already newest-first).
      setRows(withEvents);
      const rank = board.findIndex((r) => r.house.id === myHouse);
      setStanding({
        rank: rank + 1,
        points: board[rank]?.points ?? 0,
      });
      setEventsSoFar(events.filter((e) => eventTiming(e.date) !== "future").length);
      setNextEvent(upcoming[0] ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentStudent]);

  if (!currentStudent) {
    return (
      <Screen>
        <p className="py-10 text-center text-sm text-ink-2">
          Pick a student on the Account page first.
        </p>
      </Screen>
    );
  }

  const house = houseById(currentStudent.houseId);
  const shades = house ? houseShades(house.color) : null;
  const attended = rows?.length ?? 0;
  const segments = Math.max(eventsSoFar, attended);

  return (
    <Screen className="flex flex-col gap-3">
      <div
        className="flex flex-col gap-3.5 rounded-[28px] p-5 text-white"
        style={{ ...houseVars(house?.color), background: shades?.deep ?? "#292524" }}
      >
        <span className="flex items-baseline gap-2.5">
          <span className="text-5xl font-black leading-none tabular-nums">
            {rows ? attended : "–"}
          </span>
          <span className="text-base font-semibold text-white/80">
            of {segments} event{segments === 1 ? "" : "s"}
          </span>
        </span>
        {segments > 0 && (
          <div className="flex gap-1" aria-hidden>
            {Array.from({ length: segments }, (_, i) => (
              <span
                key={i}
                className="h-1.5 flex-1 rounded-full"
                style={{
                  background:
                    i < attended ? shades?.tint ?? "#ffffff" : "rgba(255,255,255,0.14)",
                }}
              />
            ))}
          </div>
        )}
        {house && standing && (
          <span className="flex items-center gap-2 text-sm font-semibold text-white/80">
            <HouseCrest house={house} size={26} />
            {house.name} is {ordinal(standing.rank)} · {standing.points.toLocaleString()} pts
          </span>
        )}
      </div>

      {nextEvent && (
        <Tile href={`/events/${nextEvent.id}`} className="py-3.5">
          <DateTile date={nextEvent.date} />
          <TileText title={nextEvent.name} sub="Next event" />
          <TileChevron />
        </Tile>
      )}

      <div className="mt-1">
        <SectionLabel>My check-ins</SectionLabel>
        {!rows ? (
          <div className="h-40 animate-pulse rounded-[20px] bg-card" />
        ) : rows.length === 0 ? (
          <div className="rounded-[20px] bg-card p-6 text-center">
            <p className="font-semibold text-ink">No check-ins yet</p>
            <p className="mt-1 text-sm text-ink-2">
              Show your pass at the next event and it&apos;ll appear here.
            </p>
            <Link
              href="/pass"
              className="mt-3 inline-block text-sm font-semibold text-ink underline underline-offset-2"
            >
              Open my pass
            </Link>
          </div>
        ) : (
          <Tiles>
            {rows.map(({ checkin, event, outcome }) => {
              const today = event ? eventTiming(event.date) === "today" : false;
              return (
                <Tile
                  key={checkin.id}
                  href={event ? `/events/${event.id}` : "/points"}
                  style={houseVars(house?.color)}
                >
                  <TileTitle>{event?.name ?? "(event removed)"}</TileTitle>
                  {outcome.won && (
                    <Trophy
                      aria-label={`${house?.name ?? "Your house"} won`}
                      className="text-house h-3.5 w-3.5 shrink-0 [--nucleo-stroke-width:2.2]"
                    />
                  )}
                  {today ? (
                    <TileMeta className="text-live">Here</TileMeta>
                  ) : (
                    <TileMeta>
                      {event ? formatShortDate(event.date) : ""}
                    </TileMeta>
                  )}
                </Tile>
              );
            })}
          </Tiles>
        )}
      </div>
    </Screen>
  );
}

export default function PointsPage() {
  return (
    <Guard allow={(r) => r === "student"}>
      <MyPoints />
    </Guard>
  );
}
