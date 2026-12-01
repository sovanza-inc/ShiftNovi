"use client";

import { Banknote, CalendarDays, Cpu, FileText, Info, Minus, Nfc, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { cn } from "@/components/ui";
import { ANNUAL_DISCOUNT, DEVICES, type DeviceModel, fmtAud, MIN_PEOPLE, NFC_CARD_CENTS, type Order, PAYROLL_ADDON_CENTS, PLANS, quote, TRIAL_MONTHS } from "@/lib/billing/plans";
import { type CheckoutState, placeOrderAction } from "../../actions";
import { SetupRow } from "../../frame";

function Stepper({ name, value, min, onChange, label }: { name: string; value: number; min: number; onChange: (n: number) => void; label: string }) {
  const btn = "flex size-8 items-center justify-center rounded-full bg-auth-button text-white hover:bg-auth-button-hover disabled:bg-line disabled:text-subtle";
  return (
    <span className="flex items-center gap-3">
      <button type="button" aria-label={`Fewer ${label}`} className={btn} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus className="size-4" />
      </button>
      <input
        name={name}
        aria-label={label}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)}
        onBlur={() => onChange(Math.max(min, value))}
        className="h-10 w-16 rounded-md border border-line bg-white text-center text-lg font-bold text-ink outline-none focus:border-auth-button"
      />
      <button type="button" aria-label={`More ${label}`} className={btn} onClick={() => onChange(value + 1)}>
        <Plus className="size-4" />
      </button>
    </span>
  );
}

