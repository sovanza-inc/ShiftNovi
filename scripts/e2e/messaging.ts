// End-to-end check of Messaging: announcements (read-only, read counts), direct messages and replies, a team chat, the
// messaging policy and access. Removes its own rows and restores the policy afterwards; no reseed.
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, go, launch, OUT, run, screenshots, session, settle, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("msg");

async function db<T>(fn: (c: Client) => Promise<T>) {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.bypass_rls', 'on', true)");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } finally {
    await c.end();
  }
}

const nav = (page: Page) =>
  page
    .waitForNavigation({ waitUntil: "load", timeout: 60_000 })
    .then(() => settle(page))
    .catch(() => null);
const SET = (name: string, v: string) => `(() => { const el = document.querySelector('main [name="${name}"]'); el.value = ${JSON.stringify(v)}; })()`;
const ANN_BODY = (v: string) => `(() => { document.querySelector('main form:has([name="title"]) [name="body"]').value = ${JSON.stringify(v)}; })()`;
const SELECT_LABEL = (name: string, label: string) =>
  `(() => { const s = document.querySelector('main select[name="${name}"]'); const o = [...s.options].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (o) s.value = o.value; })()`;
const CLICK = (label: string) => `[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`;
const options = (page: Page, name: string) => page.$$eval(`main select[name="${name}"] option`, (o) => o.map((x) => x.textContent?.trim() ?? ""));
const openFirst = async (page: Page, needle: string) => {
  const href = await page.evaluate((n) => [...document.querySelectorAll<HTMLAnchorElement>("main li a")].find((a) => a.textContent?.includes(n))?.getAttribute("href"), needle);
  if (!href) throw new Error(`No conversation with ${needle}`);
  await go(page, href);
  return href;
};

