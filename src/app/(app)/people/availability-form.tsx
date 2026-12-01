"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { fieldClass, FormMessage, textareaClass } from "@/components/ui";
import type { RegularAvailability } from "@/db/schema";
import { type PersonFormState, saveAvailability } from "./actions";
import { FormActions, LabeledField, markDirty, useKeepValuesAction } from "./form-bits";
import { Section } from "./profile-shell";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Slot = { from: string; until: string };

/** People › Availability › Regular availability: the days and times this person can generally work. */
export function AvailabilityForm({ id, regular, preferences, today }: { id: string; regular: RegularAvailability | null; preferences: string | null; today: string }) {
  const [state, onSubmit, pending] = useKeepValuesAction<PersonFormState>(saveAvailability, {});
  const fe = state.fieldErrors ?? {};
  const [days, setDays] = useState<Record<number, Slot[] | null>>(() =>
    Object.fromEntries(DAYS.map((_, i) => [i + 1, regular?.days[String(i + 1)] ?? (regular ? null : i < 5 ? [{ from: "09:00", until: "17:00" }] : null)])),
  );
  const set = (d: number, slots: Slot[] | null) => setDays({ ...days, [d]: slots });

  return (
    <form onSubmit={onSubmit} onChange={markDirty} className="grid gap-5" noValidate>
      <input type="hidden" name="id" value={id} />
      <Section title="Regular availability">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] text-faint">
              <th className="w-32 pb-2 font-medium">Day</th>
              <th className="w-20 pb-2 font-medium">Available</th>
              <th className="pb-2 font-medium">From – Until</th>
            </tr>
          </thead>
          <tbody>
            {DAYS.map((label, i) => {
              const d = i + 1;
              const slots = days[d];
              return (
                <tr key={d} className="border-t border-line-soft align-top">
                  <td className="py-2.5 text-[13px] text-ink">{label}</td>
                  <td className="py-2.5">
                    <input
                      type="checkbox"
                      name={`d${d}`}
                      checked={!!slots}
                      onChange={(e) => set(d, e.target.checked ? [{ from: "09:00", until: "17:00" }] : null)}
                      aria-label={`Available ${label}`}
                      className="size-4 accent-[#0077ff]"
                    />
                  </td>
                  <td className="py-1.5">
                    {slots ? (
                      <div className="grid gap-1.5">
                        {slots.map((s, si) => (
                          <span key={si} className="flex items-center gap-2">
                            <input
                              type="time"
                              name={`d${d}from`}
                              value={s.from}
                              onChange={(e) =>
                                set(
                                  d,
                                  slots.map((x, xi) => (xi === si ? { ...x, from: e.target.value } : x)),
                                )
                              }
                              className={`${fieldClass} h-9 w-32`}
                            />
                            <span className="text-subtle">–</span>
                            <input
                              type="time"
                              name={`d${d}until`}
                              value={s.until}
                              onChange={(e) =>
                                set(
                                  d,
                                  slots.map((x, xi) => (xi === si ? { ...x, until: e.target.value } : x)),
                                )
                              }
                              className={`${fieldClass} h-9 w-32`}
                            />
                            {slots.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  set(
                                    d,
                                    slots.filter((_, xi) => xi !== si),
                                  )
                                }
                                aria-label="Remove time slot"
                                className="rounded p-1 text-subtle hover:bg-canvas"
                              >
                                <X className="size-4" />
                              </button>
                            )}
                            {si === slots.length - 1 && (
                              <button
                                type="button"
                                onClick={() => set(d, [...slots, { from: "18:00", until: "22:00" }])}
                                aria-label={`Add time slot on ${label}`}
                                className="rounded p-1 text-primary hover:bg-pale"
                              >
                                <Plus className="size-4" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="flex h-9 items-center text-subtle">Not available</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <LabeledField label="Effective from" required error={fe.effectiveFrom} help="Used for rostering from this date. Earlier patterns stay in the history.">
            <input name="effectiveFrom" type="date" defaultValue={regular?.effectiveFrom ?? today} className={fieldClass} />
          </LabeledField>
          <LabeledField label="Shift preferences" help="Guides roster suggestions; never blocks a shift.">
            <textarea name="shiftPreferences" rows={2} defaultValue={preferences ?? ""} placeholder="e.g. Prefers early shifts at Head Office" className={textareaClass} />
          </LabeledField>
        </div>
      </Section>
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <FormActions cancelHref="/people" pending={pending} />
    </form>
  );
}
