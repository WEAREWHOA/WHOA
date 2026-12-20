import { allocate, percentOf, sum, taxIncludedIn, type Cents } from "./money";
import type {
  AppliedDiscount,
  PosServiceCharge,
  PosTax,
  PricedLine,
  PricedOrder,
  Ticket,
  TicketLine,
} from "./types";

/**
 * What the ticket costs. The single most important file in the POS.
 *
 * THE ORDER OF OPERATIONS IS NOT NEGOTIABLE. It is Square's, and a till
 * that computes a different total from the processor it charges through
 * is worse than no till at all: the customer is shown one number and
 * billed another, and nobody finds out until the books are reconciled.
 * So, in order:
 *
 *   1. Line gross        quantity x (base price + modifiers)
 *   2. Line discounts    scope LINE_ITEM, against that line only
 *   3. Order discounts   scope ORDER, apportioned across the lines by
 *                        what is left of each after step 2
 *   4. Taxes             on the discounted amount, never the gross.
 *                        Additive taxes add; inclusive ones are already
 *                        inside the price and are only reported.
 *   5. Service charges   SUBTOTAL_PHASE before tax (and taxed, if the
 *                        charge is taxable), TOTAL_PHASE after
 *   6. Tip               last, on top, never taxed
 *
 * Step 3 is where tills get it wrong. An order-level discount has to be
 * split across lines so that tax is right per line, and the splits have
 * to add back to the discount exactly. That is `allocate` in ./money,
 * and every apportionment here goes through it.
 *
 * DISCOUNTS CANNOT TAKE A LINE BELOW ZERO. A $20 order discount on a $15
 * basket discounts $15, not $20, and the shortfall is simply not
 * applied: a negative line would make tax negative and a refund
 * impossible to reason about later.
 *
 * Everything here is pure. No dates, no ids generated, no randomness:
 * the same ticket prices the same way forever, which is what makes it
 * testable and what makes a reprinted receipt match the original.
 */

export interface PricingContext {
  taxes: PosTax[];
  /** Added by the payment screen, after the total is known. */
  tipCents?: Cents;
  /**
   * Prices already include tax (common outside the US).
   *
   * A location-wide setting rather than per-tax, because a basket where
   * some prices include tax and some do not is a receipt nobody can
   * read.
   */
  pricesIncludeTax?: boolean;
}

/** What one line costs before anything is taken off it. */
function lineGross(line: TicketLine): Cents {
  const modifiers = sum(line.modifiers.map((m) => m.priceCents * m.quantity));
  return (line.basePriceCents + modifiers) * line.quantity;
}

/** The cash value of a discount against a given base. */
function discountValue(discount: AppliedDiscount, base: Cents): Cents {
  if (discount.type === "FIXED_PERCENTAGE" || discount.type === "VARIABLE_PERCENTAGE") {
    return percentOf(base, discount.percent ?? 0);
  }
  return Math.min(discount.amountCents ?? 0, base);
}

/** Which taxes apply to this line, given the ticket and the location. */
function taxesForLine(line: TicketLine, ticket: Ticket, all: PosTax[]): PosTax[] {
  // A gift card is never taxed: selling one is moving money, not making
  // a sale. The tax happens when it is spent.
  if (line.itemType === "GIFT_CARD") return [];
  if (ticket.taxExempt || line.taxExempt) return [];

  if (line.taxIds.length > 0) {
    return all.filter((t) => line.taxIds.includes(t.id));
  }
  return all.filter((t) => t.enabledByDefault);
}

