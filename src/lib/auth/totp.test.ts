import { describe, expect, it } from "vitest";
import { isValidAbn } from "../abn";
import { base32Decode, base32Encode, hotp, totp, verifyTotp } from "./totp";

// RFC 6238 appendix B seed "12345678901234567890" (SHA-1).
const SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it("round-trips base32", () => {
    expect(base32Decode(SECRET).toString()).toBe("12345678901234567890");
  });
  it("matches the RFC 4226 HOTP vectors", () => {
    const key = Buffer.from("12345678901234567890");
    expect(hotp(key, 0)).toBe("755224");
    expect(hotp(key, 9)).toBe("520489");
  });
  it("matches the RFC 6238 TOTP vectors (last 6 digits)", () => {
    expect(totp(SECRET, 59_000, 8)).toBe("94287082");
    expect(totp(SECRET, 1111111109_000, 8)).toBe("07081804");
  });
  it("accepts one step of drift, not more", () => {
    const now = 1_700_000_000_000;
    expect(verifyTotp(SECRET, totp(SECRET, now - 30_000), now)).toBe(true);
    expect(verifyTotp(SECRET, totp(SECRET, now - 90_000), now)).toBe(false);
    expect(verifyTotp(SECRET, "12345", now)).toBe(false);
  });
});

describe("abn", () => {
  it("checks the ATO checksum", () => {
    expect(isValidAbn("51 824 753 556")).toBe(true);
    expect(isValidAbn("12 345 678 901")).toBe(false);
    expect(isValidAbn("5182475355")).toBe(false);
  });
});
