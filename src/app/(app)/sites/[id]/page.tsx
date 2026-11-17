import { eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { devices, sites } from "@/db/schema";
import { deviceHealth, healthLabel, healthTone } from "@/lib/devices";
import { requireRole } from "@/lib/session";
import { GeofenceEditor } from "./geofence-editor";

export const metadata = { title: "Site geofence" };

/** Figma O2: a site's clock-in boundary on the map, with its address, budget and terminals. */
export default async function SiteGeofencePage({ params }: PageProps<"/sites/[id]">) {
  const { active } = await requireRole("admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [[site], terminals] = await withTenant(active.tenantId, (tx) =>
    sequential([tx.select().from(sites).where(eq(sites.id, id)), tx.select({ id: devices.id, name: devices.name, status: devices.status, lastSeenAt: devices.lastSeenAt }).from(devices).where(eq(devices.siteId, id))]),
  );
  if (!site) notFound();

  return (
    <>
      <Link href="/sites" className="mb-3 inline-flex items-center gap-1.5 text-xs text-subtle hover:text-ink">
        <ArrowLeft className="size-3.5" /> Sites & teams
      </Link>
      <PageHeader title={`${site.name} · Geofence`} meta={`${site.address ?? "No address"} · Checked when an employee clocks in online.`} />
      <GeofenceEditor
        site={{ id: site.id, address: site.address, lat: Number(site.latitude ?? -33.8688), lng: Number(site.longitude ?? 151.2093), radiusM: site.radiusM, budgetHours: site.budgetHours }}
        side={
          <div className="mt-6 border-t border-line-soft pt-5">
            <h3 className="text-[13px] font-semibold">Terminals at this site</h3>
            {terminals.length === 0 ? (
              <p className="mt-2 text-xs text-subtle">No terminals assigned.</p>
            ) : (
              <ul className="mt-2 grid gap-2.5 text-xs">
                {terminals.map((t) => {
                  const h = deviceHealth(t.status, t.lastSeenAt);
                  return (
                    <li key={t.id} className="flex items-center justify-between">
                      <Link href={`/devices/${t.id}`} className="text-ink hover:text-primary">
                        {t.name}
                      </Link>
                      <Badge tone={healthTone[h]}>{healthLabel[h]}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        }
      />
    </>
  );
}
