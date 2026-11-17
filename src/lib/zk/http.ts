import "server-only";
import type { NextRequest } from "next/server";
import type { Caller } from "@/lib/zk/ingest";

/** Terminals expect plain text and sync their clock from the Date header (§5, §12). */
export function textReply(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      Date: new Date().toUTCString(),
      "Cache-Control": "no-store",
      Pragma: "no-cache",
    },
  });
}

/** Unknown or blocked terminals get a 401 and no configuration. */
export const refused = () => textReply("Unknown device", 401);

export function callerFrom(request: NextRequest): Caller | null {
  const serial = request.nextUrl.searchParams.get("SN")?.trim();
  if (!serial || serial.length > 64) return null;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return { serial, ip: forwarded || request.headers.get("x-real-ip"), pushVersion: request.nextUrl.searchParams.get("pushver") };
}
