import { describe, expect, it } from "vitest";
import {
  handshakeResponse,
  parseAttlog,
  parseCommandReplies,
  parseInfo,
  parseOperlog,
  punchTypeFromStatus,
  pushTimeZone,
  verifyModeFromCode,
} from "./protocol";

describe("parseAttlog", () => {
  it("parses tab-separated records and converts Sydney wall-clock to UTC", () => {
    const body = "101\t2026-11-14 08:02:11\t0\t15\t0\t0\t0\n102\t2026-11-14 16:31:00\t1\t4\t0\t0\t0\n";
    const { records, rejected } = parseAttlog(body, "Australia/Sydney");
    expect(rejected).toEqual([]);
    expect(records).toHaveLength(2);
    // November is AEDT (UTC+11).
    expect(records[0]).toMatchObject({ pin: "101", type: "in", verifyMode: "face" });
    expect(records[0].at.toISOString()).toBe("2026-11-13T21:02:11.000Z");
    expect(records[1]).toMatchObject({ pin: "102", type: "out", verifyMode: "card" });
  });

  it("prefers the terminal's TimeOffset over the site timezone", () => {
    const body = "7\t2026-11-14 08:00:00\t0\t1\t0\t0\t0\t0\t\t\t+36000";
    const { records } = parseAttlog(body, "Australia/Sydney");
    expect(records[0].at.toISOString()).toBe("2026-11-13T22:00:00.000Z");
  });

  it("tolerates the PDF's spaced times and rejects malformed lines", () => {
    const { records, rejected } = parseAttlog("1452\t2015-07-30 15: 16: 28\t0\t1\t0\t0\t0\ngarbage\n", "Australia/Sydney");
    expect(records[0].localTime).toBe("2015-07-30 15:16:28");
    expect(rejected).toEqual(["garbage"]);
  });
});

describe("codes", () => {
  it("maps attendance status codes", () => {
    expect([0, 1, 2, 3, 4, 5, 255].map(punchTypeFromStatus)).toEqual(["in", "out", "break_start", "break_end", "ot_in", "ot_out", "unspecified"]);
  });

  it("maps verify codes to the strongest factor, card/password as weak", () => {
    expect(verifyModeFromCode(15)).toBe("face");
    expect(verifyModeFromCode(1)).toBe("fingerprint");
    expect(verifyModeFromCode(4)).toBe("card");
    expect(verifyModeFromCode(3)).toBe("password");
    expect(verifyModeFromCode(25)).toBe("palm");
    expect(verifyModeFromCode(0)).toBe("other");
  });

  it("formats push time zones", () => {
    expect(pushTimeZone(660)).toBe("11");
    expect(pushTimeZone(630)).toBe("630");
  });
});

describe("parseOperlog", () => {
  it("keeps user names and events, drops biometric templates and secrets", () => {
    const body = [
      "USER PIN=36234\tName=Sarah Nguyen\tPri=0\tPasswd=1234\tCard=133440\tGrp=1",
      "USER PIN=36235 Name=Liam Pri=0 Passwd= Card=133441 Grp=1",
      "OPLOG 23\t1\t2026-11-14 09:00:00\t0\t0\t0\t0",
      "FP PIN=2\tFID=0\tSize=1124\tValid=1\tTMP=SghTUzIxAAADS00",
      "BIODATA Pin=2\tNo=0\tIndex=0\tValid=1\tType=9\tTmp=abc",
    ].join("\n");
    const lines = parseOperlog(body);
    expect(lines[0]).toEqual({ kind: "user", pin: "36234", name: "Sarah Nguyen" });
    expect(lines[1]).toEqual({ kind: "user", pin: "36235", name: "Liam" });
    expect(lines[2]).toMatchObject({ kind: "event", opCode: 23, operator: "1", localTime: "2026-11-14 09:00:00" });
    expect(lines.slice(3).map((l) => l.kind)).toEqual(["ignored", "ignored"]);
    expect(JSON.stringify(lines)).not.toContain("133440");
    expect(JSON.stringify(lines)).not.toContain("SghTUz");
  });
});

describe("commands and info", () => {
  it("parses devicecmd replies", () => {
    const replies = parseCommandReplies("ID=AB12&Return=0&CMD=LOG\nID=CD34&Return=-1002&CMD=REBOOT");
    expect(replies).toEqual([
      { id: "AB12", returnCode: 0, cmd: "LOG", fields: { ID: "AB12", Return: "0", CMD: "LOG" } },
      { id: "CD34", returnCode: -1002, cmd: "REBOOT", fields: { ID: "CD34", Return: "-1002", CMD: "REBOOT" } },
    ]);
  });

  it("parses getrequest INFO", () => {
    expect(parseInfo("Ver 2.0.12-20150625,12,30,4521,192.168.16.27,10,7,15,9,111")).toMatchObject({
      firmware: "Ver 2.0.12-20150625",
      users: "12",
      records: "4521",
      ip: "192.168.16.27",
      faces: "9",
    });
  });

  it("never asks terminals for photos or biometric templates", () => {
    const reply = handshakeResponse({ serial: "SN1", attlogStamp: "0", operlogStamp: "0", timeZone: "11" });
    expect(reply.startsWith("GET OPTION FROM: SN1\n")).toBe(true);
    const transFlag = reply.split("\n").find((l) => l.startsWith("TransFlag="))!;
    for (const banned of ["AttPhoto", "EnrollFP", "ChgFP", "FPImag", "FACE", "UserPic", "BioPhoto"]) expect(transFlag).not.toContain(banned);
  });
});