export function priceTicket(ticket: Ticket, context: PricingContext): PricedOrder {
  const { taxes, tipCents = 0, pricesIncludeTax = false } = context;
  const lines = ticket.lines;

  if (lines.length === 0) {
    return emptyOrder(tipCents);
  }

  // --- 1 and 2: gross, then the discounts that belong to one line ----

  const gross = lines.map(lineGross);

  const lineDiscounts: { uid: string; name: string; amountCents: Cents }[][] = lines.map(
    (line, i) => {
      let remaining = gross[i];
      const applied: { uid: string; name: string; amountCents: Cents }[] = [];
      for (const discount of line.discounts) {
        // Each discount applies to what is left, so two 50% discounts
        // take 75% rather than 100%. Square compounds them the same way.
        const value = Math.min(discountValue(discount, remaining), remaining);
        if (value > 0) {
          applied.push({ uid: discount.uid, name: discount.name, amountCents: value });
          remaining -= value;
        }
      }
      return applied;
    },
  );

  const afterLineDiscounts = lines.map(
    (_, i) => gross[i] - sum(lineDiscounts[i].map((d) => d.amountCents)),
  );

  // --- 3: order discounts, apportioned -------------------------------

  // Apportioned by what each line still costs, so a line already
  // discounted to nothing absorbs none of it.
  const orderDiscountShares: Cents[][] = [];
  const orderDiscountTotals: { uid: string; name: string; amountCents: Cents }[] = [];
  const working = [...afterLineDiscounts];

  for (const discount of ticket.discounts) {
    const base = sum(working);
    if (base <= 0) {
      orderDiscountShares.push(new Array<Cents>(lines.length).fill(0));
      orderDiscountTotals.push({ uid: discount.uid, name: discount.name, amountCents: 0 });
      continue;
    }
    const value = Math.min(discountValue(discount, base), base);
    const shares = allocate(value, working);
    orderDiscountShares.push(shares);
    orderDiscountTotals.push({ uid: discount.uid, name: discount.name, amountCents: value });
    for (let i = 0; i < lines.length; i++) working[i] -= shares[i];
  }

  // What tax is computed on, per line.
  const taxable = [...working];

  // --- 5a: SUBTOTAL_PHASE service charges ----------------------------

  // Apportioned across the lines so that a taxable service charge is
  // taxed at each line's own rate rather than at one guessed rate.
  const subtotalCharges = ticket.serviceCharges.filter(
    (c) => c.calculationPhase === "SUBTOTAL_PHASE",
  );
  const netBeforeCharges = sum(taxable);
  const chargeShares: Cents[][] = [];
  const chargeTotals: { id: string; name: string; amountCents: Cents }[] = [];

  for (const charge of subtotalCharges) {
    const value = chargeValue(charge, netBeforeCharges);
    chargeShares.push(allocate(value, taxable));
    chargeTotals.push({ id: charge.id, name: charge.name, amountCents: value });
  }

  // Only the taxable ones join the tax base.
  const taxableChargePerLine = new Array<Cents>(lines.length).fill(0);
  subtotalCharges.forEach((charge, index) => {
    if (!charge.taxable) return;
    for (let i = 0; i < lines.length; i++) taxableChargePerLine[i] += chargeShares[index][i];
  });

  // --- 4: tax --------------------------------------------------------

  const taxTotals = new Map<string, { name: string; percent: number; amountCents: Cents }>();
  const priced: PricedLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const applicable = taxesForLine(line, ticket, taxes);
    const base = taxable[i] + taxableChargePerLine[i];

    let additive: Cents = 0;
    let inclusive: Cents = 0;
    const breakdown: { taxId: string; name: string; amountCents: Cents }[] = [];

    for (const tax of applicable) {
      const treatInclusive = pricesIncludeTax || tax.inclusion === "INCLUSIVE";
      const amount = treatInclusive
        ? taxIncludedIn(base, tax.percent)
        : percentOf(base, tax.percent);

      if (amount === 0) continue;

      if (treatInclusive) {
        inclusive += amount;
      } else {
        additive += amount;
      }
      breakdown.push({ taxId: tax.id, name: tax.name, amountCents: amount });

      const running = taxTotals.get(tax.id);
      if (running) running.amountCents += amount;
      else taxTotals.set(tax.id, { name: tax.name, percent: tax.percent, amountCents: amount });
    }

    const lineServiceCharge = sum(chargeShares.map((shares) => shares[i]));

    priced.push({
      uid: line.uid,
      name: line.name,
      variationName: line.variationName,
      quantity: line.quantity,
      grossCents: gross[i],
      basePriceCents: line.basePriceCents,
      modifierTotalCents: sum(line.modifiers.map((m) => m.priceCents * m.quantity)) * line.quantity,
      discountCents: gross[i] - taxable[i],
      discountBreakdown: [
        ...lineDiscounts[i],
        ...orderDiscountShares
          .map((shares, index) => ({
            uid: orderDiscountTotals[index].uid,
            name: orderDiscountTotals[index].name,
            amountCents: shares[i],
          }))
          .filter((d) => d.amountCents > 0),
      ],
      taxCents: additive,
      taxBreakdown: breakdown,
      inclusiveTaxCents: inclusive,
      serviceChargeCents: lineServiceCharge,
      totalCents: taxable[i] + lineServiceCharge + additive,
    });
  }

  // --- 5b: TOTAL_PHASE service charges -------------------------------

  const grossSales = sum(gross);
  const netSales = sum(taxable);
  const totalTax = sum(priced.map((l) => l.taxCents));
  const totalInclusiveTax = sum(priced.map((l) => l.inclusiveTaxCents));
  const subtotalChargeTotal = sum(chargeTotals.map((c) => c.amountCents));

  // After tax, and never taxed. An auto-gratuity is the usual one.
  const totalPhaseBase = netSales + subtotalChargeTotal + totalTax;
  const totalPhaseCharges = ticket.serviceCharges
    .filter((c) => c.calculationPhase === "TOTAL_PHASE")
    .map((charge) => ({
      id: charge.id,
      name: charge.name,
      amountCents: chargeValue(charge, totalPhaseBase),
    }));

  const allChargeLines = [...chargeTotals, ...totalPhaseCharges];
  const totalServiceCharge = sum(allChargeLines.map((c) => c.amountCents));

  // --- 6: the number on the button -----------------------------------

  const total = netSales + totalServiceCharge + totalTax + tipCents;

  return {
    lines: priced,
    grossSalesCents: grossSales,
    totalDiscountCents: grossSales - netSales,
    netSalesCents: netSales,
    totalTaxCents: totalTax,
    totalInclusiveTaxCents: totalInclusiveTax,
    totalServiceChargeCents: totalServiceCharge,
    tipCents,
    totalCents: total,
    taxLines: [...taxTotals.entries()].map(([taxId, t]) => ({
      taxId,
      name: t.name,
      percent: t.percent,
      amountCents: t.amountCents,
    })),
    discountLines: [
      // Line discounts, rolled up by discount so the receipt shows
      // "Staff 20%  -$8.40" once rather than once per line.
      ...rollUp(lineDiscounts.flat()),
      ...orderDiscountTotals.filter((d) => d.amountCents > 0),
    ],
    serviceChargeLines: allChargeLines.filter((c) => c.amountCents > 0),
  };
}

function chargeValue(charge: PosServiceCharge, base: Cents): Cents {
  if (charge.percent) return percentOf(base, charge.percent);
  return charge.amountCents ?? 0;
}

function rollUp(
  items: { uid: string; name: string; amountCents: Cents }[],
): { uid: string; name: string; amountCents: Cents }[] {
  const byName = new Map<string, { uid: string; name: string; amountCents: Cents }>();
  for (const item of items) {
    if (item.amountCents <= 0) continue;
    const existing = byName.get(item.name);
    if (existing) existing.amountCents += item.amountCents;
    else byName.set(item.name, { ...item });
  }
  return [...byName.values()];
}

function emptyOrder(tipCents: Cents): PricedOrder {
  return {
    lines: [],
    grossSalesCents: 0,
    totalDiscountCents: 0,
    netSalesCents: 0,
    totalTaxCents: 0,
    totalInclusiveTaxCents: 0,
    totalServiceChargeCents: 0,
    tipCents,
    totalCents: tipCents,
    taxLines: [],
    discountLines: [],
    serviceChargeLines: [],
  };
}
