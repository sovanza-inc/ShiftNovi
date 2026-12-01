import { redirect } from "next/navigation";

/** Employees became People (lead spec, Dec 2026). Old links keep working. */
export default function EmployeesPage() {
  redirect("/people");
}
