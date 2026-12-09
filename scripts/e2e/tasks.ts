// End-to-end check of Tasks: a manager gives a task to a person and to a team; staff tick the checklist, add a photo and
// submit; the manager sends it back, then completes it; cancelling; photo access. Removes its own rows afterwards.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, OUT, run, screenshots, session, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("tsk");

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

const fetchStatus = (page: Page, path: string) => page.evaluate(async (u) => (await fetch(u)).status, path);
const nav = (page: Page) => page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null);
const clickButton = (page: Page, label: string) =>
  Promise.all([nav(page), page.evaluate(`[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`)]);
const rowLink = (page: Page, needle: string) =>
  page.evaluate(
    (l) =>
      [...document.querySelectorAll<HTMLTableRowElement>("main tbody tr")]
        .find((r) => r.textContent?.includes(l))
        ?.querySelector("a")
        ?.getAttribute("href"),
    needle,
  );

async function createTask(page: Page, f: { title: string; assignLabel: string; due?: string; checklist?: string; instructions?: string }) {
  await go(page, "/tasks/new");
  await page.evaluate(
    `(() => {
      const set = (n, v) => { const el = document.querySelector('main [name="' + n + '"]'); el.value = v; };
      set("title", ${JSON.stringify(f.title)});
      set("instructions", ${JSON.stringify(f.instructions ?? "")});
      set("dueDate", ${JSON.stringify(f.due ?? "")});
      set("checklist", ${JSON.stringify(f.checklist ?? "")});
      const s = document.querySelector('main select[name="assignTo"]');
      const o = [...s.options].find((x) => x.textContent.trim() === ${JSON.stringify(f.assignLabel)});
      if (o) s.value = o.value;
    })()`,
  );
  await Promise.all([nav(page), page.evaluate(`[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Create task").click()`)]);
  return text(page);
}

