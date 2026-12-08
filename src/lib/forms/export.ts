// Pure: turns a form's submissions into a table (one row per submission, one column per question) for CSV, Excel and PDF.
import type { Answers, FormField } from "./rules";

export type ExportRequest = {
  person: string;
  /** Already formatted for display. */
  assigned: string;
  due: string;
  status: string;
  submitted: string;
  reviewNote: string | null;
  answers: Answers;
  fieldsSnapshot: FormField[] | null;
};

const isFile = (v: unknown): v is { name: string } => typeof v === "object" && v !== null && "name" in v && typeof (v as { name: unknown }).name === "string";

/** An answer as plain text: files by name, checkboxes joined, signatures as "Signed". */
export function answerText(field: Pick<FormField, "type">, v: unknown): string {
  if (v === undefined || v === null || v === "") return "";
  if (isFile(v)) return field.type === "signature" ? "Signed" : v.name;
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

/**
 * Columns are the template's current questions plus any question that only exists in an older submitted version,
 * so nothing a person answered is left out. Each submission is read with the questions it was submitted with.
 */
export function submissionsTable(templateFields: FormField[], requests: ExportRequest[]) {
  const fields = [...templateFields];
  for (const r of requests) for (const f of r.fieldsSnapshot ?? []) if (!fields.some((x) => x.id === f.id)) fields.push(f);
  const columns = [
    { key: "person", label: "Employee" },
    { key: "assigned", label: "Date" },
    { key: "due", label: "Due" },
    { key: "status", label: "Status" },
    { key: "submitted", label: "Submitted" },
    ...fields.map((f) => ({ key: `f_${f.id}`, label: f.label })),
    { key: "note", label: "Review note" },
  ];
  const rows = requests.map((r) => {
    const row: Record<string, string> = { person: r.person, assigned: r.assigned, due: r.due, status: r.status, submitted: r.submitted, note: r.reviewNote ?? "" };
    for (const f of fields) row[`f_${f.id}`] = answerText(f, r.answers[f.id]);
    return row;
  });
  return { columns, rows };
}
