"use client";

import { Eraser, LocateFixed, Paperclip } from "lucide-react";
import { useRef, useState } from "react";
import { cn, fieldClass, textareaClass } from "@/components/ui";
import { type Answers, choicesOf, type FormField, isVisible } from "@/lib/forms/rules";

/** A stored file answer (signature image, photo, upload). */
export type FileAnswer = { fileId: string; name: string; mime: string };
const isFile = (v: unknown): v is FileAnswer => !!v && typeof v === "object" && "fileId" in v;

/** Input names are "a.<fieldId>", so the server action can read answers back from FormData. */
export const answerName = (id: string) => `a.${id}`;

function SignaturePad({ name, required }: { name: string; required: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState("");
  const drawing = useRef(false);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * e.currentTarget.width, ((e.clientY - r.top) / r.height) * e.currentTarget.height] as const;
  };
  return (
    <div>
      <canvas
        ref={canvas}
        width={600}
        height={160}
        aria-label="Signature pad: draw your signature"
        className="h-32 w-full max-w-md touch-none rounded-md border border-line bg-white"
        onPointerDown={(e) => {
          drawing.current = true;
          const ctx = e.currentTarget.getContext("2d")!;
          ctx.lineWidth = 2.5;
          ctx.lineCap = "round";
          ctx.strokeStyle = "#092d72";
          ctx.beginPath();
          ctx.moveTo(...pos(e));
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = e.currentTarget.getContext("2d")!;
          ctx.lineTo(...pos(e));
          ctx.stroke();
        }}
        onPointerUp={(e) => {
          drawing.current = false;
          setData(e.currentTarget.toDataURL("image/png"));
        }}
      />
      <input type="hidden" name={name} value={data} required={required} />
      <button
        type="button"
        className="mt-1 inline-flex items-center gap-1 text-[11px] text-subtle hover:text-ink"
        onClick={() => {
          canvas.current?.getContext("2d")?.clearRect(0, 0, 600, 160);
          setData("");
        }}
      >
        <Eraser className="size-3.5" /> Clear
      </button>
    </div>
  );
}

