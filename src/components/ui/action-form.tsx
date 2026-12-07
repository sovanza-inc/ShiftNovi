"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buttonClass } from "./button";
import { FormMessage } from "./feedback";
import { useKeepValuesAction } from "./use-keep-values-action";
import { cn } from "./utils";

export type ActionFormState = { error?: string; ok?: string; link?: string };

/**
 * A form posted to a server action that returns { error | ok | link }. Shows the result under the fields,
 * keeps what was typed after an error (and clears it after success), and offers a copy button for one-time links.
 */
export function ActionForm({
  action,
  children,
  submit,
  className,
  footer,
  resetOnSuccess = true,
}: {
  action: (prev: ActionFormState, form: FormData) => Promise<ActionFormState>;
  children: React.ReactNode;
  submit: string;
  className?: string;
  footer?: React.ReactNode;
  /** Clear the fields after success (right for "add" forms; settings forms keep what was saved). */
  resetOnSuccess?: boolean;
}) {
  const [state, onSubmit, pending] = useKeepValuesAction<ActionFormState>(action, {});
  const [copied, setCopied] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && (state.ok || state.link)) form.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={form} onSubmit={onSubmit} data-action-form className={cn("grid gap-4", className)}>
      {children}
      {!pending && state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      {!pending && state.ok && <FormMessage tone="ok">{state.ok}</FormMessage>}
      {!pending && state.link && (
        <div className="grid gap-1.5">
          <p className="text-[11px] text-subtle">Send them this one-time link. It isn’t shown again.</p>
          <div className="flex gap-2">
            <input
              readOnly
              value={state.link}
              aria-label="Invite link"
              className="h-9 min-w-0 flex-1 rounded-md border border-line bg-canvas px-3 font-mono text-[11px] text-ink"
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(state.link!);
                setCopied(true);
              }}
              className={buttonClass.secondary}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Saving…" : submit}
        </button>
        {footer}
      </div>
    </form>
  );
}
