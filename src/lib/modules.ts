import "server-only";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { withTenant } from "@/db";
import { tenants } from "@/db/schema";
import { planHas, planOf } from "@/lib/nav";

/**
 * Plan entitlement check on the server (lead spec 1.14: features outside the plan are hidden AND blocked).
 * Call at the top of every page and action of a plan-dependent module; responds 404 when the plan doesn't include it.
 */
export async function requireModule(tenantId: string, key: string) {
  const [t] = await withTenant(tenantId, (tx) => tx.select({ planCode: tenants.planCode }).from(tenants).where(eq(tenants.id, tenantId)));
  if (!planHas(planOf(t?.planCode), key)) notFound();
}
