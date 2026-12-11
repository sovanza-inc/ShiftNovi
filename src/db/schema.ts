import { sql } from "drizzle-orm";
import type { ClockPolicy, MobileDefaults } from "@/lib/mobile/rules";
import type { MessagingPolicy } from "@/lib/chat/rules";
import type { MileageSettings } from "@/lib/mileage/rules";
import type { ChecklistItem } from "@/lib/tasks/rules";
import type { PayConditions } from "@/lib/people/pay";
import { boolean, customType, date, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const citext = customType<{ data: string }>({ dataType: () => "citext" });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
// Every tenant-owned table carries tenant_id; row-level security (see drizzle/0001_rls.sql) filters on it.
const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });

export const roleEnum = pgEnum("role", ["admin", "manager", "employee"]);
export const tenantStatusEnum = pgEnum("tenant_status", ["active", "suspended", "cancelled"]);
export const employeeStatusEnum = pgEnum("employee_status", ["active", "invited", "inactive"]);
// How a terminal reaches us: ZKTeco ADMS "PUSH" straight to our server, or pulled from BioTime Cloud.
export const deviceConnectionEnum = pgEnum("device_connection", ["push", "biotime"]);
export const deviceStatusEnum = pgEnum("device_status", ["pending", "online", "delayed", "offline", "blocked"]);
export const punchSourceEnum = pgEnum("punch_source", ["terminal", "mobile", "web", "manual"]);
// ZKTeco verify modes collapsed to what the product shows (PUSH protocol Appendix 7).
export const verifyModeEnum = pgEnum("verify_mode", ["face", "fingerprint", "card", "password", "palm", "other"]);
// ZKTeco ATTLOG status: 0 check-in, 1 check-out, 2 break-out, 3 break-in, 4 OT-in, 5 OT-out.
export const punchTypeEnum = pgEnum("punch_type", ["in", "out", "break_start", "break_end", "ot_in", "ot_out", "unspecified"]);
export const commandStatusEnum = pgEnum("command_status", ["pending", "sent", "done", "failed"]);
export const consentKindEnum = pgEnum("consent_kind", ["biometric", "location"]);
export const consentDecisionEnum = pgEnum("consent_decision", ["accepted", "declined", "withdrawn"]);

export const tenants = pgTable("tenants", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("Australia/Sydney"),
  status: tenantStatusEnum("status").notNull().default("active"),
  planCode: text("plan_code"),
  // Pay periods repeat every payPeriodDays from this anchor date (e.g. fortnightly from a Monday).
  payPeriodStart: date("pay_period_start").notNull().default("2026-10-26"),
  payPeriodDays: integer("pay_period_days").notNull().default(14),
  abn: text("abn"),
  address: text("address"),
  // Optional logo (files table). No FK: files already references tenants.
  logoFileId: uuid("logo_file_id"),
  // Dashboard Set Up Guide (G1–G5): steps the admin skipped, and whether the guide was dismissed.
  // Company-wide default payroll mappings (pay category key → payroll software category). Leave types use their payroll code.
  payrollMappings: jsonb("payroll_mappings").$type<Record<string, string>>().notNull().default({}),
  // Mileage module settings: reimbursement rate, evidence rule, long-trip alert. Null = defaults.
  mileageSettings: jsonb("mileage_settings").$type<MileageSettings>(),
  // Messaging policy: what staff may send. Null = defaults.
  messagingPolicy: jsonb("messaging_policy").$type<MessagingPolicy>(),
  // Mobile Apps module: organisation-wide clock-in policy and default mobile modules (lib/mobile/rules.ts).
  mobileDefaults: jsonb("mobile_defaults").$type<Partial<MobileDefaults>>().notNull().default({}),
  setupGuide: jsonb("setup_guide").$type<{ skipped?: string[]; dismissed?: boolean }>().notNull().default({}),
  // Plan add-ons (W2A1–A3). Payroll integration is +$2 per person per month.
  payrollAddon: boolean("payroll_addon").notNull().default(false),
  // S7: rules the timesheet engine applies (lib/timesheet-calc.ts). Missing keys fall back to the defaults there.
  timesheetRules: jsonb("timesheet_rules").$type<Partial<TimesheetRules>>().notNull().default({}),
  // S2: browser clock-in and the staff location notice. Missing keys fall back to DEFAULT_LOCATION_SETTINGS.
  locationSettings: jsonb("location_settings").$type<Partial<LocationSettings>>().notNull().default({}),
  createdAt: createdAt(),
});

export type TimesheetRules = {
  /** Round each punch to the nearest N minutes (0 = exact). */
  roundingMin: number;
  /** Clocking in up to N minutes before a rostered start counts from the start. */
  earlyStartMin: number;
  /** Deduct the rostered break when none was punched on a day longer than N hours. */
  autoBreakAfterH: number;
  /** Ordinary hours on a day with no rostered shift. */
  dailyOrdinaryH: number;
  /** Daily overtime under N minutes is treated as rounding, not paid. */
  minOvertimeMin: number;
};
export type LocationSettings = {
  /** Allow clocking in from a browser or phone at all. */
  enabled: boolean;
  /** Refuse punches outside the site radius (otherwise they're recorded and flagged for review). Kept in step with outsidePolicy. */
  restrictToRadius: boolean;
  /** Mobile Apps: what happens outside a geofence. Missing means derived from restrictToRadius (prevent / flag). */
  outsidePolicy?: "prevent" | "warn" | "flag";
  retentionDays: number;
  noticeText: string;
  noticeVersion: number;
};

