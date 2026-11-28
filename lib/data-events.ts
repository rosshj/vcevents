/**
 * The app's write-broadcast contract.
 *
 * Every mutation — check-in, undo, award, student/event/house CRUD —
 * announces itself so live views (the events hub hero, the scanner bar's
 * tally, the session's house cache) refetch. Lives in `lib/` rather than
 * beside any one sheet so providers can subscribe without importing a
 * component (and creating an import cycle).
 */
export const DATA_CHANGED_EVENT = "vc:data-changed";

export function notifyDataChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
  }
}

/**
 * A check-in made outside the scanner (the student card). The open scanner
 * claims it with preventDefault() and shows it in its own footer with
 * Undo; unclaimed, the caller falls back to an app toast. The scanner
 * never gets a full-screen toast over its camera.
 */
export const CHECKIN_MADE_EVENT = "vc:checkin-made";

export interface CheckinMadeDetail {
  studentId: string;
  checkinId: string;
  eventId: string;
}

/** Returns true when an open scanner took over the feedback. */
export function announceCheckin(detail: CheckinMadeDetail): boolean {
  if (typeof window === "undefined") return false;
  const ev = new CustomEvent<CheckinMadeDetail>(CHECKIN_MADE_EVENT, {
    detail,
    cancelable: true,
  });
  return !window.dispatchEvent(ev);
}
