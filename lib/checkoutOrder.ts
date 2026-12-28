import type { CartLine } from "@/lib/types";
import { PREORDER_NOTE } from "@/lib/stock";

// The parts of a Square order that decide what it costs — line items and
// the ambassador discount.
//
// This exists so the price we quote and the price we charge are built by
// the same code. They used to be two different calculations: the browser
// worked out its own subtotal and 15% discount for display, while Square
// priced the real order from the catalog. Any disagreement between them —
// an Art Collective item that doesn't discount, a tax configured in
// Square — showed up as a customer being charged something other than the
// number they agreed to.

export const AMBASSADOR_DISCOUNT_UID = "ambassador-discount";
export const SHIPPING_UID = "shipping";
export const TAX_UID = "sales-tax";

/** One place, because three calculations depend on it: the discount Square
 *  applies, the subtotal the shipping tier is chosen from when quoting,
 *  and the same subtotal when charging. */
export const AMBASSADOR_DISCOUNT_PERCENT = 15;

/**
 * Which discount a cart actually gets.
 *
 * Two can be in play at once: the 15% that comes with an ambassador's
 * code, and a store-wide promo WHOA is running. They never stack. The
 * customer gets whichever is worth more on this particular cart.
 *
 * What does NOT depend on this choice is who gets paid. The ambassador
 * is credited with the sale and earns commission whether or not their
 * discount was the one used, because they are the reason the customer
 * is here either way. That is why nothing in this file touches
 * attribution: the referral is resolved separately and stays resolved.
 */
export type DiscountSource = "ambassador" | "promo";

export interface ChosenDiscount {
  source: DiscountSource;
  /** The ambassador's code, or the promo code, as typed into Square's
   *  discount name and shown on the receipt. */
  code: string;
  percent: number;
  /** What it is worth on this cart. See the rounding note below. */
  cents: number;
  /** "Black Friday", for a promo that has one. */
  label?: string | null;
}

export interface DiscountDecision {
  applied: ChosenDiscount | null;
  /**
   * The one that lost, so the checkout can explain itself rather than
   * silently dropping a code somebody typed. A customer who enters a
   * promo worth less than their ambassador discount should be told
   * their code is still the better deal, not left wondering whether
   * the promo failed.
   */
  passedOver: ChosenDiscount | null;
}

/**
 * Pick the discount, in money rather than in percentages.
 *
 * Both candidates currently apply to the same base (everything without
 * the 🚫 marker), so comparing cents and comparing percentages give the
 * same answer today. Cents is still what gets compared, because it is
 * the question actually being asked, and because the day a promo
 * applies to a different set of items than the ambassador discount
 * does, a percentage comparison starts quietly giving the customer the
 * worse of the two.
 *
 * ROUNDING: this rounds once over the eligible subtotal, while Square
 * rounds per line item, so the two can differ by a cent on a basket
 * with several lines. That is fine for every use here: the real price
 * always comes from Square's own quote, and a cent cannot change which
 * of two discounts is larger in any case anybody will ever run.
 *
 * A tie goes to the ambassador. Same price to the customer either way,
 * and their code is the one with a person behind it.
 */
export function chooseDiscount({
  lines,
  ambassadorCode,
  promo,
  excludedProductIds,
}: {
  lines: CartLine[];
  ambassadorCode?: string | null;
  promo?: { code: string; percent: number; label?: string | null } | null;
  excludedProductIds: ReadonlySet<string>;
}): DiscountDecision {
  const eligibleCents = lines
    .filter((l) => !excludedProductIds.has(l.productId))
    .reduce((sum, l) => sum + l.priceCents * l.quantity, 0);

  const worth = (percent: number) => Math.round((eligibleCents * percent) / 100);

  const ambassador: ChosenDiscount | null = ambassadorCode
    ? {
        source: "ambassador",
        code: ambassadorCode,
        percent: AMBASSADOR_DISCOUNT_PERCENT,
        cents: worth(AMBASSADOR_DISCOUNT_PERCENT),
      }
    : null;

  const storePromo: ChosenDiscount | null = promo
    ? {
        source: "promo",
        code: promo.code,
        percent: promo.percent,
        cents: worth(promo.percent),
        label: promo.label ?? null,
      }
    : null;

  if (!ambassador && !storePromo) return { applied: null, passedOver: null };
  if (!storePromo) return { applied: ambassador, passedOver: null };
  if (!ambassador) return { applied: storePromo, passedOver: null };

  return storePromo.cents > ambassador.cents
    ? { applied: storePromo, passedOver: ambassador }
    : { applied: ambassador, passedOver: storePromo };
}

