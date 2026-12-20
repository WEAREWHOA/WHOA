import type { Cents } from "./money";

/**
 * The POS domain, shaped to Square's own.
 *
 * Deliberately parallel to the Order object in the Square SDK (v45,
 * vendored at node_modules/square/api/types/Order.d.ts) rather than
 * invented fresh. The names, the enums and the order of operations all
 * match, because the one thing a till cannot do is compute a different
 * total from the payment processor it is about to charge through. When
 * this becomes real, every type here maps across one to one.
 *
 * Where it differs it is because a till needs something an API does not:
 * a ticket exists before it is an order, a drawer count exists outside
 * any sale, and a line being edited has no uid yet.
 */

// --- Catalog ---------------------------------------------------------

export interface PosModifier {
  id: string;
  name: string;
  priceCents: Cents;
}

export interface PosModifierList {
  id: string;
  name: string;
  /** Square allows a minimum and maximum selection per list. */
  minSelected: number;
  maxSelected: number;
  modifiers: PosModifier[];
}

export interface PosVariation {
  id: string;
  name: string;
  priceCents: Cents;
  sku: string | null;
  /** GTIN/UPC, for the barcode scanner. */
  barcode: string | null;
  /** Null means Square is not tracking stock for this variation. */
  stock: number | null;
  /** What it cost us, for margin in the reports. Null when unknown. */
  unitCostCents: Cents | null;
}

export interface PosItem {
  id: string;
  name: string;
  categoryId: string | null;
  description: string | null;
  imageUrl: string | null;
  /** A colour for the register tile when there is no photograph. */
  tileColor: string | null;
  variations: PosVariation[];
  modifierListIds: string[];
  /** Ids of taxes that apply. Empty means the location's default set. */
  taxIds: string[];
  /** A tax-exempt item (a gift card, say) opts out of everything. */
  taxExempt?: boolean;
}

export interface PosCategory {
  id: string;
  name: string;
  color: string | null;
}

export interface PosTax {
  id: string;
  name: string;
  /** 8.75 means 8.75%. */
  percent: number;
  /** INCLUSIVE means the price already contains it. */
  inclusion: "ADDITIVE" | "INCLUSIVE";
  /** Applied to every taxable line unless an item opts out. */
  enabledByDefault: boolean;
}

/**
 * A discount, in Square's vocabulary.
 *
 * FIXED_* is a set amount or percent configured in the catalog;
 * VARIABLE_* is one the cashier types in at the register. The scope
 * decides whether it lands on one line or is apportioned across the
 * whole order, which is the difference between "$5 off this hoodie" and
 * "$5 off the sale".
 */
export interface PosDiscount {
  id: string;
  name: string;
  type: "FIXED_PERCENTAGE" | "FIXED_AMOUNT" | "VARIABLE_PERCENTAGE" | "VARIABLE_AMOUNT";
  /** For the percentage types. */
  percent?: number;
  /** For the amount types. */
  amountCents?: Cents;
  scope: "LINE_ITEM" | "ORDER";
  /** Needs a manager's PIN. */
  requiresApproval?: boolean;
}

/**
 * A charge that is not an item: a card surcharge, a delivery fee, an
 * auto-gratuity.
 *
 * The calculation phase is the whole of its behaviour and the reason
 * this is not just another line. SUBTOTAL_PHASE charges are taxed;
 * TOTAL_PHASE charges land after tax and are not. Square gets this
 * wrong-looking until you see a receipt where the gratuity is taxed and
 * realise it has to be a choice.
 */
export interface PosServiceCharge {
  id: string;
  name: string;
  percent?: number;
  amountCents?: Cents;
  calculationPhase: "SUBTOTAL_PHASE" | "TOTAL_PHASE";
  taxable: boolean;
}

// --- The ticket being rung up ----------------------------------------

export interface TicketLineModifier {
  modifierId: string;
  name: string;
  priceCents: Cents;
  quantity: number;
}

