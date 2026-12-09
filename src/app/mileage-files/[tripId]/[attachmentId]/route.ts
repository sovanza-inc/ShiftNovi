import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { employees, mileageAttachments, mileageTrips, files } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/** An odometer photo on a mileage trip: managers and admins, or the person who made the trip. */
export async function GET(_req: Request, { params }: { params: Promise<{ tripId: string; attachmentId: string }> }) {
  const { user, active } = await getContext();
  const { tripId, attachmentId } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(tripId) || !/^[0-9a-f-]{36}$/.test(attachmentId)) return new Response("Not found", { status: 404 });

  const out = await withTenant(active.tenantId, async (tx) => {
    const [r] = await tx
      .select({ fileId: mileageAttachments.fileId, name: mileageAttachments.name, owner: employees.userId })
      .from(mileageAttachments)
      .innerJoin(mileageTrips, eq(mileageTrips.id, mileageAttachments.tripId))
      .innerJoin(employees, eq(employees.id, mileageTrips.employeeId))
      .where(and(eq(mileageAttachments.id, attachmentId), eq(mileageAttachments.tripId, tripId)));
    if (!r || (active.role === "employee" && r.owner !== user.id)) return null;
    const [f] = await tx.select({ data: files.data, mime: files.mime }).from(files).where(eq(files.id, r.fileId));
    return f ? { ...f, name: r.name } : null;
  });
  if (!out) return new Response("Not found", { status: 404 });
  const inline = out.mime === "application/pdf" || out.mime.startsWith("image/");
  return new Response(new Uint8Array(out.data), {
    headers: {
      "content-type": out.mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(out.name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
