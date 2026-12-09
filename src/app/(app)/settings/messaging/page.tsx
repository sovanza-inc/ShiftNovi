import { ActionForm, Card, CardHeader, Field, fieldClass, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { messagingPolicy, STAFF_DIRECT_LABEL } from "@/lib/chat";
import { SettingsTabs } from "../tabs";
import { saveMessagingPolicy } from "@/app/(app)/messaging/actions";

export const metadata = { title: "Messaging settings" };

/** What staff may send. Managers and admins can always message anyone and post announcements. */
export default async function MessagingSettingsPage() {
  const { active } = await requireRole("admin");
  const p = await withTenant(active.tenantId, (tx) => messagingPolicy(tx, active.tenantId));

  return (
    <>
      <PageHeader title="Messaging" meta="Who staff can message." />
      <SettingsTabs current="/settings/messaging" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <Card>
          <CardHeader title="Messaging policy" />
          <div className="border-t border-line-soft p-4">
            <ActionForm action={saveMessagingPolicy} submit="Save policy">
              <Field label="Direct messages from staff">
                <select name="staffDirect" defaultValue={p.staffDirect} className={`${fieldClass} max-w-md`}>
                  {Object.entries(STAFF_DIRECT_LABEL).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex items-center gap-2 text-[13px] text-ink">
                <input name="teamChat" type="checkbox" defaultChecked={p.teamChat} className="size-4" /> Staff can post in their own team&rsquo;s chat
              </label>
              <p className="text-[11px] text-subtle">Managers and admins can always send messages and post announcements. Announcements are read-only for everyone.</p>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