async function main() {
  const started = new Date();
  const stamp = Date.now();
  const announce = `E2E announce ${stamp}`;
  const hello = `E2E hello ${stamp}`;
  const reply = `E2E reply ${stamp}`;
  const teamMsg = `E2E team ${stamp}`;
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  const before = await db(async (c) => (await c.query("select messaging_policy from tenants where name like 'Acme Cleaning%'")).rows[0]?.messaging_policy ?? null);

  try {
    // Announcement: validation, send, read-only, read count.
    await go(asad, "/messaging");
    let t = await text(asad);
    expect(t.includes("New announcement") && t.includes("New message") && t.includes("Team chats"), "Messaging opens with announcements, messages and team chats");
    await asad.evaluate(SET("title", "ab"));
    await asad.evaluate(ANN_BODY("x"));
    await Promise.all([nav(asad), asad.evaluate(CLICK("Send announcement"))]);
    t = await text(asad);
    expect(t.includes("Give the announcement a short title"), "An announcement without a proper title is refused");
    await asad.evaluate(SET("title", announce));
    await asad.evaluate(ANN_BODY("Please read the new safety notice."));
    await Promise.all([nav(asad), asad.evaluate(`document.querySelector('main select[name="audience"]').value = "all"`).then(() => asad.evaluate(CLICK("Send announcement")))]);
    t = await text(asad);
    expect(t.includes("Announcement sent to") && t.includes("Read by 0 of") && t.includes("can't be replied to"), "An announcement is sent and is read-only");
    await shot(asad, "announce");

    await go(sarah, "/me/messages");
    t = await text(sarah);
    expect(t.includes(announce) && t.includes("New"), "Staff see the announcement as new");
    const sideCount = await sarah.evaluate(() => [...document.querySelectorAll("aside nav a")].find((a) => a.getAttribute("href") === "/me/messages")?.textContent ?? "");
    expect(/\d/.test(sideCount), "The sidebar shows how many conversations are unread");
    await shot(sarah, "inbox");
    await openFirst(sarah, announce);
    t = await text(sarah);
    expect(t.includes("Please read the new safety notice.") && !(await sarah.$("main textarea")), "Staff can read the announcement but not reply to it");
    await go(asad, "/messaging");
    await openFirst(asad, announce);
    t = await text(asad);
    expect(/Read by [1-9]\d* of/.test(t), "The sender sees who has read it");
    await go(sarah, "/me/messages");
    const afterRead = await sarah.evaluate(() => [...document.querySelectorAll("aside nav a")].find((a) => a.getAttribute("href") === "/me/messages")?.textContent ?? "");
    expect(!/\d/.test(afterRead), "Reading the announcement clears its unread count");

    // Direct message and reply.
    await go(sarah, "/me/messages");
    const to = await options(sarah, "toUserId");
    expect(to.includes("Asad Khan") && !to.includes("Sarah Nguyen"), "Staff can pick managers and admins to message (not themselves)");
    await sarah.evaluate(SELECT_LABEL("toUserId", "Asad Khan"));
    await sarah.evaluate(SET("body", hello));
    await Promise.all([nav(sarah), sarah.evaluate(CLICK("Send message"))]);
    t = await text(sarah);
    expect(t.includes(hello) && t.includes("Direct message") && t.includes("Asad Khan"), "A direct message is sent");
    await go(asad, "/messaging");
    t = await text(asad);
    expect(t.includes("Sarah Nguyen") && t.includes(hello), "The manager sees it in their conversations");
    await openFirst(asad, "Sarah Nguyen");
    await asad.evaluate(SET("body", reply));
    await Promise.all([nav(asad), asad.evaluate(CLICK("Send"))]);
    t = await text(asad);
    expect(t.includes(hello) && t.includes(reply), "The manager can reply in the same conversation");
    await go(sarah, "/me/messages");
    await openFirst(sarah, "Asad Khan");
    t = await text(sarah);
    expect(t.includes(reply), "Staff see the reply");
    await shot(sarah, "thread");

    // Attachments: a file with a reply, visible to the conversation only.
    const pdf = join(OUT, `msg-${Date.now()}.pdf`);
    writeFileSync(pdf, "%PDF-1.4\n%%EOF\n");
    await sarah.evaluate(SET("body", "Here is the form you asked for"));
    await (await sarah.$('main input[type="file"][name="files"]'))!.uploadFile(pdf);
    await Promise.all([nav(sarah), sarah.evaluate(CLICK("Send"))]);
    const link = await sarah.evaluate(() => document.querySelector<HTMLAnchorElement>('main a[href^="/message-files/"]')?.getAttribute("href"));
    expect(!!link, "A message can carry an attached file");
    await go(asad, "/messaging");
    await openFirst(asad, "Sarah Nguyen");
    const statusOf = (page: Page, u: string) => page.evaluate(async (x) => (await fetch(x)).status, u);
    expect((await statusOf(asad, link!)) === 200, "The other person in the conversation can open the attachment");
    const priya = await session(browser, "priya@acmecleaning.com.au");
    expect((await statusOf(priya, link!)) === 404, "Someone outside the conversation can't open it");
    const bad = join(OUT, `msg-${Date.now()}.exe`);
    writeFileSync(bad, "MZ not allowed");
    await go(sarah, "/me/messages");
    await openFirst(sarah, "Asad Khan");
    await sarah.evaluate(SET("body", "Bad file"));
    await (await sarah.$('main input[type="file"][name="files"]'))!.uploadFile(bad);
    await Promise.all([nav(sarah), sarah.evaluate(CLICK("Send"))]);
    expect((await text(sarah)).includes("Upload a PDF, JPG, PNG, HEIC, DOCX or XLSX file."), "A file of a disallowed type is refused and nothing is sent");
    await sarah.evaluate(SET("body", "   "));
    await Promise.all([nav(sarah), sarah.evaluate(CLICK("Send"))]);
    expect((await text(sarah)).includes("Write a message first"), "An empty message is refused");

    // Policy: switch staff direct messages off.
    await go(asad, "/settings/messaging");
    t = await text(asad);
    expect(t.includes("Messaging policy") && t.includes("Staff can message managers and admins"), "The messaging policy opens with the default");
    await asad.evaluate(`document.querySelector('main select[name="staffDirect"]').value = "off"`);
    await Promise.all([nav(asad), asad.evaluate(CLICK("Save policy"))]).catch(() => null);
    await new Promise((r) => setTimeout(r, 1500));
    await go(sarah, "/me/messages");
    t = await text(sarah);
    expect(t.includes("doesn’t let staff start direct messages") || t.includes("doesn't let staff start direct messages"), "With direct messages off staff can't start one");
    await openFirst(sarah, "Asad Khan");
    expect(!(await sarah.$("main textarea")) && (await text(sarah)).includes("can't send messages"), "With direct messages off staff can't reply either");

    // Team chat.
    await go(sarah, "/me/messages");
    t = await text(sarah);
    expect(t.includes("Team chats"), "Staff with a team see their team chat");
    await Promise.all([nav(sarah), sarah.evaluate(`[...document.querySelectorAll("main li button")].find((b) => b.textContent.trim() === "Open").click()`)]);
    t = await text(sarah);
    expect(t.includes("Team chat"), "A team chat opens");
    const teamTitle = (await sarah.evaluate(`document.querySelector("h1").textContent`)) as string;
    await sarah.evaluate(SET("body", teamMsg));
    await Promise.all([nav(sarah), sarah.evaluate(CLICK("Send"))]);
    expect((await text(sarah)).includes(teamMsg), "Staff can post in their team chat");
    await go(asad, "/messaging");
    await asad.evaluate(
      `[...document.querySelectorAll("main li")].find((x) => x.textContent.includes(${JSON.stringify(teamTitle.replace(/ team$/, ""))}) && x.querySelector("button"))?.querySelector("button").click()`,
    );
    await nav(asad);
    expect((await text(asad)).includes(teamMsg), "The manager sees the team chat message");

    // Access.
    await go(sarah, "/me/messages/00000000-0000-0000-0000-000000000000");
    t = await text(sarah);
    expect(/could not be found|404/i.test(t), "A conversation you're not in isn't found");
    await go(sarah, "/messaging");
    expect(!sarah.url().endsWith("/messaging"), "Staff can't open the manager Messaging page");
  } finally {
    await db(async (c) => {
      await c.query("delete from conversations where title like 'E2E announce %'");
      await c.query("delete from messages where body like $1", [`E2E %${stamp}%`]);
      const gone = await c.query("delete from conversations where created_at >= $1 and not exists (select 1 from messages m where m.conversation_id = conversations.id) returning id", [started]);
      await c.query("update tenants set messaging_policy = $1 where name like 'Acme Cleaning%'", [before === null ? null : JSON.stringify(before)]);
      await c.query("delete from notifications where created_at >= $1 and (detail like 'E2E %' or title like '%: E2E announce%')", [started]);
      await c.query("delete from audit_log where (action = 'message.announce' or action = 'settings.messaging') and created_at >= $1", [started]);
      console.log(`restore: ${gone.rowCount} conversations removed, policy reset`);
    });
    await browser.close();
  }
  console.log("messaging: OK");
}

run(main);
