"use client";

import { useState } from "react";

import type { EditableVariation } from "@/lib/productStore";

/**
 * The rows that are actually bought, priced and counted.
 *
 * A shirt has no price and no SKU; a medium black shirt does. So this
 * is where the money and the stock live, and the product above it is
 * just a name and some photographs.
 *
 * THE ORDER IS EDITABLE AND THAT IS THE POINT. A size run reads S, M,
 * L, XL. Sorted by name it reads L, M, S, XL, which is nobody's idea of
 * a size dropdown, so `position` is stored and these arrows are how
 * somebody sets it.
 *
 * REMOVING AN EXISTING ONE IS NOT DONE HERE. A variation id is what
 * every cart line, order line, QR label and stock row is keyed on, and
 * a form that silently drops one cannot be told apart from a form that
 * failed to send it. So a saved variation gets a Remove button that
 * posts to its own action, and only an unsaved row can simply be taken
 * off the page.
 */

interface Props {
  /** The product id, for the removal form. Empty on a new product. */
  productId: string;
  initial: EditableVariation[];
  /** The id of the action that removes a saved variation. */
  removeFormId: string;
}

interface Row extends EditableVariation {
  /** Stable across re-orders, unlike an index. */
  key: string;
}

let nextKey = 0;

function toRow(variation: EditableVariation): Row {
  nextKey += 1;
  return { ...variation, key: variation.id ?? `new-${nextKey}` };
}

export default function ProductVariations({ productId, initial, removeFormId }: Props) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial.length > 0
      ? initial.map(toRow)
      : // A product that only comes one way still needs a variation,
        // because a variation is what has the price. Pre-named so
        // nobody has to work out what to type.
        [toRow({ name: "Default", priceCents: 0, sku: null, quantity: 0 })],
  );

  function update(key: string, patch: Partial<Row>) {
    setRows((held) => held.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= rows.length) return;
    setRows((held) => {
      const next = [...held];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      {rows.map((row, i) => (
        <div key={row.key} className="rounded-lg border border-border p-3">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <label className="block">
              <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
                Option
              </span>
              <input
                type="text"
                name="variationName"
                defaultValue={row.name}
                placeholder="Medium, Black, Default…"
                className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
                required
              />
              {/* Empty for a new row, which is how the server tells a
                  new variation from an existing one. */}
              <input type="hidden" name="variationId" value={row.id ?? ""} />
              {/* ALWAYS POSTED, which is what makes the tracked
                  checkbox below readable. See readVariations: an
                  unticked checkbox posts nothing at all, so the ticks
                  cannot be read as a positional list. The checkbox
                  posts this key as its value instead. */}
              <input type="hidden" name="variationKey" value={row.key} />
            </label>

            <label className="block">
              <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
                Price
              </span>
              <input
                type="text"
                inputMode="decimal"
                name="variationPrice"
                defaultValue={(row.priceCents / 100).toFixed(2)}
                className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
                SKU
              </span>
              <input
                type="text"
                name="variationSku"
                defaultValue={row.sku ?? ""}
                placeholder="Optional"
                className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 font-mono text-sm"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-4">
            {/* COUNTED OR NOT, which is not the same question as how
                many. An untracked variation reads as available for ever
                (lib/stock.ts), which is what a made-to-order piece
                wants; zero means sold out. Conflating the two either
                delists real work or oversells it. */}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="variationTracked"
                // The row's key rather than "on": the server reads the
                // ticks as a set of keys, because an unticked box posts
                // nothing and a positional read would invert the
                // answers. See readVariations.
                value={row.key}
                checked={row.quantity !== null}
                onChange={(e) => update(row.key, { quantity: e.target.checked ? 0 : null })}
                className="h-4 w-4"
              />
              Count this one
            </label>

            <label className="block">
              <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted">
                On the shelf
              </span>
              {/* READ-ONLY, NEVER DISABLED. A disabled input posts
                  nothing, which would shift every later row's quantity
                  onto the wrong variation the moment one was untracked:
                  the same positional trap as the checkbox above, and
                  this one reprices nothing but miscounts everything. */}
              <input
                type="number"
                min={0}
                step={1}
                name="variationQuantity"
                value={row.quantity ?? 0}
                readOnly={row.quantity === null}
                onChange={(e) =>
                  update(row.key, { quantity: Math.max(0, Math.round(Number(e.target.value) || 0)) })
                }
                aria-disabled={row.quantity === null}
                className={`mt-1 w-28 rounded-lg border border-border bg-transparent px-3 py-2 text-sm ${
                  row.quantity === null ? "opacity-40" : ""
                }`}
              />
            </label>

            <div className="ml-auto flex gap-1">
              <button
                type="button"
                onClick={() => move(i, i - 1)}
                disabled={i === 0}
                aria-label={`Move ${row.name || "this option"} up`}
                className="rounded border border-border px-2 py-1 text-xs disabled:opacity-40"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => move(i, i + 1)}
                disabled={i === rows.length - 1}
                aria-label={`Move ${row.name || "this option"} down`}
                className="rounded border border-border px-2 py-1 text-xs disabled:opacity-40"
              >
                ↓
              </button>

              {row.id ? (
                // A saved variation. Its own form, its own action, and
                // a confirmation: this id is on order lines and labels.
                <button
                  type="submit"
                  form={removeFormId}
                  name="variationId"
                  value={row.id}
                  formNoValidate
                  onClick={(e) => {
                    if (!confirm(`Remove "${row.name}"? Its sales history is kept.`)) {
                      e.preventDefault();
                    }
                  }}
                  className="border-flame-1/40 text-flame-ink rounded border px-2 py-1 text-xs"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setRows((held) => held.filter((r) => r.key !== row.key))}
                  disabled={rows.length === 1}
                  className="rounded border border-border px-2 py-1 text-xs disabled:opacity-40"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      ))}

      <div>
        <button
          type="button"
          onClick={() =>
            setRows((held) => [...held, toRow({ name: "", priceCents: 0, sku: null, quantity: 0 })])
          }
          className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase"
        >
          Add an option
        </button>
        {productId === "" && (
          <p className="mt-2 text-xs text-muted">
            Sizes, colours, anything that has its own price or its own count.
          </p>
        )}
      </div>
    </div>
  );
}