/**
 * How a line is described to Square.
 *
 * "catalog" sends a catalogObjectId and Square prices it from its own
 * catalogue. That is how this has always worked, and it is the last
 * thing in the shop that needs Square to be holding our products.
 *
 * "adhoc" sends a name and a price instead, which Square Orders
 * accepts without any catalogue object at all. It is what lets the
 * Square catalogue be switched off entirely.
 *
 * TWO THINGS MOVE WITH IT, and both are the reason this is a switch
 * rather than a rewrite.
 *
 * The price becomes ours to state, so it has to be looked up
 * server-side first (lib/checkoutLines.ts) rather than taken from the
 * browser's cart.
 *
 * And tax stops arriving by itself. Square auto-applies a catalogue
 * item's taxes to a line that names it; an ad-hoc line is taxed only
 * by what the order says, which is why "adhoc" asks for
 * autoApplyTaxes. Whether that reproduces this shop's tax exactly is
 * a question about one Square account and cannot be answered by
 * reading code, so it is answered by pricing a real cart both ways
 * and comparing (see /api/admin/checkout-pricing-check) before the
 * switch is thrown.
 */
export type LineItemStyle = "catalog" | "adhoc";

export interface OrderPricing {
  lineItems: {
    /** Set only in "catalog" style. */
    catalogObjectId?: string;
    /** Set only in "adhoc" style, where Square has nothing to read. */
    name?: string;
    variationName?: string;
    basePriceMoney?: { amount: bigint; currency: "USD" };
    /**
     * Our variation id, so an ad-hoc line is still traceable back to
     * the thing that was sold. Without it a Square order of ad-hoc
     * lines is a list of names, and nothing can tell which variation a
     * refund or a report is about.
     */
    metadata?: Record<string, string>;
    quantity: string;
    note?: string;
    appliedDiscounts?: { discountUid: string }[];
  }[];
  /**
   * The sales tax, as a rate we worked out and Square applies.
   *
   * WE DECIDE THE RATE, SQUARE DOES THE ARITHMETIC. That split is
   * deliberate. Deciding the rate is a question about California law
   * and the delivery address, which Square cannot answer: its own
   * auto-apply is one flat rate for the location, so it charges a
   * Chula Vista customer San Diego's 7.75% when they owe 8.75%, and
   * charges a Texan 7.75% when they owe nothing. Applying the rate to
   * the right base, after discounts, is arithmetic Square is already
   * doing for the total it charges, and doing it twice is how a quote
   * and a charge come to differ by a cent.
   *
   * Scope ORDER so it falls on the merchandise. Postage is a
   * SUBTOTAL_PHASE service charge marked not taxable, which is right
   * in California for delivery charged separately at cost.
   */
  taxes?: {
    uid: string;
    name: string;
    percentage: string;
    scope: "ORDER";
  }[];
  discounts?: {
    uid: string;
    name: string;
    type: "FIXED_PERCENTAGE";
    percentage: string;
    scope: "LINE_ITEM";
  }[];
  /**
   * Shipping, as a service charge rather than a line item.
   *
   * A line item would be merchandise: the ambassador discount would come
   * off it, and it would count towards the subtotal that decides its own
   * tier. A SUBTOTAL_PHASE service charge sits outside both.
   */
  serviceCharges?: {
    uid: string;
    name: string;
    amountMoney: { amount: bigint; currency: "USD" };
    calculationPhase: "SUBTOTAL_PHASE";
    taxable: boolean;
  }[];
}

