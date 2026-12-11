import { UserRound } from "lucide-react";
import Link from "next/link";
import { ActionForm, Badge, buttonClass, Card, CardHeader, EmptyState, Field, fieldClass, Kpi, PageHeader, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { fmtDay, fmtTime } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { canCancel, canCheckIn, canCheckOut, listVisitors, VISITOR_STATUS, visitLength, visitorPickers, visitorTotals } from "@/lib/visitors";
import { addVisitor, moveVisitor } from "./actions";

export const metadata = { title: "Visitors" };

/** Visitor register: who is expected, who is on site, who has left. */
export default async function VisitorsPage() {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "visitors");
  const { list, pick } = await withTenant(active.tenantId, async (tx) => ({ list: await listVisitors(tx), pick: await visitorPickers(tx) }));
  const today = ymdIn(new Date());
  const t = visitorTotals(list, today, (d) => ymdIn(d));
  const open = list.filter((v) => v.status === "expected" || v.status === "checked_in");
  const past = list.filter((v) => v.status === "checked_out" || v.status === "cancelled").sort((a, b) => (b.checkedOutAt?.getTime() ?? 0) - (a.checkedOutAt?.getTime() ?? 0));

  const row = (v: (typeof list)[number]) => {
    const s = VISITOR_STATUS[v.status];
    return (
      <Tr key={v.id}>
        <Td>
          <span className="block font-medium text-ink">{v.name}</span>
          <span className="block text-[11px] text-subtle">{[v.company, v.phone].filter(Boolean).join(" · ")}</span>
        </Td>
        <Td>{v.purpose}</Td>
        <Td>{v.host || "—"}</Td>
        <Td>{v.site || "—"}</Td>
        <Td>{fmtDay(v.expectedDate)}</Td>
        <Td>
          {v.checkedInAt ? `In ${fmtTime(v.checkedInAt)}` : ""}
          {v.checkedOutAt ? ` · out ${fmtTime(v.checkedOutAt)} (${visitLength(v.checkedInAt, v.checkedOutAt)})` : ""}
        </Td>
        <Td>
          <Badge tone={s.tone}>{s.label}</Badge>
        </Td>
        <Td>
          <span className="flex gap-2">
            {canCheckIn(v.status) && (
              <form action={moveVisitor.bind(null, v.id, "check_in")}>
                <button className={buttonClass.primary}>Check in</button>
              </form>
            )}
            {canCheckOut(v.status) && (
              <form action={moveVisitor.bind(null, v.id, "check_out")}>
                <button className={buttonClass.primary}>Check out</button>
              </form>
            )}
            {(v.status === "expected" || v.status === "checked_in") && (
              <Link href={`/visitors/${v.id}/badge`} className={buttonClass.secondary}>
                Badge
              </Link>
            )}
            {canCancel(v.status) && (
              <form action={moveVisitor.bind(null, v.id, "cancel")}>
                <button className={buttonClass.secondary}>Cancel</button>
              </form>
            )}
          </span>
        </Td>
      </Tr>
    );
  };
  const head = (
    <THead>
      <Th>Visitor</Th>
      <Th>Purpose</Th>
      <Th>Visiting</Th>
      <Th>Site</Th>
      <Th>Date</Th>
      <Th>Times</Th>
      <Th>Status</Th>
      <Th>
        <span className="sr-only">Actions</span>
      </Th>
    </THead>
  );

  return (
    <>
      <PageHeader title="Visitors" meta="Expected, on-site and departed visitors." />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Kpi label="On site now" value={t.onSite} />
        <Kpi label="Expected today" value={t.expectedToday} />
        <Kpi label="Visited today" value={t.visitedToday} />
      </div>
      <Card className="mb-5 overflow-hidden">
        <CardHeader title="Expected and on site" />
        {open.length === 0 ? <EmptyState icon={<UserRound className="size-5" />} title="No visitors expected" detail="Register a visitor below. Their host is told when they arrive." /> : <Table>{head}<tbody>{open.map(row)}</tbody></Table>}
      </Card>
      <Card className="mb-5">
        <CardHeader title="Register a visitor" />
        <div className="border-t border-line-soft p-4">
          <ActionForm action={addVisitor} submit="Register visitor" className="max-w-2xl">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name">
                <input name="name" maxLength={80} className={fieldClass} />
              </Field>
              <Field label="Company (optional)">
                <input name="company" maxLength={80} className={fieldClass} />
              </Field>
              <Field label="Phone (optional)">
                <input name="phone" maxLength={20} className={fieldClass} />
              </Field>
              <Field label="Visit date">
                <input name="expectedDate" type="date" defaultValue={today} min={today} className={fieldClass} />
              </Field>
              <Field label="Visiting (optional)">
                <select name="hostId" className={fieldClass} defaultValue="">
                  <option value="">Nobody in particular</option>
                  {pick.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Site (optional)">
                <select name="siteId" className={fieldClass} defaultValue="">
                  <option value="">Any site</option>
                  {pick.sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Reason for the visit">
              <input name="purpose" maxLength={200} className={fieldClass} />
            </Field>
          </ActionForm>
        </div>
      </Card>
      {past.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader title="Past visitors" />
          <Table>{head}<tbody>{past.slice(0, 50).map(row)}</tbody></Table>
        </Card>
      )}
    </>
  );
}
