import { mintCode } from "@/lib/artQr";
import { priceTicket } from "./pricing";
import { exactTender, cashTender } from "./tenders";
import { addItem, applied, addOrderDiscount, emptyTicket } from "./ticket";
import type {
  PosCategory,
  PosCustomer,
  PosDiscount,
  PosItem,
  PosOrder,
  PosServiceCharge,
  PosTax,
  PosTeamMember,
  PosVariation,
} from "./types";

/**
 * A shop's worth of made-up data, so the register runs with nothing
 * behind it.
 *
 * WHY THIS EXISTS. The real POS reads the live Square catalog, and a
 * showcase cannot: there are no credentials on a public page, and there
 * should not be. Every screen in /pos/draft is driven from here
 * instead, which means the whole thing can be opened, clicked through
 * and judged by somebody who is deciding whether it is worth building
 * for real.
 *
 * IT IS SHAPED EXACTLY LIKE THE REAL THING. Same types, same ids, same
 * pricing engine. Swapping this module for a Square-backed one is the
 * entire difference between the showcase and production: nothing in
 * the UI knows which it is talking to, and nothing in the pricing
 * engine ever did.
 *
 * The prices are WHOA's real ones, so the totals on screen are the
 * totals the shop would actually ring up.
 */

export const DEMO_LOCATION = "WHOADEGA · Ocean Beach";

/**
 * San Diego's rate, so the arithmetic on screen is the arithmetic a
 * cashier in Ocean Beach would see.
 */
export const DEMO_TAXES: PosTax[] = [
  { id: "tax-ca", name: "CA Sales Tax", percent: 7.75, inclusion: "ADDITIVE", enabledByDefault: true },
];

export const DEMO_CATEGORIES: PosCategory[] = [
  { id: "cat-tees", name: "Tees", color: "#ff7a00" },
  { id: "cat-hoodies", name: "Hoodies", color: "#9a5c05" },
  { id: "cat-hats", name: "Hats", color: "#2a7340" },
  { id: "cat-stickers", name: "Stickers", color: "#c84a2f" },
  { id: "cat-drinks", name: "Drinks", color: "#1f6b8f" },
  { id: "cat-art", name: "Art Collective", color: "#7a3fa0" },
];

function variation(
  id: string,
  name: string,
  priceCents: number,
  stock: number | null,
  cost: number | null,
  barcode: string | null = null,
): PosVariation {
  return { id, name, priceCents, sku: id.toUpperCase().replace(/-/g, ""), barcode, stock, unitCostCents: cost };
}

const SIZES = ["S", "M", "L", "XL"] as const;

/** A garment in four sizes at one price, which is how WHOA sells them. */
function garment(
  id: string,
  name: string,
  categoryId: string,
  priceCents: number,
  costCents: number,
  stock: readonly number[],
  tileColor: string,
): PosItem {
  return {
    id,
    name,
    categoryId,
    description: null,
    imageUrl: null,
    tileColor,
    variations: SIZES.map((size, i) =>
      variation(`${id}-${size.toLowerCase()}`, size, priceCents, stock[i] ?? 0, costCents, `0${id.length}${i}00000000${i}`),
    ),
    modifierListIds: [],
    taxIds: [],
  };
}

function single(
  id: string,
  name: string,
  categoryId: string,
  priceCents: number,
  costCents: number | null,
  stock: number | null,
  tileColor: string,
  modifierListIds: string[] = [],
): PosItem {
  return {
    id,
    name,
    categoryId,
    description: null,
    imageUrl: null,
    tileColor,
    variations: [variation(`${id}-v`, "Regular", priceCents, stock, costCents)],
    modifierListIds,
    taxIds: [],
  };
}

