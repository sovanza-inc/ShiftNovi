import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Drawer } from "@/components/drawer";
import { Avatar, Badge, buttonClass, Card, cn, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { invites, memberships, users } from "@/db/schema";
import { fmtAgo } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { inviteUser, revokeInvite, updateMember } from "../actions";
import { field, SettingsTabs } from "../tabs";

export const metadata = { title: "Users & roles" };

const roleLabel = { admin: "Admin", manager: "Manager", employee: "Employee" } as const;
const scope = { admin: "All sites and teams · workspace settings", manager: "All sites · rosters, timesheets, leave", employee: "Own records only" } as const;
const errors: Record<string, string> = { self: "You can't change your own role or remove yourself.", "last-admin": "A workspace needs at least one admin." };

/** Figma S8: who has access, their role and two-step status; invite, change role, remove. */
export default async function UsersPage({ searchParams }: PageProps<"/settings/users">) {
  const { user, active } = await requireRole("admin");
  const sp = await searchParams;
  const [members, pending] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx
        .select({ id: memberships.id, role: memberships.role, userId: users.id, name: users.name, email: users.email, photoUrl: users.photoUrl, mfa: users.mfaEnabled, lastLoginAt: users.lastLoginAt })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .orderBy(asc(memberships.role), asc(users.name)),
      tx
        .select()
        .from(invites)
        .where(and(isNull(invites.acceptedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date())))
        .orderBy(desc(invites.createdAt)),
    ]),
  );
  const editing = members.find((m) => m.id === sp.user);

  return (
    <>
      <PageHeader
        title="Users & roles"
        meta="Roles control access to employee records, reports and AI answers."
        actions={
          <Link href="/settings/users?invite=1" scroll={false} className={buttonClass.primary}>
            Invite user
          </Link>
        }
      />
      <SettingsTabs current="/settings/users" role={active.role} />
      {sp.saved === "1" && <div className="mb-4 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">Access updated.</div>}
      {typeof sp.error === "string" && errors[sp.error] && (
        <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-4 py-2.5 text-xs text-danger">
          {errors[sp.error]}
        </p>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                <th className="h-10 px-4 font-medium">User</th>
                <th className="px-3 font-medium">Role</th>
                <th className="px-3 font-medium">Access</th>
                <th className="px-3 font-medium">Two-step</th>
                <th className="px-3 font-medium">Last active</th>
                <th className="px-4 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="border-b border-line-soft">
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-3">
                      <Avatar name={m.name} src={m.photoUrl} size={28} />
                      <span>
                        <span className="block text-[13px] font-medium text-ink">
                          {m.name}
                          {m.userId === user.id && <span className="ml-1.5 text-[11px] font-normal text-subtle">(you)</span>}
                        </span>
                        <span className="block text-[11px] text-subtle">{m.email}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-3 text-[13px] text-ink">{roleLabel[m.role]}</td>
                  <td className="px-3 text-subtle">{scope[m.role]}</td>
                  <td className="px-3">{m.mfa ? <Badge tone="success">On</Badge> : <Badge tone={m.role === "employee" ? "neutral" : "warning"}>Not set up</Badge>}</td>
                  <td className="px-3 text-subtle">{m.lastLoginAt ? fmtAgo(m.lastLoginAt) : "Never signed in"}</td>
                  <td className="px-4">
                    {m.userId !== user.id && (
                      <Link href={`/settings/users?user=${m.id}`} scroll={false} className={cn(buttonClass.secondary, "h-8 text-xs")}>
                        Change access
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
              {pending.map((i) => (
                <tr key={i.id} className="border-b border-line-soft bg-canvas/40">
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-3">
                      <Avatar name={i.name} size={28} />
                      <span>
                        <span className="block text-[13px] font-medium text-ink">{i.name}</span>
                        <span className="block text-[11px] text-subtle">{i.email}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-3 text-[13px] text-ink">{roleLabel[i.role]}</td>
                  <td className="px-3 text-subtle">{scope[i.role]}</td>
                  <td className="px-3">
                    <Badge tone="info">Invited</Badge>
                  </td>
                  <td className="px-3 text-subtle">Sent {fmtAgo(i.createdAt)}</td>
                  <td className="px-4">
                    <form action={revokeInvite.bind(null, i.id)}>
                      <button className={cn(buttonClass.secondary, "h-8 text-xs")}>Revoke invite</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 text-[11px] text-subtle">
          {members.length} user{members.length === 1 ? "" : "s"}
          {pending.length ? ` · ${pending.length} pending invite${pending.length === 1 ? "" : "s"}` : ""}
        </div>
      </Card>
      <Card className="mt-4 p-5">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <CircleHelp className="size-4" /> Access is scoped by role
        </p>
        <p className="mt-1.5 text-xs text-subtle">Admins manage workspace settings. Managers run rosters, timesheets and leave. Employees see their own records. Limiting a manager to specific sites or teams is planned.</p>
      </Card>

      {sp.invite === "1" && (
        <Drawer title="Invite user" close="/settings/users">
          <ActionForm action={inviteUser} submit="Create invite">
            <label className="grid gap-1.5 text-xs text-ink">
              Name
              <input name="name" required className={field} />
            </label>
            <label className="grid gap-1.5 text-xs text-ink">
              Email
              <input name="email" type="email" required className={field} />
              <span className="text-[11px] text-subtle">If an employee has this email, their login is linked to their employee record.</span>
            </label>
            <label className="grid gap-1.5 text-xs text-ink">
              Role
              <select name="role" defaultValue="employee" className={field}>
                <option value="employee">Employee: own roster, clock in, leave</option>
                <option value="manager">Manager: rosters, timesheets, leave approvals</option>
                <option value="admin">Admin: everything, including settings and billing</option>
              </select>
            </label>
            <p className="text-[11px] text-subtle">Email delivery is coming with notifications. For now, copy the link and send it to them yourself.</p>
          </ActionForm>
        </Drawer>
      )}
      {editing && (
        <Drawer title="Change access" close="/settings/users">
          <div className="mb-5 flex items-center gap-3">
            <Avatar name={editing.name} src={editing.photoUrl} size={36} />
            <div>
              <p className="text-[13px] font-semibold text-ink">{editing.name}</p>
              <p className="text-[11px] text-subtle">{editing.email}</p>
            </div>
          </div>
          <form action={updateMember.bind(null, editing.id)} className="grid gap-4">
            <label className="grid gap-1.5 text-xs text-ink">
              Role
              <select name="role" defaultValue={editing.role} className={field}>
                <option value="employee">Employee</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <button name="intent" value="save" className={buttonClass.primary}>
              Save role
            </button>
            <button name="intent" value="remove" className="h-9 rounded-md text-[13px] font-medium text-danger hover:bg-danger-soft">
              Remove access to {active.tenantName}
            </button>
            <p className="text-[11px] text-subtle">Removing access keeps their employee record, punches and timesheets.</p>
          </form>
        </Drawer>
      )}
    </>
  );
}

