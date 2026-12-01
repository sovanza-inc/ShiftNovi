import "server-only";
import { and, desc, eq } from "drizzle-orm";
import type { Tx } from "@/db";
import { outbox } from "@/db/schema";

// Email and SMS go through the outbox. No provider is connected yet (see CREDENTIALS.local.md, "services still needed"),
// so messages are stored as "not_configured": nothing is silently dropped and the UI can say so honestly.

export const emailConnected = () => Boolean(process.env.EMAIL_PROVIDER_KEY);
export const smsConnected = () => Boolean(process.env.SMS_PROVIDER_KEY);

/** Development only: show one-time codes on screen, because nothing can deliver them yet. Never in production. */
export const showDevCodes = () => process.env.NODE_ENV !== "production";

type Message = { channel: "email" | "sms"; to: string; subject?: string; body: string; purpose: string; userId?: string; tenantId?: string };

export async function queueMessage(tx: Tx, m: Message) {
  const connected = m.channel === "email" ? emailConnected() : smsConnected();
  const [row] = await tx
    .insert(outbox)
    .values({ ...m, status: connected ? "queued" : "not_configured" })
    .returning({ id: outbox.id, status: outbox.status });
  return row;
}

/** Latest message of one purpose for a user (dev code display, delivery status). Call inside asSystem: the outbox is system-only. */
export async function latestMessage(tx: Tx, userId: string, purpose: string) {
  const [row] = await tx
    .select()
    .from(outbox)
    .where(and(eq(outbox.userId, userId), eq(outbox.purpose, purpose)))
    .orderBy(desc(outbox.createdAt))
    .limit(1);
  return row ?? null;
}
