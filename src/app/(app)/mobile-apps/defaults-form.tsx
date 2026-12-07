"use client";

import { useState } from "react";
import { PolicyTable } from "@/components/mobile/policy-table";
import { ActionForm, Card, CardHeader } from "@/components/ui";
import { type ClockPolicy, MOBILE_MODULES, type MobileModuleKey, OUTSIDE_GEOFENCE, type OutsideGeofence } from "@/lib/mobile/rules";
import { saveMobileDefaults } from "./actions";

/** Organisation defaults for mobile clock-in and modules (lead spec §5.3: Mobile Apps level). */
export function DefaultsForm({ policy, outside, modules, available }: { policy: ClockPolicy; outside: OutsideGeofence; modules: MobileModuleKey[]; available: MobileModuleKey[] }) {
  const [p, setP] = useState(policy);
  return (
    <ActionForm action={saveMobileDefaults} submit="Save mobile app settings" resetOnSuccess={false}>
      <Card>
        <CardHeader title="Default clock-in policy" />
        <div className="px-4 pb-4">
          <PolicyTable value={p} onChange={setP} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Outside a geofence" />
        <div className="grid gap-2 px-4 pb-4">
          {(Object.keys(OUTSIDE_GEOFENCE) as OutsideGeofence[]).map((k) => (
            <label key={k} className="flex items-center gap-2 text-[13px] text-ink">
              <input type="radio" name="outside" value={k} defaultChecked={k === outside} className="accent-[#092d72]" /> {OUTSIDE_GEOFENCE[k]}
            </label>
          ))}
          <p className="text-[11px] text-subtle">Geofences are set per site under Sites. If clocking is prevented, people can ask their manager to add the punch in Timesheets.</p>
        </div>
      </Card>
      <Card>
        <CardHeader title="Default mobile modules" />
        <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
          {available.map((k) => (
            <label key={k} className="flex items-center gap-2.5 rounded-md border border-line px-3 py-2 text-[13px] text-ink">
              <input type="checkbox" name="modules" value={k} defaultChecked={modules.includes(k)} className="size-4 accent-[#092d72]" />
              {MOBILE_MODULES[k].label}
            </label>
          ))}
        </div>
      </Card>
    </ActionForm>
  );
}
