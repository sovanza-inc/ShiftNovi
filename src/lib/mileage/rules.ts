// Mileage (lead spec: Mileage module, Payroll tab §7, My Mileage §7.7). Pure, so the form, actions and pages share it.
// Distances are kilometres (one decimal), money is in cents, and the rate is cents per km.

export type TripStatus = "submitted" | "approved" | "rejected" | "correction_requested" | "withdrawn";
export const TRIP_STATUS: Record<TripStatus, { label: string; tone: "info" | "success" | "danger" | "warning" | "neutral" }> = {
  submitted: { label: "Awaiting approval", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  correction_requested: { label: "Changes requested", tone: "warning" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};
export const isTripStatus = (v: string): v is TripStatus => v in TRIP_STATUS;

export const VEHICLE_TYPES = { personal: "Personal vehicle", company: "Company vehicle" } as const;
export type VehicleType = keyof typeof VEHICLE_TYPES;

export type MileageSettings = {
  /** Reimbursement rate for personal vehicles, cents per km. */
  ratePerKm: number;
  /** Odometer or trip photos required with every claim. */
  photoRequired: boolean;
  /** A single trip longer than this is flagged for review. */
  longTripKm: number;
};
/** The rate is a starting point; the Mileage settings page asks the admin to confirm the current rate. */
export const DEFAULT_SETTINGS: MileageSettings = { ratePerKm: 88, photoRequired: false, longTripKm: 300 };
export const withSettings = (s: Partial<MileageSettings> | null | undefined): MileageSettings => ({ ...DEFAULT_SETTINGS, ...(s ?? {}) });

export const MAX_KM = 2000;
export const MAX_PHOTOS = 5;
export const MAX_AGE_DAYS = 366;

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const clean = (v: string) => v.trim().replace(/\s+/g, " ");

export type TripInput = { date: string; fromPlace: string; toPlace: string; purpose: string; vehicleType: string; registration: string; km: string; odoStart: string; odoEnd: string };
export type TripValue = {
  date: string;
  fromPlace: string;
  toPlace: string;
  purpose: string;
  vehicleType: VehicleType;
  registration: string;
  tenthKm: number;
  odoStart: number | null;
  odoEnd: number | null;
};

/**
 * Check a trip. Distance is the kilometres entered, or the odometer difference when both readings are given and no
 * distance was typed. Returns the clean values (distance in tenths of a km) or a message per field.
 */
export function parseTrip(i: TripInput, today: string): { value: TripValue } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!isYmd(i.date)) errors.date = "Enter the date of the trip.";
  else if (i.date > today) errors.date = "The date can't be in the future.";
  else if (daysBetween(i.date, today) > MAX_AGE_DAYS) errors.date = "That's more than a year ago. Ask your manager to add it.";
  const fromPlace = clean(i.fromPlace);
  const toPlace = clean(i.toPlace);
  if (fromPlace.length < 2) errors.fromPlace = "Say where you started.";
  if (toPlace.length < 2) errors.toPlace = "Say where you went.";
  if (fromPlace.length > 100) errors.fromPlace = "Keep it to 100 characters.";
  if (toPlace.length > 100) errors.toPlace = "Keep it to 100 characters.";
  const purpose = clean(i.purpose);
  if (purpose.length < 3) errors.purpose = "Say what the trip was for.";
  else if (purpose.length > 200) errors.purpose = "Keep it to 200 characters.";
  const vehicleType: VehicleType = i.vehicleType === "company" ? "company" : "personal";
  if (i.vehicleType && !(i.vehicleType in VEHICLE_TYPES)) errors.vehicleType = "Choose a vehicle type.";
  const registration = clean(i.registration).toUpperCase();
  if (registration.length > 12) errors.registration = "Registrations are up to 12 characters.";
  else if (registration && !/^[A-Z0-9 -]+$/.test(registration)) errors.registration = "Use letters and numbers only.";

  const odo = (v: string, key: string) => {
    if (v.trim() === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 9_999_999) {
      errors[key] = "Enter the odometer reading in whole kilometres.";
      return null;
    }
    return n;
  };
  const odoStart = odo(i.odoStart, "odoStart");
  const odoEnd = odo(i.odoEnd, "odoEnd");
  if (odoStart !== null && odoEnd !== null && odoEnd <= odoStart && !errors.odoStart && !errors.odoEnd) errors.odoEnd = "The finish reading must be higher than the start.";
  if ((odoStart === null) !== (odoEnd === null) && !errors.odoStart && !errors.odoEnd) errors[odoStart === null ? "odoStart" : "odoEnd"] = "Enter both odometer readings, or neither.";

  let tenthKm = 0;
  if (i.km.trim() !== "") {
    const km = Number(i.km);
    tenthKm = Math.round(km * 10);
    if (!Number.isFinite(km) || km <= 0) errors.km = "Enter the kilometres travelled.";
    else if (km > MAX_KM) errors.km = `Trips can be up to ${MAX_KM.toLocaleString("en-AU")} km. Split longer ones.`;
    else if (Math.abs(km * 10 - tenthKm) > 1e-6) errors.km = "Use at most one decimal place.";
  } else if (odoStart !== null && odoEnd !== null && odoEnd > odoStart) {
    tenthKm = (odoEnd - odoStart) * 10;
    if (tenthKm > MAX_KM * 10) errors.km = `Trips can be up to ${MAX_KM.toLocaleString("en-AU")} km. Split longer ones.`;
  } else errors.km = "Enter the kilometres, or both odometer readings.";

  if (Object.keys(errors).length) return { errors };
  return { value: { date: i.date, fromPlace, toPlace, purpose, vehicleType, registration, tenthKm, odoStart, odoEnd } };
}

