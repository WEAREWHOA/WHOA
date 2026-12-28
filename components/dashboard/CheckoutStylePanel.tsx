"use client";

import { useState } from "react";

import type { LineItemStyle } from "@/lib/checkoutOrder";

/**
 * Whether Square still needs to be holding our products in order to
 * take a payment.
 *
 * THE LAST THING TIED TO SQUARE'S CATALOGUE. Checkout sends a
 * catalogue object id per line and Square prices it, taxes included,
 * from its own copy. Ad-hoc lines send a name and a price instead,
 * which Square Orders accepts with no catalogue object at all.
 *
 * WHY THERE IS A CHECK BUTTON AND NOT JUST A SWITCH. Taxes. A
 * catalogue line brings its own; an ad-hoc line is taxed only by what
 * the order asks for. Whether that reproduces this shop's tax depends
 * on how taxes are set up in one Square account, which is not
 * something anybody can know by reading code. Getting it wrong
 * undercharges sales tax on every online order, and nothing
 * downstream would notice. So a real basket is priced both ways
 * first, with Square's own pricing engine, charging nobody.
 */

interface Priced {
  style: LineItemStyle;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  error?: string;
}

interface Check {
  style?: LineItemStyle;
  basket?: string[];
  /** The address the sample was priced to, which decides the tax. */
  pricedFor?: string;
  priced?: Priced[];
  agree?: boolean;
  error?: string;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export default function CheckoutStylePanel({ style }: { style: LineItemStyle }) {
  const [now, setNow] = useState<LineItemStyle>(style);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(false);

  async function runCheck() {
    setBusy(true);
    setCheck(null);
    try {
      const response = await fetch("/api/admin/checkout-pricing-check");
      setCheck((await response.json()) as Check);
    } catch (err) {
      console.error("Couldn't price the basket:", err);
      setCheck({ error: "Couldn't reach the shop. Nothing was changed." });
    }
    setBusy(false);
  }

  async function switchTo(next: LineItemStyle) {
    setSwitching(true);
    try {
      const response = await fetch("/api/admin/checkout-pricing-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ switch: next }),
      });
      const body = (await response.json()) as Check & { ok?: boolean };
      if (body.ok) {
        setNow(next);
        setCheck({ ...body, error: undefined });
      } else {
        setCheck(body);
      }
    } catch (err) {
      console.error("Couldn't switch checkout:", err);
      setCheck({ error: "Couldn't reach the shop. Nothing was changed." });
    }
    setSwitching(false);
  }

  return (
    <div className="mt-4 rounded-xl border border-border p-4">
      <h4 className="font-semibold">What checkout tells Square</h4>

      <p className="mt-1 text-sm">
        {now === "adhoc" ? (
          <>
            Checkout sends <span className="font-semibold">the name and the price</span>. Square
            does not need to be holding the product to take the money.
          </>
        ) : (
          <>
            Checkout sends <span className="font-semibold">Square&apos;s catalogue id</span> and
            Square prices it from its own copy. This is the last thing that needs the products to
            exist in Square.
          </>
        )}
      </p>

      <p className="mt-3 text-sm text-muted">
        Check before switching. A catalogue line brings its own tax; an ad-hoc one is taxed only by
        what the order asks for, and whether that comes to the same depends on how tax is set up in
        this Square account. The check prices a real basket both ways using Square&apos;s own
        pricing. It charges nobody and creates no order.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runCheck()}
          disabled={busy}
          className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase disabled:opacity-60"
        >
          {busy ? "PRICING…" : "PRICE A BASKET BOTH WAYS"}
        </button>

        {now === "catalog" ? (
          <button
            type="button"
            onClick={() => void switchTo("adhoc")}
            disabled={switching || !check?.agree}
            className="ba-btn disabled:opacity-40"
            title={check?.agree ? undefined : "Run the check first, and it has to agree"}
          >
            {switching ? "SWITCHING…" : "SWITCH CHECKOUT OVER"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void switchTo("catalog")}
            disabled={switching}
            className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase disabled:opacity-40"
          >
            {switching ? "SWITCHING…" : "Put it back on Square's catalogue"}
          </button>
        )}
      </div>

      {check?.error && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-3 rounded-lg border px-4 py-3 text-sm">
          {check.error}
        </p>
      )}

      {check?.priced && check.priced.length === 2 && (
        <div className="mt-3 overflow-x-auto">
          {check.basket && (
            <p className="mb-2 text-xs text-muted">
              Basket: {check.basket.join(", ")}
              {check.pricedFor ? ` · priced to ${check.pricedFor}` : ""}
            </p>
          )}
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[0.65rem] tracking-wide text-muted uppercase">
                <th className="py-1 pr-4">Priced as</th>
                <th className="py-1 pr-4">Goods</th>
                <th className="py-1 pr-4">Tax</th>
                <th className="py-1">Total</th>
              </tr>
            </thead>
            <tbody>
              {check.priced.map((row) => (
                <tr key={row.style} className="border-t border-border">
                  <td className="py-1 pr-4">
                    {row.style === "catalog" ? "Square's catalogue" : "Name and price"}
                  </td>
                  {row.error ? (
                    <td colSpan={3} className="text-flame-ink py-1">
                      {row.error}
                    </td>
                  ) : (
                    <>
                      <td className="py-1 pr-4">{money(row.subtotalCents)}</td>
                      <td className="py-1 pr-4">{money(row.taxCents)}</td>
                      <td className="py-1 font-semibold">{money(row.totalCents)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <p
            className={`mt-2 rounded-lg border px-4 py-2 text-sm ${
              check.agree
                ? "border-tier-icon bg-tier-icon/15 text-ok-ink"
                : "border-flame-1/40 bg-flame-1/10 text-flame-ink"
            }`}
          >
            {check.agree
              ? "Both ways come to the same money, tax included. Safe to switch."
              : "The two do not agree. Switching would charge customers a different amount, most likely a different tax, so it is blocked."}
          </p>
        </div>
      )}
    </div>
  );
}
