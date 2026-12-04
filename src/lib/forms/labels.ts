// Badge tones for form statuses, shared by the Forms module, the profile Forms sub-tab and My forms.
import type { Tone } from "@/components/ui";
import type { FormStatus } from "./rules";

export function statusTone(s: FormStatus): Tone {
  if (s === "completed" || s === "approved") return "success";
  if (s === "overdue" || s === "rejected") return "danger";
  if (s === "correction_requested" || s === "in_progress") return "warning";
  if (s === "under_review") return "info";
  return "neutral";
}
