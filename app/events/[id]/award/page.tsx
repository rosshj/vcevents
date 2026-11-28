"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Check, Plus } from "@/components/nucleo";
import { useSession } from "@/components/session-provider";
import { Guard, Screen } from "@/components/guard";
import { usePageHeader } from "@/components/page-header";
import { HouseCrest } from "@/components/house-crest";
import { canAwardPoints } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import { houseVars } from "@/lib/config";
import type { SchoolEvent } from "@/lib/types";
import { Textarea } from "@/components/ui/textarea";
import {
  BIG_BUTTON,
  BottomAction,
  BottomActionSpacer,
} from "@/components/ui/kit";
import { DATA_CHANGED_EVENT } from "@/lib/data-events";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

function AwardScreen() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { session, houses } = useSession();
  const { toast } = useToast();
  const [event, setEvent] = useState<SchoolEvent | null>(null);
  const [checkinsByHouse, setCheckinsByHouse] = useState<Record<string, number>>({});
  const [points, setPoints] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // The post-save navigation must not fire from an unmounted screen.
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (navTimer.current) clearTimeout(navTimer.current);
    },
    []
  );
  usePageHeader("Award points", `/events/${params.id}`, {
    subtitle: event?.name,
  });
  const [noteOpen, setNoteOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const e = await repo.getEvent(params.id);
      if (!e) {
        router.replace("/events");
        return;
      }
      const [checkins, students, awards] = await Promise.all([
        repo.listCheckins(e.id),
        repo.listStudents(),
        repo.listAwards(e.id),
      ]);
      const houseOf = new Map(students.map((s) => [s.id, s.houseId]));
      const counts: Record<string, number> = {};
      for (const c of checkins) {
        const hid = houseOf.get(c.studentId);
        if (hid) counts[hid] = (counts[hid] ?? 0) + 1;
      }
      if (cancelled) return;
      setEvent(e);
      setCheckinsByHouse(counts);
      setPoints(
        Object.fromEntries(
          awards.map((a) => [a.houseId, String(a.points)])
        )
      );
      if (awards[0]) setNote(awards[0].note);
    })();
    return () => {
      cancelled = true;
    };
  }, [params.id, router]);

  const totalAssigned = useMemo(
    () =>
      Object.values(points).reduce((sum, v) => {
        const n = Number(v);
        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
      }, 0),
    [points]
  );

  const save = async () => {
    if (!event) return;
    setError(null);
    if (!note.trim()) {
      setNoteOpen(true);
      setError("Add a note — say why the points landed this way.");
      return;
    }
    const entries = houses.map((h) => {
      const n = Number(points[h.id] ?? 0);
      return { houseId: h.id, points: Number.isFinite(n) && n > 0 ? Math.round(n) : 0 };
    });
    // Snapshot what was there before, so the toast can offer an undo.
    const previous = await repo.listAwards(event.id);
    await repo.awardPoints(
      event.id,
      entries,
      session.staffId ?? "unknown",
      note
    );
    setSaved(true);
    // Same contract as every other write: live views refetch.
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));

    const total = entries.reduce((sum, e) => sum + e.points, 0);
    const eventId = event.id;
    const staffId = session.staffId ?? "unknown";
    toast({
      message: `${total.toLocaleString()} points awarded for ${event.name}`,
      tone: "success",
      action: {
        label: "Undo",
        onPress: async () => {
          await repo.awardPoints(
            eventId,
            previous.map((a) => ({ houseId: a.houseId, points: a.points })),
            staffId,
            previous[0]?.note ?? "Reverted"
          );
          window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
        },
      },
    });
    navTimer.current = setTimeout(() => router.push(`/events/${eventId}`), 500);
  };

  if (!event) {
    return (
      <Screen>
        <div className="h-48 animate-pulse rounded-[26px] bg-card" />
      </Screen>
    );
  }

  const exact = totalAssigned === event.pointsPool;
  const over = totalAssigned > event.pointsPool;
  const showNote = noteOpen || note.trim().length > 0;

  return (
    <Screen className="flex flex-col gap-3">
      <p
        className={cn(
          "mx-1 flex items-center gap-2 text-sm font-semibold",
          exact ? "text-live" : over ? "text-warn" : "text-ink-2"
        )}
      >
        {exact && <Check className="h-4 w-4 [--nucleo-stroke-width:2.6]" />}
        {totalAssigned.toLocaleString()} of {event.pointsPool.toLocaleString()} points
        assigned
        {over && " — over the pool"}
      </p>

      <div className="flex flex-col gap-1.5">
        {houses.map((h) => {
          const count = checkinsByHouse[h.id] ?? 0;
          const inputId = `award-${h.id}`;
          return (
            <div
              key={h.id}
              className="bg-house-card flex items-center gap-3 rounded-[22px] py-2.5 pl-3 pr-2.5"
              style={houseVars(h.color)}
            >
              <HouseCrest house={h} size={40} />
              <label htmlFor={inputId} className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-semibold text-ink">
                  {h.name}
                </span>
                <span className="text-xs text-ink-2">{count} checked in</span>
              </label>
              <input
                id={inputId}
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="0"
                value={points[h.id] ?? ""}
                onChange={(e) =>
                  setPoints((p) => ({ ...p, [h.id]: e.target.value }))
                }
                className="bg-house-raised focus:bg-house-raised-2 h-12 w-[84px] shrink-0 rounded-[14px] px-3.5 text-right text-xl font-extrabold tabular-nums text-ink placeholder:text-ink-3 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>
          );
        })}
      </div>

      {showNote ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="award-note" className="ml-1 text-[13px] font-semibold text-ink-2">
            Note
          </label>
          <Textarea
            id="award-note"
            placeholder="e.g. Limerick ran setup and had the best turnout"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="bg-card"
            autoFocus={noteOpen && !note}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setNoteOpen(true)}
          className="flex items-center gap-2.5 rounded-[18px] bg-card px-4 py-3.5 text-sm font-semibold text-ink-2 transition-colors hover:bg-raised hover:text-ink"
        >
          <Plus className="h-4 w-4" />
          Add a note
        </button>
      )}

      {error && <p className="mx-1 text-sm font-medium text-danger">{error}</p>}

      <BottomActionSpacer />
      <BottomAction>
        <button type="button" className={BIG_BUTTON} onClick={save} disabled={saved}>
          {saved ? (
            <>
              <Check /> Saved
            </>
          ) : (
            "Save points"
          )}
        </button>
      </BottomAction>
    </Screen>
  );
}

export default function AwardPage() {
  return (
    <Guard allow={canAwardPoints}>
      <AwardScreen />
    </Guard>
  );
}
