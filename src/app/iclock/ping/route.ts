import type { NextRequest } from "next/server";
import { ping } from "@/lib/zk/ingest";
import { callerFrom, refused, textReply } from "@/lib/zk/http";

export async function GET(request: NextRequest) {
  const caller = callerFrom(request);
  if (!caller) return textReply("Missing SN", 400);
  return (await ping(caller)) ? textReply("OK") : refused();
}
