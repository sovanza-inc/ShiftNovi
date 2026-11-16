import type { NextRequest } from "next/server";
import { nextCommands } from "@/lib/zk/ingest";
import { callerFrom, refused, textReply } from "@/lib/zk/http";

// Terminal heartbeat (every Delay seconds); hands out queued commands, one per line.
export async function GET(request: NextRequest) {
  const caller = callerFrom(request);
  if (!caller) return textReply("Missing SN", 400);
  const commands = await nextCommands(caller, request.nextUrl.searchParams.get("INFO"));
  if (commands === null) return refused();
  return textReply(commands.length ? commands.join("\n") : "OK");
}
