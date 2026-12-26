"use client";

import { useState } from "react";

import { markPrintedAction } from "@/app/portal/art-admin/actions";

/**
 * Print, and remember that we did.
 *
 * The print itself is the browser's, because the browser is the only
 * thing that knows about the printer. What this adds is the record: a
 * label whose `printed_at` is set has been run off at least once, which
 * is how somebody later tells "we never printed this" from "the sticker
 * fell off".
 *
 * Recorded before the dialog opens rather than after, on purpose.
 * There is no event for "they pressed Print rather than Cancel", so the
 * choice is between recording a print that did not happen and missing
 * one that did. The first is harmless: it is a timestamp, and the sheet
 * is reprintable. The second would have staff hunting for a label that
 * is on a shelf.
 */
export default function PrintButton({ codes }: { codes: string[] }) {
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    try {
      await markPrintedAction(codes);
    } catch (err) {
      // Not worth stopping the print for: the sheet is on screen and
      // the paper is in the printer.
      console.error("Could not record the label print:", err);
    }
    setBusy(false);
    window.print();
  }

  return (
    <button
      type="button"
      onClick={() => void go()}
      disabled={busy || codes.length === 0}
      className="btn-flame rounded-full px-6 py-2.5 text-xs font-semibold tracking-wide uppercase disabled:opacity-60"
    >
      {busy ? "One moment…" : "Print"}
    </button>
  );
}
