// Screenshot pages as a given user with the locally installed Chrome (dev tool for design checks).
//   pnpm shots --as asad@acmecleaning.com.au --out ./shots /dashboard /devices
import puppeteer from "puppeteer-core";

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : def;
};
const email = opt("as", "asad@acmecleaning.com.au");
const out = opt("out", "shots");
const base = opt("url", "http://localhost:3100");
const width = Number(opt("width", "1440"));
const height = Number(opt("height", "1024"));
// Paths may omit the leading slash (Git Bash rewrites "/x" arguments into Windows paths).
const paths = (args.length ? args : ["dashboard"]).map((p) => (p.startsWith("/") ? p : `/${p}`));
const chrome = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

async function main() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, defaultViewport: { width, height } });
  const page = await browser.newPage();
  await page.goto(`${base}/login`, { waitUntil: "load", timeout: 120_000 });
  if (page.url().includes("/login")) {
    await page.type('input[name="email"]', email);
    await page.type('input[name="password"]', process.env.SHOTS_PASSWORD ?? "ShiftNovi!2026");
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('button[type="submit"]')]);
  }
  for (const p of paths) {
    await page.goto(`${base}${p}`, { waitUntil: "load", timeout: 120_000 });
    // Wait for streamed content (the loading skeleton has aria-busy) and fonts, then settle.
    await page.waitForFunction(() => !document.querySelector("[aria-busy=true]") && document.querySelector("h1"), { timeout: 120_000 });
    await new Promise((r) => setTimeout(r, 800));
    const file = `${out}/${email.split("@")[0]}${p.replace(/[/?=&]/g, "_")}.png`;
    await page.screenshot({ path: file as `${string}.png`, fullPage: true });
    console.log(`${p} -> ${file} (${page.url().replace(base, "")})`);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