async function main() {
  const started = new Date();
  const stamp = Date.now();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
  const photo = join(OUT, `task-${stamp}.pdf`);
  writeFileSync(photo, "%PDF-1.4\n%%EOF\n");
  const title = `E2E task ${stamp}`;
  const teamTitle = `E2E team task ${stamp}`;
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");

  try {
    // Manager: validation, a person task, a team task.
    let t = await createTask(asad, { title: "ab", assignLabel: "Sarah Nguyen" });
    expect(t.includes("Give the task a short title"), "A task without a proper title is refused");
    t = await createTask(asad, { title, assignLabel: "Sarah Nguyen", due: today, instructions: "Use the blue trolley.", checklist: "Mop floors\nEmpty bins\nWipe benches" });
    expect(t.includes("Task created for 1 person") && t.includes(title), "A task is created for a person");
    t = await createTask(asad, { title: teamTitle, assignLabel: "Supervisors", checklist: "Check the stock room" });
    expect(/Task created for \d+ (person|people)/.test(t), "A task is created for everyone in a team");
    expect(t.includes(teamTitle), "The team task is listed");

    // Staff: see it, can't submit unticked, save progress, submit.
    await go(sarah, "/me/tasks");
    t = await text(sarah);
    expect(t.includes(title) && t.includes("Due today") && t.includes("0 of 3 done"), "Staff see the task with its due date and progress");
    await shot(sarah, "list");
    await go(sarah, "/me/tasks");
    const taskHref = await sarah.evaluate((l) => [...document.querySelectorAll<HTMLAnchorElement>("main a")].find((a) => a.textContent?.includes(l))?.getAttribute("href"), title);
    await go(sarah, taskHref!);
    const taskId = taskHref!.split("/").pop()!;
    t = await text(sarah);
    expect(t.includes("Use the blue trolley.") && t.includes("Mop floors") && t.includes("Submit for review"), "The task page shows instructions and the checklist");
    await Promise.all([nav(sarah), sarah.evaluate(`[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Submit for review").click()`)]);
    t = await text(sarah);
    expect(t.includes("Tick every checklist item"), "A task can't be submitted with items unticked");
    await sarah.click('input[name="done"][value="1"]');
    await sarah.click('input[name="done"][value="2"]');
    await (await sarah.$('input[name="photo"]'))!.uploadFile(photo);
    await clickButton(sarah, "Save progress");
    t = await text(sarah);
    expect(t.includes("Progress saved") && t.includes("In progress") && t.includes(`task-${stamp}.pdf`), "Progress and a photo can be saved");
    expect((await sarah.$$eval('input[name="done"]:checked', (x) => x.length)) === 2, "Ticked items are remembered");
    await sarah.click('input[name="done"][value="3"]');
    await sarah.type('textarea[name="note"]', "All done, left the trolley in the store");
    await clickButton(sarah, "Submit for review");
    t = await text(sarah);
    expect(t.includes("Task submitted") && t.includes("Awaiting review") && !t.includes("Save progress"), "The task is submitted and locked for review");
    await shot(sarah, "submitted");

    // Manager: review, photo access, send back needs a reason.
    await go(asad, "/tasks?status=submitted");
    const link = (await rowLink(asad, title))!;
    expect(!!link, "The manager sees the submitted task");
    await go(asad, link);
    t = await text(asad);
    expect(t.includes("Checklist (3 of 3)") && t.includes("All done, left the trolley in the store"), "The task page shows the finished checklist and the note");
    expect((await fetchStatus(asad, (await asad.evaluate(`document.querySelector('a[href^="/task-files/"]').getAttribute("href")`)) as string)) === 200, "The manager can open the photo");
    expect((await fetchStatus(sarah, `/task-files/${taskId}/00000000-0000-0000-0000-000000000000`)) !== 200, "A made-up photo link isn't served");
    await clickButton(asad, "Send back");
    t = await text(asad);
    expect(t.includes("Add a short reason"), "Sending back without a reason is refused");
    await asad.type('textarea[name="note"]', "Bins on level 2 were missed");
    await clickButton(asad, "Send back");
    t = await text(asad);
    expect(t.includes("Task sent back"), "A task can be sent back with a reason");
    await shot(asad, "returned");

    // Staff: see why, fix and resubmit; manager completes it.
    await go(sarah, "/me/tasks");
    t = await text(sarah);
    expect(t.includes("Sent back: Bins on level 2 were missed"), "Staff see why it was sent back");
    await go(sarah, taskHref!);
    await clickButton(sarah, "Submit for review");
    t = await text(sarah);
    expect(t.includes("Task submitted"), "A sent-back task can be submitted again");
    await go(asad, "/tasks?status=submitted");
    await go(asad, (await rowLink(asad, title))!);
    await clickButton(asad, "Complete");
    t = await text(asad);
    expect(t.includes("Task completed"), "A task can be completed");
    await go(sarah, "/me/tasks");
    t = await text(sarah);
    expect(t.includes("History") && t.includes("Completed") && t.includes(title), "Completed tasks move to the history");

    // Cancel one copy of the team task.
    await go(asad, "/tasks");
    const teamLink = (await rowLink(asad, teamTitle))!;
    await go(asad, teamLink);
    await clickButton(asad, "Cancel task");
    t = await text(asad);
    expect(t.includes("Task cancelled") && !t.includes("Cancel task"), "A task can be cancelled");

    // Access.
    await go(sarah, "/me/tasks/00000000-0000-0000-0000-000000000000");
    t = await text(sarah);
    expect(/could not be found|404/i.test(t) && !t.includes("Submit for review"), "A task that isn't yours isn't found");
    await go(sarah, "/tasks");
    expect(!(await text(sarah)).includes("Give work to people or teams"), "Staff can't open the manager Tasks list");
  } finally {
    await db(async (c) => {
      const ids = (await c.query("select id from tasks where title like $1", [`E2E %task ${stamp}%`])).rows.map((r) => r.id);
      const fileIds = ids.length ? (await c.query("select file_id from task_attachments where task_id = any($1)", [ids])).rows.map((r) => r.file_id) : [];
      await c.query("delete from tasks where id = any($1)", [ids]);
      if (fileIds.length) await c.query("delete from files where id = any($1)", [fileIds]);
      await c.query("delete from notifications where (title like 'New task: E2E%' or title like 'Task %: E2E%' or title like 'Task submitted by%') and created_at >= $1", [started]);
      await c.query("delete from audit_log where action like 'task.%' and created_at >= $1", [started]);
      console.log(`restore: ${ids.length} tasks, ${fileIds.length} photos removed`);
    });
    await browser.close();
  }
  console.log("tasks: OK");
}

run(main);
