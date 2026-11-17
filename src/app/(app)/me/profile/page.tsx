import { eq } from "drizzle-orm";
import { Building2, Download, IdCard, KeyRound, LogOut, MapPin, ShieldCheck, Users } from "lucide-react";
import { cookies } from "next/headers";
import { signOut } from "@/auth";
import { ActionForm } from "@/components/action-form";
import { Avatar, Badge, buttonClass, Card, EmptyState, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { tenants, users } from "@/db/schema";
import { locationConsent, myEmployee } from "@/lib/employee";
import { HOME_COOKIE } from "@/lib/home-cookie";
import { requireRole } from "@/lib/session";
import { locationSettings } from "@/lib/settings";
import { recordLocationConsent } from "../clock/actions";
import { changePassword, saveProfile } from "./actions";

export const metadata = { title: "Profile & privacy" };

const field = "h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15 read-only:bg-canvas read-only:text-subtle";
const fmtDay = (d: Date) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" }).format(d);

/** Figma EW10: personal details, password, location consent and a copy of your data. */
export default async function ProfilePage() {
  const { user, active } = await requireRole("employee");
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    const [consent, [t], [u]] = await sequential([
      locationConsent(tx, me.e.id),
      tx.select({ s: tenants.locationSettings }).from(tenants).where(eq(tenants.id, active.tenantId)),
      tx.select({ mfa: users.mfaEnabled, email: users.email }).from(users).where(eq(users.id, user.id)),
    ]);
    return { me, consent, settings: locationSettings(t.s), login: u };
  });
  if (!data) {
    return (
      <Card>
        <EmptyState icon={<Users className="size-5" />} title="Your employee profile isn't linked yet" detail="Ask your manager to link your login to your employee record." />
      </Card>
    );
  }
  const { me, consent, settings, login } = data;
  const e = me.e;
  const name = `${e.firstName} ${e.lastName}`;
  const current = consent?.version === String(settings.noticeVersion);

  return (
    <>
      <PageHeader title="Profile & privacy" meta="Your personal details, security and consent choices." />
      <div className="grid items-start gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="p-6">
          <div className="flex flex-col items-center text-center">
            <Avatar name={name} src={e.photoUrl} size={84} />
            <p className="mt-3 text-lg font-semibold text-ink">{name}</p>
            <p className="text-xs text-subtle">{[e.jobTitle, me.team].filter(Boolean).join(" · ")}</p>
            <Badge tone={e.status === "active" ? "success" : "neutral"} className="mt-2">
              {e.status === "active" ? "Active employee" : e.status}
            </Badge>
          </div>
          <dl className="mt-6 grid gap-4 border-t border-line-soft pt-5 text-xs">
            {[
              [IdCard, "Employee ID", e.code],
              [MapPin, "Primary site", me.site?.name ?? "—"],
              [Building2, "Organisation", active.tenantName],
            ].map(([Icon, k, v]) => {
              const I = Icon as typeof IdCard;
              return (
                <div key={k as string} className="flex gap-3">
                  <I className="mt-0.5 size-4 text-subtle" />
                  <div>
                    <dt className="text-[11px] text-subtle">{k as string}</dt>
                    <dd className="text-[13px] font-medium text-ink">{v as string}</dd>
                  </div>
                </div>
              );
            })}
          </dl>
          <div className={`mt-6 rounded-lg p-4 text-xs ${login.mfa ? "bg-pale text-navy" : "bg-canvas text-subtle"}`}>
            <p className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="size-4" /> {login.mfa ? "Your account is protected" : "Two-step verification is off"}
            </p>
            <p className="mt-1">{login.mfa ? "Two-step verification is on." : "Two-step sign-in with an authenticator app is coming soon."}</p>
          </div>
        </Card>

        <div className="grid gap-5">
          <Card className="p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Personal details</h2>
              <span className="text-[11px] text-subtle">Only visible to you and authorised admins</span>
            </div>
            <ActionForm action={saveProfile} submit="Save profile">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-xs text-ink">
                  Name
                  <input value={name} readOnly className={field} />
                </label>
                <label className="grid gap-1.5 text-xs text-ink">
                  Employee ID
                  <input value={e.code} readOnly className={field} />
                </label>
                <label className="grid gap-1.5 text-xs text-ink">
                  Phone
                  <input name="phone" defaultValue={e.phone ?? ""} inputMode="tel" autoComplete="tel" className={field} />
                </label>
                <label className="grid gap-1.5 text-xs text-ink">
                  Contact email
                  <input name="email" type="email" defaultValue={e.email ?? ""} autoComplete="email" className={field} />
                </label>
                <label className="grid gap-1.5 text-xs text-ink">
                  Home address
                  <input name="address" defaultValue={e.address ?? ""} autoComplete="street-address" className={field} />
                </label>
                <label className="grid gap-1.5 text-xs text-ink">
                  Emergency contact
                  <input name="emergencyContact" defaultValue={e.emergencyContact ?? ""} placeholder="Name · relationship · phone" className={field} />
                </label>
              </div>
              <p className="text-[11px] text-subtle">Your name and employee ID are managed by your admin. You sign in with {login.email}.</p>
            </ActionForm>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-6">
              <h2 className="mb-4 flex items-center gap-2 text-[15px] font-semibold">
                <KeyRound className="size-4 text-subtle" /> Change password
              </h2>
              <ActionForm action={changePassword} submit="Change password">
                <input name="current" type="password" required placeholder="Current password" autoComplete="current-password" className={field} />
                <input name="next" type="password" required minLength={10} placeholder="New password (10+ characters)" autoComplete="new-password" className={field} />
                <input name="confirm" type="password" required placeholder="Confirm new password" autoComplete="new-password" className={field} />
              </ActionForm>
            </Card>
            <Card className="p-6">
              <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold">
                <MapPin className="size-4 text-subtle" /> Location consent
              </h2>
              <p className="mb-4 text-xs leading-5 text-subtle">Used only when you clock in online. Site terminals don’t need it.</p>
              {consent?.decision === "accepted" && current ? (
                <>
                  <Badge tone="success">Accepted · version {consent.version} · {fmtDay(consent.at)}</Badge>
                  <form action={recordLocationConsent.bind(null, "withdrawn")} className="mt-4">
                    <button className={buttonClass.secondary}>Withdraw consent</button>
                  </form>
                  <p className="mt-2 text-[11px] text-subtle">Withdrawing turns off online clock-in for you. Your past punches stay on your record.</p>
                </>
              ) : (
                <>
                  <Badge tone="neutral">{!consent ? "Not given" : !current ? `Version ${settings.noticeVersion} not accepted yet` : consent.decision === "declined" ? "Declined" : "Withdrawn"}</Badge>
                  <p className="mt-3 text-xs leading-5 whitespace-pre-line text-ink/80">{settings.noticeText}</p>
                  <form action={recordLocationConsent.bind(null, "accepted")} className="mt-4">
                    <button className={buttonClass.primary}>Accept notice</button>
                  </form>
                </>
              )}
            </Card>
          </div>

          <Card className="flex flex-wrap items-center gap-3 p-5">
            <a href="/me/profile/export" className={buttonClass.secondary} download>
              <Download className="size-4" /> Download my data
            </a>
            <span className="text-[11px] text-subtle">Your profile, punches, shifts, leave and consent records as a JSON file.</span>
            <span className="flex-1" />
            <form
              action={async () => {
                "use server";
                (await cookies()).delete(HOME_COOKIE);
                await signOut({ redirectTo: "/login" });
              }}
            >
              <button className={buttonClass.secondary}>
                <LogOut className="size-4" /> Sign out
              </button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
