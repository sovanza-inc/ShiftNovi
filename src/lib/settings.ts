// Workspace settings defaults (S2, S7). Pure, so the timesheet engine and its tests can use them.
import type { LocationSettings, TimesheetRules } from "@/db/schema";

export const DEFAULT_TIMESHEET_RULES: TimesheetRules = {
  roundingMin: 0,
  earlyStartMin: 30,
  autoBreakAfterH: 5,
  dailyOrdinaryH: 7.6,
  minOvertimeMin: 15,
};

export const DEFAULT_LOCATION_SETTINGS: LocationSettings = {
  enabled: true,
  restrictToRadius: true,
  retentionDays: 2555,
  noticeText:
    "We check that you're at your work site when you clock in from a browser or phone. When you tap Clock in, Start break, End break or Clock out, your device shares its location once and we store it with the punch so your manager can review it. Location is never tracked in the background.",
  noticeVersion: 1,
};

export const timesheetRules = (stored: Partial<TimesheetRules> | null | undefined): TimesheetRules => ({ ...DEFAULT_TIMESHEET_RULES, ...stored });
export const locationSettings = (stored: Partial<LocationSettings> | null | undefined): LocationSettings => ({ ...DEFAULT_LOCATION_SETTINGS, ...stored });

export const retentionLabel = (days: number) => (days >= 365 && days % 365 === 0 ? `${days / 365} years` : days === 2555 ? "7 years" : `${days} days`);
