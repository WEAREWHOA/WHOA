"use client";

import { useState } from "react";

import { formatMoney } from "@/lib/pos/money";
import {
  balanceCents,
  cashTender,
  changeBreakdown,
  exactTender,
  paidCents,
  quickCashOptions,
  splitEvenly,
  tipOptions,
} from "@/lib/pos/tenders";
import type { PosOrder, Tender, TenderType } from "@/lib/pos/types";
import type { PosDraft } from "./usePosDraft";

/**
 * Taking the money.
 *
 * BUILT AROUND SPLIT PAYMENT FROM THE START, because that is what a
 * counter actually sees: a gift card that does not cover it, two
 * friends paying half, a card that declines after $20 has already gone
 * on cash. A screen that assumes one payment has to be rebuilt the
 * first time somebody asks, so this one keeps a list of tenders and a
 * running balance, and a single card payment is a list of one.
 *
 * THE BALANCE IS ALWAYS ON SCREEN. There is exactly one number a
 * cashier needs mid-transaction and it is "how much is still owed".
 * Everything else here is secondary to keeping that visible and
 * correct.
 *
 * The card leg is simulated. There is no Square Terminal on the other
 * end of a showcase, so "Card" waits a beat and approves, which is
 * enough to demonstrate the flow. The real one swaps this for a
 * Terminal checkout (terminal.checkouts.create) or the Web Payments
 * SDK and changes nothing else on this screen.
 */
