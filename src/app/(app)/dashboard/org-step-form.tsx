"use client";

import { ArrowRight, CircleCheck, CloudUpload } from "lucide-react";
import { useState } from "react";
import { buttonClass, cn, fieldClass, useKeepValuesAction } from "@/components/ui";
import { fmtAbn, isValidAbn } from "@/lib/abn";
import { type OrgStepState, saveOrgDetails } from "./setup-actions";

const Label = ({ children, required }: { children: React.ReactNode; required?: boolean }) => (
  <span className="text-xs font-medium text-ink">
    {children}
    {required ? <span className="text-danger"> *</span> : <span className="font-normal text-subtle"> (Optional)</span>}
  </span>
);

/** Step 1 of the Set Up Guide, inline on the dashboard (G1 mockup). The ABN is checked as it's typed. */
export function OrgStepForm({ org, onCancelHref }: { org: { name: string; abn: string | null; address: string | null; logoUrl: string | null }; onCancelHref: string }) {
  const [state, onSubmit, pending] = useKeepValuesAction<OrgStepState>(saveOrgDetails, {});
  const [abn, setAbn] = useState(org.abn ? fmtAbn(org.abn) : "");
  const [logoName, setLogoName] = useState<string | null>(null);
  const fe = state.fieldErrors ?? {};
  const abnOk = isValidAbn(abn);

  return (
    <form onSubmit={onSubmit} className="grid gap-4 border-t border-line-soft px-5 py-4 md:grid-cols-2">
      <label className="grid gap-1.5">
        <Label required>Legal Organisation Name</Label>
        <input name="name" defaultValue={/'s workspace$/.test(org.name) ? "" : org.name} placeholder="e.g. Acme Cleaning Pty Ltd" className={cn(fieldClass, fe.name && "border-danger")} />
        {fe.name && <span className="text-[11px] text-danger">{fe.name}</span>}
      </label>
      <label className="grid gap-1.5">
        <Label required>ABN</Label>
        <span className="relative">
          <input name="abn" value={abn} onChange={(e) => setAbn(e.target.value)} inputMode="numeric" placeholder="12 345 678 901" className={cn(fieldClass, "pr-28", fe.abn && "border-danger")} />
          {abnOk && (
            <span className="absolute inset-y-0 right-3 flex items-center gap-1 text-xs font-medium text-success">
              <CircleCheck className="size-4" /> Valid ABN
            </span>
          )}
        </span>
        {fe.abn ? <span className="text-[11px] text-danger">{fe.abn}</span> : <span className="text-[11px] text-subtle">Checked against the ATO checksum. ABN Lookup connects later.</span>}
      </label>
      <label className="grid gap-1.5">
        <Label>Organisation Address</Label>
        <input name="address" defaultValue={org.address ?? ""} placeholder="123 Collins St, Melbourne VIC 3000" className={fieldClass} />
      </label>
      <label className="grid gap-1.5">
        <Label>Organisation Logo</Label>
        <span
          className={cn(
            "flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line bg-canvas text-xs text-ink hover:border-primary",
            fe.logo && "border-danger",
          )}
        >
          <CloudUpload className="size-4 text-primary" />
          {logoName ?? (org.logoUrl ? "Replace logo" : "Upload logo")} <span className="text-subtle">PNG, JPG (Max 2MB)</span>
          <input name="logo" type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => setLogoName(e.target.files?.[0]?.name ?? null)} />
        </span>
        {fe.logo && <span className="text-[11px] text-danger">{fe.logo}</span>}
      </label>
      {state.error && !Object.keys(fe).length && <p className="text-xs text-danger md:col-span-2">{state.error}</p>}
      <div className="flex justify-end gap-2 md:col-span-2">
        <a href={onCancelHref} className={buttonClass.secondary}>
          Cancel
        </a>
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Saving…" : "Save & Continue"} <ArrowRight className="size-4" />
        </button>
      </div>
    </form>
  );
}
