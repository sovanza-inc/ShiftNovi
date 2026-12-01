import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { BackLink, Card } from "@/components/ui";
import { Logo } from "@/components/shell/logo";
import { withTenant } from "@/db";
import { invoices } from "@/db/schema";
import { fmtAbn } from "@/lib/abn";
import { fmtAud } from "@/lib/billing";
import { requireRole } from "@/lib/auth/session";
import { fmtLongDate } from "@/lib/format";
import { PrintButton } from "./print-button";

export const metadata = { title: "Tax invoice" };

// Seller details for the tax invoice. Set before launch (CREDENTIALS.local.md lists them as still needed).
const SELLER = { name: process.env.SELLER_NAME ?? "ShiftNovi", abn: process.env.SELLER_ABN ?? null, email: process.env.SELLER_EMAIL ?? null };

/** A printable Australian tax invoice (ATO: seller identity and ABN, date, description, GST shown). */
export default async function InvoicePage({ params }: PageProps<"/billing/invoices/[id]">) {
  const { active } = await requireRole("admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [inv] = await withTenant(active.tenantId, (tx) =>
    tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.tenantId, active.tenantId))),
  );
  if (!inv) notFound();
  const day = (ymd: string | null) => (ymd ? fmtLongDate(new Date(`${ymd}T12:00:00Z`)) : "—");

  return (
    <>
      <div className="mb-4 flex items-center gap-3 print:hidden">
        <BackLink href="/billing">Billing</BackLink>
        <span className="flex-1" />
        <PrintButton />
      </div>
      <Card className="mx-auto max-w-[820px] p-10 print:border-0 print:shadow-none">
        <div className="flex items-start gap-6">
          <div className="flex-1">
            <Logo className="h-9" />
            <p className="mt-3 text-xs text-subtle">
              {SELLER.name}
              {SELLER.abn && <> · ABN {fmtAbn(SELLER.abn)}</>}
              {SELLER.email && <> · {SELLER.email}</>}
            </p>
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-bold text-ink">Tax invoice</h1>
            <p className="mt-1 text-sm text-ink">{inv.number}</p>
            <p className="text-xs text-subtle">Issued {fmtLongDate(inv.issuedAt)}</p>
            {inv.status === "paid" && inv.paidAt && <p className="mt-1 text-xs font-semibold text-success">Paid {fmtLongDate(inv.paidAt)}</p>}
          </div>
        </div>

        <div className="mt-8 grid gap-6 text-xs sm:grid-cols-2">
          <div>
            <p className="font-semibold text-subtle uppercase">Bill to</p>
            <p className="mt-1 text-sm font-medium text-ink">{inv.billTo.name}</p>
            {inv.billTo.abn && <p className="text-ink">ABN {fmtAbn(inv.billTo.abn)}</p>}
            {inv.billTo.address && <p className="text-ink">{inv.billTo.address}</p>}
            <p className="text-ink">{inv.billTo.email}</p>
          </div>
          <div className="sm:text-right">
            <p className="font-semibold text-subtle uppercase">Service period</p>
            <p className="mt-1 text-sm text-ink">
              {day(inv.periodStart)} – {day(inv.periodEnd)}
            </p>
          </div>
        </div>

        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-subtle">
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 text-right font-medium">Qty</th>
              <th className="py-2 text-right font-medium">Unit (ex GST)</th>
              <th className="py-2 text-right font-medium">Amount (ex GST)</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.description} className="border-b border-line-soft">
                <td className="py-2.5 text-ink">{l.description}</td>
                <td className="py-2.5 text-right text-ink tabular-nums">{l.quantity}</td>
                <td className="py-2.5 text-right text-ink tabular-nums">{fmtAud(l.unitCents)}</td>
                <td className="py-2.5 text-right text-ink tabular-nums">{fmtAud(l.amountCents)}</td>
              </tr>
            ))}
            {inv.discountCents > 0 && (
              <tr className="border-b border-line-soft">
                <td colSpan={3} className="py-2.5 text-ink">
                  Annual billing discount (10%)
                </td>
                <td className="py-2.5 text-right text-ink tabular-nums">−{fmtAud(inv.discountCents)}</td>
              </tr>
            )}
          </tbody>
        </table>

        <dl className="mt-4 ml-auto grid max-w-[300px] gap-1.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-subtle">Subtotal (ex GST)</dt>
            <dd className="text-ink tabular-nums">{fmtAud(inv.subtotalCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-subtle">GST (10%)</dt>
            <dd className="text-ink tabular-nums">{fmtAud(inv.gstCents)}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-1.5 text-base font-bold">
            <dt className="text-ink">Total (AUD)</dt>
            <dd className="text-ink tabular-nums">{fmtAud(inv.totalCents)}</dd>
          </div>
        </dl>
        <p className="mt-10 text-[11px] text-subtle">All amounts in Australian dollars. Total includes GST.</p>
      </Card>
    </>
  );
}