export default function PaymentSheet({
  pos,
  onDone,
}: {
  pos: PosDraft;
  /**
   * Handed the finished order, rather than the caller reading it back
   * off the store.
   *
   * It has to be passed, not fetched: completeSale sets state, and
   * state set in this handler is not readable from the same handler.
   * Reading `pos.lastOrder` here got the previous value, which on the
   * first sale of the session is null, and the receipt simply never
   * appeared.
   */
  onDone: (completed?: PosOrder) => void;
}) {
  const [tenders, setTenders] = useState<Tender[]>([]);
  const [mode, setMode] = useState<"choose" | "cash" | "card" | "split">("choose");
  const [cardState, setCardState] = useState<"idle" | "waiting" | "approved">("idle");
  const [cashRaw, setCashRaw] = useState("");
  const [splitWays, setSplitWays] = useState(2);

  const orderTotal = pos.priced.totalCents;
  const state = { totalCents: orderTotal, tenders };
  const owed = balanceCents(state);
  const paid = paidCents(state);
  const settled = owed === 0;

  // Not memoized. Both are a handful of arithmetic over a number that
  // changes with every tender anyway, and wrapping them made the React
  // Compiler bail out of optimizing the whole component: a worse trade
  // than the multiplication it was saving.
  const tips = tipOptions(pos.priced.netSalesCents);
  const quick = quickCashOptions(owed);
  const cashGiven = Number.parseInt(cashRaw || "0", 10);

  function addTender(tender: Tender) {
    setTenders((list) => [...list, tender]);
    setMode("choose");
    setCashRaw("");
    setCardState("idle");
  }

  function takeCash(amount: number) {
    const { tender } = cashTender(state, amount, new Date().toISOString(), {
      teamMemberId: pos.cashierId,
    });
    addTender(tender);
  }

  function takeCard(amount: number) {
    setCardState("waiting");
    // A beat, so the simulated reader reads like a reader rather than
    // an instant that nobody believes.
    window.setTimeout(() => {
      setCardState("approved");
      window.setTimeout(() => {
        addTender(
          exactTender(state, "CARD", amount, new Date().toISOString(), {
            cardBrand: "VISA",
            cardLast4: "4242",
            entryMethod: "CONTACTLESS",
            teamMemberId: pos.cashierId,
            tipCents: pos.tipCents,
          }),
        );
        pos.setTipCents(0);
      }, 550);
    }, 900);
  }

  function takeOther(type: TenderType, label: string) {
    addTender(
      exactTender(state, type, owed, new Date().toISOString(), {
        externalType: label,
        teamMemberId: pos.cashierId,
        ...(type === "SQUARE_GIFT_CARD" ? { giftCardLast4: "8891" } : {}),
      }),
    );
  }

  const lastCash = [...tenders].reverse().find((t) => t.type === "CASH" && (t.changeBackCents ?? 0) > 0);

  return (
    <div className="bg-surface fixed inset-0 z-40 flex flex-col">
      <header className="border-border flex shrink-0 items-center justify-between border-b px-4 py-3">
        {/* Wrapped, not passed: onDone takes the finished order, and a
            click handler would hand it a MouseEvent. */}
        <button
          type="button"
          onClick={() => onDone()}
          className="text-sm text-muted hover:text-foreground"
        >
          ← Back to ticket
        </button>
        <span className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">Payment</span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-md px-5 py-6">
          {/* The number that matters, as big as it deserves. */}
          <p className="text-center text-xs font-semibold tracking-[0.2em] text-muted uppercase">
            {settled ? "Paid in full" : tenders.length > 0 ? "Still owed" : "Total due"}
          </p>
          <p className="font-display mt-1 text-center text-5xl tracking-wide">
            {formatMoney(settled ? orderTotal : owed)}
          </p>
          {tenders.length > 0 && !settled && (
            <p className="mt-1 text-center text-sm text-muted">
              {formatMoney(paid)} of {formatMoney(orderTotal)} taken
            </p>
          )}

          {tenders.length > 0 && (
            <ul className="border-border mt-5 divide-y divide-border rounded-xl border">
              {tenders.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span>
                    {tenderLabel(t)}
                    {t.tipCents > 0 && (
                      <span className="text-muted"> + {formatMoney(t.tipCents)} tip</span>
                    )}
                  </span>
                  <span className="font-semibold">{formatMoney(t.amountCents)}</span>
                </li>
              ))}
            </ul>
          )}

          {lastCash && (
            <div className="border-flame-2/40 bg-flame-2/10 mt-4 rounded-xl border px-4 py-3 text-center">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">Change due</p>
              <p className="font-display text-flame-ink mt-1 text-3xl">
                {formatMoney(lastCash.changeBackCents ?? 0)}
              </p>
              <p className="mt-1 text-xs text-muted">
                {changeBreakdown(lastCash.changeBackCents ?? 0)
                  .map((c) => `${c.count} × ${formatMoney(c.denomination)}`)
                  .join("  ·  ") || "No change"}
              </p>
            </div>
          )}

          {settled ? (
            <button
              type="button"
              onClick={() => onDone(pos.completeSale(tenders))}
              className="btn-flame mt-6 w-full rounded-xl py-4 text-base font-bold"
            >
              Finish and print receipt
            </button>
          ) : mode === "choose" ? (
            <ChooseTender
              owed={owed}
              tips={tips}
              tipCents={pos.tipCents}
              onTip={pos.setTipCents}
              onCash={() => setMode("cash")}
              onCard={() => {
                setMode("card");
                takeCard(owed);
              }}
              onSplit={() => setMode("split")}
              onOther={takeOther}
            />
          ) : mode === "cash" ? (
            <CashPad
              owed={owed}
              raw={cashRaw}
              given={cashGiven}
              quick={quick}
              onKey={(k) =>
                setCashRaw((r) =>
                  k === "←" ? r.slice(0, -1) : (r + k).replace(/^0+(?=\d)/, "").slice(0, 7),
                )
              }
              onQuick={takeCash}
              onConfirm={() => takeCash(cashGiven)}
              onBack={() => {
                setMode("choose");
                setCashRaw("");
              }}
            />
          ) : mode === "card" ? (
            <CardWait state={cardState} amount={owed} onCancel={() => { setMode("choose"); setCardState("idle"); }} />
          ) : (
            <SplitPanel
              owed={owed}
              ways={splitWays}
              setWays={setSplitWays}
              onTakeShare={(amount) => {
                setMode("choose");
                takeCard(amount);
                setMode("card");
              }}
              onBack={() => setMode("choose")}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function tenderLabel(t: Tender): string {
  switch (t.type) {
    case "CASH":
      return t.buyerSuppliedCents
        ? `Cash (${formatMoney(t.buyerSuppliedCents)} given)`
        : "Cash";
    case "CARD":
      return `${t.cardBrand ?? "Card"} ···· ${t.cardLast4 ?? "____"}`;
    case "SQUARE_GIFT_CARD":
      return `Gift card ···· ${t.giftCardLast4 ?? "____"}`;
    default:
      return t.externalType ?? t.type;
  }
}

function ChooseTender({
  owed,
  tips,
  tipCents,
  onTip,
  onCash,
  onCard,
  onSplit,
  onOther,
}: {
  owed: number;
  tips: { percent: number; amountCents: number }[];
  tipCents: number;
  onTip: (cents: number) => void;
  onCash: () => void;
  onCard: () => void;
  onSplit: () => void;
  onOther: (type: TenderType, label: string) => void;
}) {
  return (
    <div className="mt-6">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Add a tip</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {tips.map((t) => (
          <button
            key={t.percent}
            type="button"
            onClick={() => onTip(tipCents === t.amountCents ? 0 : t.amountCents)}
            aria-pressed={tipCents === t.amountCents}
            className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold ${
              tipCents === t.amountCents
                ? "border-flame-2 bg-flame-2/15 text-flame-ink"
                : "border-border-strong hover:border-flame-2/60"
            }`}
          >
            {t.percent}%
            <span className="block text-xs font-normal text-muted">{formatMoney(t.amountCents)}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => onTip(0)}
          className="border-border-strong flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold hover:border-flame-2/60"
        >
          None
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">Tips are a percentage of the pre-tax total.</p>

      <p className="mt-6 text-xs font-semibold tracking-wide text-muted uppercase">Take payment</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <BigTender label="Card" sub={formatMoney(owed)} onClick={onCard} primary />
        <BigTender label="Cash" sub="Change calculated" onClick={onCash} />
        <BigTender label="Gift card" sub="Balance applied" onClick={() => onOther("SQUARE_GIFT_CARD", "Gift card")} />
        <BigTender label="Split" sub="Two or more ways" onClick={onSplit} />
      </div>

      <p className="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">Other</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {["Venmo", "Zelle", "Cash App", "House account"].map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => onOther("OTHER", label)}
            className="border-border-strong rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-flame-2/60"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function BigTender({
  label,
  sub,
  onClick,
  primary,
}: {
  label: string;
  sub: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl px-4 py-5 text-left ${
        primary ? "btn-flame" : "card-surface hover:border-flame-2/60"
      }`}
    >
      <span className="block text-base font-bold">{label}</span>
      <span className={`mt-0.5 block text-xs ${primary ? "opacity-80" : "text-muted"}`}>{sub}</span>
    </button>
  );
}

function CashPad({
  owed,
  raw,
  given,
  quick,
  onKey,
  onQuick,
  onConfirm,
  onBack,
}: {
  owed: number;
  raw: string;
  given: number;
  quick: number[];
  onKey: (key: string) => void;
  onQuick: (amount: number) => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const change = Math.max(0, given - owed);
  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-2">
        {quick.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => onQuick(amount)}
            className="border-border-strong flex-1 rounded-xl border px-3 py-3 text-sm font-semibold hover:border-flame-2/60"
          >
            {formatMoney(amount)}
            {amount === owed && <span className="block text-[0.6rem] font-normal text-muted">exact</span>}
          </button>
        ))}
      </div>

      <div className="border-border-strong mt-4 rounded-xl border p-4 text-center">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Cash given</p>
        <p className="font-display mt-1 text-4xl">{formatMoney(given)}</p>
        <p className={`mt-1 text-sm ${given >= owed ? "text-flame-ink" : "text-muted"}`}>
          {given >= owed ? `Change ${formatMoney(change)}` : `${formatMoney(owed - given)} short`}
        </p>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "←"].map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => onKey(key)}
            className="card-surface rounded-xl py-4 text-lg font-semibold hover:border-flame-2/50"
          >
            {key}
          </button>
        ))}
      </div>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onBack}
          className="border-border-strong flex-1 rounded-full border px-4 py-3 text-xs font-semibold tracking-wide uppercase"
        >
          Back
        </button>
        <button
          type="button"
          disabled={given <= 0}
          onClick={onConfirm}
          className="btn-flame flex-[2] rounded-full px-4 py-3 text-xs font-bold tracking-wide uppercase disabled:opacity-40"
        >
          Take {formatMoney(Math.min(given, owed))}
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-muted">
        {raw === "" ? "Type what they handed over, or tap an amount above." : ""}
      </p>
    </div>
  );
}

