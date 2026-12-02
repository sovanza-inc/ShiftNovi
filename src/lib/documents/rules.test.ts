import { describe, expect, it } from "vitest";
import { checkUpload, dueReminder, expiryStatus } from "./rules";

const bytes = (...b: (number | string)[]) => new Uint8Array(b.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe("checkUpload", () => {
  it("accepts a real PDF and refuses a renamed file", () => {
    expect(checkUpload("contract.pdf", 1000, bytes("%PDF-1.7"))).toEqual({ mime: "application/pdf" });
    expect(checkUpload("contract.pdf", 1000, bytes("MZ", 0, 0, 0, 0))).toEqual({ error: "That file isn't a valid PDF." });
  });
  it("refuses other types and oversized files", () => {
    expect("error" in checkUpload("setup.exe", 1000, bytes("MZ"))).toBe(true);
    expect("error" in checkUpload("big.png", 11 * 1024 * 1024, bytes(0x89, "PNG"))).toBe(true);
  });
  it("accepts Office files (zip containers)", () => {
    expect(checkUpload("roster.xlsx", 500, bytes(0x50, 0x4b, 0x03, 0x04))).toHaveProperty("mime");
  });
});

describe("expiryStatus", () => {
  it("is valid on the expiry day and expired the day after", () => {
    expect(expiryStatus("2026-12-02", "2026-12-02")).toBe("expiring");
    expect(expiryStatus("2026-12-01", "2026-12-02")).toBe("expired");
    expect(expiryStatus("2027-06-01", "2026-12-02")).toBe("valid");
    expect(expiryStatus(null, "2026-12-02")).toBe("none");
  });
});

describe("dueReminder", () => {
  it("sends the latest threshold reached, once", () => {
    expect(dueReminder("2027-03-02", "2026-12-02", [])).toBe(90);
    expect(dueReminder("2026-12-22", "2026-12-02", [])).toBe(30);
    expect(dueReminder("2026-12-22", "2026-12-02", [30])).toBeNull();
    expect(dueReminder("2026-12-02", "2026-12-02", [7])).toBe(0);
    expect(dueReminder("2026-11-20", "2026-12-02", [0])).toBe(-1);
    expect(dueReminder("2027-12-01", "2026-12-02", [])).toBeNull();
  });
});
