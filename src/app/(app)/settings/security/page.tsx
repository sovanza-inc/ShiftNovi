import { eq } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, CardHeader, DefinitionList, Field, fieldClass, InfoCard, PageHeader } from "@/components/ui";
import { asSystem } from "@/db";
import { users } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { emailConnected, smsConnected } from "@/lib/messaging";
import { fromE164 } from "@/lib/people/rules";
import { SettingsTabs } from "../tabs";
import { resetAuthenticator, saveMfaPhone } from "./actions";

export const metadata = { title: "Security" };

const METHOD = { sms: "Text message (SMS)", email: "Email code", totp: "Authenticator app" } as const;

/** A2: how this admin confirms sign-in. Staff don't use a second step. */
export default async function SecurityPage() {
  const { user, active } = await requireRole("admin");
  const [u] = await asSystem((tx) => tx.select({ phone: users.phone, mfaMethod: users.mfaMethod, mfaEnabled: users.mfaEnabled }).from(users).where(eq(users.id, user.id)));
  const phone = fromE164(u?.phone);

  return (
    <>
      <PageHeader title="Security" meta="Admins confirm every sign-in with a 6-digit code." />
      <SettingsTabs current="/settings/security" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <Card>
          <CardHeader title="Sign-in verification" aside={<Badge tone="success">Required for admins</Badge>} />
          <div className="px-4 pb-2">
            <DefinitionList
              items={[
                ["Last method used", u?.mfaMethod ? METHOD[u.mfaMethod] : "Not used yet"],
                ["Authenticator app", u?.mfaEnabled ? "Set up" : "Not set up (offered at sign-in)"],
                ["Email codes", emailConnected() ? "Available" : "Email delivery not connected yet"],
                ["SMS codes", !u?.phone ? "Add a mobile number below" : smsConnected() ? "Available" : "SMS delivery not connected yet"],
              ]}
            />
          </div>
          {u?.mfaEnabled && (
            <form action={resetAuthenticator} className="border-t border-line-soft px-4 py-3">
              <button className={buttonClass.secondary}>Reset authenticator app</button>
              <span className="ml-3 text-[11px] text-subtle">Use this after changing phones. You&apos;ll set it up again at your next sign-in.</span>
            </form>
          )}
        </Card>
        <Card className="p-5">
          <ActionForm action={saveMfaPhone} submit="Save mobile number">
            <Field label="Mobile number for SMS codes" help="Australian mobile, e.g. 0412 345 678. Leave blank to remove.">
              <input name="phone" defaultValue={u?.phone ? phone.local : ""} inputMode="tel" className={`${fieldClass} max-w-xs`} />
            </Field>
          </ActionForm>
        </Card>
        <InfoCard icon={<ShieldCheck className="size-4 text-primary" />} title="Why only admins?">
          Admins can change pay, people and billing, so their sign-ins need a second step. Managers and staff sign in with their password.
        </InfoCard>
      </div>
    </>
  );
}
