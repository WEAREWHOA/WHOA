"use client";

import { useState } from "react";

/**
 * Bring the catalogue over from Square, from a button.
 *
 * WHY THIS EXISTS RATHER THAN AN INSTRUCTION. The import is a POST to
 * /api/admin/catalogue-import, and the first time it was needed the
 * instruction was "paste this fetch into the browser console" — which
 * was pasted into the Supabase SQL editor instead, because one message
 * held both a SQL block and a JavaScript block and nothing about them
 * said which went where.
 *
 * That is a design problem, not a user error. A thing the shop needs
 * to run should be a button in the shop's own admin, next to the other
 * things that change stock, with its answer shown in place.
 */

interface ImportResult {
  ok?: boolean;
  products?: number;
  variations?: number;
  categories?: number;
  strays?: string[];
  error?: string;
}

export default function CatalogueImportButton() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/catalogue-import", { method: "POST" });
      setResult((await response.json()) as ImportResult);
    } catch (err) {
      console.error("Catalogue import failed:", err);
      setResult({ error: "Couldn't reach the shop to run the import. Try again." });
    }
    setBusy(false);
  }

  return (
    <div className="mt-8 rounded-xl border border-border p-4">
      <h4 className="font-semibold">Bring the catalogue over from Square</h4>
      <p className="mt-1 text-sm text-muted">
        Reads Square&apos;s catalogue and writes it into ours: every product, its photos,
        categories, options and variations, keeping the web addresses they already have. Run it
        once when the shop moves over, and again any time somebody adds a product on the Square
        side.
      </p>

      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className="ba-btn mt-3 disabled:opacity-60"
      >
        {busy ? "BRINGING IT OVER…" : "RUN THE IMPORT"}
      </button>

      {result && (
        <div
          className={`mt-3 rounded-lg border px-4 py-3 text-sm ${
            result.error
              ? "border-flame-1/40 bg-flame-1/10 text-flame-ink"
              : "border-tier-icon bg-tier-icon/15 text-ok-ink"
          }`}
          role="status"
        >
          {result.error ? (
            <p>{result.error}</p>
          ) : (
            <>
              <p>
                {result.products?.toLocaleString()} products, {result.variations?.toLocaleString()}{" "}
                variations and {result.categories?.toLocaleString()} categories are now ours.
              </p>
              {/* WORTH READING, not decoration. A near-zero count on a
                  shop with a real catalogue means the import found
                  almost nothing, and deploying further on top of that
                  would leave the shop empty. */}
              {(result.products ?? 0) < 5 && (
                <p className="mt-1 font-semibold">
                  That is fewer than expected for this shop. Check before going any further.
                </p>
              )}
              {result.strays && result.strays.length > 0 && (
                <p className="mt-1">
                  {result.strays.length} of ours are not in Square any more. Nothing was deleted.
                </p>
              )}
            </>
          )}
        </div>
      )}

      <p className="mt-2 text-xs text-muted">
        Safe to run more than once. It updates what it finds and never deletes, so a product made
        here rather than in Square is left alone.
      </p>
    </div>
  );
}