/**
 * Reimbursement in cents. Only personal vehicles are reimbursed; a company vehicle trip is recorded for the log
 * and for reporting but pays nothing.
 */
export const reimbursementCents = (tenthKm: number, ratePerKm: number, vehicleType: VehicleType) => (vehicleType === "personal" ? Math.round((tenthKm / 10) * ratePerKm) : 0);

export const kmText = (tenthKm: number) => `${(tenthKm / 10).toLocaleString("en-AU", { minimumFractionDigits: 0, maximumFractionDigits: 1 })} km`;

type Comparable = { employeeId: string; date: string; tenthKm: number; fromPlace: string; toPlace: string; status: TripStatus };

/** The same person, day, distance and route again, unless the earlier trip was rejected or withdrawn. */
export const isDuplicateTrip = (c: Omit<Comparable, "status">, existing: Comparable[]) =>
  existing.some(
    (t) =>
      (t.status === "submitted" || t.status === "approved" || t.status === "correction_requested") &&
      t.employeeId === c.employeeId &&
      t.date === c.date &&
      t.tenthKm === c.tenthKm &&
      t.fromPlace.toLowerCase() === c.fromPlace.toLowerCase() &&
      t.toPlace.toLowerCase() === c.toPlace.toLowerCase(),
  );

export type Alert = { text: string };

/**
 * Warnings for a person reviewing a trip. They never reject anything: a human decides.
 * `others` are the person's other active trips (for the typical distance and the same-day total).
 */
export function tripAlerts(
  t: { date: string; tenthKm: number; odoStart: number | null; odoEnd: number | null; photos: number },
  others: { date: string; tenthKm: number }[],
  s: MileageSettings,
): Alert[] {
  const out: Alert[] = [];
  if (t.tenthKm / 10 > s.longTripKm) out.push({ text: `Longer than ${s.longTripKm} km for one trip.` });
  if (t.odoStart !== null && t.odoEnd !== null && Math.abs((t.odoEnd - t.odoStart) * 10 - t.tenthKm) > 10)
    out.push({ text: `The kilometres entered don't match the odometer readings (${t.odoEnd - t.odoStart} km).` });
  const day = others.filter((o) => o.date === t.date).reduce((n, o) => n + o.tenthKm, 0) + t.tenthKm;
  if (day / 10 > s.longTripKm * 1.5) out.push({ text: `${kmText(day)} claimed on this day in total.` });
  if (others.length >= 3) {
    const avg = others.reduce((n, o) => n + o.tenthKm, 0) / others.length;
    if (t.tenthKm > avg * 3 && t.tenthKm / 10 > 50) out.push({ text: `About ${Math.round(t.tenthKm / avg)}× this person's usual trip (${kmText(Math.round(avg))}).` });
  }
  if (s.photoRequired && t.photos === 0) out.push({ text: "No odometer photo attached." });
  return out;
}

/** Count, distance (tenths of km) and reimbursement (cents) of the trips with a status. */
export function tripTotals(trips: { status: TripStatus; tenthKm: number; amountCents: number }[]) {
  const by = (s: TripStatus) => {
    const list = trips.filter((t) => t.status === s);
    return { count: list.length, tenthKm: list.reduce((n, t) => n + t.tenthKm, 0), cents: list.reduce((n, t) => n + t.amountCents, 0) };
  };
  return { submitted: by("submitted"), approved: by("approved"), rejected: by("rejected"), correction: by("correction_requested") };
}

/** Rejecting or asking for changes needs a reason, so the person knows what to fix. */
export const decisionError = (decision: "approved" | "rejected" | "correction_requested", note: string) =>
  decision !== "approved" && note.trim().length < 3 ? "Add a short reason so the person knows what to fix." : null;

/** Check the settings an admin submits. */
export function parseSettings(i: { ratePerKm: string; photoRequired: boolean; longTripKm: string }): { value: MileageSettings } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const rate = Number(i.ratePerKm);
  if (i.ratePerKm.trim() === "" || !Number.isFinite(rate) || rate <= 0 || rate > 500) errors.ratePerKm = "Enter the rate in cents per km, for example 88.";
  else if (Math.abs(rate * 100 - Math.round(rate * 100)) > 1e-6) errors.ratePerKm = "Use at most two decimal places.";
  const long = Number(i.longTripKm);
  if (!Number.isInteger(long) || long < 10 || long > MAX_KM) errors.longTripKm = `Enter a whole number from 10 to ${MAX_KM}.`;
  if (Object.keys(errors).length) return { errors };
  return { value: { ratePerKm: Math.round(rate * 100) / 100, photoRequired: i.photoRequired, longTripKm: long } };
}
