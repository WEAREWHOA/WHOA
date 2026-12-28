import { NextResponse } from "next/server";

import { buildOrderPricing, taxLabel, type LineItemStyle } from "@/lib/checkoutOrder";
import { salesTaxFor } from "@/lib/salesTax";
import { listProducts } from "@/lib/catalog";
import { repriceFromOurCatalogue } from "@/lib/checkoutLines";
import { requirePortal } from "@/lib/portalAccess";
import { getSquare, getSquareLocationId } from "@/lib/square";
import {
  checkoutLineItemStyle,
  setCheckoutLineItemStyle,
} from "@/lib/shopSettings";
import type { CartLine } from "@/lib/types";

/**
 * Price a real basket both ways, and show the difference.
 *
 * THE QUESTION THIS ANSWERS, which cannot be answered by reading code.
 * Checkout tells Square a catalogObjectId per line and Square prices
 * it, taxes included, from its own catalogue. Stage 4 replaces that
 * with an ad-hoc line, which carries its own name and price and is
 * taxed only by what the order asks for.
 *
 * Whether `autoApplyTaxes` reproduces THIS shop's tax depends on how
 * taxes are configured in one Square account: per item, or enabled at
 * the location. Guessing wrong means undercharging sales tax on every
 * online order, which is not a bug you find in the logs. So: price a
 * basket both ways with orders.calculate, which creates nothing and
 * charges nobody, and read the two answers side by side.
 *
 * Only switch when the totals match.
 *
 * GET prices a sample basket drawn from the live catalogue. POST with
 * {"switch": "adhoc"} throws the switch, and refuses to unless the
 * totals it has just computed agree.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface Priced {
  style: LineItemStyle;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  error?: string;
}

/** A basket of real products, so the answer is about this shop. */
async function sampleBasket(): Promise<CartLine[]> {
  const products = await listProducts({ onlineOnly: true });

  // A handful rather than one: taxes and discounts can be per item, so
  // a single line proves less than a mixed basket. Taken from across
  // the catalogue rather than the first few, which on an alphabetical
  // listing would all be the same kind of thing.
  const step = Math.max(1, Math.floor(products.length / 5));
  const chosen = products.filter((_, i) => i % step === 0).slice(0, 5);

  return chosen.flatMap((product) => {
    const variation = product.variations[0];
    if (!variation) return [];
    return [
      {
        variationId: variation.id,
        productId: product.id,
        productName: product.name,
        variationName: variation.name,
        priceCents: variation.priceCents,
        quantity: 1,
        imageUrl: product.imageUrl,
      } satisfies CartLine,
    ];
  });
}

/**
 * A real destination, so the comparison prices a real order.
 *
 * IT USED TO PRICE ONE WITH NO ADDRESS, from a time when tax arrived
 * by itself: Square applied the catalogue's taxes to one style and
 * the location's to the other, and the gap between them was the whole
 * point of the comparison.
 *
 * Tax is ours now and goes on both styles identically, so a basket
 * with no address comes to zero tax both ways and the check passes by
 * construction, proving nothing. Pricing to a real address puts the
 * tax back into what is being compared, and lets whoever is looking
 * see the figure that will actually be charged.
 */
const SAMPLE_DESTINATION = { country: "US", state: "CA", city: "San Diego" };

