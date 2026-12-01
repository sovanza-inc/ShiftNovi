import { ArrowRight, Building2, Banknote, Check, Clock3, MapPin, Rocket, Users, X } from "lucide-react";
import Link from "next/link";
import { buttonClass, Card, cn } from "@/components/ui";
import type { SetupGuideData, SetupStepId } from "@/lib/setup-guide";
import { OrgStepForm } from "./org-step-form";
import { dismissSetupGuide, skipSetupStep } from "./setup-actions";

const ICONS: Record<SetupStepId, typeof Building2> = { org: Building2, sites: MapPin, people: Users, clockin: Clock3, payroll: Banknote };

/** G1–G5: five steps with progress. Step 1 opens inline; the rest link to their module. */
export function SetupGuide({ guide, firstName, open }: { guide: SetupGuideData; firstName: string; open: SetupStepId | null }) {
  const pct = Math.round((guide.done / guide.steps.length) * 100);
  return (
    <section aria-label="Set Up Guide" className="mb-6">
      <h1 className="text-[26px] leading-8 font-bold text-ink">Welcome, {firstName} 👋</h1>
      <p className="mt-1 text-sm text-subtle">Let&apos;s set up your ShiftNovi workspace. Follow the guide below to get started.</p>

      <Card className="mt-4 overflow-hidden">
        <div className="flex items-center gap-4 bg-pale/60 px-5 py-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
            <Rocket className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold text-ink">Set Up Guide</span>
            <span className="block text-xs text-subtle">Get your workforce, attendance and rostering up and running in a few simple steps.</span>
            <span className="mt-2 flex items-center gap-3">
              <span className="h-2 max-w-[360px] flex-1 rounded-full bg-white">
                <span className="block h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </span>
              <span data-testid="setup-progress" className="text-xs text-ink">
                {guide.done} of {guide.steps.length} complete ({pct}%)
              </span>
            </span>
          </span>
          {guide.complete && (
            <form action={dismissSetupGuide}>
              <button className={buttonClass.secondary}>
                <X className="size-4" /> Close guide
              </button>
            </form>
          )}
        </div>

        <ol>
          {guide.steps.map((s, i) => {
            const Icon = ICONS[s.id];
            const isOpen = open === s.id && !s.done;
            return (
              <li key={s.id} className={cn("border-t border-line-soft", isOpen && "bg-white ring-1 ring-primary/30")}>
                <div className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                  <span
                    className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border-2", s.done ? "border-success bg-success text-white" : "border-line")}
                    aria-label={s.done ? "Done" : s.skipped ? "Skipped" : "To do"}
                  >
                    {s.done && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                  <Icon className="size-6 shrink-0 text-primary" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-ink">
                      {i + 1}. {s.title}
                      {s.skipped && <span className="ml-2 text-xs font-normal text-subtle">Skipped</span>}
                    </span>
                    <span className="block text-xs text-subtle">{s.detail}</span>
                    {!s.done && s.note && <span className="block text-[11px] text-subtle">{s.note}</span>}
                  </span>
                  {!s.done && !s.skipped && s.skippable && (
                    <form action={skipSetupStep.bind(null, s.id)}>
                      <button className="text-xs font-medium text-subtle hover:text-ink">Skip for now</button>
                    </form>
                  )}
                  {s.id === "org" && !s.done ? (
                    !isOpen && (
                      <Link href="/dashboard?setup=org" className={buttonClass.secondary}>
                        Enter details <ArrowRight className="size-4" />
                      </Link>
                    )
                  ) : (
                    <Link href={s.href} className={buttonClass.secondary}>
                      {s.done ? "Review" : s.cta} <ArrowRight className="size-4" />
                    </Link>
                  )}
                </div>
                {isOpen && s.id === "org" && <OrgStepForm org={guide.org} onCancelHref="/dashboard" />}
              </li>
            );
          })}
        </ol>
      </Card>
    </section>
  );
}
