"use client";

import { useState } from "react";
import { PolicyTable } from "@/components/mobile/policy-table";
import { ActionForm } from "@/components/ui";
import type { ClockPolicy } from "@/lib/mobile/rules";
import { saveClockPolicy } from "./access-actions";

/** §4: inherit the organisation's clock-in settings (shown read-only), or set custom ones for this person. */
export function ClockPolicyForm({ personId, org, custom, canEdit }: { personId: string; org: ClockPolicy; custom: ClockPolicy | null; canEdit: boolean }) {
  const [mode, setMode] = useState<"org" | "custom">(custom ? "custom" : "org");
  const [p, setP] = useState<ClockPolicy>(custom ?? org);

  const body = (
    <>
      <div className="flex flex-wrap gap-2">
        {(["org", "custom"] as const).map((m) => (
          <label key={m} className="flex cursor-pointer items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] text-ink has-checked:border-primary has-checked:bg-pale">
            <input
              type="radio"
              name="mode"
              value={m}
              checked={mode === m}
              disabled={!canEdit}
              onChange={() => {
                setMode(m);
                if (m === "custom" && !custom) setP(org);
              }}
              className="accent-[#0077ff]"
            />
            {m === "org" ? "Use organisation settings (default)" : "Custom settings for this person"}
          </label>
        ))}
      </div>
      <PolicyTable value={mode === "org" ? org : p} onChange={setP} disabled={mode === "org" || !canEdit} />
      {mode === "org" && <p className="text-[11px] text-subtle">Using settings from Mobile Apps (organisation level).</p>}
    </>
  );

  return canEdit ? (
    <ActionForm action={saveClockPolicy.bind(null, personId)} submit="Save clock-in settings" resetOnSuccess={false}>
      {body}
    </ActionForm>
  ) : (
    <div className="grid gap-4">{body}</div>
  );
}
