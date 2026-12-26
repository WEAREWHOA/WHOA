"use client";

import { useMemo, useState } from "react";

import { DEMO_CATEGORIES } from "@/lib/pos/demo";
import { formatMoney } from "@/lib/pos/money";
import type { PosItem, PosVariation } from "@/lib/pos/types";
import ScanInput from "./ScanInput";
import type { PosDraft } from "./usePosDraft";

/**
 * The register: what is for sale on the left, what they are buying on
 * the right.
 *
 * THE LAYOUT IS THE FEATURE. A cashier works this with one hand while
 * talking to somebody, so the grid is big-target, the basket never
 * scrolls out of view, and the total and the Charge button are pinned
 * where the thumb already is. On a phone the two panes stack and the
 * basket becomes a sheet, because a 390px register that shows six
 * items and no total is a till nobody can use at a market stall.
 */
export default function RegisterScreen({ pos, onCharge }: { pos: PosDraft; onCharge: () => void }) {
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showBasket, setShowBasket] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pos.items.filter((item) => {
      if (category && item.categoryId !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.variations.some((v) => (v.sku ?? "").toLowerCase().includes(q))
      );
    });
  }, [pos.items, category, query]);

  const lineCount = pos.ticket.lines.reduce((n, l) => n + l.quantity, 0);

  function choose(item: PosItem) {
    // One variation is not a choice, so it goes straight in. Four sizes
    // is a choice, and asking is faster than undoing.
    if (item.variations.length === 1) {
      pos.add(item, item.variations[0]);
      return;
    }
    setExpanded((id) => (id === item.id ? null : item.id));
  }

  function chooseVariation(item: PosItem, variation: PosVariation) {
    pos.add(item, variation);
    setExpanded(null);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* --- the catalog ------------------------------------------- */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-border flex shrink-0 flex-wrap items-center gap-2 border-b p-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the catalogue"
            className="border-border-strong bg-surface-raised min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
          />
          <button
            type="button"
            onClick={() => setCustomOpen(true)}
            className="border-border-strong shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold tracking-wide uppercase hover:border-flame-2/60"
          >
            Custom
          </button>
        </div>

        {/* Scanning is its own thing, not the search box. A search box
            that also takes scans has to guess which it is being given,
            and a wedge scanner needs nothing focused at all. */}
        <div className="border-border shrink-0 border-b p-3">
          <ScanInput onScan={pos.scan} feedback={pos.lastScan} compact />
        </div>

        <div className="border-border flex shrink-0 gap-2 overflow-x-auto border-b p-3">
          <CategoryChip label="All" on={category === null} onClick={() => setCategory(null)} />
          {DEMO_CATEGORIES.map((c) => (
            <CategoryChip
              key={c.id}
              label={c.name}
              on={category === c.id}
              onClick={() => setCategory(category === c.id ? null : c.id)}
            />
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {visible.map((item) => {
              const stock = item.variations.reduce<number | null>(
                (total, v) => (v.stock === null || total === null ? null : total + v.stock),
                0,
              );
              const out = stock !== null && stock <= 0;
              return (
                <div key={item.id} className="contents">
                  <button
                    type="button"
                    onClick={() => choose(item)}
                    className="card-surface relative flex aspect-[4/3] flex-col justify-between rounded-xl p-3 text-left transition-colors hover:border-flame-2/60"
                  >
                    <span
                      aria-hidden
                      className="absolute inset-x-0 top-0 h-1.5 rounded-t-xl"
                      style={{ background: item.tileColor ?? "var(--flame-2)" }}
                    />
                    <span className="mt-1 text-sm leading-tight font-semibold">{item.name}</span>
                    <span className="flex items-end justify-between gap-2">
                      <span className="text-sm">{formatMoney(item.variations[0].priceCents)}</span>
                      <span className={`text-[0.6rem] ${out ? "text-flame-ink" : "text-muted"}`}>
                        {stock === null ? "Untracked" : out ? "None left" : `${stock} left`}
                      </span>
                    </span>
                  </button>

                  {expanded === item.id && (
                    <div className="col-span-2 sm:col-span-3 xl:col-span-4">
                      <div className="border-border-strong flex flex-wrap gap-2 rounded-xl border p-3">
                        <span className="w-full text-xs text-muted">{item.name} · pick a size</span>
                        {item.variations.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            disabled={v.stock !== null && v.stock <= 0}
                            onClick={() => chooseVariation(item, v)}
                            className="border-border-strong rounded-lg border px-4 py-2 text-sm font-semibold transition-colors enabled:hover:border-flame-2/60 disabled:opacity-35"
                          >
                            {v.name}
                            <span className="ml-2 text-xs text-muted">
                              {v.stock === null ? "" : v.stock <= 0 ? "none" : v.stock}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {visible.length === 0 && (
            <p className="mt-8 text-center text-sm text-muted">Nothing matches that.</p>
          )}
        </div>
      </div>

      {/* --- the basket --------------------------------------------- */}
      <aside
        className={`border-border bg-surface flex w-full shrink-0 flex-col border-t lg:w-[23rem] lg:border-t-0 lg:border-l ${
          showBasket ? "fixed inset-0 z-30 lg:static" : "hidden lg:flex"
        }`}
      >
        <BasketPanel pos={pos} onClose={() => setShowBasket(false)} onCharge={onCharge} />
      </aside>

      {/* On a phone the basket is a sheet, and this is the handle. */}
      {!showBasket && (
        <button
          type="button"
          onClick={() => setShowBasket(true)}
          className="btn-flame fixed inset-x-3 bottom-20 z-20 flex items-center justify-between rounded-full px-5 py-3 text-sm font-bold lg:hidden"
        >
          <span>
            {lineCount} item{lineCount === 1 ? "" : "s"}
          </span>
          <span>{formatMoney(pos.priced.totalCents)}</span>
        </button>
      )}

      {customOpen && (
        <CustomAmountDialog
          onClose={() => setCustomOpen(false)}
          onAdd={(cents, name) => {
            pos.addCustom(cents, name);
            setCustomOpen(false);
          }}
        />
      )}
    </div>
  );
}

function CategoryChip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold tracking-wide uppercase transition-colors ${
        on ? "border-flame-2 bg-flame-2/15 text-flame-ink" : "border-border-strong text-muted hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function BasketPanel({
  pos,
  onClose,
  onCharge,
}: {
  pos: PosDraft;
  onClose: () => void;
  onCharge: () => void;
}) {
  const [showDiscounts, setShowDiscounts] = useState(false);
  const [parkName, setParkName] = useState("");
  const [parking, setParking] = useState(false);
  const { priced, ticket } = pos;
  const empty = ticket.lines.length === 0;

  return (
    <>
      <div className="border-border flex shrink-0 items-center justify-between border-b px-4 py-3">
        <h2 className="font-display text-lg tracking-wide">Ticket</h2>
        <div className="flex items-center gap-3">
          {!empty && (
            <button
              type="button"
              onClick={pos.clear}
              className="text-xs font-semibold tracking-wide text-muted uppercase hover:text-flame-ink"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-muted lg:hidden"
            aria-label="Close ticket"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          <p className="p-6 text-center text-sm text-muted">
            Nothing on this ticket yet. Tap an item to start.
          </p>
        ) : (
          <ul className="divide-border divide-y">
            {priced.lines.map((line) => (
              <li key={line.uid} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{line.name}</p>
                  {line.variationName && <p className="text-xs text-muted">{line.variationName}</p>}
                  {line.discountBreakdown.map((d) => (
                    <p key={d.uid} className="text-flame-ink text-xs">
                      {d.name} −{formatMoney(d.amountCents)}
                    </p>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <QtyButton label="−" onClick={() => pos.setQty(line.uid, line.quantity - 1)} />
                  <span className="w-6 text-center text-sm font-semibold">{line.quantity}</span>
                  <QtyButton label="+" onClick={() => pos.setQty(line.uid, line.quantity + 1)} />
                </div>
                <div className="w-16 shrink-0 text-right">
                  <p className="text-sm font-semibold">
                    {formatMoney(line.grossCents - line.discountCents)}
                  </p>
                  <button
                    type="button"
                    onClick={() => pos.remove(line.uid)}
                    className="text-[0.6rem] tracking-wide text-muted uppercase hover:text-flame-ink"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {!empty && (
          <div className="border-border space-y-2 border-t px-4 py-3 text-sm">
            <Row label="Subtotal" value={formatMoney(priced.grossSalesCents)} />
            {priced.discountLines.map((d) => (
              <Row
                key={d.uid}
                label={d.name}
                value={`−${formatMoney(d.amountCents)}`}
                tone="flame"
                onRemove={ticket.discounts.some((x) => x.uid === d.uid) ? () => pos.undiscount(d.uid) : undefined}
              />
            ))}
            {priced.serviceChargeLines.map((c) => (
              <Row key={c.id} label={c.name} value={formatMoney(c.amountCents)} />
            ))}
            {priced.taxLines.map((t) => (
              <Row key={t.taxId} label={`${t.name} ${t.percent}%`} value={formatMoney(t.amountCents)} />
            ))}
            {priced.totalInclusiveTaxCents > 0 && (
              <Row
                label="Tax included in price"
                value={formatMoney(priced.totalInclusiveTaxCents)}
                tone="muted"
              />
            )}
            {ticket.taxExempt && <Row label="Tax exempt" value="—" tone="muted" />}
          </div>
        )}
      </div>

      {/* --- actions ------------------------------------------------ */}
      <div className="border-border shrink-0 border-t p-3">
        {showDiscounts && (
          <div className="mb-3 space-y-2">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">Discounts</p>
            <div className="flex flex-wrap gap-2">
              {pos.discounts
                .filter((d) => d.scope === "ORDER")
                .map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => pos.discountOrder(d)}
                    className="border-border-strong rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-flame-2/60"
                  >
                    {d.name}
                  </button>
                ))}
            </div>
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">Charges</p>
            <div className="flex flex-wrap gap-2">
              {pos.serviceCharges.map((c) => {
                const on = pos.ticket.serviceCharges.some((x) => x.id === c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => pos.charge(c)}
                    aria-pressed={on}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                      on ? "border-flame-2 bg-flame-2/15 text-flame-ink" : "border-border-strong hover:border-flame-2/60"
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={pos.toggleExempt}
                aria-pressed={pos.ticket.taxExempt}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  pos.ticket.taxExempt
                    ? "border-flame-2 bg-flame-2/15 text-flame-ink"
                    : "border-border-strong hover:border-flame-2/60"
                }`}
              >
                Tax exempt
              </button>
            </div>
          </div>
        )}

        {parking ? (
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              pos.park(parkName || "Open ticket");
              setParkName("");
              setParking(false);
            }}
          >
            <input
              autoFocus
              value={parkName}
              onChange={(e) => setParkName(e.target.value)}
              placeholder="Name this ticket"
              className="border-border-strong bg-surface-raised min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
            />
            <button type="submit" className="btn-flame rounded-lg px-4 py-2 text-xs font-bold uppercase">
              Park
            </button>
          </form>
        ) : null}

        <div className="mb-3 flex gap-2">
          <SmallAction label="Discount" onClick={() => setShowDiscounts((v) => !v)} disabled={empty} />
          <SmallAction label="Park" onClick={() => setParking((v) => !v)} disabled={empty} />
          <SmallAction
            label={pos.parked.length > 0 ? `Open (${pos.parked.length})` : "Open"}
            onClick={() => pos.setScreen("orders")}
            disabled={pos.parked.length === 0}
          />
        </div>

        {/* The one button the whole screen is arranged around. */}
        <button
          type="button"
          disabled={empty}
          onClick={onCharge}
          className="btn-flame flex w-full items-center justify-between rounded-xl px-5 py-4 text-base font-bold disabled:opacity-40"
        >
          <span>Charge</span>
          <span>{formatMoney(priced.totalCents)}</span>
        </button>
      </div>
    </>
  );
}

function QtyButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border-border-strong flex h-7 w-7 items-center justify-center rounded-lg border text-sm font-bold hover:border-flame-2/60"
    >
      {label}
    </button>
  );
}

function SmallAction({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="border-border-strong flex-1 rounded-lg border px-2 py-2 text-xs font-semibold tracking-wide uppercase enabled:hover:border-flame-2/60 disabled:opacity-35"
    >
      {label}
    </button>
  );
}

function Row({
  label,
  value,
  tone,
  onRemove,
}: {
  label: string;
  value: string;
  tone?: "flame" | "muted";
  onRemove?: () => void;
}) {
  return (
    <div
      className={`flex justify-between ${tone === "flame" ? "text-flame-ink" : tone === "muted" ? "text-muted" : ""}`}
    >
      <span className="flex items-center gap-2">
        {label}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="text-[0.6rem] tracking-wide text-muted uppercase hover:text-flame-ink"
          >
            remove
          </button>
        )}
      </span>
      <span>{value}</span>
    </div>
  );
}

function CustomAmountDialog({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (cents: number, name?: string) => void;
}) {
  const [raw, setRaw] = useState("");
  const [name, setName] = useState("");
  const cents = Number.parseInt(raw || "0", 10);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="card-surface w-full max-w-sm rounded-2xl p-5">
        <h3 className="font-display text-xl tracking-wide">Custom amount</h3>
        <p className="mt-1 text-sm text-muted">For anything not in the catalog yet.</p>

        <p className="font-display mt-4 text-center text-4xl">{formatMoney(cents)}</p>

        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="What is it? (optional)"
          className="border-border-strong bg-surface-raised mt-4 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
        />

        <div className="mt-4 grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "←"].map((key) => (
            <button
              key={key}
              type="button"
              onClick={() =>
                setRaw((r) => (key === "←" ? r.slice(0, -1) : (r + key).replace(/^0+(?=\d)/, "").slice(0, 7)))
              }
              className="card-surface rounded-xl py-3 text-lg font-semibold hover:border-flame-2/50"
            >
              {key}
            </button>
          ))}
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="border-border-strong flex-1 rounded-full border px-4 py-2.5 text-xs font-semibold tracking-wide uppercase"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={cents <= 0}
            onClick={() => onAdd(cents, name.trim() || undefined)}
            className="btn-flame flex-1 rounded-full px-4 py-2.5 text-xs font-bold tracking-wide uppercase disabled:opacity-40"
          >
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