export function buildOrderPricing({
  lines,
  discount,
  excludedProductIds,
  shippingCents,
  preorderVariationIds,
  lineItemStyle,
  taxRate,
  taxName,
}: {
  lines: CartLine[];
  /**
   * The winner from chooseDiscount, or null for no discount at all.
   *
   * One field rather than an ambassador code and a promo code, because
   * only one of them can ever be on an order and a shape that can hold
   * both is a shape where somebody eventually sets both.
   */
  discount?: ChosenDiscount | null;
  /**
   * Worked out server-side from the destination and the discounted
   * merchandise subtotal — never taken from the browser, which would let
   * anyone set their own postage to zero.
   */
  shippingCents?: number;
   /**
   * Art Collective and consignment products, which take no WHOA
   * discount of any kind: not the ambassador's, not a store promo.
   * Resolved from Square's own category data by the caller, never from
   * whatever the browser's cart happens to claim.
   */
  excludedProductIds: ReadonlySet<string>;
  /**
   * Lines being made rather than picked off the shelf. Carried onto the
   * Square line item as a note, because the order in Square is what the
   * shop packs from and an item that has to be made first is the one
   * thing about it they cannot work out from the count.
   */
  preorderVariationIds?: ReadonlySet<string>;
  /**
   * Whether Square is told which catalogue object each line is, or
   * simply what it is called and what it costs.
   *
   * Defaults to "catalog", so every existing caller keeps the
   * behaviour it has. See LineItemStyle.
   */
  lineItemStyle?: LineItemStyle;
  /**
   * The sales tax rate for this order, as a fraction, from
   * lib/salesTax.ts. Omitted means no tax line at all, which is what
   * an order owing none should carry rather than a zero.
   */
  taxRate?: number;
  /** What to call it on the receipt. */
  taxName?: string;
}): OrderPricing {
  const shipping = Math.max(0, Math.round(shippingCents ?? 0));
  const style = lineItemStyle ?? "catalog";
  const rate = taxRate && taxRate > 0 ? taxRate : 0;

  return {
    // THE SAME TAX WHICHEVER WAY THE LINES ARE DESCRIBED, which is
    // also what makes the two styles comparable: before this, a
    // catalogue order was taxed by Square's catalogue and an ad-hoc
    // one by the location, and the two disagreed by the whole tax.
    taxes: rate
      ? [
          {
            uid: TAX_UID,
            name: taxName ?? "Sales tax",
            // Square wants a percentage as a string. Four decimal
            // places is more than any US rate needs and avoids
            // 7.750000000000001 arriving from floating point.
            percentage: String(Number((rate * 100).toFixed(4))),
            scope: "ORDER" as const,
          },
        ]
      : undefined,
    serviceCharges: shipping > 0
      ? [
          {
            uid: SHIPPING_UID,
            name: "Shipping",
            amountMoney: { amount: BigInt(shipping), currency: "USD" as const },
            calculationPhase: "SUBTOTAL_PHASE" as const,
            // Shipping taxability is a per-jurisdiction question and
            // Square is the one configured for it — but taxing postage
            // by default would overcharge everywhere it isn't taxable,
            // which is the worse way to be wrong.
            taxable: false,
          },
        ]
      : undefined,
    lineItems: lines.map((line) => {
      const shared = {
        quantity: String(line.quantity),
        note: preorderVariationIds?.has(line.variationId) ? PREORDER_NOTE : undefined,
        appliedDiscounts:
          discount && !excludedProductIds.has(line.productId)
            ? [{ discountUid: AMBASSADOR_DISCOUNT_UID }]
            : undefined,
      };

      if (style === "catalog") return { ...shared, catalogObjectId: line.variationId };

      return {
        ...shared,
        // The name on the receipt and on the packing list. Taken from
        // our catalogue by the caller, never from the browser: see
        // lib/checkoutLines.ts.
        name: line.productName,
        variationName: line.variationName,
        basePriceMoney: { amount: BigInt(Math.max(0, Math.round(line.priceCents))), currency: "USD" as const },
        // So the order still says what was sold. Without this an
        // ad-hoc Square order is a list of names and nothing can tell
        // which variation a refund or a report is about.
        metadata: { variation_id: line.variationId, product_id: line.productId },
      };
    }),
    discounts: discount
      ? [
          {
            uid: AMBASSADOR_DISCOUNT_UID,
            // What shows on the Square receipt and in the shop's own
            // order history, so it has to say which of the two this
            // was. An order that took a promo instead of the BA's 15%
            // still carries the BA's code in the orders table; reading
            // "WHOA Ambassador" on the receipt of a sale that got a
            // promo discount is how somebody reconciling the books
            // ends up chasing a bug that is not there.
            name:
              discount.source === "ambassador"
                ? `WHOA Ambassador (${discount.code})`
                : `${discount.label || "Promo"} (${discount.code})`,
            type: "FIXED_PERCENTAGE",
            percentage: String(discount.percent),
            scope: "LINE_ITEM",
          },
        ]
      : undefined,
  };
}

