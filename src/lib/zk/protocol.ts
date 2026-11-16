// ZKTeco "PUSH" (ADMS) protocol: pure parsing and formatting, no I/O.
// Section numbers refer to docs/Attendance PUSH Communication Protocol 20250429.pdf.
import { zonedToUtc } from "@/lib/format";

export type PunchType = "in" | "out" | "break_start" | "break_end" | "ot_in" | "ot_out" | "unspecified";
export type VerifyMode = "face" | "fingerprint" | "card" | "password" | "palm" | "other";

/** ATTLOG ${Status}: 0 check-in, 1 check-out, 2 break-out, 3 break-in, 4 OT-in, 5 OT-out (§11.2). */
export function punchTypeFromStatus(status: number): PunchType {
  return (["in", "out", "break_start", "break_end", "ot_in", "ot_out"] as const)[status] ?? "unspecified";
}

/**
 * ATTLOG ${Verify} codes (Appendix 7) collapsed to the strongest factor used. Card and password
 * (and "User ID") don't prove who punched, so they surface as weak verification.
 */
export function verifyModeFromCode(code: number): VerifyMode {
  if ([15, 16, 17, 18, 19, 20, 27, 29].includes(code)) return "face";
  if ([1, 5, 6, 8, 9, 10, 12, 13, 14, 28].includes(code)) return "fingerprint";
  if ([25, 26].includes(code)) return "palm";
  if ([4, 7, 11].includes(code)) return "card";
  if ([2, 3].includes(code)) return "password";
  return "other"; // 0 automatic, 21-24 finger vein, 200 other
}

/** Real terminals send "2026-11-14 08:02:11"; the PDF's examples show stray spaces after colons. */
function normaliseTime(raw: string) {
  return raw.trim().replace(/:\s+/g, ":");
}

export type AttlogRecord = {
  pin: string;
  localTime: string;
  at: Date;
  type: PunchType;
  verifyMode: VerifyMode;
  statusCode: number;
  verifyCode: number;
  raw: string;
};

/**
 * Parse an ATTLOG body: one record per line,
 * PIN \t Time \t Status \t Verify \t Workcode \t Reserved1 \t Reserved2 \t MaskFlag \t Temperature \t ConvTemperature \t TimeOffset.
 * Time is the terminal's wall clock: use TimeOffset (seconds from UTC) when sent, else the site's timezone.
 */
export function parseAttlog(body: string, tz: string): { records: AttlogRecord[]; rejected: string[] } {
  const records: AttlogRecord[] = [];
  const rejected: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const f = line.split("\t");
    const pin = f[0]?.trim();
    const localTime = normaliseTime(f[1] ?? "");
    if (!pin || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(localTime)) {
      rejected.push(line);
      continue;
    }
    const offset = f[10]?.trim();
    const at = offset && /^[+-]?\d+$/.test(offset)
      ? new Date(Date.parse(localTime.replace(" ", "T") + "Z") - Number(offset) * 1000)
      : zonedToUtc(localTime, tz);
    if (!at) {
      rejected.push(line);
      continue;
    }
    const statusCode = Number(f[2] ?? 0);
    const verifyCode = Number(f[3] ?? 0);
    records.push({
      pin,
      localTime,
      at,
      type: punchTypeFromStatus(statusCode),
      verifyMode: verifyModeFromCode(verifyCode),
      statusCode,
      verifyCode,
      raw: line,
    });
  }
  return { records, rejected };
}

export type OperlogUser = { kind: "user"; pin: string; name: string | null };
export type OperlogEvent = { kind: "event"; opCode: number; operator: string; localTime: string; values: string[]; raw: string };
export type OperlogLine = OperlogUser | OperlogEvent | { kind: "ignored"; table: string };

/**
 * Parse an OPERLOG body (§11.4+). We keep only:
 *   USER PIN=.. Name=..  -> terminal user list (PIN + name; password and card number are dropped)
 *   OPLOG op \t who \t time \t v1 \t v2 \t v3 \t reserved -> operation events
 * Biometric lines (FP, FACE, BIODATA, USERPIC, BIOPHOTO...) are counted but never kept.
 */
export function parseOperlog(body: string): OperlogLine[] {
  const out: OperlogLine[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const table = line.slice(0, line.search(/\s/) === -1 ? line.length : line.search(/\s/)).toUpperCase();
    if (table === "USER") {
      const kv = Object.fromEntries(
        line
          .slice(5)
          // Fields are tab-separated per spec; some firmware uses spaces, so also split before "Key=".
          .split(/\t|\s+(?=[A-Za-z]+=)/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]),
      );
      if (kv.PIN) out.push({ kind: "user", pin: kv.PIN, name: kv.Name?.trim() || null });
      else out.push({ kind: "ignored", table });
    } else if (table === "OPLOG") {
      const f = line.slice(6).split("\t");
      const opCode = Number(f[0]);
      if (Number.isNaN(opCode)) out.push({ kind: "ignored", table });
      else out.push({ kind: "event", opCode, operator: (f[1] ?? "").trim(), localTime: normaliseTime(f[2] ?? ""), values: f.slice(3).map((v) => v.trim()), raw: line });
    } else {
      out.push({ kind: "ignored", table });
    }
  }
  return out;
}

