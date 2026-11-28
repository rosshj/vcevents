"use client";

import { useState } from "react";
import { Check, Copy } from "@/components/nucleo";
import { useToast } from "@/components/ui/toast";
import { BIG_BUTTON } from "@/components/ui/kit";
import type { House, Student } from "@/lib/types";

/**
 * Nudge lists are only useful if they can leave the app — a homeroom
 * teacher needs the names, not a screenshot. Copies a tab-separated list
 * to the clipboard, falling back to the native share sheet where the
 * clipboard isn't available.
 */
export function CopyNamesButton({
  title,
  students,
  houseById,
  note,
}: {
  title: string;
  students: Student[];
  houseById: (id: string) => House | undefined;
  /** Extra line under the title, e.g. what the list means. */
  note?: string;
}) {
  const { toast } = useToast();
  const [done, setDone] = useState(false);

  const build = () => {
    const lines = [...students]
      .sort(
        (a, b) =>
          a.grade - b.grade ||
          `${a.lastName} ${a.firstName}`.localeCompare(
            `${b.lastName} ${b.firstName}`
          )
      )
      .map(
        (s) =>
          `Gr ${s.grade}\t${s.lastName}, ${s.firstName}\t#${s.studentNumber}\t${
            houseById(s.houseId)?.name ?? ""
          }`
      );
    return [title, note, "", ...lines].filter(Boolean).join("\n");
  };

  const copy = async () => {
    const text = build();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (navigator.share) {
        await navigator.share({ title, text });
        return;
      } else {
        return;
      }
      setDone(true);
      setTimeout(() => setDone(false), 2000);
      toast({
        message: `Copied ${students.length} name${students.length === 1 ? "" : "s"}`,
        tone: "success",
      });
    } catch {
      // A denied clipboard or cancelled share sheet isn't worth reporting.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      disabled={students.length === 0}
      className={BIG_BUTTON}
    >
      {done ? <Check /> : <Copy />}
      {done ? "Copied" : "Copy names"}
    </button>
  );
}
