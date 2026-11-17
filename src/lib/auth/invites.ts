import "server-only";
import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { asSystem } from "@/db";
import { invites, tenants, users } from "@/db/schema";

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Look up a live invite by its token (the token itself is never stored). */
export async function findInvite(token: string) {
  return asSystem(async (tx) => {
    const [row] = await tx
      .select({ invite: invites, tenantName: tenants.name })
      .from(invites)
      .innerJoin(tenants, eq(tenants.id, invites.tenantId))
      .where(and(eq(invites.tokenHash, sha256(token)), isNull(invites.acceptedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date())));
    if (!row) return null;
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, row.invite.email));
    return { ...row, hasAccount: !!existing };
  });
}