// Users are global (one login can belong to several workspaces); access comes from memberships.
export const users = pgTable("users", {
  id: id(),
  email: citext("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash"),
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  photoUrl: text("photo_url"),
  // Customise Sidebar: shortcuts this user has hidden (never affects module access).
  hiddenNav: text("hidden_nav")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  // Admin sign-in verification (A2). mfaSecret is the authenticator-app (TOTP) secret once enrolled; mfaMethod is the last method used.
  mfaSecret: text("mfa_secret"),
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  mfaMethod: text("mfa_method").$type<MfaMethod>(),
  // E.164 mobile for SMS verification codes.
  phone: text("phone"),
  // Sign-up answer to "Where did you hear about us?".
  referralSource: text("referral_source"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export type MfaMethod = "sms" | "email" | "totp";

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("memberships_tenant_user_uq").on(t.tenantId, t.userId)],
);

export const sites = pgTable("sites", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  address: text("address"),
  latitude: numeric("latitude", { precision: 9, scale: 6 }),
  longitude: numeric("longitude", { precision: 9, scale: 6 }),
  radiusM: integer("radius_m").notNull().default(150),
  // Labour budget for one pay period, in hours.
  budgetHours: integer("budget_hours"),
  timezone: text("timezone").notNull().default("Australia/Sydney"),
  // State or territory code (NSW, VIC, ...) that picks which public holidays apply here; empty means national only.
  holidayRegion: text("holiday_region"),
  createdAt: createdAt(),
});

