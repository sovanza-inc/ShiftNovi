// Pure helpers for clocking in from the browser (EW2 / EW3): geofence distance and the clock state machine.

/** Great-circle distance in metres. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Readings less precise than this can't prove someone is on site; the employee is asked to refresh. */
export const MAX_ACCURACY_M = 100;

/**
 * Whether a location reading counts as on site. The reading's accuracy is allowed for (up to 50 m),
 * so a phone at the edge of a small radius isn't refused because of GPS noise.
 */
export function geofenceCheck(reading: { lat: number; lng: number; accuracy: number }, site: { lat: number; lng: number; radiusM: number }) {
  const distance = Math.round(distanceM(reading, site));
  const tooVague = reading.accuracy > MAX_ACCURACY_M;
  const inside = !tooVague && distance <= site.radiusM + Math.min(reading.accuracy, 50);
  return { distance, inside, tooVague };
}

export type ClockAction = "in" | "break_start" | "break_end" | "out";
export type ClockState = "off" | "working" | "on_break";

/** Today's state from the punches so far (oldest first), and what the employee can do next. */
export function clockState(punches: { type: string }[]): { state: ClockState; actions: ClockAction[] } {
  let state: ClockState = "off";
  for (const p of punches) {
    if (p.type === "in" || p.type === "ot_in") state = "working";
    else if (p.type === "out" || p.type === "ot_out") state = "off";
    else if (p.type === "break_start" && state === "working") state = "on_break";
    else if (p.type === "break_end" && state === "on_break") state = "working";
  }
  const actions: Record<ClockState, ClockAction[]> = { off: ["in"], working: ["break_start", "out"], on_break: ["break_end", "out"] };
  return { state, actions: actions[state] };
}
