// Documents (lead spec D7): file rules, expiry status and reminder thresholds. Pure, shared by pages, actions and the reminder job.

export const DEFAULT_CATEGORIES = ["Employment", "Identification", "Working Rights", "Qualifications", "Medical & Compliance", "Other"] as const;

/** Common document types offered per category (free text is also allowed). */
export const TYPE_SUGGESTIONS: Record<string, string[]> = {
  Employment: ["Employment contract", "Position description", "Policy acknowledgement", "Letter of offer"],
  Identification: ["Driver licence", "Passport", "Proof of age card"],
  "Working Rights": ["Visa", "VEVO check", "Citizenship certificate"],
  Qualifications: ["First aid certificate", "White Card", "Forklift licence", "RSA", "Trade certificate"],
  "Medical & Compliance": ["Working with Children Check", "Police check", "Medical certificate", "NDIS worker screening"],
};

export const MAX_DOCUMENT_MB = 10;

/** Allowed uploads. The extension and the file's first bytes must both match, so renamed executables are refused. */
export const DOCUMENT_TYPES: Record<string, { mime: string; label: string; magic: (b: Uint8Array) => boolean }> = {
  pdf: { mime: "application/pdf", label: "PDF", magic: (b) => ascii(b, 0, 5) === "%PDF-" },
  jpg: { mime: "image/jpeg", label: "JPG", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: "image/jpeg", label: "JPG", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: "image/png", label: "PNG", magic: (b) => b[0] === 0x89 && ascii(b, 1, 4) === "PNG" },
  heic: { mime: "image/heic", label: "HEIC", magic: (b) => ascii(b, 4, 8) === "ftyp" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "DOCX", magic: isZip },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", label: "XLSX", magic: isZip },
};
export const ACCEPT = Object.keys(DOCUMENT_TYPES)
  .map((e) => `.${e}`)
  .join(",");

function ascii(b: Uint8Array, from: number, to: number) {
  return String.fromCharCode(...b.slice(from, to));
}
function isZip(b: Uint8Array) {
  return b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
}

/** Check an upload by name, size and content. Returns the stored MIME type, or a message for the user. */
export function checkUpload(filename: string, size: number, head: Uint8Array): { mime: string } | { error: string } {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const t = DOCUMENT_TYPES[ext];
  if (!t) return { error: "Upload a PDF, JPG, PNG, HEIC, DOCX or XLSX file." };
  if (size === 0) return { error: "That file is empty." };
  if (size > MAX_DOCUMENT_MB * 1024 * 1024) return { error: `Files can be up to ${MAX_DOCUMENT_MB} MB.` };
  if (!t.magic(head)) return { error: `That file isn't a valid ${t.label}.` };
  return { mime: t.mime };
}

export type ExpiryStatus = "none" | "valid" | "expiring" | "expired";
export const EXPIRING_DAYS = 30;

const dayNum = (ymd: string) => Math.floor(Date.parse(`${ymd}T00:00:00Z`) / 86400_000);
export const daysUntil = (expiry: string, today: string) => dayNum(expiry) - dayNum(today);

/** "Expiring Soon" is within 30 days; a document is still valid on its expiry date. */
export function expiryStatus(expiry: string | null, today: string): ExpiryStatus {
  if (!expiry) return "none";
  const d = daysUntil(expiry, today);
  if (d < 0) return "expired";
  return d <= EXPIRING_DAYS ? "expiring" : "valid";
}

/** Reminder points: 90, 60, 30, 14 and 7 days before, on the day, and overdue (-1). */
export const REMINDER_DAYS = [90, 60, 30, 14, 7, 0, -1] as const;

/**
 * The one reminder due now, if any: the latest threshold reached that hasn't been sent.
 * Earlier thresholds that were missed (e.g. a document added 20 days before expiry) are skipped, so people get one message, not five.
 */
export function dueReminder(expiry: string | null, today: string, sent: number[]): number | null {
  if (!expiry) return null;
  const d = daysUntil(expiry, today);
  const reached = REMINDER_DAYS.filter((t) => (t === -1 ? d < 0 : d <= t));
  if (!reached.length) return null;
  const latest = reached[reached.length - 1];
  return sent.includes(latest) ? null : latest;
}

export const reminderText = (threshold: number) => (threshold === -1 ? "has expired" : threshold === 0 ? "expires today" : `expires in ${threshold} days`);
