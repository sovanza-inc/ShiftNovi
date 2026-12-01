import { CreditCard, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { canSimulatePayment, fmtAud, gstOn, orderOf, PLANS, quote } from "@/lib/billing";
import { signupContext, simulatePayment } from "../actions";
import { SignupFrame } from "../frame";

export const metadata: Metadata = { title: "Payment" };

/** Checkout. Card payment runs through Stripe once connected; until then development has a stand-in button. */
export default function PaymentPage() {
  return (
    <SignupFrame>
      <Suspense fallback={null}>
        <Payment />
      </Suspense>
    </SignupFrame>
  );
}

async function Payment() {
  const { pending } = await signupContext();
  if (!pending) redirect("/signup/plan");
  if (pending.status !== "pending_payment") redirect("/signup/done");
  const order = orderOf(pending);
  const q = quote(order);
  const gst = gstOn(q.dueTodayCents);
  const per = order.cycle === "annual" ? "year" : "month";

  return (
    <div className="mx-auto max-w-[620px]">
      <h1 className="text-[26px] leading-8 font-bold text-ink">Payment</h1>
      <p className="mt-1 text-sm text-subtle">
        {PLANS[order.plan].name} · {order.people} people · billed {order.cycle === "annual" ? "annually" : "monthly"}
      </p>
      <section className="mt-5 rounded-xl border border-line bg-white p-6 shadow-sm">
        <dl className="grid gap-2 text-sm">
          {q.lines.map((l) => (
            <div key={l.description} className="flex justify-between gap-4">
              <dt className="text-ink">{l.description}</dt>
              <dd className="text-ink">
                {fmtAud(l.amountCents)}
                {l.recurring && <span className="text-subtle"> / {per}</span>}
              </dd>
            </div>
          ))}
          {q.discountCents > 0 && (
            <div className="flex justify-between gap-4 text-success">
              <dt>Annual discount</dt>
              <dd>−{fmtAud(q.discountCents)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4 border-t border-line-soft pt-2">
            <dt className="text-subtle">Subtotal (ex GST)</dt>
            <dd className="text-ink">{fmtAud(q.dueTodayCents)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-subtle">GST (10%)</dt>
            <dd className="text-ink">{fmtAud(gst)}</dd>
          </div>
          <div className="flex justify-between gap-4 text-base font-bold">
            <dt className="text-ink">Total due today</dt>
            <dd data-testid="total-due" className="text-ink">
              {fmtAud(q.dueTodayCents + gst)} AUD
            </dd>
          </div>
        </dl>

        <div className="mt-5 rounded-lg border border-dashed border-line bg-canvas p-4 text-sm text-ink">
          <p className="flex items-center gap-2 font-semibold">
            <CreditCard className="size-4" /> Card payment
          </p>
          <p className="mt-1 text-xs text-subtle">Secure card payment (Stripe) is being connected. Your order is saved; nothing has been charged.</p>
        </div>

        <div className="mt-5 flex gap-3">
          <Link href={`/signup/plan/${order.plan}`} className="inline-flex h-11 w-32 items-center justify-center rounded-md border border-line text-sm font-semibold text-ink hover:bg-canvas">
            Back
          </Link>
          {canSimulatePayment() && (
            <form action={simulatePayment} className="flex-1">
              <button className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-auth-button text-sm font-semibold text-white hover:bg-auth-button-hover">
                <Lock className="size-4" /> Simulate successful payment (development)
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
