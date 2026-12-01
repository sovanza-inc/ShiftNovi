import { Fingerprint, MapPin } from "lucide-react";
import Link from "next/link";
import { Avatar, Badge, buttonClass, Card, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { consentOverview } from "@/lib/people/consents";
import { requireRole } from "@/lib/auth/session";
import { SettingsTabs } from "../settings/tabs";
import { retentionLabel } from "@/lib/settings";
import { fmtLongDate } from "@/lib/format";

export const metadata = { title: "Privacy & consent" };

const channel = (c: string | null) => (c === "web" ? "Browser" : c === "terminal" ? "Terminal enrolment" : c === "ios" ? "iOS app" : c === "android" ? "Android app" : (c ?? "—"));
const locationBadge = {
  accepted: <Badge tone="success">Accepted</Badge>,
  declined: <Badge tone="warning">Declined · online clock off</Badge>,
  withdrawn: <Badge tone="warning">Withdrawn · online clock off</Badge>,
  outdated: <Badge tone="info">Asked to accept new version</Badge>,
  pending: <Badge tone="neutral">Not asked yet</Badge>,
} as const;

/** Figma S1: notice versions and every employee's biometric and location decisions. */
export default async function PrivacyPage() {
  const { active } = await requireRole("admin");
  const c = await withTenant(active.tenantId, (tx) => consentOverview(tx, active.tenantId));

  return (
    <>
      <PageHeader
        title="Privacy & consent"
        meta="Notice versions, employee acknowledgements and location choices."
        actions={
          <Link href="/privacy/location" className={buttonClass.secondary}>
            <MapPin className="size-4" /> Location settings
          </Link>
        }
      />
      <SettingsTabs current="/privacy" role={active.role} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Fingerprint className="size-4 text-subtle" /> Biometric notice
          </h2>
          <p className="mt-2 text-xs leading-5 text-subtle">
            Face and fingerprint templates stay on the terminal. ShiftNovi never receives them; it keeps the employee link, the verification method and punch times. Staff acknowledge this notice when
            they’re enrolled on a terminal.
          </p>
          <Badge tone="info" className="mt-3">
            {c.biometric.acknowledged} of {c.biometric.total} acknowledged
          </Badge>
        </Card>
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <MapPin className="size-4 text-subtle" /> Location notice · v{c.settings.noticeVersion}
          </h2>
          <p className="mt-2 line-clamp-3 text-xs leading-5 text-subtle">{c.settings.noticeText}</p>
          <p className="mt-1 text-[11px] text-subtle">Kept for {retentionLabel(c.settings.retentionDays)}.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Badge tone="info">
              {c.location.accepted} accepted · {c.location.declined} declined · {c.location.pending} to ask
            </Badge>
            <Link href="/privacy/location#notice" className={buttonClass.link}>
              Edit notice
            </Link>
          </div>
        </Card>
      </div>

      <Card className="mt-5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                <th className="h-10 px-4 font-medium">Employee</th>
                <th className="px-3 font-medium">Biometric notice</th>
                <th className="px-3 font-medium">Location consent</th>
                <th className="px-3 font-medium">Version</th>
                <th className="px-3 font-medium">Date</th>
                <th className="px-4 font-medium">Channel</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => {
                const name = `${r.firstName} ${r.lastName}`;
                const last = [r.location, r.biometric].filter(Boolean).sort((a, b) => b!.createdAt.getTime() - a!.createdAt.getTime())[0];
                return (
                  <tr key={r.id} className="border-b border-line-soft">
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-3">
                        <Avatar name={name} src={r.photoUrl} size={28} />
                        <span>
                          <span className="block text-[13px] font-medium text-ink">{name}</span>
                          <span className="block text-[11px] text-subtle">{r.site ?? "No site"}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3">{r.biometric?.decision === "accepted" ? <Badge tone="success">Acknowledged</Badge> : <Badge tone="neutral">Not enrolled</Badge>}</td>
                    <td className="px-3">{locationBadge[r.locationState as keyof typeof locationBadge]}</td>
                    <td className="px-3 text-subtle">
                      {r.biometric ? `v${r.biometric.noticeVersion}` : "—"} / {r.location ? `v${r.location.noticeVersion}` : "—"}
                    </td>
                    <td className="px-3 text-subtle">{last ? fmtLongDate(last.createdAt) : "—"}</td>
                    <td className="px-4 text-subtle">{last ? channel(last.channel) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 text-[11px] text-subtle">{c.rows.length} active employees · Every decision is kept, so earlier versions remain on record</div>
      </Card>
    </>
  );
}