/** A discount as applied to this particular ticket or line. */
export interface AppliedDiscount {
  uid: string;
  discountId: string;
  name: string;
  type: PosDiscount["type"];
  percent?: number;
  amountCents?: Cents;
  scope: "LINE_ITEM" | "ORDER";
  /** Who authorised it, when it needed authorising. */
  approvedBy?: string;
}

export interface TicketLine {
  uid: string;
  itemId: string | null;
  variationId: string | null;
  name: string;
  variationName: string | null;
  /**
   * Whole units. Square sends quantity as a decimal string to allow
   * weighed goods; nothing WHOA sells is weighed, so this stays an
   * integer and says so rather than pretending to a precision the
   * register does not offer.
   */
  quantity: number;
  basePriceCents: Cents;
  modifiers: TicketLineModifier[];
  /** Line-scope discounts only. Order-scope ones live on the ticket. */
  discounts: AppliedDiscount[];
  taxIds: string[];
  taxExempt: boolean;
  note: string | null;
  /** CUSTOM_AMOUNT is the "ring up anything" key; GIFT_CARD never taxes. */
  itemType: "ITEM" | "CUSTOM_AMOUNT" | "GIFT_CARD";
  /** For margin reporting; carried from the variation at add time. */
  unitCostCents: Cents | null;
}

export interface Ticket {
  id: string;
  /** What staff called it when they parked it: "Blue hoodie guy". */
  name: string | null;
  lines: TicketLine[];
  /** Order-scope discounts, apportioned across the taxable lines. */
  discounts: AppliedDiscount[];
  serviceCharges: PosServiceCharge[];
  customerId: string | null;
  note: string | null;
  /** Set when the whole sale is exempt, e.g. a wholesale buyer. */
  taxExempt: boolean;
  createdAt: string;
  updatedAt: string;
  /** OPEN is a parked ticket; DRAFT is the one on screen. */
  state: "DRAFT" | "OPEN" | "COMPLETED" | "CANCELED";
  openedBy: string | null;
}

// --- What the pricing engine produces --------------------------------

export interface PricedLine {
  uid: string;
  name: string;
  variationName: string | null;
  quantity: number;
  /** quantity x (base + modifiers), before any discount. */
  grossCents: Cents;
  basePriceCents: Cents;
  modifierTotalCents: Cents;
  /** This line's share of every discount, line and order scope alike. */
  discountCents: Cents;
  /** Broken out so a receipt can name each one. */
  discountBreakdown: { uid: string; name: string; amountCents: Cents }[];
  /** Additive tax on this line. */
  taxCents: Cents;
  taxBreakdown: { taxId: string; name: string; amountCents: Cents }[];
  /** Tax already inside the price, shown for information only. */
  inclusiveTaxCents: Cents;
  /** Apportioned share of any SUBTOTAL_PHASE service charge. */
  serviceChargeCents: Cents;
  /** gross - discount + tax + service charge. */
  totalCents: Cents;
}

export interface PricedOrder {
  lines: PricedLine[];
  /** Sum of line gross, before discounts. */
  grossSalesCents: Cents;
  totalDiscountCents: Cents;
  /** gross - discounts. What tax is computed on. */
  netSalesCents: Cents;
  totalTaxCents: Cents;
  /** Inside the prices, not added. Never part of the total. */
  totalInclusiveTaxCents: Cents;
  totalServiceChargeCents: Cents;
  tipCents: Cents;
  /** The number on the big button. */
  totalCents: Cents;
  /** Per-tax totals, for the receipt and the tax report. */
  taxLines: { taxId: string; name: string; percent: number; amountCents: Cents }[];
  /** Per-discount totals, likewise. */
  discountLines: { uid: string; name: string; amountCents: Cents }[];
  serviceChargeLines: { id: string; name: string; amountCents: Cents }[];
}

// --- Taking the money ------------------------------------------------

/**
 * Square's TenderType, exactly.
 *
 * NO_SALE is in the list because Square models opening the drawer
 * without a sale as a tender of nothing, which is how a "no sale" shows
 * up in the drawer report.
 */
