import { CreditCard, Fingerprint, KeyRound, ScanFace, Smartphone } from "lucide-react";
import { fmtTime, punchTypeLabel, verifyLabel, weakVerify } from "@/lib/format";
import { Avatar, Badge } from "@/components/ui";

type Row = {
  id: string;
  punchedAt: Date;
  type: string;
  source: string;
  verifyMode: string | null;
  withinGeofence: boolean | null;
  firstName: string | null;
  lastName: string | null;
  jobTitle: string | null;
  devicePin: string | null;
  site: string | null;
  device: string | null;
};

const verifyIcon = { face: ScanFace, fingerprint: Fingerprint, card: CreditCard, password: KeyRound } as Record<string, typeof ScanFace>;

export function PunchTable({ rows, empty = "No punches yet today." }: { rows: Row[]; empty?: string }) {
  if (!rows.length) return <p className="px-5 py-10 text-center text-sm text-muted">{empty}</p>;

  return (
    <table className="w-full text-xs whitespace-nowrap">
      <thead>
        <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
          <th className="h-8 px-4 font-medium">Employee</th>
          <th className="px-3 font-medium">Site</th>
          <th className="px-3 font-medium">Time</th>
          <th className="px-3 font-medium">Event</th>
          <th className="px-3 font-medium">Source</th>
          <th className="h-8 px-4 font-medium">Verification</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const name = r.firstName ? `${r.firstName} ${r.lastName}` : `Unmapped terminal user ${r.devicePin ?? ""}`;
          const Icon = r.source === "terminal" ? (r.verifyMode && verifyIcon[r.verifyMode]) || ScanFace : Smartphone;
          return (
            <tr key={r.id} className="h-12 border-b border-line-soft last:border-0">
              <td className="px-4">
                <div className="flex items-center gap-3">
                  <Avatar name={name} />
                  <div>
                    <p className="text-[13px] font-medium text-ink">{name}</p>
                    <p className="text-[11px] text-subtle">{r.jobTitle ?? "—"}</p>
                  </div>
                </div>
              </td>
              <td className="px-3 py-3">{r.site ?? "—"}</td>
              <td className="px-3 py-3 font-medium">{fmtTime(r.punchedAt)}</td>
              <td className="px-3 py-3">{punchTypeLabel[r.type] ?? r.type}</td>
              <td className="px-3 py-3">
                <span className="inline-flex items-center gap-2 text-ink/80">
                  <Icon className="size-4 text-muted" strokeWidth={1.75} />
                  {r.source === "terminal" ? (r.device ?? "Terminal") : "Mobile app"}
                </span>
              </td>
              <td className="px-5 py-3">
                {r.source === "terminal" ? (
                  r.verifyMode && weakVerify.has(r.verifyMode) ? (
                    <Badge tone="warning">{verifyLabel[r.verifyMode]} · weak</Badge>
                  ) : (
                    <Badge tone="success">{verifyLabel[r.verifyMode ?? "other"]}</Badge>
                  )
                ) : r.withinGeofence ? (
                  <Badge tone="success">GPS · inside site</Badge>
                ) : (
                  <Badge tone="danger">GPS · outside site</Badge>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
