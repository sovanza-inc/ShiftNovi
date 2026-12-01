import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "@/components/ui";
import { ANNUAL_DISCOUNT, fmtAud, MIN_PEOPLE, PLANS } from "@/lib/billing/plans";
import type { PlanCode } from "@/lib/nav";
import { signupContext } from "../actions";
import { PLAN_ICON, SignupFrame } from "../frame";

export const metadata: Metadata = { title: "Choose your plan" };

/** W2: the three plans, monthly or annual. */
export default function PlanPage({ searchParams }: PageProps<"/signup/plan">) {
  return (
    <SignupFrame>
      <Suspense fallback={null}>
        <Plans searchParams={searchParams} />
      </Suspense>
    </SignupFrame>
  );
}

async function Plans({ searchParams }: Pick<PageProps<"/signup/plan">, "searchParams">) {
  await signupContext();
  const annual = (await searchParams).cycle === "annual";
  const cycle = annual ? "annual" : "monthly";
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-9 font-bold text-ink">Choose your plan</h1>
          <p className="mt-1 text-sm text-subtle">Choose the right plan for your organisation. Manage your people, simplify operations and grow with ShiftNovi.</p>
        </div>
        <nav aria-label="Billing frequency" className="flex rounded-full border border-line bg-white p-1 text-sm font-medium">
          <Link href="/signup/plan" className={cn("rounded-full px-5 py-1.5", !annual ? "bg-auth-button text-white" : "text-ink")}>
            Monthly
          </Link>
          <Link href="/signup/plan?cycle=annual" className={cn("flex items-center gap-2 rounded-full px-5 py-1.5", annual ? "bg-auth-button text-white" : "text-ink")}>
            Annual <span className={cn("rounded-full px-2 py-0.5 text-[11px]", annual ? "bg-white/20" : "bg-pale text-auth-button")}>Save {ANNUAL_DISCOUNT * 100}%</span>
          </Link>
        </nav>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        {(Object.keys(PLANS) as PlanCode[]).map((code) => {
          const p = PLANS[code];
          const Icon = PLAN_ICON[code];
          const featured = code === "mobile";
          return (
            <section key={code} className={cn("flex flex-col rounded-xl border bg-white p-6 shadow-sm", featured ? "border-auth-button ring-2 ring-auth-button/15" : "border-line")}>
              <span className="flex size-10 items-center justify-center rounded-lg bg-pale text-auth-button">
                <Icon className="size-5" strokeWidth={1.75} />
              </span>
              <h2 className="mt-3 text-lg font-bold text-ink">{p.name}</h2>
              <p className="mt-1 min-h-10 text-xs text-subtle">{p.tagline}</p>
              <ul className="mt-4 grid flex-1 content-start gap-2 text-[13px] text-ink">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-auth-button" strokeWidth={2.5} /> {f}
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex items-center gap-3 rounded-lg bg-pale px-4 py-3">
                <span className="text-[26px] font-bold text-ink">{fmtAud(p.cents).replace(".00", "")} AUD</span>
                <span className="text-xs leading-4 text-subtle">
                  per person / month
                  <br />
                  (ex GST{annual ? `, ${ANNUAL_DISCOUNT * 100}% off billed yearly` : ""})
                </span>
              </div>
              <p className="my-3 flex items-center gap-3 text-xs text-subtle before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
                <span className="rounded-full bg-[#eef3f8] px-3 py-1">Minimum {MIN_PEOPLE} people</span>
              </p>
              {p.trial && <p className="mb-3 text-center text-xs font-medium text-success">Free trial included</p>}
              <Link
                href={`/signup/plan/${code}?cycle=${cycle}`}
                className={cn(
                  "inline-flex h-11 items-center justify-center rounded-md text-sm font-semibold",
                  featured ? "bg-auth-button text-white hover:bg-auth-button-hover" : "border border-auth-button text-auth-button hover:bg-pale",
                )}
              >
                Choose {p.name}
              </Link>
            </section>
          );
        })}
      </div>
      <p className="mt-6 text-center text-xs text-subtle">Prices in AUD, excluding GST.</p>
    </>
  );
}
