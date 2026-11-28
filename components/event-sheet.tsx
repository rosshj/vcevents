"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { useRouter } from "next/navigation";
import type { SchoolEvent } from "@/lib/types";
import { EventForm } from "@/components/event-form";
import { BOTTOM_SHEET_IDS, BottomSheet } from "@/components/ui/sheet";
import { DATA_CHANGED_EVENT } from "@/lib/data-events";

interface EventSheetContextValue {
  /** Opens the "new event" form in a sheet. */
  openNewEvent: () => void;
  /** Opens the edit form in a sheet for the given event. */
  openEditEvent: (event: SchoolEvent) => void;
}

const EventSheetContext = createContext<EventSheetContextValue | null>(null);

export function useEventSheet(): EventSheetContextValue {
  const ctx = useContext(EventSheetContext);
  if (!ctx) {
    throw new Error("useEventSheet must be used within EventSheetProvider");
  }
  return ctx;
}

/**
 * App-wide sheet for creating/editing events — same pattern as the
 * student sheets: open it from wherever you are instead of routing to a
 * form page, and broadcast DATA_CHANGED_EVENT so open screens refetch.
 */
export function EventSheetProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolEvent | null>(null);
  // Remount the form on every open so it never shows the previous run's
  // values or "Saved" state.
  const [openCount, setOpenCount] = useState(0);
  const router = useRouter();

  const openNewEvent = useCallback(() => {
    setEditing(null);
    setOpenCount((n) => n + 1);
    setOpen(true);
  }, []);

  const openEditEvent = useCallback((event: SchoolEvent) => {
    setEditing(event);
    setOpenCount((n) => n + 1);
    setOpen(true);
  }, []);

  return (
    <EventSheetContext.Provider value={{ openNewEvent, openEditEvent }}>
      {/* The page nests through the sheet's Root so the depth outlet in
          AppShell can read its travel and scale the page back. */}
      <BottomSheet
        presented={open}
        onPresentedChange={setOpen}
        componentId={BOTTOM_SHEET_IDS.event}
        title={editing ? "Edit event" : "New event"}
        content={
          <div className="flex flex-col gap-[18px] pb-4">
            <div className="flex items-center justify-between pt-1">
              <h2 className="text-[22px] font-black tracking-[-0.02em] text-ink">
                {editing ? "Edit event" : "New event"}
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-sm font-semibold text-ink-2 hover:text-ink"
              >
                Cancel
              </button>
            </div>
            <EventForm
              key={openCount}
              initial={editing ?? undefined}
              onSaved={() => {
                setOpen(false);
                window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
              }}
              onDeleted={() => {
                setOpen(false);
                // The detail page for a deleted event redirects itself.
                router.push("/events");
              }}
            />
          </div>
        }
      >
        {children}
      </BottomSheet>
    </EventSheetContext.Provider>
  );
}
