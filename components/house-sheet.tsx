"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { repo } from "@/lib/repo";
import { notifyDataChanged } from "@/lib/data-events";
import type { House } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { BOTTOM_SHEET_IDS, BottomSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { houseVars } from "@/lib/config";
import { HouseCrest } from "@/components/house-crest";
import { BIG_BUTTON } from "@/components/ui/kit";

/**
 * House colors are the app's only saturation — every chart, chip, and
 * fingerprint strip reads from them. The first four are the crest colors;
 * the rest stay distinct from them. Text on or in a house color goes
 * through houseInk(), so light picks like Waterford's sky blue stay legible.
 */
const HOUSE_PALETTE = [
  "#C4203B",
  "#305CDE",
  "#009A44",
  "#87CEEB",
  "#6D28D9",
  "#BE185D",
  "#0F766E",
  "#7C2D12",
] as const;

interface HouseSheetContextValue {
  openNewHouse: () => void;
  openEditHouse: (house: House) => void;
}

const HouseSheetContext = createContext<HouseSheetContextValue | null>(null);

export function useHouseSheet(): HouseSheetContextValue {
  const ctx = useContext(HouseSheetContext);
  if (!ctx) throw new Error("useHouseSheet must be used within HouseSheetProvider");
  return ctx;
}

function HouseForm({
  editing,
  onSaved,
}: {
  editing: House | null;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(editing?.name ?? "");
  const [color, setColor] = useState(editing?.color ?? HOUSE_PALETTE[0]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError(null);
    if (!name.trim()) {
      setError("A house needs a name.");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await repo.updateHouse(editing.id, { name, color });
      } else {
        await repo.createHouse({ name, color });
      }
      notifyDataChanged();
      toast({
        message: editing ? `Saved ${name.trim()}` : `Created ${name.trim()}`,
        tone: "success",
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the house.");
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-[18px] pb-4">
      <h2 className="pt-1 text-[22px] font-black tracking-[-0.02em] text-ink">
        {editing ? "Edit house" : "New house"}
      </h2>

      <Field label="Name" htmlFor="house-name">
        <Input
          id="house-name"
          placeholder="e.g. Limerick"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>

      <Field label="Color">
        <div
          role="radiogroup"
          aria-label="House color"
          className="flex flex-wrap gap-2.5"
        >
          {HOUSE_PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={`Color ${c}`}
              onClick={() => setColor(c)}
              className={cn(
                "h-11 w-11 rounded-full transition-transform",
                color === c
                  ? "ring-2 ring-ink ring-offset-2 ring-offset-sheet"
                  : "hover:scale-105"
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </Field>

      <div
        className="bg-house-card flex items-center gap-3 rounded-[22px] p-3"
        style={houseVars(color)}
      >
        <HouseCrest
          house={{
            id: editing?.id ?? "new",
            name: name.trim() || "House",
            color,
          }}
          size={40}
        />
        <div className="min-w-0">
          <p className="text-house truncate font-extrabold">
            {name.trim() || "House name"}
          </p>
          <p className="text-xs text-ink-2">Preview</p>
        </div>
      </div>

      {error && (
        <p className="rounded-2xl bg-danger-bg px-4 py-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <button type="button" className={BIG_BUTTON} onClick={submit} disabled={saving}>
        {editing ? "Save house" : "Create house"}
      </button>
    </div>
  );
}

/** App-wide sheet for creating and editing houses. */
export function HouseSheetProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<House | null>(null);
  const [openCount, setOpenCount] = useState(0);

  const openNewHouse = useCallback(() => {
    setEditing(null);
    setOpenCount((n) => n + 1);
    setOpen(true);
  }, []);
  const openEditHouse = useCallback((house: House) => {
    setEditing(house);
    setOpenCount((n) => n + 1);
    setOpen(true);
  }, []);

  return (
    <HouseSheetContext.Provider value={{ openNewHouse, openEditHouse }}>
      <BottomSheet
        presented={open}
        onPresentedChange={setOpen}
        componentId={BOTTOM_SHEET_IDS.house}
        title={editing ? "Edit house" : "New house"}
        content={
          <HouseForm
            key={openCount}
            editing={editing}
            onSaved={() => setOpen(false)}
          />
        }
      >
        {children}
      </BottomSheet>
    </HouseSheetContext.Provider>
  );
}
