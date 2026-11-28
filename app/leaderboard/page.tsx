"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Plus, Trophy } from "@/components/nucleo";
import { usePageChrome } from "@/components/page-header";
import { useSession } from "@/components/session-provider";
import { useHouseSheet } from "@/components/house-sheet";
import { HouseCrest } from "@/components/house-crest";
import { repo } from "@/lib/repo";
import { DATA_CHANGED_EVENT } from "@/lib/data-events";
import { canManageHouses } from "@/lib/permissions";
import { eventTiming } from "@/lib/format";
import type { LeaderboardRow } from "@/lib/types";
import { Screen } from "@/components/guard";
import { houseVars } from "@/lib/config";
import { cn } from "@/lib/utils";

export default function LeaderboardPage() {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [eventsSoFar, setEventsSoFar] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const { session } = useSession();
  const { openNewHouse } = useHouseSheet();
  usePageChrome({
    title: "Standings",
    subtitle:
      eventsSoFar != null
        ? `After ${eventsSoFar} event${eventsSoFar === 1 ? "" : "s"}`
        : undefined,
  });

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(DATA_CHANGED_EVENT, bump);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, bump);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([repo.leaderboard(), repo.listEvents()]).then(
      ([r, events]) => {
        if (cancelled) return;
        setRows(r);
        setEventsSoFar(
          events.filter((e) => eventTiming(e.date) !== "future").length
        );
      }
    );
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (!rows) {
    return (
      <Screen className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-3xl bg-card" />
        ))}
      </Screen>
    );
  }

  const max = Math.max(...rows.map((r) => r.points), 1);

  return (
    <Screen className="flex flex-col gap-2">
      <motion.div
        className="flex flex-col gap-2"
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.06 } } }}
      >
        {rows.map((row, i) => {
          const lead = i === 0 && row.points > 0;
          return (
            <motion.div
              key={row.house.id}
              variants={{
                hidden: { opacity: 0, y: 12 },
                show: {
                  opacity: 1,
                  y: 0,
                  transition: { type: "spring", stiffness: 350, damping: 30 },
                },
              }}
              style={houseVars(row.house.color)}
            >
              <Link
                href={`/houses/${row.house.id}`}
                className={cn(
                  "bg-house-card flex items-center gap-3 rounded-3xl pl-3 pr-4 transition-[filter] hover:brightness-110",
                  lead ? "py-4" : "py-3.5"
                )}
              >
                <span
                  className={cn(
                    "w-4 shrink-0 text-center text-[15px] font-black",
                    lead ? "text-house" : "text-ink-3"
                  )}
                >
                  {i + 1}
                </span>
                <HouseCrest
                  house={row.house}
                  size={lead ? 56 : 46}
                  style={{ margin: "-4px 0" }}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex min-w-0 items-center gap-1.5 font-extrabold text-ink",
                        lead ? "text-lg" : "text-base"
                      )}
                    >
                      <span className="truncate">{row.house.name}</span>
                      {lead && (
                        <Trophy
                          aria-label="Leader"
                          className="text-house h-4 w-4 shrink-0 [--nucleo-stroke-width:2.2]"
                        />
                      )}
                    </span>
                    <span
                      className={cn(
                        "font-black tabular-nums text-ink",
                        lead ? "text-[22px]" : "text-lg"
                      )}
                    >
                      {row.points}
                      <span className="sr-only"> points</span>
                    </span>
                  </span>
                  <span className="h-[5px] overflow-hidden rounded-full bg-track">
                    <motion.span
                      className="block h-full rounded-full"
                      initial={{ width: 0 }}
                      animate={{
                        width: `${Math.max((row.points / max) * 100, 2)}%`,
                      }}
                      transition={{
                        delay: 0.2 + i * 0.06,
                        duration: 0.6,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      style={{ backgroundColor: row.house.color }}
                    />
                  </span>
                </span>
              </Link>
            </motion.div>
          );
        })}
      </motion.div>

      {canManageHouses(session.role) && (
        <button
          type="button"
          onClick={openNewHouse}
          className="mt-1 flex items-center gap-2.5 rounded-[18px] bg-card px-4 py-3.5 text-sm font-semibold text-ink-2 transition-colors hover:bg-raised hover:text-ink"
        >
          <Plus className="h-4 w-4" />
          Add a house
        </button>
      )}

      <p className="mt-2 px-1 text-xs text-ink-3">
        Points are awarded by House Directors after each event. Tap a house
        for its history.
      </p>
    </Screen>
  );
}
