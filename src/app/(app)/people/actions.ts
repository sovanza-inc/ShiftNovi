"use server";

import { randomUUID } from "node:crypto";
import { and, eq, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type Tx, withTenant } from "@/db";
import { auditLog, availabilityPeriods, employees, tenants } from "@/db/schema";
import { saveImage } from "@/lib/files";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { personIdTaken } from "@/lib/people";
import { flattenConditions, parseConditions, withDefaults } from "@/lib/people/pay";
import { recordRateChange, validateEffective } from "@/lib/people/rates-db";
import { notify } from "@/lib/notifications";
import { EMPLOYMENT_STATUSES, EMPLOYMENT_TYPES, GENDERS, isPersonType, managerError, personIdError, RELATIONSHIPS, tabsFor, toE164, type ProfileTab } from "@/lib/people/rules";

export type PersonFormState = { error?: string; fieldErrors?: Record<string, string>; ok?: string };

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optYmd = ymd.optional().or(z.literal(""));
const str = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const today = () => ymdIn(new Date());

/** Where Save & Continue goes: the next tab that applies to this person. */
async function nextTab(tx: Tx, tenantId: string, personId: string, current: ProfileTab) {
  const [[t], [p]] = [
    await tx.select({ payrollAddon: tenants.payrollAddon }).from(tenants).where(eq(tenants.id, tenantId)),
    await tx.select({ type: employees.personType }).from(employees).where(eq(employees.id, personId)),
  ];
  const tabs = tabsFor(p.type, { payroll: t.payrollAddon, forms: false });
  const i = tabs.findIndex((x) => x.key === current);
  return tabs[i + 1]?.key ?? current;
}

/** Record which fields changed (old → new) against the person, for the history list. */
async function audit(tx: Tx, tenantId: string, userId: string, personId: string, action: string, before: Record<string, unknown> | null, after: Record<string, unknown>, effective?: string) {
  const changes = Object.fromEntries(
    Object.entries(after)
      .filter(([k, v]) => !before || JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null))
      .map(([k, v]) => [k, { from: before?.[k] ?? null, to: v ?? null }]),
  );
  if (before && !Object.keys(changes).length) return;
  await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action, entity: "person", entityId: personId, meta: { changes, effective: effective ?? today() } });
}

async function savePhoto(tx: Tx, tenantId: string, userId: string, file: File): Promise<string | { error: string }> {
  const saved = await saveImage(tx, { tenantId, userId, file, kind: "profile_photo", maxMb: 5, noun: "photo" });
  return "url" in saved ? saved.url : saved;
}

/** Personal tab (1.x). Creates the person on first save; the type is chosen beforehand and locked here. */
export async function savePersonal(_prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const { user, active } = await requireRole("manager");
  const id = str(form, "id");
  const type = str(form, "personType");
  const fe: Record<string, string> = {};
  const firstName = str(form, "firstName");
  const lastName = str(form, "lastName");
  const code = str(form, "code");
  const email = str(form, "email").toLowerCase();
  if (!firstName) fe.firstName = "Enter a first name.";
  if (!lastName) fe.lastName = "Enter a last name.";
  const idErr = personIdError(code);
  if (idErr) fe.code = idErr;
  if (email && !z.string().email().safeParse(email).success) fe.email = "Enter a valid email address.";
  const phone = (prefix: string) => {
    const raw = str(form, prefix);
    if (!raw) return null;
    const r = toE164(str(form, `${prefix}Code`) || "61", raw);
    if (!r.ok) fe[prefix] = r.error;
    return r.ok ? r.value : null;
  };
  const mobile = phone("mobile");
  const emergencyPhone = phone("emergencyPhone");
  const dob = str(form, "dateOfBirth");
  if (dob && (!ymd.safeParse(dob).success || dob > today())) fe.dateOfBirth = "Enter a date in the past.";
  const gender = str(form, "gender");
  if (gender && !(GENDERS as readonly string[]).includes(gender)) fe.gender = "Choose an option.";
  const relationship = str(form, "emergencyRelationship");
  if (relationship && !(RELATIONSHIPS as readonly string[]).includes(relationship)) fe.emergencyRelationship = "Choose an option.";
  if (!id && !isPersonType(type)) return { error: "Choose the type of person first." };
  if (Object.keys(fe).length) return { error: "Check the highlighted fields.", fieldErrors: fe };

  const photo = form.get("photo");
  const removePhoto = form.get("removePhoto") === "on";
  const result = await withTenant(active.tenantId, async (tx): Promise<PersonFormState | { personId: string; next: ProfileTab }> => {
    if (await personIdTaken(tx, code, id || undefined)) return { error: "Check the highlighted fields.", fieldErrors: { code: "That Person ID is already used (IDs ignore upper/lower case)." } };
    const values = {
      firstName,
      lastName,
      code,
      email: email || null,
      phone: mobile,
      dateOfBirth: dob || null,
      gender: gender || null,
      emergencyName: str(form, "emergencyName") || null,
      emergencyRelationship: relationship || null,
      emergencyPhone,
    };
    let photoUrl: string | null | undefined = removePhoto ? null : undefined;
    if (photo instanceof File && photo.size > 0) {
      const saved = await savePhoto(tx, active.tenantId, user.id, photo);
      if (typeof saved !== "string") return { error: saved.error, fieldErrors: { photo: saved.error } };
      photoUrl = saved;
    }
    if (id) {
      const [before] = await tx.select().from(employees).where(eq(employees.id, id));
      if (!before) return { error: "Person not found." };
      await tx
        .update(employees)
        .set({ ...values, ...(photoUrl !== undefined ? { photoUrl } : {}) })
        .where(eq(employees.id, id));
      await audit(tx, active.tenantId, user.id, id, "person.personal", before, values);
      return { personId: id, next: await nextTab(tx, active.tenantId, id, "personal") };
    }
    const [row] = await tx
      .insert(employees)
      .values({ tenantId: active.tenantId, personType: type as never, ...values, photoUrl: photoUrl ?? null, status: "active" })
      .returning({ id: employees.id });
    await audit(tx, active.tenantId, user.id, row.id, "person.create", null, { ...values, personType: type });
    return { personId: row.id, next: await nextTab(tx, active.tenantId, row.id, "personal") };
  });
  if (!("personId" in result)) return result;
  revalidatePath("/people", "layout");
  redirect(`/people/${result.personId}/${result.next}`);
}

