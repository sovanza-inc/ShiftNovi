import { eq } from "drizzle-orm";
import { Card, InfoCard, Notice, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { tenants, users } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { customisable, PLAN_LABEL, planOf } from "@/lib/nav";
import { SettingsTabs } from "../tabs";
import { saveSidebar } from "./actions";

export const metadata = { title: "Customise sidebar" };

/** Customise Sidebar (NFC spec §13): choose which shortcuts show. Plan and module access always win. */
export default async function SidebarSettingsPage({ searchParams }: PageProps<"/settings/sidebar">) {
  const { user, active } = await requireRole("manager");
  const sp = await searchParams;
  const [[t], [u]] = await withTenant(active.tenantId, (tx) =>
    sequential([tx.select({ planCode: tenants.planCode }).from(tenants).where(eq(tenants.id, active.tenantId)), tx.select({ hiddenNav: users.hiddenNav }).from(users).where(eq(users.id, user.id))]),
  );
  const plan = planOf(t?.planCode);
  const mods = customisable(active.role, plan);
  const groups = [...new Set(mods.map((m) => m.group))];

  return (
    <>
      <PageHeader title="Customise sidebar" meta={`Choose the shortcuts you see. Your plan: ${PLAN_LABEL[plan]}.`} />
      <SettingsTabs current="/settings/sidebar" role={active.role} />
      {sp.saved === "1" && <Notice>Sidebar updated.</Notice>}
      <form action={saveSidebar}>
        <Card className="max-w-xl p-6">
          {groups.map((g) => (
            <div key={g} className="mb-5 last:mb-0">
              <p className="mb-2 text-[10px] font-medium tracking-[1px] text-faint uppercase">{g}</p>
              <div className="grid gap-2">
                {mods
                  .filter((m) => m.group === g)
                  .map((m) => (
                    <label key={m.key} className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-[13px] text-ink">
                      {m.label}
                      <input type="checkbox" name="show" value={m.key} defaultChecked={!u?.hiddenNav.includes(m.key)} className="size-4 accent-[#092d72]" />
                    </label>
                  ))}
              </div>
            </div>
          ))}
          <button className="mt-2 inline-flex h-9 items-center rounded-md bg-navy px-4 text-[13px] font-medium text-white hover:bg-navy/90">Save sidebar</button>
        </Card>
      </form>
      <InfoCard title="Hiding a shortcut doesn’t switch anything off" className="mt-4 max-w-xl">
        Hidden modules keep their data, integrations and workflows, and you can still reach them from links. Modules outside your plan can&apos;t be added here.
      </InfoCard>
    </>
  );
}
