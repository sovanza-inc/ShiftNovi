import { and, eq } from "drizzle-orm";
import { CircleHelp } from "lucide-react";
import { savePrefs } from "@/app/(app)/notifications/actions";
import { withTenant } from "@/db";
import { notificationPrefs } from "@/db/schema";
import { EVENTS } from "@/lib/notifications";
import { buttonClass, Card, PageHeader } from "@/components/ui";

/** Figma N2: channels per event for the signed-in user. In-app is always on; email and push need a provider. */
export async function NotificationPrefs({ base, tenantId, userId, role, saved }: { base: string; tenantId: string; userId: string; role: string; saved: boolean }) {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(notificationPrefs)
      .where(and(eq(notificationPrefs.tenantId, tenantId), eq(notificationPrefs.userId, userId))),
  );
  const prefs = row?.prefs ?? {};
  const events = EVENTS.filter((e) => (e.roles as readonly string[]).includes(role));
  const toggle = (name: string, on: boolean, label: string) => (
    <label className="relative inline-flex cursor-pointer items-center">
      <input type="checkbox" name={name} defaultChecked={on} aria-label={label} className="peer sr-only" />
      <span className="h-5 w-9 rounded-full bg-line transition peer-checked:bg-navy peer-focus-visible:ring-3 peer-focus-visible:ring-primary/30" />
      <span className="absolute left-0.5 size-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
    </label>
  );

  return (
    <form action={savePrefs.bind(null, `${base}/preferences`)}>
      <PageHeader title="Notification preferences" meta="Choose where you hear about each kind of event." actions={<button className={buttonClass.primary}>Save preferences</button>} />
      {saved && <div className="mb-4 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">Preferences saved.</div>}
      <Card className="mb-4 flex flex-wrap items-center gap-2 p-4 text-xs">
        <CircleHelp className="size-4 text-subtle" />
        <span className="font-semibold text-ink">Everything appears in the notification centre.</span>
        <span className="text-subtle">Email and push delivery start once those services are connected; your choices here are kept for then. Security messages may always be emailed.</span>
      </Card>
      <Card className="overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
              <th className="h-10 px-5 font-medium">Event</th>
              <th className="w-28 px-3 font-medium">In-app</th>
              <th className="w-28 px-3 font-medium">Email</th>
              <th className="w-28 px-3 font-medium">Mobile push</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => {
              const p = prefs[e.key] ?? { email: true, push: e.kind !== "billing" && e.kind !== "payroll" && e.kind !== "report" };
              return (
                <tr key={e.key} className="border-b border-line-soft last:border-0">
                  <td className="h-12 px-5 text-[13px] text-ink">{e.label}</td>
                  <td className="px-3 text-[11px] text-subtle">Always</td>
                  <td className="px-3">{toggle(`${e.key}.email`, p.email, `${e.label} by email`)}</td>
                  <td className="px-3">{toggle(`${e.key}.push`, p.push, `${e.label} by mobile push`)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </form>
  );
}