export const DEMO_ITEMS: PosItem[] = [
  garment("tee-classic", "WHOA Classic Tee", "cat-tees", 3200, 1150, [6, 14, 11, 4], "#ff7a00"),
  garment("tee-support", "$UPPORT LOCAL ART Tee", "cat-tees", 3500, 1240, [3, 9, 7, 2], "#9a2f2f"),
  // Sold out across every size, on purpose. A stock screen whose whole
  // job is flagging what has run out is not demonstrating anything if
  // nothing ever has. The register greys it out and Items puts it top.
  garment("tee-obey", "Ocean Beach Tee", "cat-tees", 3200, 1150, [0, 0, 0, 0], "#1f6b8f"),
  garment("hoodie-heavy", "WHOA Heavyweight Hoodie", "cat-hoodies", 7800, 3100, [2, 6, 5, 1], "#9a5c05"),
  garment("hoodie-zip", "Flame Zip Hoodie", "cat-hoodies", 8500, 3400, [1, 3, 4, 0], "#c84a2f"),

  single("hat-bucket", "WHOA Bucket Hat", "cat-hats", 3800, 1400, 12, "#2a7340"),
  single("hat-trucker", "Trucker Cap", "cat-hats", 3200, 1050, 18, "#27682f"),
  single("hat-beanie", "Flame Beanie", "cat-hats", 2800, 900, 7, "#3c5230"),

  single("sticker-pack", "Sticker Pack", "cat-stickers", 800, 180, 64, "#c84a2f"),
  single("sticker-flame", "Flame Sticker", "cat-stickers", 300, 55, 120, "#ff7a00"),
  single("sticker-town", "WHOA Town Sticker", "cat-stickers", 400, 70, 88, "#9a5c05"),
  single("patch", "Embroidered Patch", "cat-stickers", 1200, 350, 22, "#7a3fa0"),

  single("coffee", "Drip Coffee", "cat-drinks", 350, 70, null, "#6b4423", ["mod-milk", "mod-size"]),
  single("cold-brew", "Cold Brew", "cat-drinks", 500, 130, null, "#4a3119", ["mod-milk", "mod-size"]),
  single("water", "WHOA Water", "cat-drinks", 200, 45, 48, "#1f6b8f"),
  single("tea", "Loose Leaf Tea", "cat-drinks", 400, 80, null, "#2a7340", ["mod-size"]),

  // The Art Collective pieces. One of ones, so stock is 1 and nobody
  // can oversell a painting that only exists once.
  single("art-lowtide", "Low Tide, Newport Ave", "cat-art", 38000, null, 1, "#7a3fa0"),
  single("art-pier", "Pier Study", "cat-art", 22000, null, 1, "#5c3a7a"),
  single("art-print", "OB Sunset, print of 50", "cat-art", 4500, 1200, 31, "#9a5c05"),
];

export const DEMO_MODIFIER_LISTS = [
  {
    id: "mod-milk",
    name: "Milk",
    minSelected: 0,
    maxSelected: 1,
    modifiers: [
      { id: "milk-none", name: "No milk", priceCents: 0 },
      { id: "milk-whole", name: "Whole", priceCents: 0 },
      { id: "milk-oat", name: "Oat", priceCents: 75 },
      { id: "milk-almond", name: "Almond", priceCents: 75 },
    ],
  },
  {
    id: "mod-size",
    name: "Size",
    minSelected: 0,
    maxSelected: 1,
    modifiers: [
      { id: "size-small", name: "Small", priceCents: 0 },
      { id: "size-large", name: "Large", priceCents: 100 },
    ],
  },
];

export const DEMO_DISCOUNTS: PosDiscount[] = [
  { id: "disc-staff", name: "Staff 20%", type: "FIXED_PERCENTAGE", percent: 20, scope: "ORDER" },
  { id: "disc-ba", name: "Ambassador 10%", type: "FIXED_PERCENTAGE", percent: 10, scope: "ORDER" },
  { id: "disc-5", name: "$5 off", type: "FIXED_AMOUNT", amountCents: 500, scope: "ORDER" },
  { id: "disc-damaged", name: "Damaged item", type: "VARIABLE_PERCENTAGE", scope: "LINE_ITEM", requiresApproval: true },
  { id: "disc-comp", name: "Comp (manager)", type: "FIXED_PERCENTAGE", percent: 100, scope: "LINE_ITEM", requiresApproval: true },
];

export const DEMO_SERVICE_CHARGES: PosServiceCharge[] = [
  { id: "svc-event", name: "Event fee", amountCents: 200, calculationPhase: "SUBTOTAL_PHASE", taxable: true },
  { id: "svc-grat", name: "Auto gratuity 18%", percent: 18, calculationPhase: "TOTAL_PHASE", taxable: false },
];