export type TenderType =
  | "CARD"
  | "CASH"
  | "SQUARE_GIFT_CARD"
  | "THIRD_PARTY_CARD"
  | "BANK_ACCOUNT"
  | "WALLET"
  | "BUY_NOW_PAY_LATER"
  | "SQUARE_ACCOUNT"
  | "NO_SALE"
  | "OTHER";

export type CardEntryMethod = "SWIPED" | "KEYED" | "EMV" | "ON_FILE" | "CONTACTLESS";

export interface Tender {
  id: string;
  type: TenderType;
  /** What this tender covers of the order, excluding tip. */
  amountCents: Cents;
  tipCents: Cents;
  /** Cash only: what was handed over, and what goes back. */
  buyerSuppliedCents?: Cents;
  changeBackCents?: Cents;
  cardBrand?: string;
  cardLast4?: string;
  entryMethod?: CardEntryMethod;
  giftCardLast4?: string;
  /** An external tender records what it actually was. */
  externalType?: string;
  note?: string;
  createdAt: string;
  /** Rang up by. */
  teamMemberId: string | null;
}

export interface PosOrder {
  id: string;
  /** Human-facing, sequential per day: "A-0042". */
  receiptNumber: string;
  ticket: Ticket;
  priced: PricedOrder;
  tenders: Tender[];
  state: "COMPLETED" | "CANCELED" | "PARTIALLY_REFUNDED" | "REFUNDED";
  createdAt: string;
  closedAt: string | null;
  teamMemberId: string | null;
  customerId: string | null;
  /** Refunds taken against it. */
  returns: PosReturn[];
  /** Set when the sale was taken while the network was down. */
  takenOffline?: boolean;
}

export interface PosReturnLine {
  /** The line on the original order. */
  sourceLineUid: string;
  name: string;
  quantity: number;
  /** Refunded for this line, tax and discount already accounted for. */
  amountCents: Cents;
  /** Put back on the shelf, or written off. */
  restock: boolean;
}

export interface PosReturn {
  id: string;
  orderId: string;
  lines: PosReturnLine[];
  /** The refund as money, by tender. */
  tenders: { tenderId: string; type: TenderType; amountCents: Cents }[];
  subtotalCents: Cents;
  taxCents: Cents;
  totalCents: Cents;
  reason: string;
  createdAt: string;
  teamMemberId: string | null;
}

// --- People ----------------------------------------------------------

export interface PosCustomer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** Lifetime, for the "regular" badge at the register. */
  visitCount: number;
  totalSpentCents: Cents;
  loyaltyPoints: number | null;
  /** The WHOA ambassador code on their account, when they have one. */
  ambassadorCode: string | null;
  note: string | null;
}

export interface PosTeamMember {
  id: string;
  name: string;
  /** Their own register PIN. The showcase uses 2222 for everybody. */
  pin: string;
  role: "CASHIER" | "MANAGER" | "OWNER";
  /** A manager can approve discounts, refunds and no-sales. */
  canApprove: boolean;
  active: boolean;
}

// --- The drawer ------------------------------------------------------

export interface DrawerEvent {
  id: string;
  type: "OPENED" | "CASH_SALE" | "CASH_REFUND" | "PAID_IN" | "PAID_OUT" | "NO_SALE" | "CLOSED";
  amountCents: Cents;
  description: string;
  createdAt: string;
  teamMemberId: string | null;
}

export interface DrawerShift {
  id: string;
  state: "OPEN" | "ENDED" | "CLOSED";
  openedAt: string;
  closedAt: string | null;
  openingCents: Cents;
  /** Counted at the end. Null until somebody counts it. */
  countedCents: Cents | null;
  events: DrawerEvent[];
  openedBy: string | null;
  closedBy: string | null;
  note: string | null;
}

// --- Clocking on -----------------------------------------------------

export interface TeamBreak {
  id: string;
  name: string;
  startAt: string;
  endAt: string | null;
  paid: boolean;
  expectedMinutes: number;
}

export interface TeamShift {
  id: string;
  teamMemberId: string;
  startAt: string;
  endAt: string | null;
  breaks: TeamBreak[];
  hourlyRateCents: Cents;
  declaredTipsCents: Cents;
  status: "OPEN" | "CLOSED";
}
