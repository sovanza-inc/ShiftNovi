// Runs the end-to-end suites against the dev server, reseeding the database before each one
// (every suite changes data).  pnpm e2e            -> all suites
//                              pnpm e2e leave      -> one suite
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const ALL = ["timesheets", "leave", "employee", "settings", "reports", "people", "signup", "documents", "doc-requests", "doc-export", "doc-bulk", "report-attendance", "form-export", "pay-conditions", "pay-rates", "holidays", "expenses", "mileage", "tasks", "messaging", "production", "payroll-run", "roster-docs", "forms", "forms-triggers", "access", "payroll"];
const only = process.argv.slice(2).filter((a) => ALL.includes(a));
const out = process.env.E2E_SHOTS ?? "shots";
mkdirSync(out, { recursive: true });

let failed = 0;
for (const suite of only.length ? only : ALL) {
  console.log(`\n=== ${suite}`);
  execSync("pnpm -s db:seed", { stdio: "ignore" });
  try {
    execSync(`pnpm -s exec tsx scripts/e2e/${suite}.ts "${out}"`, { stdio: "inherit" });
  } catch {
    failed++;
  }
}
execSync("pnpm -s db:seed", { stdio: "ignore" });
console.log(failed ? `\n${failed} suite(s) failed` : "\nAll suites passed. Database reseeded.");
process.exit(failed ? 1 : 0);
