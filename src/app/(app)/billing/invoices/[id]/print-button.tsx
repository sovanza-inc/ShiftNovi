"use client";

import { Printer } from "lucide-react";
import { buttonClass } from "@/components/ui";

/** Print, or save as PDF from the browser's print dialog. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass.secondary}>
      <Printer className="size-4" /> Print or save PDF
    </button>
  );
}