/** Appendix 3 operation codes. Security-relevant ones raise alerts in the terminal event log (DV6). */
export const OP_CODES: Record<number, { label: string; security?: boolean }> = {
  0: { label: "Terminal started" },
  1: { label: "Terminal shut down" },
  2: { label: "Verification failed", security: true },
  3: { label: "Alarm", security: true },
  4: { label: "Admin menu opened" },
  5: { label: "Settings changed", security: true },
  6: { label: "Fingerprint enrolled" },
  7: { label: "Password enrolled" },
  8: { label: "Card enrolled" },
  9: { label: "User deleted", security: true },
  10: { label: "Fingerprint deleted" },
  11: { label: "Password deleted" },
  12: { label: "Card deleted" },
  13: { label: "All data cleared", security: true },
  21: { label: "Time changed", security: true },
  23: { label: "Attendance records deleted", security: true },
  24: { label: "Admin rights cleared", security: true },
  30: { label: "New user enrolled" },
  35: { label: "Attendance photo deleted" },
  36: { label: "User details changed" },
  38: { label: "Data restored", security: true },
  39: { label: "Data backed up" },
  41: { label: "Data downloaded to USB", security: true },
  43: { label: "Records deleted after USB download", security: true },
  56: { label: "Settings reset to factory", security: true },
  76: { label: "Network IP changed", security: true },
  81: { label: "Device ID changed", security: true },
  82: { label: "Server address changed", security: true },
  83: { label: "Server port changed", security: true },
  101: { label: "Face enrolled" },
  105: { label: "Access records deleted", security: true },
  106: { label: "Face deleted" },
};

export function opLabel(code: number) {
  return OP_CODES[code]?.label ?? `Operation ${code}`;
}

/** devicecmd body: one reply per line, "ID=..&Return=..&CMD=.." plus extra fields for some commands (§13). */
export function parseCommandReplies(body: string) {
  return body
    .split(/\r?\n/)
    .filter((l) => l.includes("ID="))
    .map((l) => {
      const fields = Object.fromEntries(new URLSearchParams(l));
      return { id: fields.ID ?? "", returnCode: Number(fields.Return ?? NaN), cmd: fields.CMD ?? "", fields };
    });
}

/** getrequest INFO=fw,users,fingerprints,records,ip,fpAlg,faceAlg,facesNeeded,faces,funcs,cards,userPhotos,attPhotos (§9). */
export function parseInfo(info: string | null) {
  if (!info) return null;
  const keys = ["firmware", "users", "fingerprints", "records", "ip", "fpAlgorithm", "faceAlgorithm", "facesRequired", "faces", "functions", "cards", "userPhotos", "attPhotos"];
  const v = info.split(",");
  return Object.fromEntries(keys.map((k, i) => [k, v[i]?.trim() ?? ""]).filter(([, val]) => val !== ""));
}

/** Push protocol TimeZone: whole hours when possible, else minutes (e.g. Adelaide +9:30 -> 570). */
export function pushTimeZone(offsetMinutes: number) {
  return offsetMinutes % 60 === 0 ? String(offsetMinutes / 60) : String(offsetMinutes);
}

/**
 * Handshake reply (§5). TransFlag only asks for attendance records, operation log and user list;
 * photos, fingerprints, faces and other biometric uploads are never requested (privacy requirement F5).
 */
export function handshakeResponse(opts: { serial: string; attlogStamp: string; operlogStamp: string; timeZone: string }) {
  return [
    `GET OPTION FROM: ${opts.serial}`,
    `ATTLOGStamp=${opts.attlogStamp}`,
    `OPERLOGStamp=${opts.operlogStamp}`,
    "ATTPHOTOStamp=None",
    "ErrorDelay=30",
    "Delay=10",
    "TransTimes=00:00;14:05",
    "TransInterval=1",
    "TransFlag=TransData AttLog\tOpLog\tEnrollUser\tChgUser",
    `TimeZone=${opts.timeZone}`,
    "Realtime=1",
    "Encrypt=None",
    "ServerVer=2.4.1",
    "PushProtVer=2.4.1",
    "PushOptionsFlag=1",
    "PushOptions=FingerFunOn,FaceFunOn",
  ].join("\n");
}

/** Commands a manager or admin may queue. Destructive ones (CLEAR LOG, CLEAR DATA, DATA DELETE...) are not offered. */
export const SAFE_COMMANDS = {
  upload_now: { command: "LOG", label: "Upload new punches now" },
  reupload_all: { command: "CHECK", label: "Re-upload all punches" },
  info: { command: "INFO", label: "Refresh terminal details" },
  reboot: { command: "REBOOT", label: "Restart terminal" },
} as const;
export type SafeCommand = keyof typeof SAFE_COMMANDS;

/** VERIFY SUM ATTLOG asks the terminal how many punches it holds in a window, to reconcile against ours (DV7). */
export function verifySumCommand(startLocal: string, endLocal: string) {
  return `VERIFY SUM ATTLOG StartTime=${startLocal}\tEndTime=${endLocal}`;
}

/** Command IDs: alphanumeric, at most 16 characters (§12). */
export function newCommandCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