async function priceBoth(lines: CartLine[]): Promise<Priced[]> {
  const square = getSquare();
  const locationId = getSquareLocationId();
  const out: Priced[] = [];

  const tax = salesTaxFor({
    address: SAMPLE_DESTINATION,
    merchandiseCents: lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0),
  });

  for (const style of ["catalog", "adhoc"] as const) {
    try {
      const response = await square.orders.calculate({
        order: {
          locationId,
          ...buildOrderPricing({
            lines,
            // No discount and no postage: they are the same code in
            // both styles. Tax IS included, because it is the thing
            // this was built to compare.
            excludedProductIds: new Set<string>(),
            lineItemStyle: style,
            taxRate: tax.rate,
            taxName: taxLabel(tax),
          }),
        },
      });

      const order = response.order;
      const cents = (money?: { amount?: bigint | null } | null) =>
        money?.amount == null ? 0 : Number(money.amount);

      out.push({
        style,
        subtotalCents: cents(order?.netAmounts?.totalMoney) - cents(order?.netAmounts?.taxMoney),
        discountCents: cents(order?.totalDiscountMoney),
        taxCents: cents(order?.totalTaxMoney),
        totalCents: cents(order?.totalMoney),
      });
    } catch (err) {
      console.error(`Couldn't price the basket as "${style}":`, err);
      out.push({
        style,
        subtotalCents: 0,
        discountCents: 0,
        taxCents: 0,
        totalCents: 0,
        error: err instanceof Error ? err.message : "Square refused it.",
      });
    }
  }

  return out;
}

function agree(priced: Priced[]): boolean {
  const [a, b] = priced;
  if (!a || !b || a.error || b.error) return false;
  return a.totalCents === b.totalCents && a.taxCents === b.taxCents;
}

export async function GET(): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  const cart = await sampleBasket();
  if (cart.length === 0) {
    return NextResponse.json(
      { error: "No products to price. Run the catalogue import first." },
      { status: 409 },
    );
  }

  // Through the same repricing the real checkout would use, so the
  // comparison is of the thing that will actually run.
  const { lines } = await repriceFromOurCatalogue(cart);
  const priced = await priceBoth(lines);

  return NextResponse.json({
    style: await checkoutLineItemStyle(),
    basket: lines.map((l) => `${l.productName} · ${l.variationName}`),
    pricedFor: `${SAMPLE_DESTINATION.city}, ${SAMPLE_DESTINATION.state}`,
    priced,
    agree: agree(priced),
  });
}

export async function POST(req: Request): Promise<NextResponse> {
  const access = await requirePortal();
  if (!access.can.inventory) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  let body: { switch?: string };
  try {
    body = (await req.json()) as { switch?: string };
  } catch {
    return NextResponse.json({ error: "Couldn't read that request." }, { status: 400 });
  }

  const wanted = body.switch;
  if (wanted !== "adhoc" && wanted !== "catalog") {
    return NextResponse.json({ error: "Choose catalog or adhoc." }, { status: 400 });
  }

  // ── GOING BACK IS NEVER BLOCKED ─────────────────────────────────
  //
  // The same rule as the catalogue switch: the direction that returns
  // the shop to how it was is the recovery, and a recovery that can be
  // refused is not one.
  if (wanted === "catalog") {
    await setCheckoutLineItemStyle("catalog", access.account.code);
    console.warn(`Checkout line items set back to "catalog" by ${access.account.code}.`);
    return NextResponse.json({ ok: true, style: "catalog" });
  }

  // ── AND GOING FORWARD IS BLOCKED UNLESS THE MONEY MATCHES ───────
  //
  // Checked here rather than trusted to whoever is reading the screen.
  // The failure this prevents is undercharging tax on every online
  // order, which nothing downstream would notice.
  const cart = await sampleBasket();
  if (cart.length === 0) {
    return NextResponse.json(
      { error: "No products to price, so there is nothing to check this against." },
      { status: 409 },
    );
  }

  const { lines } = await repriceFromOurCatalogue(cart);
  const priced = await priceBoth(lines);

  if (!agree(priced)) {
    return NextResponse.json(
      {
        error:
          "The two ways of pricing do not agree, so checkout has not been changed. Switching " +
          "now would charge customers a different amount, most likely a different tax.",
        priced,
      },
      { status: 409 },
    );
  }

  await setCheckoutLineItemStyle("adhoc", access.account.code);
  console.warn(`Checkout line items set to "adhoc" by ${access.account.code}.`);
  return NextResponse.json({ ok: true, style: "adhoc", priced });
}
