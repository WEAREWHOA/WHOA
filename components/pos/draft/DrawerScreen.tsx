"use client";

import { useState } from "react";

import { COUNT_DENOMINATIONS, countSheetTotal } from "@/lib/pos/drawer";
import { formatMoney } from "@/lib/pos/money";
import type { PosDraft } from "./usePosDraft";

/**
 * The cash drawer, and whether it balances.
 *
 * COUNTED BY DENOMINATION, not as one typed number. Asking somebody at
 * the end of a shift for a single total is asking them to do mental
 * arithmetic while tired and holding a stack of notes; the count sheet
 * does the sum and leaves them only the counting.
 *
 * The expected figure is deliberately NOT shown while counting. Seeing
 * the number you are supposed to reach is how a count stops being a
 * count. It appears once the drawer is closed, with the difference
 * beside it.
 */
export default function DrawerScreen({ pos }: { pos: PosDraft }) {
  const { shift, totals } = pos;
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [paidKind, setPaidKind] = useState<"PAID_IN" | "PAID_OUT">("PAID_OUT");
  const [paidAmount, setPaidAmount] = useState("");
  const [paidWhy, setPaidWhy] = useState("");

  const counted = countSheetTotal(counts);
  const closed = shift.state === "CLOSED";

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <h2 className="font-display text-xl tracking-wide">Cash drawer</h2>
      <p className="mt-1 text-sm text-muted">
        Opened {new Date(shift.openedAt).toLocaleString()} with {formatMoney(shift.openingCents)}.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Opening float" value={formatMoney(totals.openingCents)} />
        <Stat label="Cash sales" value={formatMoney(totals.cashSalesCents)} />
        <Stat label="Cash refunds" value={`−${formatMoney(totals.cashRefundsCents)}`} />
        <Stat label="Paid in / out" value={`${formatMoney(totals.paidInCents)} / ${formatMoney(totals.paidOutCents)}`} />
      </div>

      {closed ? (
        <div className="card-surface mt-4 rounded-xl p-4">
          <h3 className="text-sm font-semibold">Closed</h3>
          <dl className="mt-2 space-y-1 text-sm">
            <Row label="Expected in drawer" value={formatMoney(totals.expectedCents)} />
            <Row label="Counted" value={formatMoney(totals.countedCents ?? 0)} />
            <Row
              label={
                (totals.differenceCents ?? 0) === 0
                  ? "Balanced"
                  : (totals.differenceCents ?? 0) > 0
                    ? "Over"
                    : "Short"
              }
              value={formatMoney(Math.abs(totals.differenceCents ?? 0))}
              tone={(totals.differenceCents ?? 0) === 0 ? "ok" : "warn"}
              strong
            />
          </dl>
          {shift.note && <p className="mt-2 text-sm text-muted">{shift.note}</p>}
          <button
            type="button"
            onClick={pos.reopenShift}
            className="border-border-strong mt-4 rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase hover:border-flame-2/60"
          >
            Start a new drawer
          </button>
        </div>
      ) : (
        <>
          {/* --- paid in / paid out ------------------------------- */}
          <div className="card-surface mt-4 rounded-xl p-4">
            <h3 className="text-sm font-semibold">Move cash</h3>
            <p className="mt-1 text-xs text-muted">
              A change run in, the window cleaner out. Both have to be recorded or the drawer will
              not balance.
            </p>
            <div className="mt-3 flex gap-2">
              {(["PAID_IN", "PAID_OUT"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setPaidKind(kind)}
                  aria-pressed={paidKind === kind}
                  className={`flex-1 rounded-lg border py-2 text-xs font-semibold tracking-wide uppercase ${
                    paidKind === kind
                      ? "border-flame-2 bg-flame-2/15 text-flame-ink"
                      : "border-border-strong"
                  }`}
                >
                  {kind === "PAID_IN" ? "Paid in" : "Paid out"}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                inputMode="numeric"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value.replace(/\D/g, "").slice(0, 7))}
                placeholder="Amount in cents"
                className="border-border-strong bg-surface-raised w-36 rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
              />
              <input
                value={paidWhy}
                onChange={(e) => setPaidWhy(e.target.value)}
                placeholder="What for?"
                className="border-border-strong bg-surface-raised min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
              />
              <button
                type="button"
                disabled={!paidAmount || Number(paidAmount) <= 0}
                onClick={() => {
                  pos.drawerEvent(paidKind, Number(paidAmount), paidWhy || "Not stated");
                  setPaidAmount("");
                  setPaidWhy("");
                }}
                className="btn-flame shrink-0 rounded-lg px-4 py-2 text-xs font-bold uppercase disabled:opacity-40"
              >
                Record
              </button>
            </div>
            <button
              type="button"
              onClick={() => pos.drawerEvent("NO_SALE", 0, "Opened without a sale")}
              className="border-border-strong mt-2 w-full rounded-lg border py-2 text-xs font-semibold tracking-wide uppercase hover:border-flame-2/60"
            >
              No sale · open the drawer
            </button>
          </div>

          {/* --- the count sheet ----------------------------------- */}
          <div className="card-surface mt-4 rounded-xl p-4">
            <h3 className="text-sm font-semibold">Count the drawer</h3>
            <p className="mt-1 text-xs text-muted">
              The expected figure is hidden until you close, so the count is a count.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {COUNT_DENOMINATIONS.map((d) => (
                <label key={d.cents} className="text-xs text-muted">
                  {d.label}
                  <input
                    inputMode="numeric"
                    value={counts[String(d.cents)] ?? ""}
                    onChange={(e) =>
                      setCounts((c) => ({
                        ...c,
                        [String(d.cents)]: Number(e.target.value.replace(/\D/g, "").slice(0, 4) || 0),
                      }))
                    }
                    className="border-border-strong bg-surface-raised mt-1 w-full rounded-lg border px-2 py-2 text-center text-sm outline-none focus:border-flame-2"
                  />
                </label>
              ))}
            </div>
            <p className="font-display mt-3 text-center text-3xl">{formatMoney(counted)}</p>

            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Anything worth noting"
              className="border-border-strong bg-surface-raised mt-3 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
            />

            <button
              type="button"
              disabled={counted <= 0}
              onClick={() => pos.closeShift(counted, note.trim() || null)}
              className="btn-flame mt-3 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-40"
            >
              Close drawer with {formatMoney(counted)}
            </button>
          </div>
        </>
      )}

      {/* --- the audit trail ------------------------------------- */}
      <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">
        Drawer activity
      </h3>
      <ul className="border-border mt-2 divide-y divide-border overflow-hidden rounded-xl border">
        {[...shift.events].reverse().map((e) => (
          <li key={e.id} className="bg-surface flex items-center gap-3 p-3 text-sm">
            <span className="w-24 shrink-0 text-[0.65rem] font-semibold tracking-wide text-muted uppercase">
              {e.type.replace(/_/g, " ")}
            </span>
            <span className="min-w-0 flex-1 truncate">{e.description}</span>
            <span className="shrink-0">{e.amountCents === 0 ? "—" : formatMoney(e.amountCents)}</span>
          </li>
        ))}
      </ul>
      {totals.noSaleCount > 0 && (
        <p className="mt-2 text-xs text-muted">
          {totals.noSaleCount} no-sale{totals.noSaleCount === 1 ? "" : "s"} this shift. Worth a look
          if that climbs.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-surface rounded-xl p-3">
      <p className="text-[0.65rem] font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className="font-display mt-1 text-lg tracking-wide">{value}</p>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: "ok" | "warn";
}) {
  return (
    <div
      className={`flex justify-between ${strong ? "border-border border-t pt-1 font-semibold" : ""} ${
        tone === "ok" ? "text-ok-ink" : tone === "warn" ? "text-flame-ink" : ""
      }`}
    >
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
