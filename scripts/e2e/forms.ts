// End-to-end check of the Forms module, My forms and the profile Forms sub-tab (lead spec D7 part B). Run on a fresh seed.
import type { Page } from "puppeteer-core";
import { clickAndWait, expect, go, launch, run, screenshots, session, text } from "./helpers";

const shot = screenshots("frm");

const waitText = (page: Page, s: string) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout: 120_000 }, s);

async function submitForm(page: Page, intent: "draft" | "submit") {
  await page.click(`main form button[name="intent"][value="${intent}"]`);
  await new Promise((r) => setTimeout(r, 800));
}

async function main() {
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  // Module visible in the sidebar; starter templates listed.
  await go(asad, "/forms?view=templates");
  const nav = await asad.$eval("aside nav", (n) => (n as HTMLElement).innerText);
  expect(/ADMIN[\s\S]*Forms/i.test(nav), "Forms appears under Admin in the sidebar");
  let t = await text(asad);
  expect(t.includes("Safety induction") && t.includes("Incident report") && t.includes("Anyone, any time"), "Templates listed with their options");

  // Build a form with a conditional question.
  await go(asad, "/forms/templates/new");
  await asad.type('input[name="name"]', "Daily site checklist");
  await asad.type('input[name="category"]', "Safety");
  await asad.select('select[aria-label="New question type"]', "yes_no");
  await asad.click("button::-p-text(Add question)");
  await asad.type('input[aria-label="Question 1 label"]', "Is the site secure?");
  await asad.click("li:has(input[aria-label='Question 1 label']) input[type=checkbox]");
  await asad.select('select[aria-label="New question type"]', "long_text");
  await asad.click("button::-p-text(Add question)");
  await asad.type('input[aria-label="Question 2 label"]', "What needs fixing?");
  await asad.click("li:has(input[aria-label='Question 2 label']) input[type=checkbox]");
  const parentId = await asad.$eval('select[aria-label="Question 2 condition"]', (s) => (s as HTMLSelectElement).options[1].value);
  await asad.select('select[aria-label="Question 2 condition"]', parentId);
  await asad.select('select[aria-label="Question 2 condition answer"]', "No");
  await shot(asad, "builder");
  await clickAndWait(asad, "button::-p-text(Save form)");
  expect((await text(asad)).includes("Form saved."), "Form saved as a draft");
  await clickAndWait(asad, "button::-p-text(Publish)");
  expect((await text(asad)).includes("Form published"), "Form published");

  // Assign it to Sarah.
  await go(
    asad,
    asad
      .url()
      .replace(/^https?:\/\/[^/]+/, "")
      .replace(/\?.*$/, "") + "?assign=1",
  );
  await asad.evaluate(() => {
    const box = [...document.querySelectorAll<HTMLLabelElement>('[role="dialog"] label')].find((l) => l.textContent?.includes("Sarah Nguyen"));
    box?.querySelector("input")?.click();
  });
  await asad.click('[role="dialog"] form button[type="submit"]');
  await waitText(asad, "Assigned to 1 person.");
  expect(true, "Assigned to Sarah");
  await shot(asad, "assigned");

  // Sarah fills her forms.
  const me = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  await go(me, "/me/forms");
  t = await text(me);
  expect(t.includes("Daily site checklist") && t.includes("Safety induction") && t.includes("Overdue") && t.includes("Vehicle inspection"), "My forms lists assigned forms with overdue status");
  await shot(me, "my_forms");

  await clickAndWait(me, "a::-p-text(Daily site checklist)");
  await me.click('label::-p-text(No) input[type="radio"]');
  expect((await text(me)).includes("What needs fixing?"), "Conditional question appears for the matching answer");
  await submitForm(me, "submit");
  await waitText(me, "Answer the highlighted questions");
  expect((await text(me)).includes("This question is required."), "Required conditional question enforced");
  await me.type('textarea[name^="a."]', "Back gate lock is broken.");
  await submitForm(me, "submit");
  await waitText(me, "Form submitted.");
  expect(true, "Form submitted");

  await clickAndWait(me, "a::-p-text(Safety induction)");
  await me.click("label::-p-text(Gloves) input");
  await me.click("label::-p-text(Hi-vis vest) input");
  await me.click('label::-p-text(Yes) input[type="radio"]');
  const pad = (await me.$("canvas"))!;
  const b = (await pad.boundingBox())!;
  await me.mouse.move(b.x + 20, b.y + 60);
  await me.mouse.down();
  await me.mouse.move(b.x + 120, b.y + 30, { steps: 8 });
  await me.mouse.move(b.x + 220, b.y + 80, { steps: 8 });
  await me.mouse.up();
  await shot(me, "induction");
  await submitForm(me, "submit");
  await waitText(me, "Form submitted.");
  t = await text(me);
  expect(t.includes("Under review"), "Induction waits for review (needs approval)");

  // On-demand incident report.
  await clickAndWait(me, "button::-p-text(Incident report)");
  await me.$eval('input[type="date"][name^="a."]', (i) => ((i as HTMLInputElement).value = new Date().toISOString().slice(0, 10)));
  await me.type('textarea[name^="a."]', "Slipped on a wet floor in the foyer, no injury.");
  await me.click('label::-p-text(No) input[type="radio"]');
  await submitForm(me, "submit");
  await waitText(me, "Form submitted.");
  expect(true, "Incident report submitted without an assignment");

  // Manager reviews the induction.
  const priya = await session(browser, "priya@acmecleaning.com.au");
  await go(priya, "/forms?status=review");
  t = await text(priya);
  expect(t.includes("Safety induction") && t.includes("Sarah Nguyen") && t.includes("Incident report"), "Submissions needing review listed");
  const href = await priya.evaluate(() =>
    [...document.querySelectorAll("tr")]
      .find((r) => r.textContent?.includes("Safety induction") && r.textContent?.includes("Sarah"))
      ?.querySelector("a")
      ?.getAttribute("href"),
  );
  await go(priya, href!);
  await shot(priya, "review");
  await priya.waitForFunction(() => (document.querySelector('img[alt="Signature"]') as HTMLImageElement | null)?.complete, { timeout: 60_000 });
  const sigLoaded = await priya.$eval('img[alt="Signature"]', (i) => (i as HTMLImageElement).naturalWidth > 0);
  expect((await text(priya)).includes("Gloves, Hi-vis vest") && sigLoaded, "Answers and the signature image shown");
  await clickAndWait(priya, "button::-p-text(Ask for changes)");
  expect((await text(priya)).includes("Add a short note"), "Asking for changes needs a note");
  await clickAndWait(priya, "button::-p-text(Approve)");
  expect((await text(priya)).includes("Review saved") && (await text(priya)).includes("Approved"), "Induction approved");
  await shot(priya, "reviewed");

  // Profile Forms sub-tab.
  await go(asad, "/people?q=Sarah");
  const person = await asad.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes("Sarah Nguyen"))?.getAttribute("href"));
  await go(asad, `${person!.replace(/\/personal$/, "")}/documents?view=forms`);
  t = await text(asad);
  expect(t.includes("Documents & Forms") && t.includes("Assigned forms") && t.includes("View Forms"), "Profile shows the Forms sub-tab");
  expect(/(\d+)\s*Completed/.test(t) && Number(/(\d+)\s*Completed/.exec(t)![1]) >= 2, "Completed count includes the checklist and the approved induction");
  await shot(asad, "profile_forms");

  await browser.close();
}

run(main);