function CardWait({
  state,
  amount,
  onCancel,
}: {
  state: "idle" | "waiting" | "approved";
  amount: number;
  onCancel: () => void;
}) {
  return (
    <div className="mt-10 text-center">
      <div
        className={`mx-auto flex h-28 w-28 items-center justify-center rounded-full border-4 ${
          state === "approved" ? "border-ok-ink" : "border-flame-2 animate-pulse"
        }`}
      >
        <span className={`font-display text-2xl ${state === "approved" ? "text-ok-ink" : ""}`}>
          {state === "approved" ? "✓" : "↯"}
        </span>
      </div>
      <p className="font-display mt-5 text-2xl tracking-wide">
        {state === "approved" ? "Approved" : "Present card"}
      </p>
      <p className="mt-1 text-sm text-muted">
        {state === "approved" ? formatMoney(amount) : `Waiting for ${formatMoney(amount)} on the reader`}
      </p>
      <p className="mt-6 text-xs text-muted">
        Simulated. The real register sends this to a Square Terminal, or to the Web Payments SDK on
        a tablet, and nothing else on this screen changes.
      </p>
      {state !== "approved" && (
        <button
          type="button"
          onClick={onCancel}
          className="border-border-strong mt-6 rounded-full border px-6 py-2.5 text-xs font-semibold tracking-wide uppercase"
        >
          Cancel
        </button>
      )}
    </div>
  );
}

