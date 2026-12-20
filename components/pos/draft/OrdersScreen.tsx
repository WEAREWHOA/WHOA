"use client";

import { useState } from "react";

import { formatMoney } from "@/lib/pos/money";
import { quoteReturn, refundableQuantity, refundedCents, wholeOrderRequest } from "@/lib/pos/returns";
import type { PosOrder } from "@/lib/pos/types";
import type { PosDraft } from "./usePosDraft";

/**
 * Everything that has been rung up, and giving it back.
 *
 * THE REFUND IS THE REASON THIS SCREEN EXISTS. Looking at a list of
 * past sales is pleasant; being able to take one apart line by line
 * with somebody standing at the counter is the job. So selecting what
 * comes back is the main interaction, the quote updates as the
 * selection changes, and the money is shown going back to the tenders
 * it came from before anybody commits to it.
 */
export default function OrdersScreen({ pos }: { pos: PosDraft }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = pos.orders.find((o) => o.id === openId) ?? null;

  if (open) return <OrderDetail pos={pos} order={open} onBack={() => setOpenId(null)} />;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      {pos.parked.length > 0 && (
        <section className="mb-6">
          <h2 className="font-display text-xl tracking-wide">Open tickets</h2>
          <p className="mt-1 text-sm text-muted">Parked mid-sale. Pick one up where it was left.</p>
          <ul className="border-border mt-3 divide-y divide-border overflow-hidden rounded-xl border">
            {pos.parked.map((t) => (
              <li key={t.id} className="bg-surface flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{t.name}</p>
                  <p className="text-xs text-muted">
                    {t.lines.reduce((n, l) => n + l.quantity, 0)} items
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    pos.resume(t.id);
                    pos.setScreen("register");
                  }}
                  className="btn-flame shrink-0 rounded-full px-4 py-2 text-xs font-bold tracking-wide uppercase"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => pos.discard(t.id)}
                  className="shrink-0 text-xs font-semibold tracking-wide text-muted uppercase hover:text-flame-ink"
                >
                  Discard
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="font-display text-xl tracking-wide">Transactions</h2>
      <p className="mt-1 text-sm text-muted">
        {pos.orders.length} sales. Tap one to reprint a receipt or refund it.
      </p>

      <ul className="border-border mt-3 divide-y divide-border overflow-hidden rounded-xl border">
        {pos.orders.map((order) => {
          const refunded = refundedCents(order);
          return (
            <li key={order.id}>
              <button
                type="button"
                onClick={() => setOpenId(order.id)}
                className="bg-surface flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-surface-raised"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {formatMoney(order.priced.totalCents)}
                    <span className="ml-2 font-mono-code text-xs font-normal text-muted">
                      {order.receiptNumber}
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted">
                    {order.ticket.lines
                      .map((l) => (l.quantity > 1 ? `${l.name} ×${l.quantity}` : l.name))
                      .join(", ")}
                  </p>
                </div>
                {refunded > 0 && (
                  <span className="text-flame-ink shrink-0 rounded-full border border-flame-1/40 px-2 py-0.5 text-[0.6rem] font-bold tracking-wide uppercase">
                    {order.state === "REFUNDED" ? "Refunded" : "Part refund"}
                  </span>
                )}
                <span className="shrink-0 text-xs text-muted">{clock(order.createdAt)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OrderDetail({
  pos,
  order,
  onBack,
}: {
  pos: PosDraft;
  order: PosOrder;
  onBack: () => void;
}) {
  const [selection, setSelection] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("Customer changed their mind");
  const [done, setDone] = useState<string | null>(null);

  const request = {
    lines: Object.entries(selection)
      .filter(([, q]) => q > 0)
      .map(([sourceLineUid, quantity]) => ({ sourceLineUid, quantity, restock: true })),
    reason,
    teamMemberId: pos.cashierId,
  };
  const quote = request.lines.length > 0 ? quoteReturn(order, request) : null;
  const alreadyRefunded = refundedCents(order);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <button type="button" onClick={onBack} className="text-sm text-muted hover:text-foreground">
        ← All transactions
      </button>

      <h2 className="font-display mt-3 text-2xl tracking-wide">
        {formatMoney(order.priced.totalCents)}
      </h2>
      <p className="font-mono-code text-xs text-muted">
        {order.receiptNumber} · {new Date(order.createdAt).toLocaleString()} ·{" "}
        {pos.team.find((t) => t.id === order.teamMemberId)?.name ?? "Unknown"}
      </p>

      {alreadyRefunded > 0 && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-3 rounded-lg border px-4 py-2 text-sm">
          {formatMoney(alreadyRefunded)} already refunded on this sale.
        </p>
      )}

      {done && (
        <p className="border-flame-2/40 bg-flame-2/10 text-flame-ink mt-3 rounded-lg border px-4 py-2 text-sm">
          {done}
        </p>
      )}

      {/* --- what was sold, and how much of it can come back ------- */}
      <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Items</h3>
      <ul className="border-border mt-2 divide-y divide-border overflow-hidden rounded-xl border">
        {order.priced.lines.map((line) => {
          const available = refundableQuantity(order, line.uid);
          const chosen = selection[line.uid] ?? 0;
          return (
            <li key={line.uid} className="bg-surface flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {line.name}
                  {line.variationName ? ` · ${line.variationName}` : ""}
                </p>
                <p className="text-xs text-muted">
                  {line.quantity} × {formatMoney(line.basePriceCents)}
                  {line.discountCents > 0 && ` · −${formatMoney(line.discountCents)}`}
                </p>
                {available === 0 && <p className="text-flame-ink text-xs">Already refunded</p>}
              </div>
              <span className="shrink-0 text-sm">{formatMoney(line.totalCents)}</span>
              {available > 0 && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setSelection((s) => ({ ...s, [line.uid]: Math.max(0, chosen - 1) }))
                    }
                    className="border-border-strong h-7 w-7 rounded-lg border text-sm font-bold"
                  >
                    −
                  </button>
                  <span className="w-5 text-center text-sm font-semibold">{chosen}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelection((s) => ({ ...s, [line.uid]: Math.min(available, chosen + 1) }))
                    }
                    className="border-border-strong h-7 w-7 rounded-lg border text-sm font-bold"
                  >
                    +
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* --- totals ------------------------------------------------- */}
      <dl className="mt-4 space-y-1 text-sm">
        <Line label="Subtotal" value={formatMoney(order.priced.grossSalesCents)} />
        {order.priced.discountLines.map((d) => (
          <Line key={d.uid} label={d.name} value={`−${formatMoney(d.amountCents)}`} />
        ))}
        {order.priced.taxLines.map((t) => (
          <Line key={t.taxId} label={t.name} value={formatMoney(t.amountCents)} />
        ))}
        {order.priced.tipCents > 0 && <Line label="Tip" value={formatMoney(order.priced.tipCents)} />}
        <Line label="Total" value={formatMoney(order.priced.totalCents)} strong />
      </dl>

      <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Paid with</h3>
      <ul className="mt-2 space-y-1 text-sm">
        {order.tenders.map((t) => (
          <li key={t.id} className="flex justify-between">
            <span>
              {t.type === "CARD"
                ? `${t.cardBrand} ···· ${t.cardLast4}`
                : t.type === "CASH"
                  ? `Cash (${formatMoney(t.buyerSuppliedCents ?? t.amountCents)} given, ${formatMoney(t.changeBackCents ?? 0)} change)`
                  : (t.externalType ?? t.type)}
            </span>
            <span>{formatMoney(t.amountCents + t.tipCents)}</span>
          </li>
        ))}
      </ul>

      {/* --- the refund -------------------------------------------- */}
      {order.state !== "REFUNDED" && (
        <div className="border-border-strong mt-6 rounded-xl border p-4">
          <h3 className="text-sm font-semibold">Refund</h3>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setSelection(
                  Object.fromEntries(
                    order.ticket.lines.map((l) => [l.uid, refundableQuantity(order, l.uid)]),
                  ),
                )
              }
              className="border-border-strong rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-flame-2/60"
            >
              Select everything
            </button>
            <button
              type="button"
              onClick={() => setSelection({})}
              className="border-border-strong rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-flame-2/60"
            >
              Clear
            </button>
          </div>

          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason"
            className="border-border-strong bg-surface-raised mt-3 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
          />

          {quote && (
            <div className="mt-3 space-y-1 text-sm">
              <Line label="Refund subtotal" value={formatMoney(quote.subtotalCents)} />
              <Line label="Tax back" value={formatMoney(quote.taxCents)} />
              <Line label="Total refund" value={formatMoney(quote.totalCents)} strong />
              {quote.tenders.map((t) => (
                <p key={t.tenderId} className="text-xs text-muted">
                  {formatMoney(t.amountCents)} back to {t.type === "CASH" ? "cash" : t.type.toLowerCase()}
                </p>
              ))}
              {quote.problems.map((p) => (
                <p key={p} className="text-flame-ink text-xs">
                  {p}
                </p>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={!quote || quote.problems.length > 0 || quote.totalCents <= 0}
            onClick={() => {
              const result = pos.refund(order.id, request);
              if (result && "committed" in result) {
                setDone(`Refunded ${formatMoney(result.totalCents)}.`);
                setSelection({});
              }
            }}
            className="btn-flame mt-4 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-40"
          >
            {quote && quote.totalCents > 0
              ? `Refund ${formatMoney(quote.totalCents)}`
              : "Pick what is coming back"}
          </button>
        </div>
      )}
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "border-border border-t pt-1 font-semibold" : ""}`}>
      <span className={strong ? "" : "text-muted"}>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export { wholeOrderRequest };
