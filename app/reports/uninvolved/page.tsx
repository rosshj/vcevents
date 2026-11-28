"use client";

import { useEffect, useState } from "react";
import { Guard, Screen } from "@/components/guard";
import { usePageHeader } from "@/components/page-header";
import { NudgeList } from "@/components/nudge-list";
import { canViewReports } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import type { Student } from "@/lib/types";

function UninvolvedScreen() {
  const [students, setStudents] = useState<Student[] | null>(null);
  usePageHeader("Worth a nudge", "/reports", { subtitle: "Reports" });

  useEffect(() => {
    let cancelled = false;
    void repo.uninvolvedStudents().then((uninvolved) => {
      if (!cancelled) setStudents(uninvolved);
    });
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
            ? "student hasn't checked in yet"
            : "students haven't checked in yet"
        }
        copyTitle="Uninvolved students"
        copyNote="No check-ins to any event this year."
        empty="Everyone here has checked in at least once."
      />
    </Screen>
  );
}

export default function UninvolvedPage() {
  return (
    <Guard allow={canViewReports}>
      <UninvolvedScreen />
    </Guard>
  );
}
