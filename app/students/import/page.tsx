"use client";

import { useState } from "react";
import { FileUp } from "@/components/nucleo";
import { Guard, Screen } from "@/components/guard";
import { usePageHeader } from "@/components/page-header";
import { canImportCsv } from "@/lib/permissions";
import { repo } from "@/lib/repo";
import type { CsvImportResult } from "@/lib/types";
import { BIG_BUTTON } from "@/components/ui/kit";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";

function ImportScreen() {
  const [csv, setCsv] = useState("");
  const [result, setResult] = useState<CsvImportResult | null>(null);
  usePageHeader("Import students", "/students", { subtitle: "Students" });

  const run = async () => {
    setResult(await repo.importStudentsCsv(csv));
  };

  return (
    <Screen className="flex flex-col gap-[18px]">
      <Field
        label="Paste CSV"
        htmlFor="csv"
        hint="One student per line: firstName,lastName,grade,house,studentNumber"
      >
        <Textarea
          id="csv"
          placeholder={"Liam,Tremblay,9,Limerick,412907\nNoah,Chen,10,Waterford,388214"}
          value={csv}
          onChange={(e) => {
            setCsv(e.target.value);
            setResult(null);
          }}
          className="min-h-40 bg-card font-mono text-sm"
          autoFocus
        />
      </Field>

      <button
        type="button"
        className={BIG_BUTTON}
        onClick={run}
        disabled={!csv.trim()}
      >
        <FileUp />
        Import
      </button>

      {result && (
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-live">
            Imported {result.added} student{result.added === 1 ? "" : "s"}.
          </p>
          {result.errors.map((e, i) => (
            <p key={i} className="text-danger">
              {e}
            </p>
          ))}
        </div>
      )}
    </Screen>
  );
}

export default function ImportPage() {
  return (
    <Guard allow={canImportCsv}>
      <ImportScreen />
    </Guard>
  );
}