function LocationCapture({ name, initial }: { name: string; initial?: string }) {
  const [value, setValue] = useState(initial ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-white px-3 text-[13px] font-medium text-ink hover:bg-canvas"
        onClick={() => {
          if (!navigator.geolocation) return setMsg("Location isn't available in this browser.");
          setMsg("Getting your location…");
          navigator.geolocation.getCurrentPosition(
            (p) => {
              setValue(`${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`);
              setMsg(null);
            },
            () => setMsg("Location permission was refused."),
            { enableHighAccuracy: true, timeout: 15000 },
          );
        }}
      >
        <LocateFixed className="size-4" /> {value ? "Update location" : "Capture location"}
      </button>
      {value && <span className="font-mono text-xs text-ink">{value}</span>}
      {msg && <span className="text-xs text-subtle">{msg}</span>}
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

function ReadOnlyValue({ f, v, fileBase }: { f: FormField; v: unknown; fileBase?: string }) {
  if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return <span className="text-subtle">No answer</span>;
  if (isFile(v)) {
    const href = fileBase ? `${fileBase}/${f.id}` : undefined;
    if (f.type === "signature" || v.mime.startsWith("image/"))
      // eslint-disable-next-line @next/next/no-img-element
      return href ? <img src={href} alt={f.label} className="max-h-40 rounded-md border border-line bg-white" /> : <span>{v.name}</span>;
    return href ? (
      <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-primary hover:underline">
        <Paperclip className="size-4" /> {v.name}
      </a>
    ) : (
      <span>{v.name}</span>
    );
  }
  if (f.type === "location")
    return (
      <a
        href={`https://www.openstreetmap.org/?mlat=${String(v).split(",")[0]}&mlon=${String(v).split(",")[1]}#map=17/${String(v).replace(",", "/")}`}
        target="_blank"
        rel="noreferrer"
        className="font-mono text-primary hover:underline"
      >
        {String(v)}
      </a>
    );
  return <span className="whitespace-pre-wrap">{Array.isArray(v) ? v.join(", ") : String(v)}</span>;
}

/**
 * Renders a form's questions. Editable mode posts answers as "a.<id>" inputs and hides conditional questions live;
 * read-only mode shows a submission (files from `${fileBase}/<fieldId>`, e.g. /form-files/<requestId>).
 */
export function FormRenderer({
  fields,
  answers = {},
  errors = {},
  readOnly = false,
  fileBase,
}: {
  fields: FormField[];
  answers?: Answers;
  errors?: Record<string, string>;
  readOnly?: boolean;
  /** URL prefix for stored file answers; a plain string so server pages can pass it. */
  fileBase?: string;
}) {
  // Starts from the saved answers; parents re-key the renderer to load different ones.
  const [live, setLive] = useState<Answers>(answers);
  const set = (id: string, v: unknown) => setLive((a) => ({ ...a, [id]: v }));

  return (
    <ol className="grid gap-5">
      {fields
        .filter((f) => isVisible(f, live, fields))
        .map((f, i) => {
          const name = answerName(f.id);
          const v = live[f.id];
          const err = errors[f.id];
          const choices = choicesOf(f);
          return (
            <li key={f.id} className="grid gap-1.5">
              <span className="text-[13px] font-medium text-ink">
                {i + 1}. {f.label}
                {f.required && !readOnly && <span className="text-danger"> *</span>}
              </span>
              {f.help && <span className="-mt-1 text-[11px] text-subtle">{f.help}</span>}
              {readOnly ? (
                <div className="text-[13px] text-ink">
                  <ReadOnlyValue f={f} v={v} fileBase={fileBase} />
                </div>
              ) : f.type === "long_text" ? (
                <textarea name={name} rows={3} defaultValue={String(v ?? "")} className={cn(textareaClass, err && "border-danger")} />
              ) : f.type === "dropdown" ? (
                <select name={name} value={String(v ?? "")} onChange={(e) => set(f.id, e.target.value)} className={cn(fieldClass, "max-w-sm", err && "border-danger")}>
                  <option value="">Select</option>
                  {choices.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              ) : ["multiple_choice", "yes_no", "pass_fail", "rating"].includes(f.type) ? (
                <div className="flex flex-wrap gap-2">
                  {choices.map((c) => (
                    <label key={c} className="flex cursor-pointer items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] text-ink has-checked:border-primary has-checked:bg-pale">
                      <input type="radio" name={name} value={c} checked={v === c} onChange={() => set(f.id, c)} className="accent-[#0077ff]" />
                      {f.type === "rating" ? `${c} ★` : c}
                    </label>
                  ))}
                </div>
              ) : f.type === "checkboxes" ? (
                <div className="flex flex-wrap gap-2">
                  {choices.map((c) => {
                    const list = Array.isArray(v) ? (v as string[]) : [];
                    return (
                      <label key={c} className="flex cursor-pointer items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] text-ink has-checked:border-primary has-checked:bg-pale">
                        <input
                          type="checkbox"
                          name={name}
                          value={c}
                          checked={list.includes(c)}
                          onChange={(e) => set(f.id, e.target.checked ? [...list, c] : list.filter((x) => x !== c))}
                          className="accent-[#0077ff]"
                        />
                        {c}
                      </label>
                    );
                  })}
                </div>
              ) : f.type === "signature" ? (
                isFile(v) ? (
                  <span className="text-xs text-subtle">Signed. Draw again below to replace it.</span>
                ) : null
              ) : f.type === "photo" || f.type === "file" ? (
                <div className="grid gap-1">
                  {isFile(v) && <span className="text-xs text-subtle">Uploaded: {v.name}. Choose a new file to replace it.</span>}
                  <input name={name} type="file" accept={f.type === "photo" ? "image/*" : undefined} capture={f.type === "photo" ? "environment" : undefined} className="text-xs" />
                </div>
              ) : f.type === "location" ? (
                <LocationCapture name={name} initial={typeof v === "string" ? v : undefined} />
              ) : (
                <input
                  name={name}
                  type={f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "time" ? "time" : "text"}
                  step={f.type === "number" ? "any" : undefined}
                  defaultValue={String(v ?? "")}
                  className={cn(fieldClass, "max-w-sm", err && "border-danger")}
                />
              )}
              {!readOnly && f.type === "signature" && <SignaturePad name={name} required={f.required && !isFile(v)} />}
              {err && <span className="text-[11px] text-danger">{err}</span>}
            </li>
          );
        })}
    </ol>
  );
}
