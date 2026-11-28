"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Pencil, Trash2, Trophy, Users } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { useHouseSheet } from "@/components/house-sheet";
import { HouseCrest } from "@/components/house-crest";
import { Screen } from "@/components/guard";
import { TOP_CONTROL, usePageHeader } from "@/components/page-header";
import {
  SectionLabel,
  Tile,
  TileChevron,
  TileMeta,
  TileText,
  TileTitle,
  Tiles,
} from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";
import { canManageHouses, canViewStudents } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import { DATA_CHANGED_EVENT, notifyDataChanged } from "@/lib/data-events";
import { formatEventDate, ordinal } from "@/lib/format";
import { houseVars } from "@/lib/config";
import type { House, SchoolEvent } from "@/lib/types";
import { ConfirmButton } from "@/components/ui/confirm-button";

interface HouseData {
  house: House;
  points: number;
  rank: number;
  members: number;
  schoolSize: number;
  /** Events this house won on turnout, newest first. */
  eventRows: {
    event: SchoolEvent;
    checkins: number;
    won: boolean;
    points: number;
  }[];
}

function HouseDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const { openEditHouse } = useHouseSheet();
  const { toast } = useToast();
  const [data, setData] = useState<HouseData | null>(null);
  const [version, setVersion] = useState(0);

  const canManage = canManageHouses(session.role);
  // House standings are public; the member list link is staff-only.
  const canSeeRoster = canViewStudents(session.role);
  const headerActions = useMemo(
    () =>
      data && canManage ? (
        <button
          type="button"
          onClick={() => openEditHouse(data.house)}
          aria-label="Edit house"
          className={TOP_CONTROL}
        >
          <Pencil className="h-[18px] w-[18px]" />
        </button>
      ) : undefined,
    [data, canManage, openEditHouse]
  );
  usePageHeader(data?.house.name ?? "House", "/leaderboard", {
    actions: headerActions,
    hideTitle: true,
  });

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(DATA_CHANGED_EVENT, bump);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, bump);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const house = await repo.getHouse(params.id);
      if (!house) {
        router.replace("/leaderboard");
        return;
      }
      const [board, students, events, awards] = await Promise.all([
        repo.leaderboard(),
        repo.listStudents(),
        repo.listEvents(),
        repo.listAwards(),
      ]);
      const members = students.filter((s) => s.houseId === house.id);
      const memberIds = new Set(members.map((s) => s.id));
      const houseOf = new Map(students.map((s) => [s.id, s.houseId]));

      const eventRows = (
        await Promise.all(
          events.map(async (event) => {
            const checkins = await repo.listCheckins(event.id);
            if (checkins.length === 0) return null;
            const counts = new Map<string, number>();
            for (const c of checkins) {
              const hid = houseOf.get(c.studentId);
              if (hid) counts.set(hid, (counts.get(hid) ?? 0) + 1);
            }
            const mine = checkins.filter((c) => memberIds.has(c.studentId)).length;
            const best = Math.max(...counts.values(), 0);
            return {
              event,
              checkins: mine,
              won: mine > 0 && mine === best,
              points: awards
                .filter((a) => a.eventId === event.id && a.houseId === house.id)
                .reduce((sum, a) => sum + a.points, 0),
            };
          })
        )
      )
        .filter((r): r is NonNullable<typeof r> => r !== null)
        .sort((a, b) => b.event.date.localeCompare(a.event.date));

      if (cancelled) return;
      const row = board.find((r) => r.house.id === house.id);
      setData({
        house,
        points: row?.points ?? 0,
        rank: board.findIndex((r) => r.house.id === house.id) + 1,
        members: members.length,
        schoolSize: students.length,
        eventRows,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [params.id, router, version]);

  if (!data) {
    return (
      <Screen>
        <div className="h-48 animate-pulse rounded-[26px] bg-card" />
      </Screen>
    );
  }

  const { house, points, rank, members, eventRows } = data;

  const remove = async () => {
    try {
      await repo.deleteHouse(house.id);
      notifyDataChanged();
      toast({ message: `Deleted ${house.name}`, tone: "warning" });
      router.replace("/leaderboard");
    } catch (e) {
      toast({
        message: e instanceof Error ? e.message : "Could not delete the house.",
        tone: "warning",
        duration: 5000,
      });
    }
  };

  return (
    <Screen className="flex flex-col">
      <div style={houseVars(house.color)} className="flex flex-col">
        <div className="-mt-3 flex flex-col items-center text-center">
          <HouseCrest house={house} size={112} />
          <p className="mt-2 text-[32px] font-black tracking-[-0.03em] text-ink">
            {house.name}
          </p>
          <p className="text-house mt-1 inline-flex items-center gap-1.5 text-[15px] font-semibold">
            {rank === 1 && points > 0 && (
              <Trophy className="h-4 w-4 [--nucleo-stroke-width:2.2]" />
            )}
            {ordinal(rank)} · {points.toLocaleString()} points
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          <div>
            <SectionLabel className="mt-1.5">Recent events</SectionLabel>
            {eventRows.length === 0 ? (
              <p className="bg-house-card rounded-[20px] px-4 py-6 text-center text-sm text-ink-2">
                No events with check-ins yet.
              </p>
            ) : (
              <Tiles>
                {eventRows.map(({ event, checkins, won, points: pts }) => (
                  <Tile
                    key={event.id}
                    href={`/events/${event.id}`}
                    className="bg-house-card"
                  >
                    <TileText
                      title={event.name}
                      sub={`${formatEventDate(event.date)} · ${checkins} checked in`}
                    />
                    {won ? (
                      <TileMeta className="text-house inline-flex items-center gap-[5px]">
                        <Trophy
                          aria-label="Won"
                          className="h-3.5 w-3.5 [--nucleo-stroke-width:2.2]"
                        />
                        {pts > 0 ? `+${pts.toLocaleString()}` : "Won"}
                      </TileMeta>
                    ) : pts > 0 ? (
                      <TileMeta className="text-ink-soft">
                        +{pts.toLocaleString()}
                      </TileMeta>
                    ) : (
                      <TileMeta className="text-ink-3">—</TileMeta>
                    )}
                  </Tile>
                ))}
              </Tiles>
            )}
          </div>

          {canSeeRoster ? (
            <Tile href={`/students?house=${house.id}`} className="bg-house-card py-4">
              <Users className="h-[18px] w-[18px] shrink-0 text-ink-2" />
              <TileTitle>{members} members</TileTitle>
              <TileChevron />
            </Tile>
          ) : (
            <Tile className="bg-house-card py-4">
              <Users className="h-[18px] w-[18px] shrink-0 text-ink-2" />
              <TileTitle>{members} members</TileTitle>
            </Tile>
          )}

          {canManage && (
            <div className="pt-3">
              <ConfirmButton
                label="Delete house"
                confirmLabel="Tap again to delete"
                icon={<Trash2 className="h-4 w-4" />}
                onConfirm={remove}
              />
              <p className="mt-2 text-center text-xs text-ink-3">
                Only possible once no students or awarded points reference it.
              </p>
            </div>
          )}
        </div>
      </div>
    </Screen>
  );
}

export default function HousePage() {
  // Standings are for everyone — this is the page the leaderboard rows
  // finally lead to, students included.
  return <HouseDetail />;
}
