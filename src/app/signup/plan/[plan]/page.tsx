import { Check, CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { fmtAud, normaliseOrder, type Order, PLANS, TRIAL_MONTHS } from "@/lib/billing/plans";
import type { PlanCode } from "@/lib/nav";
import { signupContext } from "../../actions";
import { PLAN_ICON, SignupFrame } from "../../frame";
import { PlanSetup } from "./plan-setup";

export const metadata: Metadata = { title: "Set up your plan" };

const isPlan = (p: string): p is PlanCode => p in PLANS;

export function generateStaticParams() {
  return Object.keys(PLANS).map((plan) => ({ plan }));
}

/** W2A1 (NFC), W2A2 (Mobile, free trial), W2A3 (ZKTeco + Mobile, hardware). */
export default function PlanSetupPage(props: PageProps<"/signup/plan/[plan]">) {
  return (
    <Suspense fallback={<SignupFrame />}>
      <PlanSetupContent {...props} />
    </Suspense>
  );
}

async function PlanSetupContent({ params, searchParams }: PageProps<"/signup/plan/[plan]">) {
  const { plan } = await params;
  if (!isPlan(plan)) notFound();
  const p = PLANS[plan];
  const Icon = PLAN_ICON[plan];
  return (
    <SignupFrame
      product={
        <>
          <Icon className="size-5" strokeWidth={1.75} /> {p.name}
        </>
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="rounded-xl border border-line bg-white p-6 shadow-sm">
          <span className="flex size-14 items-center justify-center rounded-xl bg-pale text-auth-button">
            <Icon className="size-7" strokeWidth={1.5} />
          </span>
          <h2 className="mt-4 text-xl font-bold text-ink">{p.name}</h2>
          <p className="mt-3 rounded-lg bg-auth-button px-4 py-3 text-center text-white">
            <span className="block text-2xl font-bold">{fmtAud(p.cents)} AUD</span>
            <span className="text-xs text-white/85">per person / month · ex GST</span>
          </p>
          {p.trial && (
            <p className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-pale px-3 py-2 text-sm font-semibold text-auth-button">
              <CalendarDays className="size-4" /> {TRIAL_MONTHS}-month free trial
            </p>
          )}
          <h3 className="mt-5 text-sm font-bold text-ink">What&apos;s included</h3>
          <ul className="mt-2 grid gap-1.5 text-[13px] text-ink">
            {p.included.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-auth-button" strokeWidth={2.5} /> {f}
              </li>
            ))}
          </ul>
        </aside>
        <Setup plan={plan} searchParams={searchParams} />
      </div>
    </SignupFrame>
  );
}

async function Setup({ plan, searchParams }: { plan: PlanCode } & Pick<PageProps<"/signup/plan/[plan]">, "searchParams">) {
  const { pending } = await signupContext();
  const sp = await searchParams;
  // Returning to change a pending order starts from what was chosen.
  const initial: Order =
    pending && pending.planCode === plan
      ? normaliseOrder({
          plan,
          cycle: pending.cycle,
          people: pending.seats,
          payroll: pending.payrollAddon,
          nfcCards: pending.nfcCards,
          device: (pending.deviceModel ?? undefined) as Order["device"],
          devices: pending.devices,
        })
      : normaliseOrder({ plan, cycle: sp.cycle === "annual" ? "annual" : "monthly", people: 10, payroll: false, nfcCards: 0, devices: 1 });
  return <PlanSetup initial={initial} />;
}
