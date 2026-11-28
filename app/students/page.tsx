"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "@/components/session-provider";
import { useStudentSheet } from "@/components/student-sheet";
import { usePageChrome } from "@/components/page-header";
import { Guard, Screen } from "@/components/guard";
import { canViewStudents } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import { HouseFilter } from "@/components/house-filter";
import { AlphabetRail } from "@/components/alphabet-rail";
import { ScrollEdgeFades } from "@/components/scroll-edge-fades";
import type { Student } from "@/lib/types";
import {
  HereMark,
  StudentGroup,
  StudentRow,
  studentMeta,
} from "@/components/student-row";
import { SectionLabel } from "@/components/ui/kit";
import { SearchField } from "@/components/search-field";
import { DATA_CHANGED_EVENT } from "@/lib/data-events";
import { cn } from "@/lib/utils";

/** Search results stay capped; browsing shows the whole directory. */
const SEARCH_CAP = 100;

/** Where a jumped-to section lands: clear of the pinned top controls. */
function topClearance() {
  const sat =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--sat")
    ) || 0;
  return sat + 64;
}

function StudentsScreen() {
  const { session, houseById } = useSession();
  const { openStudent, openAddStudent } = useStudentSheet();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState("");
  const [house, setHouse] = useState<string | null>(
    () => searchParams.get("house")
  );
  const [results, setResults] = useState<Student[] | null>(null);
  const [total, setTotal] = useState(0);
  const [here, setHere] = useState<Set<string>>(() => new Set());
  const [version, setVersion] = useState(0);
  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const sectionRefs = useRef(new Map<string, HTMLDivElement>());

  usePageChrome({
    title: "Students",
    onAdd: openAddStudent,
    addLabel: "Add student",
  });

  // Debounced: no point sorting the full roster on every keystroke. The
  // total only changes when the roster does (version bumps).
  useEffect(() => {
    let cancelled = false;
    const run = () => {
      void repo.searchStudents(query).then((r) => {
        if (!cancelled) setResults(r);
      });
    };
    const t = setTimeout(run, query.trim() ? 200 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, version]);

  useEffect(() => {
    let cancelled = false;
    void repo.listStudents().then((all) => {
      if (!cancelled) setTotal(all.length);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  // While an event is being run, rows show who's already in.
  const activeEventId = session.activeEventId;
  useEffect(() => {
    let cancelled = false;
    const lookup = activeEventId
      ? repo.listCheckins(activeEventId)
      : Promise.resolve([]);
    void lookup.then((checkins) => {
      if (!cancelled) setHere(new Set(checkins.map((c) => c.studentId)));
    });
    return () => {
      cancelled = true;
    };
  }, [activeEventId, version]);

  // The add-student sheet and check-ins can change rows while mounted.
  useEffect(() => {
    const refetch = () => setVersion((v) => v + 1);
    window.addEventListener(DATA_CHANGED_EVENT, refetch);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, refetch);
  }, []);

  const filtered = useMemo(
    () => (house ? (results ?? []).filter((s) => s.houseId === house) : results ?? []),
    [results, house]
  );

  const searching = query.trim().length > 0;
  const shown = searching ? filtered.slice(0, SEARCH_CAP) : filtered;

  // Browsing reads as a directory: A/B/C… sections with an index rail.
  // Searching is already narrow, so results stay flat.
  const grouped = useMemo(() => {
    if (searching) return null;
    const out: { letter: string; students: Student[] }[] = [];
    for (const s of shown) {
      const letter = (s.lastName[0] ?? "#").toUpperCase();
      const last = out[out.length - 1];
      if (last?.letter === letter) last.students.push(s);
      else out.push({ letter, students: [s] });
    }
    return out;
  }, [shown, searching]);

  // The rail's highlighted letter follows the section at the top.
  useEffect(() => {
    if (!grouped) return;
    const onScroll = () => {
      const line = topClearance() + 8;
      let current: string | null = grouped[0]?.letter ?? null;
      for (const { letter } of grouped) {
        const el = sectionRefs.current.get(letter);
        if (el && el.getBoundingClientRect().top <= line) current = letter;
      }
      setActiveLetter(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [grouped]);

  const jumpTo = useCallback((letter: string) => {
    const el = sectionRefs.current.get(letter);
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.scrollY - topClearance();
    window.scrollTo({ top: Math.max(0, y), behavior: "auto" });
  }, []);

  const renderRow = (s: Student) => {
    const h = houseById(s.houseId);
    return (
      <StudentRow
        key={s.id}
        color={h?.color}
        name={`${s.firstName} ${s.lastName}`}
        meta={studentMeta(
          s.grade,
          h?.name,
          s.pending ? <span className="text-warn"> · pending</span> : null
        )}
        right={here.has(s.id) ? <HereMark /> : undefined}
        onClick={() => openStudent(s.id)}
      />
    );
  };

  return (
    <>
      <ScrollEdgeFades />
      {grouped && (
        <AlphabetRail
          letters={grouped.map((g) => g.letter)}
          active={activeLetter}
          onJump={jumpTo}
        />
      )}
      <Screen className="flex flex-col gap-2.5">
        <SearchField
          placeholder="Search name or number"
          value={query}
          onChange={setQuery}
        />
        <HouseFilter value={house} onChange={setHouse} />

        {!results ? (
          <div className="h-48 animate-pulse rounded-[22px] bg-card" />
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-2">
            No students match.
          </p>
        ) : (
          // The list sits 8px left of the A–Z rail.
          <div className={cn("flex flex-col", grouped && "pr-6")}>
            {searching && filtered.length > SEARCH_CAP && (
              <p className="mb-2 px-1 text-xs text-ink-2">
                Showing first {SEARCH_CAP} of {filtered.length} — keep typing to
                narrow down.
              </p>
            )}
            {grouped ? (
              grouped.map(({ letter, students }, i) => (
                <div
                  key={letter}
                  ref={(el) => {
                    if (el) sectionRefs.current.set(letter, el);
                    else sectionRefs.current.delete(letter);
                  }}
                >
                  <SectionLabel className={i === 0 ? "mt-1.5" : "mt-[18px]"}>
                    {letter}
                  </SectionLabel>
                  <StudentGroup>{students.map(renderRow)}</StudentGroup>
                </div>
              ))
            ) : (
              <StudentGroup className="mt-1.5">{shown.map(renderRow)}</StudentGroup>
            )}
            <p className="mt-5 text-center text-[13px] font-semibold text-ink-3">
              {searching || house
                ? `${filtered.length} of ${total} students`
                : `${total} students`}
            </p>
          </div>
        )}
      </Screen>
    </>
  );
}

export default function StudentsPage() {
  return (
    <Guard allow={canViewStudents}>
      <StudentsScreen />
    </Guard>
  );
}
