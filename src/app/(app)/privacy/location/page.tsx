import { CircleHelp } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { consentOverview } from "@/lib/consents";
import { requireRole } from "@/lib/session";
import { field } from "../../settings/tabs";
import { publishNotice, saveLocationControls } from "../actions";

export const metadata = { title: "Location settings" };

/** Figma S2: browser clock-in controls, retention and the staff location notice. */
export default async function LocationSettingsPage() {
  const { active } = await requireRole("admin");
  const c = await withTenant(active.tenantId, (tx) => consentOverview(tx, active.tenantId));
  const s = c.settings;
  const onOff = (name: string, label: string, on: boolean, yes: string, no: string, help: string) => (
    <label className="grid gap-1.5 text-xs text-ink">
      {label}
      <select name={name} defaultValue={on ? "on" : "off"} className={field}>
        <option value="on">{yes}</option>
        <option value="off">{no}</option>
      </select>
      <span className="text-[11px] text-subtle">{help}</span>
    </label>
  );

  return (
    <>
      <PageHeader title="Location settings" meta="Location is captured only when staff clock in, take a break or clock out." />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-5">
          <Card className="p-6">
            <h2 className="mb-4 text-[15px] font-semibold">Location controls</h2>
            <ActionForm action={saveLocationControls} submit="Save changes">
              {onOff("enabled", "Clock in from a browser or phone", s.enabled, "Allowed", "Off: site terminals only", "When off, staff use the site terminal.")}
              {onOff("restrictToRadius", "Restrict clock-in to the site radius", s.restrictToRadius, "On: refuse punches outside", "Off: record and flag for review", "Each site’s radius is set under Sites & teams.")}
              <label className="grid gap-1.5 text-xs text-ink">
                Keep punch locations for
                <select name="retentionDays" defaultValue={s.retentionDays} className={field}>
                  <option value={90}>90 days</option>
                  <option value={365}>1 year</option>
                  <option value={730}>2 years</option>
                  <option value={2555}>7 years (same as employee records)</option>
                </select>
                <span className="text-[11px] text-subtle">A daily clean-up (pnpm purge:locations) then removes the coordinates; the punch time and on-site result are kept.</span>
              </label>
            </ActionForm>
          </Card>
          <Card className="p-6" id="notice">
            <h2 className="text-[15px] font-semibold">Staff location notice · version {s.noticeVersion}</h2>
            <p className="mt-1 mb-4 text-xs text-subtle">Shown before anyone clocks in online. Publishing a change creates version {s.noticeVersion + 1}, and staff accept it again.</p>
            <ActionForm action={publishNotice} submit="Publish notice update">
              <label className="grid gap-1.5 text-xs text-ink">
                Notice text
                <textarea name="noticeText" defaultValue={s.noticeText} rows={6} className="rounded-md border border-line bg-white px-3 py-2 text-sm leading-6 text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15" />
              </label>
            </ActionForm>
          </Card>
        </div>
        <div className="grid gap-5">
          <Card className="p-6">
            <h2 className="text-[15px] font-semibold">Employee choice</h2>
            <dl className="mt-3 text-xs">
              {[
                ["Current notice", `Version ${s.noticeVersion}`],
                ["Accepted", `${c.location.accepted} employees`],
                ["Declined or withdrawn", `${c.location.declined} employees`],
                ["Still to ask", `${c.location.pending} employees`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-line-soft py-3 last:border-0">
                  <dt className="text-subtle">{k}</dt>
                  <dd className="font-medium text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="p-5">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <CircleHelp className="size-4" /> Apps only
            </p>
            <p className="mt-1.5 text-xs leading-5 text-subtle">Arrival and departure reminders and automatic clock-in need the iOS and Android apps, which use the phone’s background location with separate permission. They aren’t part of the web app.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
