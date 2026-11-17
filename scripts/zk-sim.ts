// Pretend to be a ZKTeco terminal talking the PUSH protocol to a ShiftNovi server.
//   pnpm zk:sim                      -> Head Office front gate, a few punches, then polls for commands
//   pnpm zk:sim --sn UNKNOWN123      -> shows how an unregistered terminal is refused
//   pnpm zk:sim --url http://host:3100 --sn CKPG203560142 --polls 6
const args = Object.fromEntries(process.argv.slice(2).reduce<[string, string][]>((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
const BASE = args.url ?? "http://localhost:3100";
const SN = args.sn ?? "CKPG203560142";
const POLLS = Number(args.polls ?? 3);

async function call(method: "GET" | "POST", path: string, body?: string) {
  const res = await fetch(`${BASE}${path}`, { method, body, headers: { "User-Agent": "iClock Proxy/1.09", "Content-Type": "text/plain" } });
  const text = await res.text();
  console.log(`\n> ${method} ${path}${body ? `\n${body}` : ""}\n< ${res.status}\n${text}`);
  return { status: res.status, text };
}

/** Wall-clock time in Sydney, formatted the way terminals send it. */
function sydneyNow(minusMinutes = 0) {
  const d = new Date(Date.now() - minusMinutes * 60000);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour === "24" ? "00" : p.hour}:${p.minute}:${p.second}`;
}

async function main() {
  const hello = await call("GET", `/iclock/cdata?SN=${SN}&options=all&pushver=2.4.1&DeviceType=att&language=69`);
  if (hello.status !== 200) return console.log("\nTerminal refused (not registered in any workspace).");

  await call("POST", `/iclock/cdata?SN=${SN}&table=options`, "FingerFunOn=1,FaceFunOn=1,UserCount=4");
  await call(
    "POST",
    `/iclock/cdata?SN=${SN}&table=OPERLOG&Stamp=1`,
    [
      "USER PIN=103\tName=Emma Wilson\tPri=0\tPasswd=\tCard=0012345\tGrp=1",
      "USER PIN=199\tName=New Starter\tPri=0",
      "FP PIN=103\tFID=0\tSize=1124\tValid=1\tTMP=SghTUzIxAAADS00",
      `OPLOG 4\t1\t${sydneyNow(30)}\t0\t0\t0\t0`,
      `OPLOG 23\t1\t${sydneyNow(20)}\t0\t0\t0\t0`,
    ].join("\n"),
  );
  // 103 = Emma (face), 199 = a new PIN not yet mapped to an employee (card = weak verification).
  await call("POST", `/iclock/cdata?SN=${SN}&table=ATTLOG&Stamp=${Date.now()}`, [`103\t${sydneyNow(3)}\t0\t15\t0\t0\t0`, `199\t${sydneyNow(1)}\t0\t4\t0\t0\t0`].join("\n"));

  for (let i = 0; i < POLLS; i++) {
    const { text } = await call("GET", `/iclock/getrequest?SN=${SN}${i === 0 ? "&INFO=ZAM180-NF-Ver1.0.6,4,8,1520,192.168.1.50,10,7,15,4,111" : ""}`);
    const commands = text.split("\n").filter((l) => l.startsWith("C:"));
    if (commands.length) {
      const replies = commands.map((c) => {
        const [, id, cmd] = c.split(":");
        const name = cmd.split(" ")[0];
        return name === "VERIFY" ? `ID=${id}&Return=0&CMD=VERIFY SUM&AttlogSum=2` : `ID=${id}&Return=0&CMD=${name}`;
      });
      await call("POST", `/iclock/devicecmd?SN=${SN}`, replies.join("\n"));
    }
    if (i < POLLS - 1) await new Promise((r) => setTimeout(r, 3000));
  }
  await call("GET", `/iclock/ping?SN=${SN}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