function SplitPanel({
  owed,
  ways,
  setWays,
  onTakeShare,
  onBack,
}: {
  owed: number;
  ways: number;
  setWays: (n: number) => void;
  onTakeShare: (amount: number) => void;
  onBack: () => void;
}) {
  const shares = splitEvenly(owed, ways);
  return (
    <div className="mt-6">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Split how many ways?</p>
      <div className="mt-2 flex gap-2">
        {[2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setWays(n)}
            aria-pressed={ways === n}
            className={`flex-1 rounded-xl border py-3 text-sm font-semibold ${
              ways === n ? "border-flame-2 bg-flame-2/15 text-flame-ink" : "border-border-strong"
            }`}
          >
            {n}
          </button>
        ))}
      </div>

      <ul className="border-border mt-4 divide-y divide-border rounded-xl border">
        {shares.map((share, i) => (
          <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm">Share {i + 1}</span>
            <span className="text-sm font-semibold">{formatMoney(share)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">
        The odd cent goes to the first share, so the parts add to exactly {formatMoney(owed)}.
      </p>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onBack}
          className="border-border-strong flex-1 rounded-full border px-4 py-3 text-xs font-semibold tracking-wide uppercase"
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => onTakeShare(shares[0])}
          className="btn-flame flex-[2] rounded-full px-4 py-3 text-xs font-bold tracking-wide uppercase"
        >
          Charge share 1 · {formatMoney(shares[0])}
        </button>
      </div>
    </div>
  );
}