/** Live order: steppers and toggles on the left of each row, a summary that matches what checkout charges (same quote()). */
export function PlanSetup({ initial }: { initial: Order }) {
  const [o, setO] = useState(initial);
  const [state, action, pending] = useActionState<CheckoutState, FormData>(placeOrderAction, {});
  const set = (patch: Partial<Order>) => setO((prev) => ({ ...prev, ...patch }));
  const p = PLANS[o.plan];
  const q = quote({ ...o, people: Math.max(MIN_PEOPLE, o.people) });
  const per = o.cycle === "annual" ? "year" : "month";
  const recurringLines = q.lines.filter((l) => l.recurring);
  const oneOffLines = q.lines.filter((l) => !l.recurring);

  return (
    <form action={action} className="grid gap-3 rounded-xl border border-line bg-white p-6 shadow-sm">
      <input type="hidden" name="plan" value={o.plan} />
      <input type="hidden" name="cycle" value={o.cycle} />
      <div className="mb-1 flex items-start gap-4">
        <span className="min-w-0 flex-1">
          <h1 className="text-[26px] leading-8 font-bold text-ink">Set up your plan</h1>
          <p className="text-sm text-subtle">Customise your plan to suit your organisation.</p>
        </span>
        <span className="rounded-full bg-pale px-4 py-1.5 text-sm font-semibold text-auth-button">{p.name}</span>
      </div>

      <SetupRow icon={<Users className="size-6" strokeWidth={1.5} />} title="How many people?" detail={`Enter the total number of people. Minimum ${MIN_PEOPLE}.`}>
        <Stepper name="people" label="people" value={o.people} min={MIN_PEOPLE} onChange={(people) => set({ people })} />
      </SetupRow>

      <SetupRow icon={<CalendarDays className="size-6" strokeWidth={1.5} />} title="Billing frequency">
        <span role="radiogroup" aria-label="Billing frequency" className="flex rounded-full border border-line bg-white p-1 text-sm font-medium">
          {(["monthly", "annual"] as const).map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={o.cycle === c}
              onClick={() => set({ cycle: c })}
              className={cn("rounded-full px-5 py-1.5", o.cycle === c ? "bg-auth-button text-white" : "text-ink")}
            >
              {c === "monthly" ? "Monthly" : `Annual · Save ${ANNUAL_DISCOUNT * 100}%`}
            </button>
          ))}
        </span>
      </SetupRow>

      {o.plan === "zkteco" && (
        <fieldset className="grid gap-3">
          <legend className="mb-2 text-sm font-bold text-ink">Choose your device</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(DEVICES) as DeviceModel[]).map((d) => (
              <label key={d} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-4 has-checked:border-auth-button has-checked:ring-2 has-checked:ring-auth-button/15">
                <Cpu className="mt-0.5 size-8 shrink-0 text-ink" strokeWidth={1.25} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">{DEVICES[d].name}</span>
                  <span className="block text-xs text-subtle">{DEVICES[d].detail}</span>
                  <span className="mt-2 inline-block rounded bg-pale px-2 py-0.5 text-[11px] font-medium text-auth-button">{fmtAud(DEVICES[d].cents).replace(".00", "")} AUD per device</span>
                </span>
                <input type="radio" name="device" value={d} checked={o.device === d} onChange={() => set({ device: d })} className="size-5 accent-[#0e9af0]" />
              </label>
            ))}
          </div>
          <SetupRow icon={<Cpu className="size-6" strokeWidth={1.5} />} title="Number of devices" detail="One-off hardware cost, ex GST.">
            <Stepper name="devices" label="devices" value={o.devices ?? 1} min={1} onChange={(devices) => set({ devices })} />
          </SetupRow>
        </fieldset>
      )}

      <SetupRow
        icon={<Banknote className="size-6" strokeWidth={1.5} />}
        title="Add Payroll (Optional)"
        detail={`Integrate with Xero, MYOB or QuickBooks. ${fmtAud(PAYROLL_ADDON_CENTS)} AUD per person / month.`}
      >
        <label className="flex items-center gap-2 text-sm font-medium text-ink">
          <input type="checkbox" name="payroll" checked={o.payroll} onChange={(e) => set({ payroll: e.target.checked })} className="size-5 accent-[#0e9af0]" /> Add Payroll
        </label>
      </SetupRow>

      {o.plan === "nfc" && (
        <SetupRow icon={<Nfc className="size-6" strokeWidth={1.5} />} title="Add NFC Cards (Optional)" detail={`${fmtAud(NFC_CARD_CENTS)} AUD per card · One-time cost`}>
          <Stepper name="nfcCards" label="NFC cards" value={o.nfcCards ?? 0} min={0} onChange={(nfcCards) => set({ nfcCards })} />
        </SetupRow>
      )}

      <section aria-label="Order summary" className="rounded-lg border border-line-soft p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
          <FileText className="size-5 text-auth-button" strokeWidth={1.5} /> Order summary
        </h2>
        <dl className="mt-2 grid gap-1.5 text-[13px]">
          {recurringLines.map((l) => (
            <div key={l.description} className="flex justify-between gap-4">
              <dt className="text-ink">{l.description}</dt>
              <dd className="font-semibold text-ink">
                {fmtAud(l.amountCents)} AUD <span className="font-normal text-subtle">/ {per}</span>
              </dd>
            </div>
          ))}
          {q.discountCents > 0 && (
            <div className="flex justify-between gap-4 text-success">
              <dt>Annual discount ({ANNUAL_DISCOUNT * 100}%)</dt>
              <dd className="font-semibold">−{fmtAud(q.discountCents)} AUD</dd>
            </div>
          )}
          {oneOffLines.map((l) => (
            <div key={l.description} className="flex justify-between gap-4">
              <dt className="text-ink">{l.description}</dt>
              <dd className="font-semibold text-ink">
                {fmtAud(l.amountCents)} AUD <span className="font-normal text-subtle">(one-time)</span>
              </dd>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-4 border-t border-line-soft pt-2 font-semibold">
            <dt className="text-ink">Recurring subscription{q.trial && <span className="font-normal text-subtle"> (after free trial)</span>}</dt>
            <dd className="text-ink">
              {fmtAud(q.recurringCents)} AUD / {per}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex items-center justify-between gap-4 rounded-lg bg-pale px-4 py-3">
          <span>
            <span className="flex items-center gap-1.5 text-base font-bold text-ink">
              Total due today <Info className="size-4 text-auth-button" aria-label="Amounts exclude GST; your tax invoice adds 10% GST." />
            </span>
            <span className="text-xs text-subtle">AUD · Excluding GST</span>
          </span>
          <span className="text-right">
            <span data-testid="due-today" className="block text-[26px] font-bold text-ink">
              {fmtAud(q.dueTodayCents)} AUD
            </span>
            {q.trial && <span className="text-xs font-semibold text-success">{TRIAL_MONTHS}-month free trial</span>}
          </span>
        </div>
        {q.trial && (
          <p className="mt-2 flex items-center gap-2 text-xs text-ink">
            <CalendarDays className="size-4 text-auth-button" /> After your free trial: {fmtAud(q.recurringCents)} AUD / {per} (excluding GST)
          </p>
        )}
      </section>

      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex gap-3">
        <Link
          href={`/signup/plan${o.cycle === "annual" ? "?cycle=annual" : ""}`}
          className="inline-flex h-11 w-32 items-center justify-center rounded-md border border-line text-sm font-semibold text-ink hover:bg-canvas"
        >
          Back
        </Link>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-auth-button text-sm font-semibold text-white hover:bg-auth-button-hover disabled:opacity-60"
        >
          {pending ? "Saving…" : q.trial ? "Start free trial" : "Continue"}
        </button>
      </div>
    </form>
  );
}
