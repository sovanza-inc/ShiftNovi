import { count, eq, isNotNull } from "drizzle-orm";
import { InfoCard, Kpi, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { employees } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { availableMobileModules, orgMobile } from "@/lib/mobile";
import { requireModule } from "@/lib/modules";
import { DefaultsForm } from "./defaults-form";

export const metadata = { title: "Mobile Apps" };

/** Mobile Apps module (Operations): organisation-wide settings that people's Clock-In & Access inherit. */
export default async function MobileAppsPage() {
  const { active } = await requireRole("admin");
  await requireModule(active.tenantId, "mobile-apps");
  const data = await withTenant(active.tenantId, async (tx) => {
    const org = await orgMobile(tx, active.tenantId);
    const [[withLogin], [disabled], [custom]] = await sequential([
      tx.select({ n: count() }).from(employees).where(isNotNull(employees.userId)),
      tx.select({ n: count() }).from(employees).where(eq(employees.mobileAccess, false)),
      tx.select({ n: count() }).from(employees).where(isNotNull(employees.clockPolicy)),
    ]);
    return { org, withLogin: withLogin.n, disabled: disabled.n, custom: custom.n };
  });
  const { org } = data;

  return (
    <>
      <PageHeader title="Mobile Apps" meta="Organisation-wide settings for the ShiftNovi iOS and Android apps and browser clock-in." />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Kpi label="People with an active login" value={data.withLogin} />
        <Kpi label="Custom clock-in settings" value={data.custom} foot="Set on their Clock-In & Access tab" />
        <Kpi label="Mobile access disabled" value={data.disabled} />
      </div>
      <div className="grid max-w-3xl gap-5">
        <DefaultsForm policy={org.defaults.policy} outside={org.outside} modules={org.defaults.modules} available={availableMobileModules(org.plan, "employee")} />
        <InfoCard title="Until the iOS and Android apps are released">
          Browser clock-in applies GPS, geofence and break settings now. Photo verification and offline clocking take effect in the mobile apps.
        </InfoCard>
      </div>
    </>
  );
}
