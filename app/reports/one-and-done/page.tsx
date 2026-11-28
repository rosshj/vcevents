"use client";

import { useEffect, useState } from "react";
import { Guard, Screen } from "@/components/guard";
import { usePageHeader } from "@/components/page-header";
import { NudgeList } from "@/components/nudge-list";
import { canViewReports } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import type { Student } from "@/lib/types";

function OneAndDoneScreen() {
  const [students, setStudents] = useState<Student[] | null>(null);
  const [wentTo, setWentTo] = useState<Map<string, string>>(() => new Map());
  usePageHeader("One-and-done", "/reports", { subtitle: "Reports" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [all, events] = await Promise.all([
        repo.listStudents(),
        repo.listEvents(),
      ]);
      const eventName = new Map(events.map((e) => [e.id, e.name]));
      const perStudent = new Map<string, string[]>();
      for (const event of events) {
        for (const c of await repo.listCheckins(event.id)) {
          const list = perStudent.get(c.studentId) ?? [];
          list.push(c.eventId);
          perStudent.set(c.studentId, list);
        }
      }
      const once = all.filter((s) => perStudent.get(s.id)?.length === 1);
      const names = new Map(
        once.map((s) => [
          s.id,
          eventName.get(perStudent.get(s.id)![0]) ?? "(event removed)",
        ])
      );
      if (cancelled) return;
      setStudents(once);
      setWentTo(names);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Screen className="flex flex-col gap-3">
      <NudgeList
        students={students}
        caption={(n) =>
          n === 1
            ? "student came once and hasn't been back"
            : "students came once and haven't been back"
        }
        copyTitle="One-and-done students"
        copyNote="Came to exactly one event and haven't been back."
        extraMeta={(s) => <> · {wentTo.get(s.id)}</>}
        empty="Nobody fits this — everyone who came once has come back."
      />
    </Screen>
  );
}

export default function OneAndDonePage() {
  return (
    <Guard allow={canViewReports}>
      <OneAndDoneScreen />
    </Guard>
  );
}
