// Status labels and badge tones for documents, shared by People → Documents and My documents.
import type { Tone } from "@/components/ui";
import type { ExpiryStatus } from "./rules";

export const EXPIRY: Record<ExpiryStatus, [string, Tone]> = {
  none: ["No expiry", "neutral"],
  valid: ["Valid", "success"],
  expiring: ["Expiring soon", "warning"],
  expired: ["Expired", "danger"],
};
export const VERIFY: Record<string, [string, Tone] | null> = {
  not_required: null,
  pending: ["Verification pending", "info"],
  verified: ["Verified", "success"],
  rejected: ["Rejected", "danger"],
};

/** Signature / acknowledgement progress, each tracked on its own (D7). */
export function actionBadges(d: { needsSignature: boolean; signedAt: Date | null; needsAck: boolean; acknowledgedAt: Date | null }) {
  const out: [string, Tone][] = [];
  if (d.needsSignature) out.push(d.signedAt ? ["Signed", "success"] : ["Awaiting signature", "warning"]);
  if (d.needsAck) out.push(d.acknowledgedAt ? ["Acknowledged", "success"] : ["Awaiting acknowledgement", "warning"]);
  return out;
}

/** "640 KB", "2.4 MB", "<1 KB" */
export const fmtSize = (bytes: number) => (bytes < 1024 ? "<1 KB" : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
