"use client";

import { useMemo, useRef, useState } from "react";

import { lineTotal, whole, MAX_ADDED_PER_LINE } from "@/lib/artReplenishPlan";

/**
 * "I have more of this."
 *
 * Three fields per option, which is the shape this was asked for and
 * is also the right one:
 *
 *   Now        what the book says. Shown, never editable.
 *   Adding     the only thing anybody types.
 *   Total      filled in as they type. Also not editable.
 *
 * WHY THE CURRENT COUNT CANNOT BE EDITED, since it is the obvious
 * thing to allow. A stock book that the owner of the goods can write
 * downwards cannot show shrinkage, and showing shrinkage is most of
 * what a stock book is for. Adding is safe because it is a claim
 * somebody can check against a box; overwriting is not, because it
 * erases the thing you would check. An artist who thinks the number is
 * wrong has either sold something off-platform or found a mistake, and
 * both of those are a conversation rather than a silent edit.
 *
 * WHY THE TOTAL IS SHOWN AT ALL, given it is just a sum. Because the
 * question in somebody's head is "how many will there be", not "how
 * many am I adding", and making them do the arithmetic is how you get
 * a 12 typed into a field that wanted 5. The sum comes from
 * lineTotal(), the same function the server uses, so the number on
 * screen cannot drift from the number that gets saved.
 */

export interface ReplenishVariation {
  id: string;
  name: string;
  inStock: number;
}

export default function ReplenishDialog({
  action,
  productId,
  productName,
  sellsRetail,
  variations,
}: {
  action: (formData: FormData) => void | Promise<void>;
  productId: string;
  productName: string;
  /** Decides whether this lands now or waits for staff. */
  sellsRetail: boolean;
  variations: ReplenishVariation[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState<Record<string, string>>({});

  const total = useMemo(
    () => variations.reduce((sum, v) => sum + whole(adding[v.id]), 0),
    [adding, variations],
  );
  const over = useMemo(
    () => variations.some((v) => whole(adding[v.id]) > MAX_ADDED_PER_LINE),
    [adding, variations],
  );

  function open() {
    // Cleared on open rather than on close, so a dialog dismissed by
    // Escape does not leave numbers waiting to be submitted next time.
    setAdding({});
    dialogRef.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="border-flame-2/60 bg-flame-2/10 text-flame-ink rounded-full border px-4 py-2 text-xs font-semibold tracking-wide uppercase"
      >
        Replenish
      </button>

      <dialog
        ref={dialogRef}
        className="card-surface w-[min(36rem,calc(100vw-2rem))] rounded-2xl p-0 text-foreground backdrop:bg-black/60"
      >
        <form action={action} className="flex flex-col gap-4 p-6">
          <input type="hidden" name="productId" value={productId} />

          <div>
            <h3 className="text-base font-semibold">Add more stock</h3>
            <p className="mt-1 text-xs break-words text-muted">{productName}</p>
          </div>

          <p className="text-sm text-muted">
            {sellsRetail
              ? "Tell us how many more you're bringing in. We'll add them to the count once we've got them in our hands, the same as your first drop-off."
              : "You hold these and post them yourself, so this updates your count straight away."}
          </p>

          <div className="flex flex-col gap-3">
            {variations.map((v) => {
              const typed = adding[v.id] ?? "";
              return (
                <div key={v.id} className="rounded-xl border border-border px-3 py-3">
                  <p className="text-sm font-semibold">{v.name || "Default"}</p>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <Field label="Now">
                      {/* readOnly, NOT disabled. A disabled input posts
                          nothing at all, and a parallel-array form read
                          by position then shifts by one, which is a bug
                          this codebase has already had once in the
                          product editor. This one is not posted either
                          way, but the habit is worth keeping. */}
                      <input
                        readOnly
                        tabIndex={-1}
                        value={v.inStock}
                        className="w-16 rounded-lg border border-border bg-black/20 px-2 py-1.5 text-center text-sm text-muted"
                      />
                    </Field>
                    <Sign>+</Sign>
                    <Field label="Adding">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={MAX_ADDED_PER_LINE}
                        step={1}
                        name={`adding:${v.id}`}
                        value={typed}
                        onChange={(e) => setAdding((a) => ({ ...a, [v.id]: e.target.value }))}
                        placeholder="0"
                        className="w-20 rounded-lg border border-border bg-transparent px-2 py-1.5 text-center text-sm outline-none focus:border-border-strong"
                      />
                    </Field>
                    <Sign>=</Sign>
                    <Field label="Total">
                      <input
                        readOnly
                        tabIndex={-1}
                        value={lineTotal({ current: v.inStock, adding: whole(typed) })}
                        className="border-flame-2/40 bg-flame-2/10 w-16 rounded-lg border px-2 py-1.5 text-center text-sm font-semibold"
                      />
                    </Field>
                  </div>
                </div>
              );
            })}
          </div>

          <label className="flex flex-col gap-2 text-sm">
            <span className="font-semibold">
              Anything we should know <span className="font-normal text-muted">(optional)</span>
            </span>
            <input
              name="note"
              maxLength={500}
              placeholder={sellsRetail ? "Dropping these off Friday" : ""}
              className="rounded-xl border border-border bg-transparent px-3 py-2 text-sm outline-none focus:border-border-strong"
            />
          </label>

          {over && (
            <p className="text-flame-ink text-xs">
              That is more than {MAX_ADDED_PER_LINE} of one option. Split it, or email us.
            </p>
          )}

          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted">
              {total > 0 ? `Adding ${total} in total` : "Nothing added yet"}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="rounded-full px-4 py-2 text-xs font-semibold tracking-wide text-muted uppercase hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={total === 0 || over}
                className="bg-tier-icon text-foreground rounded-full px-5 py-2 text-xs font-semibold tracking-wide uppercase disabled:opacity-40"
              >
                {sellsRetail ? "Tell us" : "Add them"}
              </button>
            </div>
          </div>
        </form>
      </dialog>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[0.6rem] font-semibold tracking-wide text-muted uppercase">
        {label}
      </span>
      {children}
    </label>
  );
}

function Sign({ children }: { children: React.ReactNode }) {
  return <span className="pb-1.5 text-sm text-muted">{children}</span>;
}
