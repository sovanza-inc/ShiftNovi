import { FileText, Mail } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, CardHeader, DefinitionList, EmptyState, Notice, PageHeader, Table, TableFooter, Td, Th, THead, Tr, type Tone } from "@/components/ui";
import { withTenant } from "@/db";
import { DEVICES, fmtAud, listInvoices, orderOf, PLANS, quote, subscriptionOf } from "@/lib/billing";
import { requireRole } from "@/lib/auth/session";
import { fmtLongDate } from "@/lib/format";
import { emailConnected } from "@/lib/messaging";

export const metadata = { title: "Billing" };

const STATUS: Record<string, [string, Tone]> = {
  trialing: ["Free trial", "info"],
  active: ["Active", "success"],
  pending_payment: ["Awaiting payment", "warning"],
  past_due: ["Payment overdue", "danger"],
  cancelled: ["Cancelled", "neutral"],
};

/** W6a: plan, billing and tax invoices live in the portal (and are emailed to the billing contact). */
export default async function BillingPage() {
  const { active } = await requireRole("admin");
  const { sub, invoices } = await withTenant(active.tenantId, async (tx) => ({ sub: await subscriptionOf(tx, active.tenantId), invoices: await listInvoices(tx, active.tenantId) }));
  const order = sub ? orderOf(sub) : null;
  const q = order ? quote(order) : null;
  const per = order?.cycle === "annual" ? "year" : "month";

  return (
    <>
      <PageHeader title="Billing & plan" meta={<span>Prices in AUD, excluding GST. Tax invoices add 10% GST.</span>} />
      {!emailConnected() && <Notice tone="info">Invoices are saved here. Emailing them to your billing contact starts once email delivery is connected.</Notice>}

      {!sub || !order || !q ? (
        <Card>
          <EmptyState icon={<FileText className="size-5" />} title="No subscription on file" detail="This workspace was set up before online plans. Contact ShiftNovi support about billing." />
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader title="Your plan" aside={<Badge tone={STATUS[sub.status][1]}>{STATUS[sub.status][0]}</Badge>} />
            <div className="px-4 pb-2">
              <DefinitionList
                items={[
                  ["Plan", PLANS[order.plan].name],
                  ["People", `${order.people}`],
                  ["Billing", order.cycle === "annual" ? "Annual (10% off)" : "Monthly"],
                  ["Payroll add-on", order.payroll ? "Included" : "Not added"],
                  ...(order.devices ? [["Devices", `${order.devices} × ${DEVICES[order.device!].name}`] as [string, string]] : []),
                  ...(order.nfcCards ? [["NFC cards", `${order.nfcCards}`] as [string, string]] : []),
                  [
                    sub.status === "trialing" ? "Trial ends" : "Next invoice",
                    sub.trialEndsAt && sub.status === "trialing" ? fmtLongDate(sub.trialEndsAt) : sub.currentPeriodEnd ? fmtLongDate(sub.currentPeriodEnd) : "—",
                  ],
                ]}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Recurring charges" />
            <div className="px-4 pb-2">
              <DefinitionList
                items={[
                  ...q.lines.filter((l) => l.recurring).map((l) => [l.description, `${fmtAud(l.amountCents)} / ${per}`] as [string, string]),
                  ...(q.discountCents ? [["Annual discount", `−${fmtAud(q.discountCents)}`] as [string, string]] : []),
                  [<strong key="t">Total (ex GST)</strong>, <strong key="v">{`${fmtAud(q.recurringCents)} / ${per}`}</strong>],
                ]}
              />
              <p className="py-3 text-[11px] text-subtle">To change your plan or number of people, contact ShiftNovi support. Self-service changes arrive with online card payments.</p>
            </div>
          </Card>
        </div>
      )}

      <Card className="mt-5 overflow-hidden">
        <CardHeader title="Invoices" />
        {invoices.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-5" />}
            title="No invoices yet"
            detail={sub?.status === "trialing" ? "Your first invoice is issued when the free trial ends." : "Invoices appear here after each payment."}
          />
        ) : (
          <>
            <Table>
              <THead>
                <Th>Invoice</Th>
                <Th>Issued</Th>
                <Th>Period</Th>
                <Th numeric>Total (incl. GST)</Th>
                <Th>Status</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </THead>
              <tbody>
                {invoices.map((i) => (
                  <Tr key={i.id}>
                    <Td className="font-medium">{i.number}</Td>
                    <Td>{fmtLongDate(i.issuedAt)}</Td>
                    <Td>{i.periodStart && i.periodEnd ? `${fmtLongDate(new Date(`${i.periodStart}T12:00:00Z`))} – ${fmtLongDate(new Date(`${i.periodEnd}T12:00:00Z`))}` : "—"}</Td>
                    <Td numeric>{fmtAud(i.totalCents)}</Td>
                    <Td>
                      <Badge tone={i.status === "paid" ? "success" : i.status === "open" ? "warning" : "neutral"}>{i.status === "paid" ? "Paid" : i.status === "open" ? "Open" : "Void"}</Badge>
                    </Td>
                    <Td className="text-right">
                      <Link href={`/billing/invoices/${i.id}`} className={buttonClass.row}>
                        View
                      </Link>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <TableFooter
              aside={
                emailConnected() && (
                  <span className="flex items-center gap-1.5">
                    <Mail className="size-3.5" /> Each invoice is also emailed to the account owner
                  </span>
                )
              }
            >
              {invoices.length} invoice{invoices.length === 1 ? "" : "s"}
            </TableFooter>
          </>
        )}
      </Card>
    </>
  );
}
