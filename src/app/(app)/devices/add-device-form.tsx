"use client";

import { useActionState } from "react";
import { buttonClass } from "@/components/ui";
import { addDevice, type FormState } from "./actions";

const input =
  "h-10 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none placeholder:text-muted focus:border-primary focus:ring-3 focus:ring-primary/15";

export function AddDeviceForm({ sites, serial }: { sites: { id: string; name: string }[]; serial?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addDevice, {});
  return (
    <form action={action} className="grid gap-4 p-5">
      <div className="grid grid-cols-3 gap-4">
        <label className="grid gap-1.5 text-sm font-medium">
          Serial number
          <input name="serialNumber" required defaultValue={serial} placeholder="e.g. CKPG203560142" className={`${input} font-mono uppercase`} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Terminal name
          <input name="name" required placeholder="Head Office · Front gate" className={input} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Site
          <select name="siteId" required defaultValue="" className={input}>
            <option value="" disabled>
              Choose a site
            </option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {state.error && <p className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">{state.error}</p>}
      <div>
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Adding…" : "Add terminal"}
        </button>
      </div>
    </form>
  );
}
