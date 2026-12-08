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

/**
 * The one status shown on a document row (D7 mockup), most urgent first:
 * expired, rejected, awaiting the person, expiring, awaiting verification, then the good states.
 */
export function primaryStatus(d: { status: ExpiryStatus; verification: string; needsSignature: boolean; signedAt: Date | null; needsAck: boolean; acknowledgedAt: Date | null }): [string, Tone] {
  if (d.status === "expired") return EXPIRY.expired;
  if (d.verification === "rejected") return ["Rejected", "danger"];
  if (d.needsSignature && !d.signedAt) return ["Awaiting signature", "warning"];
  if (d.needsAck && !d.acknowledgedAt) return ["Awaiting acknowledgement", "warning"];
  if (d.status === "expiring") return EXPIRY.expiring;
  if (d.verification === "pending") return ["Verification pending", "info"];
  if (d.needsSignature) return ["Signed", "success"];
  if (d.verification === "verified") return ["Verified", "success"];
  if (d.needsAck) return ["Acknowledged", "success"];
  return ["Current", "success"];
}

/** Document request progress (D7 "Document requests with a status flow"). */
export const REQUEST_STATUS: Record<string, [string, Tone]> = {
  requested: ["Requested", "warning"],
  uploaded: ["Uploaded, to review", "info"],
  accepted: ["Accepted", "success"],
  rejected: ["Rejected, re-upload needed", "danger"],
  cancelled: ["Cancelled", "neutral"],
};