export const teams = pgTable("teams", {
  id: id(),
  tenantId: tenantId(),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  managerUserId: uuid("manager_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

// People module (lead spec Dec 2026): who a person is decides which profile tabs apply.
export const personTypeEnum = pgEnum("person_type", ["employee", "contractor", "labour_hire", "intern", "student", "volunteer", "visitor"]);
export const employmentTypeEnum = pgEnum("employment_type", ["full_time", "part_time", "casual"]);
export const employmentStatusEnum = pgEnum("employment_status", ["active", "pending_start", "on_leave", "suspended", "terminated", "inactive"]);

export type RegularAvailability = { effectiveFrom: string; days: Record<string, { from: string; until: string }[]> };
export type WorkRestriction = { id: string; text: string; from?: string; until?: string; mode: "block" | "warn" };

export const employees = pgTable(
  "employees",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    code: text("code").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: citext("email"),
    phone: text("phone"),
    jobTitle: text("job_title"),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    status: employeeStatusEnum("status").notNull().default("active"),
    payrollExternalId: text("payroll_external_id"),
    // Payroll tab: per-person mapping overrides (category key → payroll category) and exclusion from exports.
    payrollMappings: jsonb("payroll_mappings").$type<Record<string, string>>(),
    payrollExcluded: boolean("payroll_excluded").notNull().default(false),
    // Ordinary hourly rate in AUD, used for labour cost estimates (payroll holds the real pay calc).
    hourlyRate: numeric("hourly_rate", { precision: 8, scale: 2 }),
    // Pay Conditions tab: award and classification, rate type, ordinary hours, allowances and pay details (admin-entered).
    payConditions: jsonb("pay_conditions").$type<PayConditions>(),
    photoUrl: text("photo_url"),
    // EW10: kept up to date by the employee.
    address: text("address"),
    emergencyContact: text("emergency_contact"),
    startedOn: date("started_on"),
    // Personal tab. `code` is the Person ID: 1–9 letters/digits, entered by an admin, unique ignoring case.
    personType: personTypeEnum("person_type").notNull().default("employee"),
    dateOfBirth: date("date_of_birth"),
    gender: text("gender"),
    emergencyName: text("emergency_name"),
    emergencyRelationship: text("emergency_relationship"),
    emergencyPhone: text("emergency_phone"),
    // Employment tab.
    employmentType: employmentTypeEnum("employment_type"),
    fixedTerm: boolean("fixed_term").notNull().default(false),
    employmentStatus: employmentStatusEnum("employment_status").notNull().default("active"),
    endDate: date("end_date"),
    additionalSiteIds: uuid("additional_site_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    additionalTeamIds: uuid("additional_team_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    managerId: uuid("manager_id"),
    secondaryManagerId: uuid("secondary_manager_id"),
    probationMonths: integer("probation_months"),
    probationEnd: date("probation_end"),
    apprentice: boolean("apprentice").notNull().default(false),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    systemAccessDate: date("system_access_date"),
    // Clock-In & Access (Mobile plan): app access on/off, custom clock-in policy (null = organisation settings),
    // and mobile module permissions (null = organisation defaults).
    mobileAccess: boolean("mobile_access").notNull().default(true),
    clockPolicy: jsonb("clock_policy").$type<ClockPolicy>(),
    mobileModules: text("mobile_modules").array(),
    // Availability tab.
    regularAvailability: jsonb("regular_availability").$type<RegularAvailability | null>(),
    shiftPreferences: text("shift_preferences"),
    workRestrictions: jsonb("work_restrictions").$type<WorkRestriction[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("employees_tenant_code_uq").on(t.tenantId, sql`lower(${t.code})`)],
);

export const availabilityTypeEnum = pgEnum("availability_type", ["modified", "unavailable"]);

// Availability tab: temporary changes over a date range. Regular availability resumes when one ends.
export const availabilityPeriods = pgTable("availability_periods", {
  id: id(),
  tenantId: tenantId(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  type: availabilityTypeEnum("type").notNull(),
  details: text("details"),
  createdAt: createdAt(),
});

export const shiftStatusEnum = pgEnum("shift_status", ["draft", "published"]);

// Rostered shifts (R1). Open shifts have no employee yet.
export const shifts = pgTable(
  "shifts",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    breakMinutes: integer("break_minutes").notNull().default(30),
    role: text("role"),
    status: shiftStatusEnum("status").notNull().default("draft"),
    createdAt: createdAt(),
  },
  (t) => [index("shifts_tenant_start_idx").on(t.tenantId, t.startsAt)],
);

export const devices = pgTable("devices", {
  id: id(),
  tenantId: tenantId(),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
  // Serial numbers are globally unique: a terminal can only report to one workspace.
  serialNumber: text("serial_number").notNull().unique(),
  name: text("name").notNull(),
  model: text("model"),
  connection: deviceConnectionEnum("connection").notNull().default("push"),
  status: deviceStatusEnum("status").notNull().default("pending"),
  firmware: text("firmware"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  // PUSH handshake state: ATTLOG / OPERLOG stamps the terminal resumes from, and its reported options.
  attlogStamp: text("attlog_stamp").notNull().default("0"),
  operlogStamp: text("operlog_stamp").notNull().default("0"),
  options: jsonb("options").$type<Record<string, string>>().notNull().default({}),
  // Latest getrequest INFO: firmware, user / fingerprint / face / record counts, IP.
  info: jsonb("info").$type<Record<string, string>>().notNull().default({}),
  pushVersion: text("push_version"),
  lastIp: text("last_ip"),
  createdAt: createdAt(),
});

// Users enrolled on a terminal (PIN), mapped to employees. Read-only: we never write back to terminals.
export const deviceUsers = pgTable(
  "device_users",
  {
    id: id(),
    tenantId: tenantId(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    pin: text("pin").notNull(),
    name: text("name"),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("device_users_device_pin_uq").on(t.deviceId, t.pin)],
);

export const punches = pgTable(
  "punches",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
    deviceId: uuid("device_id").references(() => devices.id, { onDelete: "set null" }),
    devicePin: text("device_pin"),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    punchedAt: timestamp("punched_at", { withTimezone: true }).notNull(),
    type: punchTypeEnum("type").notNull(),
    verifyMode: verifyModeEnum("verify_mode"),
    source: punchSourceEnum("source").notNull(),
    latitude: numeric("latitude", { precision: 9, scale: 6 }),
    longitude: numeric("longitude", { precision: 9, scale: 6 }),
    accuracyM: integer("accuracy_m"),
    withinGeofence: boolean("within_geofence"),
    // Same punch arriving twice (terminal re-upload, BioTime re-sync) collapses onto one row.
    dedupeKey: text("dedupe_key").notNull(),
    raw: text("raw"),
    // Timesheet corrections (T4). Device evidence is never changed: an edit voids the original and adds a manual punch.
    reason: text("reason"),
    editedBy: uuid("edited_by").references(() => users.id, { onDelete: "set null" }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    replacedById: uuid("replaced_by_id"),
    // A manager confirmed weak or off-site evidence (card / password, outside the geofence).
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("punches_tenant_dedupe_uq").on(t.tenantId, t.dedupeKey), index("punches_tenant_time_idx").on(t.tenantId, t.punchedAt)],
);

// T5: a manager signed off an employee's hours for one pay period. Any later punch change removes the approval.
export const timesheetApprovals = pgTable(
  "timesheet_approvals",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    periodStart: date("period_start").notNull(),
    hours: numeric("hours", { precision: 7, scale: 2 }).notNull(),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("timesheet_approvals_uq").on(t.tenantId, t.employeeId, t.periodStart)],
);

// A locked pay period is read-only: hours are final and ready for payroll.
export const payPeriodLocks = pgTable(
  "pay_period_locks",
  {
    id: id(),
    tenantId: tenantId(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    lockedBy: uuid("locked_by").references(() => users.id, { onDelete: "set null" }),
    lockedAt: timestamp("locked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("pay_period_locks_uq").on(t.tenantId, t.periodStart)],
);

export const claimStatusEnum = pgEnum("claim_status", ["pending", "approved", "declined", "withdrawn"]);

// EW5: an employee asks to take an open shift; a manager approves one claim, which assigns the shift.
export const shiftClaims = pgTable(
  "shift_claims",
  {
    id: id(),
    tenantId: tenantId(),
    shiftId: uuid("shift_id")
      .notNull()
      .references(() => shifts.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    status: claimStatusEnum("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("shift_claims_shift_employee_uq").on(t.shiftId, t.employeeId)],
);

// S8: invite someone to the workspace. The link carries a random token; only its SHA-256 hash is stored.
export const invites = pgTable("invites", {
  id: id(),
  tenantId: tenantId(),
  email: citext("email").notNull(),
  name: text("name").notNull(),
  role: roleEnum("role").notNull(),
  employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
  tokenHash: text("token_hash").notNull().unique(),
  invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  // Clock-In & Access invitations: how it was sent and to which address or number.
  method: text("method").$type<"email" | "sms">().notNull().default("email"),
  sentTo: text("sent_to"),
  createdAt: createdAt(),
});

export const notificationKindEnum = pgEnum("notification_kind", ["approval", "roster", "device", "security", "payroll", "report", "billing", "account"]);

// N1: in-app notifications, one row per recipient. Email and push delivery follow the recipient's preferences (N2).
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKindEnum("kind").notNull(),
    title: text("title").notNull(),
    detail: text("detail"),
    href: text("href"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.tenantId, t.userId, t.createdAt)],
);

// N2: per-user channel choices, keyed by event (see lib/notify.ts). In-app is always on.
export const notificationPrefs = pgTable(
  "notification_prefs",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    prefs: jsonb("prefs").$type<Record<string, { email: boolean; push: boolean }>>().notNull().default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("notification_prefs_uq").on(t.tenantId, t.userId)],
);

export const reportTypeEnum = pgEnum("report_type", ["timesheet", "attendance", "leave", "labour", "late", "absent", "missing", "forms", "payroll"]);

// P3: a saved report with optional email schedule. Deliveries run as the owner, so they only include what the owner can see.
export const reportSchedules = pgTable("report_schedules", {
  id: id(),
  tenantId: tenantId(),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  type: reportTypeEnum("type").notNull(),
  filters: jsonb("filters").$type<Record<string, string>>().notNull().default({}),
  // "weekly:1" = Mondays, "fortnightly:1" = every second Monday, "none" = saved only.
  frequency: text("frequency").notNull().default("none"),
  sendAt: text("send_at").notNull().default("07:00"),
  recipients: text("recipients")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

// P4: one row per attempted scheduled delivery.
export const reportDeliveries = pgTable("report_deliveries", {
  id: id(),
  tenantId: tenantId(),
  scheduleId: uuid("schedule_id")
    .notNull()
    .references(() => reportSchedules.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  recipients: integer("recipients").notNull().default(0),
  rows: integer("rows"),
  error: text("error"),
  createdAt: createdAt(),
});

// Uploaded files kept in the database for now (profile photos ≤5 MB). Served by /files/[id] to signed-in members of the workspace.
export const files = pgTable("files", {
  id: id(),
  tenantId: tenantId(),
  kind: text("kind").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const leaveStatusEnum = pgEnum("leave_status", ["pending", "approved", "declined", "cancelled"]);

// L5: leave types a workspace offers. payrollCode maps to the provider's leave type for export (I7).
export const leaveTypes = pgTable("leave_types", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  paid: boolean("paid").notNull().default(true),
  // Unpaid and similar types have no balance to check.
  tracksBalance: boolean("tracks_balance").notNull().default(true),
  payrollCode: text("payroll_code"),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

// L1 / L3: a request for one or more days. Single-day requests can be part-day (hours).
export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    leaveTypeId: uuid("leave_type_id")
      .notNull()
      .references(() => leaveTypes.id, { onDelete: "restrict" }),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    // Hours requested, worked out from the roster when submitted (or entered for a part day).
    hours: numeric("hours", { precision: 6, scale: 2 }).notNull(),
    partDay: boolean("part_day").notNull().default(false),
    note: text("note"),
    status: leaveStatusEnum("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionComment: text("decision_comment"),
    createdAt: createdAt(),
  },
  (t) => [index("leave_requests_tenant_dates_idx").on(t.tenantId, t.startDate)],
);

// Balances are read from the payroll provider (no accruals in ShiftNovi). source says where the figure came from.
export const leaveBalances = pgTable(
  "leave_balances",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    leaveTypeId: uuid("leave_type_id")
      .notNull()
      .references(() => leaveTypes.id, { onDelete: "cascade" }),
    hours: numeric("hours", { precision: 7, scale: 2 }).notNull(),
    source: text("source").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("leave_balances_uq").on(t.tenantId, t.employeeId, t.leaveTypeId)],
);

// Commands queued for a PUSH terminal, handed out on its next getrequest poll.
export const deviceCommands = pgTable("device_commands", {
  id: id(),
  tenantId: tenantId(),
  deviceId: uuid("device_id")
    .notNull()
    .references(() => devices.id, { onDelete: "cascade" }),
  // The protocol caps command IDs at 16 alphanumerics, so terminals get this short code, not the uuid.
  code: text("code").notNull().unique(),
  command: text("command").notNull(),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  result: jsonb("result").$type<Record<string, string>>(),
  status: commandStatusEnum("status").notNull().default("pending"),
  returnCode: integer("return_code"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  doneAt: timestamp("done_at", { withTimezone: true }),
  createdAt: createdAt(),
});

// Operation log from terminals (OPLOG lines): admin menu access, deleted records, server address changes...
export const deviceEvents = pgTable(
  "device_events",
  {
    id: id(),
    tenantId: tenantId(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    opCode: integer("op_code").notNull(),
    operator: text("operator"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    values: jsonb("values").$type<string[]>().notNull().default([]),
    security: boolean("security").notNull().default(false),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("device_events_device_dedupe_uq").on(t.deviceId, t.dedupeKey), index("device_events_tenant_time_idx").on(t.tenantId, t.occurredAt)],
);

// Terminals that called in with a serial number no workspace has registered. Not tenant data (no RLS).
export const unknownDevices = pgTable("unknown_devices", {
  serialNumber: text("serial_number").primaryKey(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastIp: text("last_ip"),
  pushVersion: text("push_version"),
  attempts: integer("attempts").notNull().default(1),
});

export const consentRecords = pgTable("consent_records", {
  id: id(),
  tenantId: tenantId(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  kind: consentKindEnum("kind").notNull(),
  noticeVersion: text("notice_version").notNull(),
  decision: consentDecisionEnum("decision").notNull(),
  channel: text("channel"),
  createdAt: createdAt(),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    // Null for platform-level actions taken by a super admin.
    tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_tenant_time_idx").on(t.tenantId, t.createdAt)],
);

// Billing (W2–W6a). One subscription per workspace; tenants.planCode / payrollAddon mirror it for navigation and entitlements.
export const subscriptionStatusEnum = pgEnum("subscription_status", ["pending_payment", "trialing", "active", "past_due", "cancelled"]);
export const billingCycleEnum = pgEnum("billing_cycle", ["monthly", "annual"]);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    tenantId: tenantId(),
    planCode: text("plan_code").notNull(),
    cycle: billingCycleEnum("cycle").notNull(),
    seats: integer("seats").notNull(),
    payrollAddon: boolean("payroll_addon").notNull().default(false),
    // One-off items chosen at sign-up, invoiced with the first payment.
    nfcCards: integer("nfc_cards").notNull().default(0),
    deviceModel: text("device_model"),
    devices: integer("devices").notNull().default(0),
    status: subscriptionStatusEnum("status").notNull(),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    // Set once a payment provider (Stripe) is connected.
    providerCustomerId: text("provider_customer_id"),
    providerSubscriptionId: text("provider_subscription_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("subscriptions_tenant_uq").on(t.tenantId)],
);

export type InvoiceLine = { description: string; quantity: number; unitCents: number; amountCents: number };
export const invoiceStatusEnum = pgEnum("invoice_status", ["open", "paid", "void"]);

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull().unique(),
    status: invoiceStatusEnum("status").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
    lines: jsonb("lines").$type<InvoiceLine[]>().notNull(),
    // Annual-billing discount, shown as its own line.
    discountCents: integer("discount_cents").notNull().default(0),
    subtotalCents: integer("subtotal_cents").notNull(),
    gstCents: integer("gst_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    // Billing contact and organisation details at the time of issue.
    billTo: jsonb("bill_to").$type<{ name: string; email: string; abn?: string | null; address?: string | null }>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("invoices_tenant_time_idx").on(t.tenantId, t.issuedAt)],
);

// Messages to send (email / SMS). Kept even when no provider is connected, so nothing is silently lost and delivery is visible.
export const outboxStatusEnum = pgEnum("outbox_status", ["queued", "sent", "failed", "not_configured"]);

export const outbox = pgTable(
  "outbox",
  {
    id: id(),
    tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    channel: text("channel").$type<"email" | "sms">().notNull(),
    to: text("to").notNull(),
    subject: text("subject"),
    body: text("body").notNull(),
    purpose: text("purpose").notNull(),
    status: outboxStatusEnum("status").notNull().default("queued"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("outbox_user_time_idx").on(t.userId, t.createdAt)],
);

// A pending admin sign-in: password checked, second factor not yet. Referenced by an httpOnly cookie, valid for 10 minutes.
export const mfaChallenges = pgTable("mfa_challenges", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  method: text("method").$type<MfaMethod>(),
  codeHash: text("code_hash"),
  codeSentAt: timestamp("code_sent_at", { withTimezone: true }),
  // Authenticator enrolment in progress: the new secret, saved to the user only once a code from it is confirmed.
  pendingSecret: text("pending_secret"),
  attempts: integer("attempts").notNull().default(0),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

// Documents (People → Documents, lead spec D7). Files live in `files` (kind "document") and are only served through
// /documents/[id], which applies confidentiality and logs downloads.
export const documentCategories = pgTable("document_categories", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  builtIn: boolean("built_in").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(99),
  createdAt: createdAt(),
});

export const verificationStatusEnum = pgEnum("verification_status", ["not_required", "pending", "verified", "rejected"]);

export const documents = pgTable(
  "documents",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => documentCategories.id),
    name: text("name").notNull(),
    docType: text("doc_type"),
    number: text("number"),
    issuer: text("issuer"),
    issueDate: date("issue_date"),
    expiryDate: date("expiry_date"),
    notes: text("notes"),
    // Medical, ID and similar: admins only, never managers or the person's own view.
    confidential: boolean("confidential").notNull().default(false),
    employeeVisible: boolean("employee_visible").notNull().default(true),
    verification: verificationStatusEnum("verification").notNull().default("not_required"),
    verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    rejectReason: text("reject_reason"),
    needsSignature: boolean("needs_signature").notNull().default(false),
    signedName: text("signed_name"),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    needsAck: boolean("needs_ack").notNull().default(false),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    // Expiry reminder thresholds already sent (days before expiry; -1 = overdue).
    remindersSent: integer("reminders_sent")
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("documents_employee_idx").on(t.tenantId, t.employeeId), index("documents_expiry_idx").on(t.tenantId, t.expiryDate)],
);

export const documentVersions = pgTable(
  "document_versions",
  {
    id: id(),
    tenantId: tenantId(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("document_versions_uq").on(t.documentId, t.version)],
);

// Document requests (D7): an admin or manager asks a person to upload a document; the person uploads it, then the
// request is accepted or rejected. The uploaded file becomes a normal document (documentId).
export const documentRequestStatusEnum = pgEnum("document_request_status", ["requested", "uploaded", "accepted", "rejected", "cancelled"]);

export const documentRequests = pgTable(
  "document_requests",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => documentCategories.id),
    name: text("name").notNull(),
    instructions: text("instructions"),
    dueDate: date("due_date"),
    status: documentRequestStatusEnum("status").notNull().default("requested"),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    rejectReason: text("reject_reason"),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("document_requests_employee_idx").on(t.tenantId, t.employeeId, t.status)],
);

// Required documents for rostering (D7 "Rostering block or warning when mandatory documents are missing or expired,
// applied only to the affected duties"). A requirement applies to every shift, one site, or one shift role.
export const requirementScopeEnum = pgEnum("requirement_scope", ["all", "site", "role"]);
export const requirementModeEnum = pgEnum("requirement_mode", ["warn", "block"]);

export const documentRequirements = pgTable(
  "document_requirements",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => documentCategories.id),
    // Optional: the document's type or name must match this (case-insensitive), e.g. "Working with Children Check".
    docType: text("doc_type"),
    scope: requirementScopeEnum("scope").notNull().default("all"),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "cascade" }),
    role: text("role"),
    mode: requirementModeEnum("mode").notNull().default("warn"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("document_requirements_tenant_idx").on(t.tenantId)],
);

// Expenses: claims for money a person spent, with receipts, approved or rejected by a manager. Amounts are in cents.
export const expenseCategories = pgTable(
  "expense_categories",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    builtIn: boolean("built_in").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(99),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("expense_categories_uq").on(t.tenantId, t.name)],
);

// Effective-dated base pay rates. employees.hourly_rate holds the rate in force today (brought up to date from here);
// these rows keep every change, including future-dated ones, so history is never overwritten.
export const payRateChanges = pgTable(
  "pay_rate_changes",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    effectiveFrom: date("effective_from").notNull(),
    hourlyRate: numeric("hourly_rate", { precision: 8, scale: 2 }).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("pay_rate_changes_uq").on(t.employeeId, t.effectiveFrom)],
);

// A rate change dated in the past that touches pay already approved or exported: someone has to review it.
export const payAdjustments = pgTable(
  "pay_adjustments",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    periodStart: date("period_start").notNull(),
    // approved_timesheet | exported
    kind: text("kind").notNull(),
    reason: text("reason").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolutionNote: text("resolution_note"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("pay_adjustments_uq").on(t.employeeId, t.periodStart, t.kind, t.reason)],
);

// Payroll exports: each run of Payroll -> Export for a pay period. Approved expenses, mileage and production that went out
// carry the export's id, so nothing is exported (or paid) twice. No provider is connected, so the CSV is for manual import.
export const payrollExports = pgTable(
  "payroll_exports",
  {
    id: id(),
    tenantId: tenantId(),
    periodStart: date("period_start").notNull(),
    periodLabel: text("period_label").notNull(),
    includesHours: boolean("includes_hours").notNull(),
    people: integer("people").notNull(),
    totals: jsonb("totals").$type<Record<string, number>>().notNull(),
    csv: text("csv").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paidBy: uuid("paid_by").references(() => users.id, { onDelete: "set null" }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("payroll_exports_period_idx").on(t.tenantId, t.periodStart)],
);

// Visitors: a register of expected, on-site and departed visitors (ZKTeco plan first).
export const visitorStatusEnum = pgEnum("visitor_status", ["expected", "checked_in", "checked_out", "cancelled"]);
export const visitors = pgTable(
  "visitors",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    company: text("company").notNull().default(""),
    phone: text("phone").notNull().default(""),
    purpose: text("purpose").notNull(),
    expectedDate: date("expected_date").notNull(),
    hostId: uuid("host_id").references(() => employees.id, { onDelete: "set null" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    status: visitorStatusEnum("status").notNull().default("expected"),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("visitors_tenant_status_idx").on(t.tenantId, t.status, t.expectedDate)],
);

export const expenseStatusEnum = pgEnum("expense_status", ["submitted", "approved", "rejected", "withdrawn"]);

export const expenseClaims = pgTable(
  "expense_claims",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => expenseCategories.id, { onDelete: "restrict" }),
    amountCents: integer("amount_cents").notNull(),
    spentOn: date("spent_on").notNull(),
    merchant: text("merchant"),
    description: text("description").notNull(),
    status: expenseStatusEnum("status").notNull().default("submitted"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    payrollExportId: uuid("payroll_export_id").references(() => payrollExports.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("expense_claims_employee_idx").on(t.tenantId, t.employeeId, t.spentOn), index("expense_claims_status_idx").on(t.tenantId, t.status)],
);

export const expenseAttachments = pgTable("expense_attachments", {
  id: id(),
  tenantId: tenantId(),
  claimId: uuid("claim_id")
    .notNull()
    .references(() => expenseClaims.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

// Mileage: trips a person drove for work, with odometer evidence, approved or rejected by a manager. Distances are in
// tenths of a km and money in cents; rateCents is the cents-per-km rate in force when the trip was submitted.
export const mileageStatusEnum = pgEnum("mileage_status", ["submitted", "approved", "rejected", "correction_requested", "withdrawn"]);
export const vehicleTypeEnum = pgEnum("vehicle_type", ["personal", "company"]);

export const mileageTrips = pgTable(
  "mileage_trips",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    tripDate: date("trip_date").notNull(),
    fromPlace: text("from_place").notNull(),
    toPlace: text("to_place").notNull(),
    purpose: text("purpose").notNull(),
    vehicleType: vehicleTypeEnum("vehicle_type").notNull().default("personal"),
    registration: text("registration"),
    tenthKm: integer("tenth_km").notNull(),
    odoStart: integer("odo_start"),
    odoEnd: integer("odo_end"),
    rateCents: numeric("rate_cents", { precision: 8, scale: 2 }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: mileageStatusEnum("status").notNull().default("submitted"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    payrollExportId: uuid("payroll_export_id").references(() => payrollExports.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mileage_trips_employee_idx").on(t.tenantId, t.employeeId, t.tripDate), index("mileage_trips_status_idx").on(t.tenantId, t.status)],
);

export const mileageAttachments = pgTable("mileage_attachments", {
  id: id(),
  tenantId: tenantId(),
  tripId: uuid("trip_id")
    .notNull()
    .references(() => mileageTrips.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

// Production: what a business counts as output (an activity with a unit and an optional rate per unit) and the records
// people submit against it. Quantities are in hundredths, rates in cents per unit (two decimals), amounts in cents;
// the rate in force when a record is submitted is kept on the record.
export const productionStatusEnum = pgEnum("production_status", ["submitted", "approved", "rejected", "withdrawn"]);

export const productionActivities = pgTable(
  "production_activities",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    rateCents: numeric("rate_cents", { precision: 10, scale: 2 }),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("production_activities_name_uq").on(t.tenantId, t.name)],
);

export const productionRecords = pgTable(
  "production_records",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => productionActivities.id, { onDelete: "restrict" }),
    workDate: date("work_date").notNull(),
    quantityHundredths: integer("quantity_hundredths").notNull(),
    jobRef: text("job_ref"),
    note: text("note"),
    rateCents: numeric("rate_cents", { precision: 10, scale: 2 }),
    amountCents: integer("amount_cents").notNull().default(0),
    status: productionStatusEnum("status").notNull().default("submitted"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    payrollExportId: uuid("payroll_export_id").references(() => payrollExports.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("production_records_employee_idx").on(t.tenantId, t.employeeId, t.workDate), index("production_records_status_idx").on(t.tenantId, t.status)],
);

export const productionAttachments = pgTable("production_attachments", {
  id: id(),
  tenantId: tenantId(),
  recordId: uuid("record_id")
    .notNull()
    .references(() => productionRecords.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

// Messaging: announcements (read-only, to everyone or a team), direct messages and one conversation per team. A direct or
// team conversation has a stable key so the same people always share one thread.
export const conversationKindEnum = pgEnum("conversation_kind", ["announcement", "direct", "team"]);

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    tenantId: tenantId(),
    kind: conversationKindEnum("kind").notNull(),
    title: text("title"),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    convKey: text("conv_key"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("conversations_key_uq").on(t.tenantId, t.convKey)],
);

export const conversationMembers = pgTable(
  "conversation_members",
  {
    id: id(),
    tenantId: tenantId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("conversation_members_uq").on(t.conversationId, t.userId), index("conversation_members_user_idx").on(t.tenantId, t.userId)],
);

export const messageAttachments = pgTable("message_attachments", {
  id: id(),
  tenantId: tenantId(),
  messageId: uuid("message_id")
    .notNull()
    .references(() => messages.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const messages = pgTable(
  "messages",
  {
    id: id(),
    tenantId: tenantId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderUserId: uuid("sender_user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

// Tasks: work a manager allocates to a person, with instructions, a due date and a checklist. The person ticks items,
// attaches photos and a note, and submits; a manager completes it or sends it back with a reason.
export const taskStatusEnum = pgEnum("task_status", ["assigned", "in_progress", "submitted", "approved", "returned", "cancelled"]);

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    tenantId: tenantId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    assignedBy: uuid("assigned_by").references(() => users.id, { onDelete: "set null" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    instructions: text("instructions").notNull().default(""),
    dueDate: date("due_date"),
    checklist: jsonb("checklist").$type<ChecklistItem[]>().notNull().default([]),
    status: taskStatusEnum("status").notNull().default("assigned"),
    // What the person wrote when submitting, and the manager's reason when sending back or cancelling.
    completionNote: text("completion_note"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tasks_employee_idx").on(t.tenantId, t.employeeId, t.status), index("tasks_due_idx").on(t.tenantId, t.dueDate)],
);

export const taskAttachments = pgTable("task_attachments", {
  id: id(),
  tenantId: tenantId(),
  taskId: uuid("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

// Public holidays, entered by an admin. region is "national" or a state/territory code; a site gets the national ones
// plus those of its own holidayRegion (lead spec D3 §6). Feeds the penalty rates once the award engine exists.
export const publicHolidays = pgTable(
  "public_holidays",
  {
    id: id(),
    tenantId: tenantId(),
    date: date("date").notNull(),
    name: text("name").notNull(),
    region: text("region").notNull().default("national"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("public_holidays_uq").on(t.tenantId, t.date, t.region, t.name)],
);

// Forms module (lead spec D7 part B, §17). Templates are built centrally; each person gets one form_request per
// occurrence (one-time, recurring, or on demand), which carries their answers and the review outcome.
export type FormFieldType =
  "short_text" | "long_text" | "number" | "date" | "time" | "dropdown" | "multiple_choice" | "checkboxes" | "yes_no" | "pass_fail" | "rating" | "signature" | "photo" | "file" | "location";
export type FormField = { id: string; type: FormFieldType; label: string; required: boolean; help?: string; options?: string[]; showIf?: { fieldId: string; equals: string } };
export type FormTarget = { kind: "everyone" | "people" | "role" | "site" | "team" | "employment_type"; values: string[] };

export const formTemplateStatusEnum = pgEnum("form_template_status", ["draft", "active", "archived"]);

export const formTemplates = pgTable("form_templates", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description"),
  fields: jsonb("fields").$type<FormField[]>().notNull().default([]),
  requiresApproval: boolean("requires_approval").notNull().default(false),
  // 1 = one approval; 2 = a manager or admin, then a different admin.
  approvalLevels: integer("approval_levels").notNull().default(1),
  // Incident and hazard reports: anyone can submit without an assignment.
  onDemand: boolean("on_demand").notNull().default(false),
  status: formTemplateStatusEnum("status").notNull().default("draft"),
  version: integer("version").notNull().default(1),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const formRecurrenceEnum = pgEnum("form_recurrence", ["once", "daily", "weekly", "monthly"]);

export const formAssignments = pgTable("form_assignments", {
  id: id(),
  tenantId: tenantId(),
  templateId: uuid("template_id")
    .notNull()
    .references(() => formTemplates.id, { onDelete: "cascade" }),
  target: jsonb("target").$type<FormTarget>().notNull(),
  recurrence: formRecurrenceEnum("recurrence").notNull().default("once"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
  // Due this many days after each occurrence starts.
  dueDays: integer("due_days").notNull().default(7),
  // none (on a date) | shift_start | shift_end | first_shift_at_site: created from the roster instead of the calendar.
  trigger: text("trigger").notNull().default("none"),
  active: boolean("active").notNull().default(true),
  assignedBy: uuid("assigned_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const formSubmissionStatusEnum = pgEnum("form_submission_status", ["not_started", "in_progress", "submitted", "cancelled"]);
export const formReviewStatusEnum = pgEnum("form_review_status", ["not_required", "pending", "approved", "rejected", "correction_requested"]);

export const formRequests = pgTable(
  "form_requests",
  {
    id: id(),
    tenantId: tenantId(),
    templateId: uuid("template_id")
      .notNull()
      .references(() => formTemplates.id, { onDelete: "cascade" }),
    assignmentId: uuid("assignment_id").references(() => formAssignments.id, { onDelete: "set null" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    occurrence: date("occurrence").notNull(),
    dueDate: date("due_date"),
    status: formSubmissionStatusEnum("status").notNull().default("not_started"),
    review: formReviewStatusEnum("review").notNull().default("not_required"),
    answers: jsonb("answers").$type<Record<string, unknown>>().notNull().default({}),
    // The template's fields when submitted, so later template edits never change a past submission.
    fieldsSnapshot: jsonb("fields_snapshot").$type<FormField[]>(),
    draftSavedAt: timestamp("draft_saved_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    // Multi-step approval: which approval is next, and who gave the earlier ones.
    reviewStep: integer("review_step").notNull().default(1),
    approvals: jsonb("approvals").$type<{ step: number; userId: string; at: string }[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [
    index("form_requests_employee_idx").on(t.tenantId, t.employeeId),
    // One request per person per assignment occurrence (recurring forms keep a record per occurrence).
    uniqueIndex("form_requests_occurrence_uq").on(t.assignmentId, t.employeeId, t.occurrence),
  ],
);