/** Employment tab (2.x). */
export async function saveEmployment(_prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const { user, active } = await requireRole("manager");
  const id = str(form, "id");
  const fe: Record<string, string> = {};
  const employmentType = str(form, "employmentType");
  const status = str(form, "employmentStatus");
  const jobTitle = str(form, "jobTitle");
  const start = str(form, "startDate");
  const end = str(form, "endDate");
  const fixedTerm = form.get("fixedTerm") === "on";
  const siteId = str(form, "siteId");
  if (!(employmentType in EMPLOYMENT_TYPES)) fe.employmentType = "Choose an employment type.";
  if (!(status in EMPLOYMENT_STATUSES)) fe.employmentStatus = "Choose a status.";
  if (!jobTitle) fe.jobTitle = "Enter a position or job title.";
  if (!ymd.safeParse(start).success) fe.startDate = "Choose the start date.";
  if (fixedTerm && !end) fe.endDate = "Fixed-term employment needs an end date.";
  if (end && start && end < start) fe.endDate = "The end date can't be before the start date.";
  if (!siteId) fe.siteId = "Choose the primary site.";
  const additionalSiteIds = form
    .getAll("additionalSiteIds")
    .map(String)
    .filter((x) => x && x !== siteId);
  const teamId = str(form, "teamId");
  const additionalTeamIds = form
    .getAll("additionalTeamIds")
    .map(String)
    .filter((x) => x && x !== teamId);
  const managerId = str(form, "managerId") || null;
  const secondaryManagerId = str(form, "secondaryManagerId") || null;
  const probation = form.get("probation") === "on";
  const probationMonths = probation ? Number(str(form, "probationMonths")) || null : null;
  const probationEnd = probation ? str(form, "probationEnd") || null : null;
  if (probation && !probationEnd) fe.probationEnd = "Set the probation end date.";
  const accessDate = str(form, "systemAccessDate");
  if (accessDate && !optYmd.safeParse(accessDate).success) fe.systemAccessDate = "Choose a valid date.";
  const tags = [
    ...new Set(
      str(form, "tags")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ].slice(0, 20);
  if (Object.keys(fe).length) return { error: "Check the highlighted fields.", fieldErrors: fe };

  const result = await withTenant(active.tenantId, async (tx): Promise<PersonFormState | { next: ProfileTab }> => {
    const [before] = await tx.select().from(employees).where(eq(employees.id, id));
    if (!before) return { error: "Person not found." };
    const staff = await tx.select({ id: employees.id, managerId: employees.managerId }).from(employees);
    const mErr = managerError(id, managerId, secondaryManagerId, new Map(staff.map((s) => [s.id, s.managerId])));
    if (mErr) return { error: "Check the highlighted fields.", fieldErrors: { managerId: mErr } };
    const values = {
      employmentType: employmentType as never,
      employmentStatus: status as never,
      fixedTerm,
      jobTitle,
      startedOn: start,
      endDate: end || null,
      siteId,
      additionalSiteIds: [...new Set(additionalSiteIds)],
      teamId: teamId || null,
      additionalTeamIds: [...new Set(additionalTeamIds)],
      managerId,
      secondaryManagerId,
      probationMonths,
      probationEnd,
      apprentice: form.get("apprentice") === "on",
      tags,
      systemAccessDate: accessDate || null,
    };
    await tx.update(employees).set(values).where(eq(employees.id, id));
    await audit(tx, active.tenantId, user.id, id, "person.employment", before, values, str(form, "effectiveDate") || today());
    return { next: await nextTab(tx, active.tenantId, id, "employment") };
  });
  if (!("next" in result)) return result;
  revalidatePath("/people", "layout");
  redirect(`/people/${id}/${result.next}`);
}

/** Availability tab: regular weekly availability and shift preferences. */
export async function saveAvailability(_prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const { user, active } = await requireRole("manager");
  const id = str(form, "id");
  const effectiveFrom = str(form, "effectiveFrom");
  if (!ymd.safeParse(effectiveFrom).success) return { error: "Check the highlighted fields.", fieldErrors: { effectiveFrom: "Choose the date this availability starts." } };
  const days: Record<string, { from: string; until: string }[]> = {};
  for (let d = 1; d <= 7; d++) {
    if (form.get(`d${d}`) !== "on") continue;
    const froms = form.getAll(`d${d}from`).map(String);
    const untils = form.getAll(`d${d}until`).map(String);
    const slots = froms.map((f, i) => ({ from: f, until: untils[i] ?? "" })).filter((s) => /^\d{2}:\d{2}$/.test(s.from) && /^\d{2}:\d{2}$/.test(s.until));
    if (slots.some((s) => s.until <= s.from))
      return { error: `On ${["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][d]} each “until” time must be after its “from” time.` };
    days[String(d)] = slots.length ? slots : [{ from: "00:00", until: "23:59" }];
  }
  const values = { regularAvailability: { effectiveFrom, days }, shiftPreferences: str(form, "shiftPreferences") || null };
  const next = await withTenant(active.tenantId, async (tx) => {
    const [before] = await tx.select().from(employees).where(eq(employees.id, id));
    await tx.update(employees).set(values).where(eq(employees.id, id));
    await audit(tx, active.tenantId, user.id, id, "person.availability", before as Record<string, unknown>, values, effectiveFrom);
    return nextTab(tx, active.tenantId, id, "availability");
  });
  revalidatePath("/people", "layout");
  revalidatePath("/roster");
  redirect(`/people/${id}/${next}`);
}

/** Temporary availability: a date range that overrides regular availability, then lapses. Overlaps are allowed but flagged. */
export async function addAvailabilityPeriod(_prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const { user, active } = await requireRole("manager");
  const id = str(form, "id");
  const parsed = z.object({ startDate: ymd, endDate: ymd, type: z.enum(["modified", "unavailable"]), details: z.string().max(200).optional() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose the dates and type." };
  const v = parsed.data;
  if (v.endDate < v.startDate) return { error: "The end date can't be before the start date." };
  if (v.type === "modified" && !v.details?.trim()) return { error: "Describe the modified hours, e.g. “Available 9:00 AM – 1:00 PM”." };
  const overlap = await withTenant(active.tenantId, async (tx) => {
    const clash = await tx
      .select({ id: availabilityPeriods.id })
      .from(availabilityPeriods)
      .where(and(eq(availabilityPeriods.employeeId, id), lte(availabilityPeriods.startDate, v.endDate), gte(availabilityPeriods.endDate, v.startDate)));
    await tx.insert(availabilityPeriods).values({ tenantId: active.tenantId, employeeId: id, startDate: v.startDate, endDate: v.endDate, type: v.type, details: v.details?.trim() || null });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "person.availability_period", entity: "person", entityId: id, meta: { ...v, effective: v.startDate } });
    return clash.length;
  });
  revalidatePath(`/people/${id}/availability`);
  revalidatePath("/roster");
  return { ok: overlap ? "Saved. Note: this overlaps another temporary availability period; the later one is used for the roster." : "Temporary availability saved." };
}

export async function removeAvailabilityPeriod(personId: string, periodId: string) {
  const { user, active } = await requireRole("manager");
  await withTenant(active.tenantId, async (tx) => {
    await tx.delete(availabilityPeriods).where(and(eq(availabilityPeriods.id, periodId), eq(availabilityPeriods.employeeId, personId)));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "person.availability_period_remove", entity: "person", entityId: personId });
  });
  revalidatePath(`/people/${personId}/availability`);
  redirect(`/people/${personId}/availability`);
}

