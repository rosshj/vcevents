"use client";

import { useState } from "react";
import { Check, Trash2 } from "@/components/nucleo";
import { repo } from "@/lib/repo";
import { todayString } from "@/lib/format";
import type { EventTier, SchoolEvent } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { BIG_BUTTON } from "@/components/ui/kit";
import { cn } from "@/lib/utils";
import { DateField } from "@/components/ui/date-field";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useToast } from "@/components/ui/toast";
import { notifyDataChanged } from "@/lib/data-events";

const TIER_META: Record<EventTier, { label: string; hint: string; defaultPool: number }> = {
  minor: { label: "Minor", hint: "Regular event", defaultPool: 400 },
  major: { label: "Major", hint: "Big points day", defaultPool: 1000 },
};

export function EventForm({
  initial,
  onSaved,
  onDeleted,
}: {
  initial?: SchoolEvent;
  onSaved: () => void;
  /** Only offered when editing. */
  onDeleted?: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(initial?.name ?? "");
  const [date, setDate] = useState(initial?.date ?? todayString());
  const [tier, setTier] = useState<EventTier>(initial?.tier ?? "minor");
  const [pointsPool, setPointsPool] = useState(
    String(initial?.pointsPool ?? TIER_META.minor.defaultPool)
  );
  const [poolTouched, setPoolTouched] = useState(Boolean(initial));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const pickTier = (t: EventTier) => {
    setTier(t);
    // Follow the tier's default pool until the director types their own.
    if (!poolTouched) setPointsPool(String(TIER_META[t].defaultPool));
  };

  const submit = async () => {
    setError(null);
    if (!name.trim()) {
      setError("Give the event a name.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("Pick a date.");
      return;
    }
    const pool = Number(pointsPool);
    if (!Number.isFinite(pool) || pool < 0) {
      setError("Points pool must be a non-negative number.");
      return;
    }
    const payload = { name: name.trim(), date, tier, pointsPool: pool };
    if (initial) {
      await repo.updateEvent(initial.id, payload);
    } else {
      await repo.createEvent(payload);
    }
    setSaved(true);
    onSaved();
  };

  return (
    <div className="flex flex-col gap-[18px]">
      <Field label="Name" htmlFor="event-name">
        {/* No autoFocus: iOS scrolls unpredictably when the keyboard opens
            during the sheet's entry transition. */}
        <Input
          id="event-name"
          placeholder="e.g. Terry Fox Run"
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>

      <Field label="Date" htmlFor="event-date">
        <DateField id="event-date" value={date} onChange={setDate} />
      </Field>

      {/* Major/minor is one switch; the pool it implies stays editable
          inline in the caption. */}
      <div className="flex items-center justify-between gap-3 px-0.5 py-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span id="event-major-label" className="text-[15px] font-bold text-ink">
            Major event
          </span>
          <span className="flex items-center gap-1 text-xs text-ink-2">
            <input
              id="event-pool"
              type="number"
              min={0}
              inputMode="numeric"
              aria-label="Points pool"
              value={pointsPool}
              onChange={(e) => {
                setPointsPool(e.target.value);
                setPoolTouched(true);
              }}
              className="h-6 w-[4.5rem] rounded-md bg-field px-1.5 text-xs font-semibold tabular-nums text-ink focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            />
            points to award
          </span>
        </div>
        <Switch
          checked={tier === "major"}
          onChange={(on) => pickTier(on ? "major" : "minor")}
          labelledBy="event-major-label"
        />
      </div>

      {error && <p className="text-sm font-medium text-danger">{error}</p>}

      <button
        type="button"
        className={BIG_BUTTON}
        onClick={submit}
        disabled={saved}
      >
        {saved ? (
          <>
            <Check /> Saved
          </>
        ) : initial ? (
          "Save changes"
        ) : (
          "Create event"
        )}
      </button>

      {initial && onDeleted && (
        <div className="pt-2">
          <ConfirmButton
            label="Delete event"
            confirmLabel="Tap again to delete"
            icon={<Trash2 className="h-4 w-4" />}
            onConfirm={async () => {
              await repo.deleteEvent(initial.id);
              notifyDataChanged();
              toast({
                message: `Deleted ${initial.name}`,
                tone: "warning",
              });
              onDeleted();
            }}
          />
          <p className="mt-2 text-center text-xs text-ink-3">
            Removes the event and its check-ins and points.
          </p>
        </div>
      )}
    </div>
  );
}

/** iOS-style switch (the design's toggle). */
export function Switch({
  checked,
  onChange,
  labelledBy,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  labelledBy?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-7 w-[46px] shrink-0 rounded-full transition-colors",
        checked ? "bg-prim" : "bg-raised-2"
      )}
    >
      <span
        className={cn(
          "absolute top-[3px] h-[22px] w-[22px] rounded-full transition-[left,background-color] duration-200",
          checked ? "left-[21px] bg-sheet" : "left-[3px] bg-ink-3"
        )}
      />
    </button>
  );
}