/**
 * What the merchandise comes to after the ambassador discount, before tax
 * and before postage.
 *
 * This is the number the shipping tier is chosen from, so the quote and
 * the charge have to agree on it exactly — hence one function rather than
 * the same three lines written out in both places. An ambassador order
 * that drops below a threshold pays the higher rate, which is what a
 * customer doing the arithmetic themselves would expect.
 */
export function discountedMerchandiseCents({
  lines,
  discount,
}: {
  lines: CartLine[];
  /** The winner from chooseDiscount, which already knows what it is
   *  worth on this cart. Subtracting its own figure rather than working
   *  the percentage out a second time is what keeps the shipping tier,
   *  the quote and the charge from disagreeing. */
  discount?: ChosenDiscount | null;
}): number {
  const gross = lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
  return Math.max(0, gross - (discount?.cents ?? 0));
}

/** What the checkout shows the customer before they pay. */
/**
 * The name on the tax line, which says what was charged and why.
 *
 * On the receipt rather than only in a log, because the question a
 * customer asks is "why 8.75%" and the answer has to be the one the
 * code used.
 */
export function taxLabel(tax: { rate: number; reason: string }): string {
  if (tax.rate <= 0) return "Sales tax";
  return `Sales tax (${Number((tax.rate * 100).toFixed(4))}%)`;
}

export interface CheckoutQuote {
  /** Undiscounted, pre-tax, straight from the cart lines. */
  subtotalCents: number;
  discountCents: number;
  /**
   * The sales tax Square worked out, at the rate WE gave it.
   *
   * It used to be whatever Square was configured to charge, which in
   * practice was nothing online and a flat location rate in the shop.
   * The rate is now decided from the delivery address in
   * lib/salesTax.ts and Square applies it.
   */
  taxCents: number;
  /** The rate used, as a fraction, so the line can name it. */
  taxRate?: number;
  /** Why that rate, in a sentence a customer could be shown. */
  taxReason?: string;
  /** Postage for this destination and basket. Zero is a real answer —
   *  it means they qualified for free shipping, not that it's unknown. */
  shippingCents: number;
  /** Square's own total — the number that actually gets charged. */
  totalCents: number;
  /** Which discount won, so the summary can name it rather than
   *  showing a bare "-$25.00" the customer has to account for. */
  discount?: {
    source: DiscountSource;
    code: string;
    percent: number;
    label: string | null;
  } | null;
  /** The one that lost. Shown as reassurance, not as an error. */
  passedOver?: { source: DiscountSource; code: string; percent: number } | null;
  /** The ambassador being credited, whether or not their discount is
   *  the one applied. Null when nobody is. */
  attributedTo?: string | null;
}