/** Work restrictions (e.g. visa hours, medical): "block" stops rostering, "warn" flags it. Legally required ones should use block. */
export async function addRestriction(_prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const { user, active } = await requireRole("manager");
  const id = str(form, "id");
  const text = str(form, "text");
  const mode = str(form, "mode") === "warn" ? "warn" : "block";
  if (text.length < 3) return { error: "Describe the restriction." };
  const from = str(form, "from") || undefined;
  const until = str(form, "until") || undefined;
  if (from && until && until < from) return { error: "The expiry can't be before the start." };
  await withTenant(active.tenantId, async (tx) => {
    const [p] = await tx.select({ r: employees.workRestrictions }).from(employees).where(eq(employees.id, id));
    const next = [...(p?.r ?? []), { id: randomUUID(), text, from, until, mode: mode as "block" | "warn" }];
    await tx.update(employees).set({ workRestrictions: next }).where(eq(employees.id, id));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "person.restriction", entity: "person", entityId: id, meta: { text, mode, from, until } });
  });
  revalidatePath(`/people/${id}/availability`);
  return { ok: "Restriction added." };
}

export async function removeRestriction(personId: string, restrictionId: string) {
  const { user, active } = await requireRole("manager");
  await withTenant(active.tenantId, async (tx) => {
    const [p] = await tx.select({ r: employees.workRestrictions }).from(employees).where(eq(employees.id, personId));
    await tx
      .update(employees)
      .set({ workRestrictions: (p?.r ?? []).filter((r) => r.id !== restrictionId) })
      .where(eq(employees.id, personId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "person.restriction_remove", entity: "person", entityId: personId });
  });
  revalidatePath(`/people/${personId}/availability`);
  redirect(`/people/${personId}/availability`);
}

