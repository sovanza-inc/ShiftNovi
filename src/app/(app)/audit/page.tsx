import { desc, eq } from "drizzle-orm";
import { FileText } from "lucide-react";
import { Avatar, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, users } from "@/db/schema";
import { fmtAgo } from "@/lib/format";
import { requireRole } from "@/lib/auth/session";
import { SettingsTabs } from "../settings/tabs";

export const metadata = { title: "Audit log" };

const actionLabel: Record<string, string> = {
  "auth.sign_in": "Signed in",
  "device.add": "Added a terminal",
  "device.command": "Sent a terminal command",
  "device_user.map": "Linked a terminal user",
};

export default async function AuditPage() {
  const { active } = await requireRole("admin");
  const rows = await withTenant(active.tenantId, (tx) =>
    tx.select({ a: auditLog, who: users.name, photo: users.photoUrl }).from(auditLog).leftJoin(users, eq(users.id, auditLog.actorUserId)).orderBy(desc(auditLog.createdAt)).limit(100),
  );

  return (
    <>
      <PageHeader title="Audit log" meta="Every change in this workspace, who made it and when. Entries can't be edited or deleted." />
      <SettingsTabs current="/audit" role={active.role} />
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<FileText className="size-5" />} title="No activity yet" detail="Changes to terminals, employees and settings appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  <th className="h-6 px-4 font-medium">Who</th>
                  <th className="px-3 font-medium">Action</th>
                  <th className="px-3 font-medium">Details</th>
                  <th className="px-4 font-medium">When</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ a, who, photo }) => (
                  <tr key={a.id} className="h-11 border-b border-line-soft">
                    <td className="px-4">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={who ?? "System"} src={photo} />
                        <span className="text-[13px] font-medium text-ink">{who ?? "System"}</span>
                      </span>
                    </td>
                    <td className="px-3">
                      <Badge tone="info" dot={false}>
                        {actionLabel[a.action] ?? a.action}
                      </Badge>
                    </td>
                    <td className="max-w-md truncate px-3 font-mono text-[11px] text-subtle">
                      {a.meta
                        ? Object.entries(a.meta)
                            .map(([k, v]) => `${k}: ${String(v)}`)
                            .join(" · ")
                        : "—"}
                    </td>
                    <td className="px-4 text-subtle">{fmtAgo(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
