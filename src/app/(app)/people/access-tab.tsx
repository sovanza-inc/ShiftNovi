import { Fingerprint, Nfc, Power, Smartphone } from "lucide-react";
import Link from "next/link";
import { ActionForm, Badge, buttonClass, EmptyState, Table, Td, Th, THead, Tr, type Tone } from "@/components/ui";
import type { employees } from "@/db/schema";
import { fmtDateTime } from "@/lib/format";
import { APP_STATUS, type AppStatus, MOBILE_MODULES, type PersonAccess } from "@/lib/mobile";
import type { PlanCode } from "@/lib/nav";
import { resetMobileModules, revokeMobileInvite, saveMobileModules, sendMobileInvite, setMobileAccess } from "./access-actions";
import { ClockPolicyForm } from "./clock-policy-form";
import { Section } from "./profile-shell";

const STATUS_TONE: Record<AppStatus, Tone> = {
  not_invited: "neutral",
  invitation_sent: "info",
  active: "success",
  invitation_expired: "warning",
  pending_access: "info",
  access_disabled: "neutral",
  delivery_failed: "danger",
};

const EVENT: Record<string, [string, string]> = {
  "access.enabled": ["Mobile access enabled", "Administrator"],
  "access.disabled": ["Mobile access disabled", "Administrator"],
  "access.invite_sent": ["Invitation sent", ""],
  "access.invite_resent": ["Invitation resent", ""],
  "access.invite_revoked": ["Invitation revoked", "Administrator"],
  "access.activated": ["Account activated", "Mobile app"],
  "access.policy": ["Clock-in policy changed", "Administrator"],
  "access.modules": ["Mobile module permissions changed", "Administrator"],
  "auth.sign_in": ["Successful login", "Mobile app"],
};

type Pin = { deviceId: string; device: string; pin: string; name: string | null };

/**
 * People → Clock-In & Access (lead spec, Mobile plan §1–10): Mobile App Access, Clock-In Settings, Mobile App Modules
 * and Access History. ZKTeco terminal enrolment shows on the ZKTeco plan; NFC waits for the tag-or-card decision.
 */
