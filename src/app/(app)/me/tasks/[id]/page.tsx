import { Paperclip } from "lucide-react";
import { notFound } from "next/navigation";
import { BackLink, Badge, buttonClass, Card, Field, NotLinked, Notice, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { fmtDateTime, fmtDay } from "@/lib/format";
import { ACCEPT } from "@/lib/documents/rules";
import { requireModule } from "@/lib/modules";
import { myEmployee } from "@/lib/people/employee";
import { isOpenForWork, loadTask, MAX_PHOTOS, TASK_STATUS } from "@/lib/tasks";
import { saveTask } from "../actions";

export const metadata = { title: "Task" };

const ERRORS: Record<string, string> = {
  ticks: "Tick every checklist item before you submit. You can save your progress first.",
  photos: `A task can have up to ${MAX_PHOTOS} photos.`,
  file: "One of the files couldn't be saved. Use JPG, PNG, HEIC or PDF, up to 10 MB each.",
  closed: "This task can't be changed any more.",
  notlinked: "Your login isn't linked to an employee record yet.",
};

export default async function MyTaskPage({ params, searchParams }: PageProps<"/me/tasks/[id]">) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "tasks");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return "unlinked" as const;
    const task = await loadTask(tx, id);
    return task && task.t.employeeId === me.e.id ? task : null;
  });
  if (d === "unlinked") return <NotLinked />;
  if (!d) notFound();
  const t = d.t;
  const editable = isOpenForWork(t.status);
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;

  return (
    <>
      <BackLink href="/me/tasks">My tasks</BackLink>
      <PageHeader
        title={t.title}
        meta={
          <span className="flex items-center gap-2">
            {t.dueDate ? `Due ${fmtDay(t.dueDate)}` : "No due date"} <Badge tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</Badge>
          </span>
        }
      />
      {sp.saved && <Notice>Progress saved.</Notice>}
      {sp.submitted && <Notice>Task submitted. Your manager will review it.</Notice>}
      {error && <p className="mb-4 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">{error}</p>}
      {t.status === "returned" && t.decisionNote && <p className="mb-4 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-[13px] text-ink">Sent back: {t.decisionNote}</p>}
      {t.status === "approved" && (
        <Notice>
          Completed{d.decider ? ` by ${d.decider}` : ""}
          {t.decidedAt ? `, ${fmtDateTime(t.decidedAt)}` : ""}.
        </Notice>
      )}
      {t.status === "cancelled" && <Notice>This task was cancelled{t.decisionNote ? `: ${t.decisionNote}` : "."}</Notice>}
      <div className="grid max-w-3xl gap-5">
        {t.instructions && (
          <Card className="p-5">
            <p className="mb-2 text-[13px] font-semibold text-ink">Instructions</p>
            <p className="text-[13px] whitespace-pre-line text-ink">{t.instructions}</p>
            {d.assigner && <p className="mt-3 text-xs text-subtle">Set by {d.assigner}</p>}
          </Card>
        )}
        <Card className="p-5">
          <form className="grid gap-4" encType="multipart/form-data">
            {t.checklist.length > 0 && (
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-[13px] font-semibold text-ink">Checklist</legend>
                {t.checklist.map((c) => (
                  <label key={c.id} className="flex items-start gap-2 text-[13px] text-ink">
                    <input type="checkbox" name="done" value={c.id} defaultChecked={c.done} disabled={!editable} className="mt-0.5 size-4" /> {c.text}
                  </label>
                ))}
              </fieldset>
            )}
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink">Photos and evidence</p>
              {d.attachments.length === 0 ? (
                <p className="text-xs text-subtle">None attached yet.</p>
              ) : (
                <ul className="mb-2 grid gap-1.5">
                  {d.attachments.map((a) => (
                    <li key={a.id}>
                      <a href={`/task-files/${t.id}/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                        <Paperclip className="size-4" /> {a.name}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {editable && (
                <>
                  <input name="photo" type="file" multiple accept={ACCEPT} className="text-xs" />
                  <p className="mt-1 text-[11px] text-subtle">On a phone you can take a photo. JPG, PNG, HEIC or PDF, up to 10 MB each, {MAX_PHOTOS} in total.</p>
                </>
              )}
            </div>
            <Field label="Note (optional)">
              <textarea name="note" rows={3} maxLength={500} defaultValue={t.completionNote ?? ""} disabled={!editable} className={textareaClass} />
            </Field>
            {editable && (
              <div className="flex flex-wrap gap-2">
                <button formAction={saveTask.bind(null, t.id, false)} className={buttonClass.secondary}>
                  Save progress
                </button>
                <button formAction={saveTask.bind(null, t.id, true)} className={buttonClass.primary}>
                  Submit for review
                </button>
              </div>
            )}
            {t.status === "submitted" && <p className="text-xs text-subtle">Submitted{t.submittedAt ? ` ${fmtDateTime(t.submittedAt)}` : ""}. Waiting for your manager to review it.</p>}
          </form>
        </Card>
      </div>
    </>
  );
}
