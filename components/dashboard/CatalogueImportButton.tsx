"use client";

import { useState } from "react";

import type { CatalogueSource } from "@/lib/shopSettings";

/**
 * Bring the catalogue over from Square, and then switch the shop onto
 * it.
 *
 * TWO STEPS, DELIBERATELY. The import fills our tables; the switch
 * decides what the shop reads. Keeping them apart is the whole point:
 * it was one step, inferred from whether our tables had any rows in
 * them, and that meant a single product created in the portal would
 * flip the entire shop onto a catalogue holding only that product.
 * Running an import and looking at what it found before committing the
 * shop to it is a reasonable thing to want to do.
 *
 * WHY A BUTTON RATHER THAN AN INSTRUCTION. The import is a POST, and
 * the first time it was needed the instruction was "paste this fetch
 * into the browser console", which was pasted into the Supabase SQL
 * editor instead, because one message held both a SQL block and a
 * JavaScript block and nothing about them said which went where. That
 * is a design problem, not a user error.
 */

interface ImportResult {
  ok?: boolean;
  products?: number;
  variations?: number;
  categories?: number;
  strays?: string[];
  error?: string;
  /** The one thing to do next. See lib/schemaCache.ts. */
  advice?: string;
  /** Which Supabase project answered. See lib/catalogueHealth.ts. */
  database?: string;
  /** Catalogue tables this deployment could not see. */
  missing?: string[];
}

interface Props {
  /** What the shop is reading right now. */
  source: CatalogueSource;
  /** How many products our own tables hold. Null if it could not be read. */
  products: number | null;
}

export default function CatalogueImportButton({ source, products }: Props) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [now, setNow] = useState<CatalogueSource>(source);

  // The import's own answer is fresher than the page's.
  const held = result?.products ?? products;

  async function runImport() {
    setBusy(true);
    setResult(null);
    setSwitchError(null);
    try {
      const response = await fetch("/api/admin/catalogue-import", { method: "POST" });
      setResult((await response.json()) as ImportResult);
    } catch (err) {
      console.error("Catalogue import failed:", err);
      setResult({ error: "Couldn't reach the shop to run the import. Try again." });
    }
    setBusy(false);
  }

  async function switchTo(next: CatalogueSource) {
    setSwitching(true);
    setSwitchError(null);
    try {
      const response = await fetch("/api/admin/catalogue-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: next }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: string };
      if (body.ok) setNow(next);
      else setSwitchError(body.error ?? "Couldn't switch the shop over.");
    } catch (err) {
      console.error("Couldn't switch the catalogue source:", err);
      setSwitchError("Couldn't reach the shop. Nothing changed.");
    }
    setSwitching(false);
  }

  return (
    <div className="mt-8 rounded-xl border border-border p-4">
      <h4 className="font-semibold">Where the shop gets its catalogue</h4>

      {/* WHAT IS TRUE RIGHT NOW, first and in plain words. A shop
          quietly serving from Square months after everybody believes
          it moved is the failure this screen exists to prevent. */}
      <p className="mt-1 text-sm">
        {now === "ours" ? (
          <>
            The shop is reading <span className="font-semibold">our own catalogue</span>
            {held !== null ? `, which holds ${held.toLocaleString()} products` : ""}. Square is
            taking payments and nothing else.
          </>
        ) : (
          <>
            The shop is still reading <span className="font-semibold">Square&apos;s catalogue</span>
            {held !== null && held > 0
              ? `, even though ours holds ${held.toLocaleString()} products.`
              : "."}
          </>
        )}
      </p>

      <p className="mt-3 text-sm text-muted">
        Step one brings everything over from Square: every product, its photos, categories, options
        and variations, keeping the web addresses they already have. Step two points the shop at
        what came over. They are separate so you can look at the result before the shop depends on
        it.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runImport()}
          disabled={busy}
          className="ba-btn disabled:opacity-60"
        >
          {busy ? "BRINGING IT OVER…" : "1. RUN THE IMPORT"}
        </button>

        {now === "square" ? (
          <button
            type="button"
            onClick={() => void switchTo("ours")}
            disabled={switching || !held}
            className="ba-btn disabled:opacity-40"
            title={held ? undefined : "Run the import first"}
          >
            {switching ? "SWITCHING…" : "2. SWITCH THE SHOP OVER"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void switchTo("square")}
            disabled={switching}
            className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase disabled:opacity-40"
          >
            {switching ? "SWITCHING…" : "Put it back on Square"}
          </button>
        )}
      </div>

      {switchError && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-3 rounded-lg border px-4 py-3 text-sm">
          {switchError}
        </p>
      )}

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
            <>
              <p>{result.error}</p>
              {/* The actionable half, kept separate from the error
                  because they are different things: one says what
                  happened, the other says what to do about it. */}
              {result.advice && <p className="mt-2 font-semibold">{result.advice}</p>}
              {result.missing && result.missing.length > 0 && (
                <p className="mt-2">Could not see: {result.missing.join(", ")}.</p>
              )}
              {/* WHICH DATABASE ANSWERED. The possibility a schema
                  reload can never fix is that the migration was run in
                  one Supabase project and the site is pointed at
                  another. Comparing this host with the project whose
                  SQL editor you used settles that in a second, and
                  nothing else will. */}
              {result.database && (
                <p className="mt-2 text-xs">
                  This site is talking to <span className="font-mono">{result.database}</span>. If
                  you ran the migration somewhere else, that is the whole problem.
                </p>
              )}
            </>
          ) : (
            <>
              <p>
                {result.products?.toLocaleString()} products, {result.variations?.toLocaleString()}{" "}
                variations and {result.categories?.toLocaleString()} categories are now ours.
              </p>
              {/* WORTH READING, not decoration. A near-zero count on a
                  shop with a real catalogue means the import found
                  almost nothing, and switching the shop onto that
                  would empty it. */}
              {(result.products ?? 0) < 5 && (
                <p className="mt-1 font-semibold">
                  That is fewer than expected for this shop. Check before switching over.
                </p>
              )}
              {result.strays && result.strays.length > 0 && (
                <p className="mt-1">
                  {result.strays.length} of ours are not in Square any more. Nothing was deleted.
                </p>
              )}
              {now === "square" && (
                <p className="mt-1">The shop is still reading Square until you switch it over.</p>
              )}
            </>
          )}
        </div>
      )}

      <p className="mt-2 text-xs text-muted">
        The import is safe to run more than once. It updates what it finds and never deletes, so a
        product made here rather than in Square is left alone.
      </p>
    </div>
  );
}