export const DEMO_TEAM: PosTeamMember[] = [
  { id: "tm-ana", name: "Ana", pin: "2222", role: "MANAGER", canApprove: true, active: true },
  { id: "tm-marco", name: "Marco", pin: "2222", role: "CASHIER", canApprove: false, active: true },
  { id: "tm-jess", name: "Jess", pin: "2222", role: "CASHIER", canApprove: false, active: true },
  { id: "tm-owner", name: "Owner", pin: "2222", role: "OWNER", canApprove: true, active: true },
];

export const DEMO_CUSTOMERS: PosCustomer[] = [
  { id: "c-1", name: "Dana Reyes", email: "dana@example.com", phone: "(619) 555-0134", visitCount: 23, totalSpentCents: 84200, loyaltyPoints: 412, ambassadorCode: "VIVID", note: "Always asks what's new on the rack." },
  { id: "c-2", name: "Sam Okafor", email: "sam@example.com", phone: "(619) 555-0192", visitCount: 7, totalSpentCents: 21500, loyaltyPoints: 98, ambassadorCode: null, note: null },
  { id: "c-3", name: "Priya N.", email: null, phone: "(858) 555-0110", visitCount: 41, totalSpentCents: 167800, loyaltyPoints: 903, ambassadorCode: "PRIYA", note: "Wholesale, tax exempt." },
  { id: "c-4", name: "Walk-in", email: null, phone: null, visitCount: 1, totalSpentCents: 0, loyaltyPoints: null, ambassadorCode: null, note: null },
];

export function findItem(id: string): PosItem | undefined {
  return DEMO_ITEMS.find((i) => i.id === id);
}

/**
 * A QR tag for every variation in the showcase shop.
 *
 * The real register loads this from product_qr_codes, where a code is
 * minted when a piece is tagged at the counter. The showcase has no
 * table, so it mints one per variation from a fixed seed: the codes are
 * the same every time the page is opened, which means the Guide can
 * print real, scannable tags and somebody can hold a phone up to the
 * screen and watch the register ring one up. A random code per load
 * would make that demonstration impossible.
 *
 * Deliberately NOT derived from the variation id by a formula. The real
 * codes are random and cannot be computed from the thing they point at
 * (a sticker whose code reveals the SKU is a sticker somebody can
 * guess), so the showcase behaves the same way: an index, and a lookup.
 */
function demoCodes(): { byCode: Map<string, string>; byVariation: Map<string, string> } {
  let seed = 0x5f3a_c71d;
  const next = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const byCode = new Map<string, string>();
  const byVariation = new Map<string, string>();
  for (const item of DEMO_ITEMS) {
    for (const variation of item.variations) {
      let code = mintCode(next);
      // Vanishingly unlikely at 32^8, and cheap to rule out entirely.
      while (byCode.has(code)) code = mintCode(next);
      byCode.set(code, variation.id);
      byVariation.set(variation.id, code);
    }
  }
  return { byCode, byVariation };
}

const DEMO_CODE_MAPS = demoCodes();

/** Scanned code to variation id, as the register reads it. */
export const DEMO_QR_CODES: ReadonlyMap<string, string> = DEMO_CODE_MAPS.byCode;

/** Variation id to its code, for printing a label or showing one. */
export const DEMO_CODE_FOR_VARIATION: ReadonlyMap<string, string> = DEMO_CODE_MAPS.byVariation;

/**
 * A day's trading, generated the same way a real one would be: build a
 * ticket, price it through the same engine, tender it.
 *
 * Not hand-written totals. Every number in the Reports tab is the
 * engine's own output on these baskets, so the report is genuinely
 * reporting rather than echoing a fixture, and a bug in the pricing
 * would show up here as readily as at the register.
 *
 * Deterministic: a fixed pseudo-random sequence and a fixed date, so
 * the showcase looks the same every time it is opened and two people
 * comparing notes are looking at the same shop.
 */
