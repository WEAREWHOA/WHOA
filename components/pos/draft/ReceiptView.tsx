"use client";

import { useState } from "react";

import { formatMoney } from "@/lib/pos/money";
import { DEMO_LOCATION } from "@/lib/pos/demo";
import type { PosOrder } from "@/lib/pos/types";

/**
 * The receipt, and what to do with it.
 *
 * SHOWN AS A RECEIPT, not as a summary panel. A cashier reading this
 * back to a customer, and a customer glancing at it, both want the
 * shape they already know: items, then what came off, then tax, then
 * the total, then how it was paid. Monospaced and narrow for the same
 * reason, because that is what will come out of the printer.
 *
 * The delivery buttons do nothing here. Emailing and texting a receipt
 * is a Square call on a real order, and faking a confirmation would be
 * the one lie in a showcase that is otherwise honest about itself.
 */
export default function ReceiptView({
  order,
  cashierName,
  onClose,
}: {
  order: PosOrder;
  cashierName: string | null;
  onClose: () => void;
}) {
  const [sent, setSent] = useState<string | null>(null);
  const change = order.tenders.reduce((n, t) => n + (t.changeBackCents ?? 0), 0);

  return (
    <div className="bg-surface fixed inset-0 z-50 flex flex-col">
      <header className="border-border flex shrink-0 items-center justify-between border-b px-4 py-3">
        <span className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">Receipt</span>
        <button type="button" onClick={onClose} className="text-sm text-muted hover:text-foreground">
          Done ✕
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto w-full max-w-sm">
          {change > 0 && (
            <div className="border-flame-2/40 bg-flame-2/10 mb-5 rounded-xl border px-4 py-3 text-center">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">Change due</p>
              <p className="font-display text-flame-ink mt-1 text-4xl">{formatMoney(change)}</p>
            </div>
          )}

          <div className="card-surface font-mono-code rounded-xl p-5 text-xs leading-relaxed">
            <p className="text-center text-sm font-bold tracking-widest">WHOA</p>
            <p className="text-center text-muted">{DEMO_LOCATION}</p>
            <p className="mt-1 text-center text-muted">
              {new Date(order.createdAt).toLocaleString()}
            </p>
            <p className="text-center text-muted">
              {order.receiptNumber}
              {cashierName ? ` · ${cashierName}` : ""}
            </p>

            <Rule />

            {order.priced.lines.map((line) => (
              <div key={line.uid}>
                <Pair
                  left={`${line.quantity} × ${line.name}${line.variationName ? ` ${line.variationName}` : ""}`}
                  right={formatMoney(line.grossCents)}
                />
                {line.discountBreakdown.map((d) => (
                  <Pair key={d.uid} left={`   ${d.name}`} right={`−${formatMoney(d.amountCents)}`} muted />
                ))}
              </div>
            ))}

            <Rule />

            <Pair left="Subtotal" right={formatMoney(order.priced.grossSalesCents)} />
            {order.priced.totalDiscountCents > 0 && (
              <Pair left="Discounts" right={`−${formatMoney(order.priced.totalDiscountCents)}`} />
            )}
            {order.priced.serviceChargeLines.map((c) => (
              <Pair key={c.id} left={c.name} right={formatMoney(c.amountCents)} />
            ))}
            {order.priced.taxLines.map((t) => (
              <Pair key={t.taxId} left={`${t.name} ${t.percent}%`} right={formatMoney(t.amountCents)} />
            ))}
            {order.priced.tipCents > 0 && (
              <Pair left="Tip" right={formatMoney(order.priced.tipCents)} />
            )}
            {order.priced.totalInclusiveTaxCents > 0 && (
              <Pair
                left="Tax included in prices"
                right={formatMoney(order.priced.totalInclusiveTaxCents)}
                muted
              />
            )}

            <Rule />
            <Pair left="TOTAL" right={formatMoney(order.priced.totalCents)} bold />

            <Rule />
            {order.tenders.map((t) => (
              <div key={t.id}>
                <Pair
                  left={
                    t.type === "CARD"
                      ? `${t.cardBrand ?? "Card"} ···· ${t.cardLast4 ?? ""}`
                      : t.type === "CASH"
                        ? "Cash"
                        : t.type === "SQUARE_GIFT_CARD"
                          ? "Gift card"
                          : (t.externalType ?? "Other")
                  }
                  right={formatMoney(t.amountCents + t.tipCents)}
                />
                {t.type === "CASH" && (
                  <>
                    <Pair left="   Tendered" right={formatMoney(t.buyerSuppliedCents ?? 0)} muted />
                    <Pair left="   Change" right={formatMoney(t.changeBackCents ?? 0)} muted />
                  </>
                )}
              </div>
            ))}

            <Rule />
            <p className="text-center text-muted">Thanks for shopping local.</p>
            <p className="text-center text-muted">wearewhoa.art</p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2">
            {["Email", "Text", "Print", "No receipt"].map((label) => (
              <button
                key={label}
                type="button"
                onClick={() =>
                  setSent(
                    label === "No receipt"
                      ? null
                      : `${label} is not wired up in the showcase. On the real register this is a Square call on the order.`,
                  )
                }
                className="border-border-strong rounded-xl border px-4 py-3 text-sm font-semibold hover:border-flame-2/60"
              >
                {label}
              </button>
            ))}
          </div>

          {sent && <p className="mt-3 text-center text-xs text-muted">{sent}</p>}

          <button
            type="button"
            onClick={onClose}
            className="btn-flame mt-4 w-full rounded-xl py-3.5 text-sm font-bold"
          >
            New sale
          </button>
        </div>
      </div>
    </div>
  );
}

function Pair({
  left,
  right,
  muted,
  bold,
}: {
  left: string;
  right: string;
  muted?: boolean;
  bold?: boolean;
}) {
  return (
    <div className={`flex justify-between gap-3 ${muted ? "text-muted" : ""} ${bold ? "font-bold" : ""}`}>
      <span className="min-w-0 truncate">{left}</span>
      <span className="shrink-0">{right}</span>
    </div>
  );
}

/**
 * A dashed border rather than a row of hyphens.
 *
 * `"-".repeat(60)` is the obvious way to draw a till-roll rule and it
 * wraps onto a second line the moment the paper is narrower than sixty
 * characters, which on a phone it always is. A border is the same
 * picture at any width.
 */
function Rule() {
  return <div className="border-border my-2 border-t border-dashed" />;
}