/** Payroll tab (first part): the person's ID in the payroll system, and whether they're excluded from exports. */
export async function savePayroll(_prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const { user, active } = await requireRole("admin");
  const id = str(form, "id");
  const payrollExternalId = str(form, "payrollExternalId").slice(0, 60) || null;
  await withTenant(active.tenantId, async (tx) => {
    const [before] = await tx.select().from(employees).where(eq(employees.id, id));
    await tx.update(employees).set({ payrollExternalId }).where(eq(employees.id, id));
    await audit(tx, active.tenantId, user.id, id, "person.payroll", before as Record<string, unknown>, { payrollExternalId });
  });
  revalidatePath(`/people/${id}/payroll`);
  return { ok: "Payroll details saved." };
}

/** Pay Conditions: base hourly rate plus the admin-entered conditions (award, rate type, hours, allowances, pay details). */
export async function savePay(_prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const { user, active } = await requireRole("admin");
  const id = str(form, "id");
  const rate = Number(str(form, "hourlyRate"));
  if (!Number.isFinite(rate) || rate < 0 || rate > 1000) return { error: "Check the highlighted fields.", fieldErrors: { hourlyRate: "Enter an hourly rate in AUD." } };
  const { value: conditions, errors } = parseConditions((k) => str(form, k), Number(str(form, "allowanceRows")) || 0);
  const effective = str(form, "effectiveDate") || today();
  const effectiveError = validateEffective(effective, today());
  if (effectiveError) errors.effectiveDate = effectiveError;
  if (Object.keys(errors).length) return { error: "Check the highlighted fields.", fieldErrors: errors };
  const next = await withTenant(active.tenantId, async (tx) => {
    const [before] = await tx.select().from(employees).where(eq(employees.id, id));
    // The base rate is effective-dated: it takes effect on its date, earlier rates are kept, and a change dated in the
    // past flags the approved or exported pay it touches. Everything else on the form applies immediately.
    const values = { payConditions: conditions };
    await tx.update(employees).set(values).where(eq(employees.id, id));
    const change = await recordRateChange(tx, { tenantId: active.tenantId, userId: user.id, employeeId: id, effective, rate, today: today() });
    if (change.approved.length || change.exported.length)
      await notify(tx, active.tenantId, { roles: ["admin"] }, { kind: "approval", title: "A pay rate change affects approved or exported pay", detail: `${before?.firstName ?? "A person"}'s rate changed from ${effective}. Review it in Payroll.`, href: "/payroll", exceptUserId: user.id });
    // History reads one line per field, so the conditions are flattened for the change record.
    const was = { hourlyRate: before?.hourlyRate ?? null, ...flattenConditions(withDefaults(before?.payConditions)) };
    const now = { hourlyRate: rate.toFixed(2), ...flattenConditions(conditions) };
    await audit(tx, active.tenantId, user.id, id, "person.pay", was, now, effective);
    return nextTab(tx, active.tenantId, id, "pay");
  });
  revalidatePath("/people", "layout");
  redirect(`/people/${id}/${next}`);
}
