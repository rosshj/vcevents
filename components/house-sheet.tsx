"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { repo } from "@/lib/repo";
import { notifyDataChanged } from "@/lib/data-events";
import type { House } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { BottomSheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { houseInk } from "@/lib/config";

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
    <div className="space-y-5">
      <h2 className="text-2xl font-bold text-stone-900">
        {editing ? "Edit house" : "New house"}
      </h2>

      <Field label="Name" htmlFor="house-name">
        <Input
          id="house-name"
          placeholder="e.g. Limerick"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-12"
        />
      </Field>

      <Field label="Color">
        <RadioGroup
          value={color}
          onValueChange={(c) => setColor(c as string)}
          aria-label="House color"
          className="flex flex-wrap gap-2.5"
        >
          {HOUSE_PALETTE.map((c) => (
            <Radio.Root
              key={c}
              value={c}
              nativeButton
              aria-label={`Color ${c}`}
              render={(props, state) => (
                <button
                  {...props}
                  type="button"
                  className={cn(
                    "h-11 w-11 rounded-full transition-transform",
                    state.checked
                      ? "ring-2 ring-stone-900 ring-offset-2"
                      : "hover:scale-105"
                  )}
                  style={{ backgroundColor: c }}
                />
              )}
            />
          ))}
        </RadioGroup>
      </Field>

      <div
        className="flex items-center gap-3 rounded-2xl p-4"
        style={{ background: `color-mix(in srgb, ${color} 10%, white)` }}
      >
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-black text-white"
          style={{ backgroundColor: houseInk(color) }}
        >
          {name.trim().slice(0, 2).toUpperCase() || "??"}
        </span>
        <div className="min-w-0">
          <p
            className="truncate font-extrabold"
            style={{ color: houseInk(color) }}
          >
            {name.trim() || "House name"}
          </p>
          <p className="text-xs text-stone-500">Preview</p>
        </div>
      </div>

      {error && (
        <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <Button size="lg" className="w-full" onClick={submit} disabled={saving}>
        {editing ? "Save house" : "Create house"}
      </Button>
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
