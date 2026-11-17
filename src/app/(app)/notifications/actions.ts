"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { notificationPrefs, notifications } from "@/db/schema";
import { EVENTS } from "@/lib/notifications";
import { requireRole } from "@/lib/auth/session";

const anyone = ["employee", "manager", "admin"] as const;

/** Open a notification: mark it read and go to what it's about. */
export async function openNotification(id: string) {
  const { user, active } = await requireRole(...anyone);
  const href = await withTenant(active.tenantId, async (tx) => {
    const [n] = await tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)))
      .returning({ href: notifications.href });
    return n?.href ?? null;
  });
  revalidatePath("/", "layout");
  // Only same-site paths, so a stored link can't send anyone elsewhere.
  redirect(href && href.startsWith("/") && !href.startsWith("//") ? href : active.role === "employee" ? "/me/notifications" : "/notifications");
}

export async function markAllRead(back: string) {
  const { user, active } = await requireRole(...anyone);
  await withTenant(active.tenantId, (tx) =>
    tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt))),
  );
  revalidatePath("/", "layout");
  redirect(back === "/me/notifications" ? back : "/notifications");
}

/** N2: which channels each event goes to. In-app is always on. */
export async function savePrefs(back: string, form: FormData) {
  const { user, active } = await requireRole(...anyone);
  const prefs = Object.fromEntries(EVENTS.map((e) => [e.key, { email: form.get(`${e.key}.email`) === "on", push: form.get(`${e.key}.push`) === "on" }]));
  await withTenant(active.tenantId, (tx) =>
    tx
      .insert(notificationPrefs)
      .values({ tenantId: active.tenantId, userId: user.id, prefs })
      .onConflictDoUpdate({ target: [notificationPrefs.tenantId, notificationPrefs.userId], set: { prefs, updatedAt: new Date() } }),
  );
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}
