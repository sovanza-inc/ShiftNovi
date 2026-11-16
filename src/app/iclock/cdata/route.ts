import type { NextRequest } from "next/server";
import { acknowledgeOnly, handshake, ingestAttlog, ingestOperlog, ingestOptions } from "@/lib/zk/ingest";
import { callerFrom, refused, textReply } from "@/lib/zk/http";

// ZKTeco terminals: GET = initialization exchange, POST = data upload (table=ATTLOG / OPERLOG / options / …).

export async function GET(request: NextRequest) {
  const caller = callerFrom(request);
  if (!caller) return textReply("Missing SN", 400);
  const reply = await handshake(caller);
  return reply ? textReply(reply) : refused();
}

export async function POST(request: NextRequest) {
  const caller = callerFrom(request);
  if (!caller) return textReply("Missing SN", 400);
  const params = request.nextUrl.searchParams;
  const table = (params.get("table") ?? "").toUpperCase();
  const stamp = params.get("Stamp") ?? params.get("OpStamp");
  const body = await request.text();

  const handled =
    table === "ATTLOG"
      ? await ingestAttlog(caller, body, stamp)
      : table === "OPERLOG"
        ? await ingestOperlog(caller, body, stamp)
        : table === "OPTIONS"
          ? await ingestOptions(caller, body)
          : (await acknowledgeOnly(caller))
            ? body.split(/\r?\n/).filter((l) => l.trim()).length
            : null;

  if (handled === null) return refused();
  return textReply(table === "OPTIONS" ? "OK" : `OK: ${handled}`);
}
