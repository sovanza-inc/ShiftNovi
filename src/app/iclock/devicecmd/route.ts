import type { NextRequest } from "next/server";
import { recordCommandReplies } from "@/lib/zk/ingest";
import { callerFrom, refused, textReply } from "@/lib/zk/http";

// Terminal reports the result of commands it picked up from getrequest.
export async function POST(request: NextRequest) {
  const caller = callerFrom(request);
  if (!caller) return textReply("Missing SN", 400);
  const handled = await recordCommandReplies(caller, await request.text());
  return handled === null ? refused() : textReply("OK");
}