export function buildDemoOrders(dayIso: string): PosOrder[] {
  const day = dayIso.slice(0, 10);

  /**
   * mulberry32, and specifically NOT a textbook LCG.
   *
   * The obvious `seed = (seed * 1103515245 + 12345) % 2147483648` is
   * wrong in JavaScript: that multiply lands around 2.2e16, past
   * Number.MAX_SAFE_INTEGER, so the low bits are lost to floating point
   * and the sequence collapses into a handful of values. The first
   * draft of this did exactly that and produced a shop where one
   * painting sold seven times. Math.imul keeps every step inside 32
   * bits, where it belongs.
   */
  let seed = 0x9e3779b9;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T,>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(next() * list.length))];

  /**
   * What gets rung up, weighted like a real shop rather than uniformly.
   *
   * A uniform pick sells as many $380 paintings as $3 stickers, which
   * makes the day's takings nonsense and the reports useless as a
   * demonstration. Stickers and drinks move; art barely does.
   */
  const weightOf = (item: PosItem): number => {
    switch (item.categoryId) {
      case "cat-stickers": return 28;
      case "cat-drinks": return 24;
      case "cat-tees": return 16;
      case "cat-hats": return 12;
      case "cat-hoodies": return 8;
      // Rare, but it has to happen: an Art Collective sale is the one
      // that shows consignment running through the same till.
      case "cat-art": return 3;
      default: return 8;
    }
  };
  const weighted: PosItem[] = DEMO_ITEMS
    // Nothing sells what it does not have. Without this the day's
    // trading would include the sold-out tee, and the Items screen
    // would be flagging something it had just sold six of.
    .filter((item) => item.variations.some((v) => v.stock === null || v.stock > 0))
    .flatMap((item) => new Array<PosItem>(weightOf(item)).fill(item));

  // A one of one can be sold once. Tracked across the whole day so the
  // report never shows three of a painting that only exists once.
  const soldOneOfOnes = new Set<string>();

  const orders: PosOrder[] = [];
  const baskets = 34;

  for (let i = 0; i < baskets; i++) {
    // Trading hours, busiest mid-afternoon.
    const hour = 10 + Math.floor(Math.pow(next(), 0.7) * 9);
    const minute = Math.floor(next() * 60);
    const at = `${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`;
    const cashier = pick(DEMO_TEAM.filter((t) => t.role !== "OWNER"));

    let ticket = emptyTicket(at, cashier.id);
    const lineCount = 1 + Math.floor(next() * 3);
    for (let l = 0; l < lineCount; l++) {
      const item = pick(weighted);
      const oneOfOne = item.categoryId === "cat-art" && item.variations[0].stock === 1;
      if (oneOfOne && soldOneOfOnes.has(item.id)) continue;
      if (oneOfOne) soldOneOfOnes.add(item.id);

      const v = pick(item.variations);
      // Nobody buys two of the same painting.
      const quantity = item.categoryId === "cat-art" ? 1 : 1 + Math.floor(next() * 2);
      ticket = addItem(ticket, item, v, at, { quantity });
    }
    if (ticket.lines.length === 0) continue;

    // About one in six has a discount on it.
    if (next() < 0.17) {
      ticket = addOrderDiscount(ticket, applied(pick(DEMO_DISCOUNTS.filter((d) => d.scope === "ORDER"))), at);
    }

    const priced = priceTicket(ticket, { taxes: DEMO_TAXES });
    if (priced.totalCents <= 0) continue;

    // Roughly a third cash, which is high, but it is a shop on a beach.
    const payCash = next() < 0.34;
    const tenders = payCash
      ? [cashTender({ totalCents: priced.totalCents, tenders: [] },
          Math.ceil(priced.totalCents / 500) * 500, at, { teamMemberId: cashier.id }).tender]
      : [exactTender({ totalCents: priced.totalCents, tenders: [] }, "CARD", priced.totalCents, at, {
          cardBrand: pick(["VISA", "MASTERCARD", "AMEX", "DISCOVER"]),
          cardLast4: String(1000 + Math.floor(next() * 8999)),
          entryMethod: next() < 0.8 ? "CONTACTLESS" : "EMV",
          teamMemberId: cashier.id,
          tipCents: next() < 0.3 ? Math.round(priced.netSalesCents * pick([0.15, 0.18, 0.2])) : 0,
        })];

    orders.push({
      id: `demo-${i}`,
      receiptNumber: `A-${String(1000 + i).slice(1)}`,
      ticket,
      priced,
      tenders,
      state: "COMPLETED",
      createdAt: at,
      closedAt: at,
      teamMemberId: cashier.id,
      customerId: next() < 0.25 ? pick(DEMO_CUSTOMERS).id : null,
      returns: [],
    });
  }

  return orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The day the showcase pretends it is. Fixed, so it never goes stale-looking. */
export const DEMO_DAY = "2026-12-19";