export function AccessTab({ person, access, pins, plan, isAdmin }: { person: typeof employees.$inferSelect; access: PersonAccess; pins: Pin[]; plan: PlanCode; isAdmin: boolean }) {
  const a = access;
  const pendingInvite = a.status === "invitation_sent" || a.status === "invitation_expired" || a.status === "delivery_failed";
  const contact = { email: person.email, sms: person.phone };

  return (
    <div className="grid gap-5">
      {plan !== "nfc" && (
        <>
          <Section title="Mobile App Access" aside={<Smartphone className="size-4 text-navy" />}>
            <div className="grid gap-4">
              <div className="flex flex-wrap items-center gap-3 text-[13px]">
                <span className="text-subtle">App status</span>
                <Badge tone={STATUS_TONE[a.status]}>{APP_STATUS[a.status]}</Badge>
                {a.login && <span className="text-xs text-subtle">{a.login.email}</span>}
                {a.invite && pendingInvite && (
                  <span className="text-xs text-subtle">
                    {a.invite.method === "sms" ? "SMS" : "Email"} to {a.invite.sentTo} · expires {fmtDateTime(a.invite.expiresAt)}
                  </span>
                )}
                <span className="flex-1" />
                {isAdmin && (
                  <form action={setMobileAccess.bind(null, person.id, !person.mobileAccess)}>
                    <button className={person.mobileAccess ? buttonClass.secondary : buttonClass.primary}>
                      <Power className="size-4" /> {person.mobileAccess ? "Disable mobile access" : "Enable mobile access"}
                    </button>
                  </form>
                )}
              </div>
              {!person.mobileAccess && (
                <p className="text-xs text-subtle">They can&apos;t clock in from the app or browser. Their attendance, timesheets and documents are kept, and their employment status is unchanged.</p>
              )}
              {isAdmin && person.mobileAccess && !person.userId && (
                <div className="rounded-md border border-line p-4">
                  <ActionForm action={sendMobileInvite.bind(null, person.id)} submit={pendingInvite ? "Resend invitation" : "Send invitation"}>
                    <fieldset className="grid gap-2">
                      <legend className="mb-1 text-xs text-ink">Invitation method</legend>
                      {(["email", "sms"] as const).map((m) => (
                        <label key={m} className="flex items-center gap-2 text-[13px] text-ink">
                          <input type="radio" name="method" value={m} defaultChecked={m === (a.invite?.method ?? "email")} className="accent-[#092d72]" />
                          {m === "email" ? "Email" : "SMS"}
                          <span className="text-xs text-subtle">
                            · {contact[m] ?? "not on the Personal tab"}
                            {!contact[m] && (
                              <>
                                {" "}
                                (
                                <Link href={`/people/${person.id}/personal`} className={buttonClass.link}>
                                  add it
                                </Link>
                                )
                              </>
                            )}
                          </span>
                        </label>
                      ))}
                    </fieldset>
                    <p className="text-[11px] text-subtle">
                      They get a secure link (valid 7 days) to set a password, and instructions for the iOS and Android app. A new invitation cancels any unused one.
                    </p>
                  </ActionForm>
                  {pendingInvite && (
                    <form action={revokeMobileInvite.bind(null, person.id)} className="mt-3">
                      <button className={buttonClass.ghostDanger}>Revoke invitation</button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </Section>

          <Section title="Clock-In Settings">
            <ClockPolicyForm personId={person.id} org={a.org.defaults.policy} custom={a.custom} canEdit={isAdmin} />
          </Section>

          <Section title="Mobile App Modules">
            {isAdmin ? (
              <ActionForm action={saveMobileModules.bind(null, person.id)} submit="Save modules" resetOnSuccess={false}>
                <ModuleChecks access={a} />
                <p className="text-[11px] text-subtle">
                  {a.modulesCustom ? "Custom for this person. " : "Using the organisation's default modules. "}Only modules in your plan that suit this person type are shown.
                </p>
              </ActionForm>
            ) : (
              <ModuleChecks access={a} disabled />
            )}
            {isAdmin && a.modulesCustom && (
              <form action={resetMobileModules.bind(null, person.id)} className="mt-2">
                <button className={buttonClass.link}>Use the organisation&apos;s defaults</button>
              </form>
            )}
          </Section>
        </>
      )}

      {plan === "zkteco" && (
        <Section title="ZKTeco terminal access" aside={<Fingerprint className="size-4 text-navy" />}>
          {pins.length === 0 ? (
            <p className="text-xs text-subtle">
              Not linked to a terminal user yet. Enrol them on the terminal with Person ID <b className="font-mono text-ink">{person.code}</b> as the user number, then link it under{" "}
              <Link href="/devices" className={buttonClass.link}>
                Devices
              </Link>
              .
            </p>
          ) : (
            <Table>
              <THead>
                <Th>Terminal</Th>
                <Th>User number</Th>
                <Th>Name on terminal</Th>
              </THead>
              <tbody>
                {pins.map((x) => (
                  <Tr key={`${x.deviceId}${x.pin}`}>
                    <Td>
                      <Link href={`/devices/${x.deviceId}`} className="hover:text-primary">
                        {x.device}
                      </Link>
                    </Td>
                    <Td className="font-mono">{x.pin}</Td>
                    <Td>{x.name ?? "—"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>
      )}

      {plan === "nfc" && (
        <Section title="NFC Access" aside={<Nfc className="size-4 text-navy" />}>
          <p className="text-xs text-subtle">NFC tags and cards are part of the NFC Clock-In build step (waiting on the site-tag or card decision).</p>
        </Section>
      )}

      <Section title="Access History">
        {a.history.length === 0 ? (
          <EmptyState
            icon={<Smartphone className="size-5" />}
            title="No access activity yet"
            detail="Invitations, activation, sign-ins and permission changes appear here. Clock-ins stay in Timesheets."
          />
        ) : (
          <div className="-m-5">
            <Table>
              <THead>
                <Th>Date &amp; Time</Th>
                <Th>Action</Th>
                <Th>Method</Th>
                <Th>Details</Th>
              </THead>
              <tbody>
                {a.history.map((h, i) => {
                  const [label, method] = EVENT[h.action] ?? [h.action, ""];
                  const meta = (h.meta ?? {}) as Record<string, unknown>;
                  const details =
                    h.action.startsWith("access.invite_sent") || h.action === "access.invite_resent"
                      ? `To ${String(meta.to ?? "")}${h.actor ? ` by ${h.actor}` : ""}`
                      : h.action === "access.modules"
                        ? `${Array.isArray(meta.to) ? meta.to.join(", ") : String(meta.to ?? "")}${h.actor ? ` · by ${h.actor}` : ""}`
                        : h.action === "access.policy"
                          ? `${meta.to === "organisation" ? "Organisation settings" : "Custom settings"}${h.actor ? ` · by ${h.actor}` : ""}`
                          : h.actor && method === "Administrator"
                            ? `By ${h.actor}`
                            : "—";
                  return (
                    <Tr key={i}>
                      <Td>{fmtDateTime(h.at)}</Td>
                      <Td className="font-medium">{label}</Td>
                      <Td>{method || (meta.method === "sms" ? "SMS" : "Email")}</Td>
                      <Td className="whitespace-normal text-subtle">{details}</Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
      </Section>
    </div>
  );
}

function ModuleChecks({ access, disabled }: { access: PersonAccess; disabled?: boolean }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {access.available.map((k) => (
        <label key={k} className="flex items-center gap-2.5 rounded-md border border-line px-3 py-2 text-[13px] text-ink">
          <input type="checkbox" name="modules" value={k} defaultChecked={access.modules.includes(k)} disabled={disabled} className="size-4 accent-[#092d72]" />
          {MOBILE_MODULES[k].label}
        </label>
      ))}
    </div>
  );
}
