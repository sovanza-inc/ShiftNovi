import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { asSystem } from "@/db";
import { emailConnected } from "@/lib/messaging";
import { fmtShortDate } from "@/lib/format";
import { listInvoices, PLANS, type Order } from "@/lib/billing";
import { signupContext } from "../actions";
import { SignupFrame } from "../frame";

export const metadata: Metadata = { title: "You're all set" };

/** W6a: payment confirmed (or trial started). Set-up continues inside the app with the Set Up Guide. */
export default function DonePage() {
  return (
    <SignupFrame>
      <Suspense fallback={null}>
        <Done />
      </Suspense>
    </SignupFrame>
  );
}

async function Done() {
  const { pending, tenantId } = await signupContext();
  if (!pending || !tenantId) redirect("/signup/plan");
  if (pending.status === "pending_payment") redirect("/signup/payment");
  const plan = PLANS[pending.planCode as Order["plan"]];
  const [invoice] = await asSystem((tx) => listInvoices(tx, tenantId));
  const trial = pending.status === "trialing";
  const next = trial ? pending.trialEndsAt : pending.currentPeriodEnd;

  return (
    <div className="mx-auto max-w-[620px] rounded-xl border border-line bg-white p-10 text-center shadow-sm">
      <CircleCheck className="mx-auto size-12 text-success" strokeWidth={1.5} />
      <h1 className="mt-4 text-[26px] font-bold text-ink">{trial ? "Your free trial has started" : "Payment confirmed"}</h1>
      <p className="mt-2 text-sm text-subtle">
        {plan.name} for {pending.seats} people is active.
        {next && <> {trial ? `Your trial ends ${fmtShortDate(next)}.` : `Next invoice ${fmtShortDate(next)}.`}</>}
      </p>
      {invoice && (
        <p className="mt-2 text-sm text-subtle">
          Tax invoice {invoice.number} is saved under Billing
          {emailConnected() ? " and was emailed to you." : ". Emailing invoices starts once email delivery is connected."}
        </p>
      )}
      <Link href="/dashboard" className="mt-6 inline-flex h-11 items-center justify-center rounded-md bg-auth-button px-8 text-sm font-semibold text-white hover:bg-auth-button-hover">
        Continue setup
      </Link>
    </div>
  );
}
