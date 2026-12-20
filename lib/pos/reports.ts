import { sum, type Cents } from "./money";
import type { PosCategory, PosItem, PosOrder, TenderType } from "./types";

/**
 * What the day did.
 *
 * GROSS, NET AND TOTAL ARE THREE DIFFERENT NUMBERS and a report that
 * confuses them is worse than no report. The definitions used
 * throughout, which are Square's:
 *
 *   gross sales    every item at its full price, before anything
 *   discounts      what was taken off
 *   net sales      gross - discounts. The line a shop is judged on.
 *   tax            collected on behalf of the state. Not revenue.
 *   tips           collected on behalf of staff. Not revenue either.
 *   total collected  net + service charges + tax + tips - refunds
 *
 * Tax and tips are money the shop is holding, not money it earned, so
 * they are reported beside net sales and never inside it. Getting that
 * wrong overstates a small shop's revenue by about a tenth, every day,
 * which is the kind of error that is only discovered by an accountant.
 *
 * REFUNDS COME OFF, and they come off the day they were given, not the
 * day of the original sale. That is how the cash actually moved, and it
 * is what has to reconcile against the drawer.
 *
 * Pure: give it orders, get numbers. No clock, no database, so a report
 * for any window can be produced by filtering the orders first.
 */

export interface SalesSummary {
  orderCount: number;
  itemsSold: number;
  grossSalesCents: Cents;
  discountCents: Cents;
  netSalesCents: Cents;
  taxCents: Cents;
  serviceChargeCents: Cents;
  tipCents: Cents;
  refundCents: Cents;
  /** What actually came in. */
  totalCollectedCents: Cents;
  /** Net sales over order count. */
  averageSaleCents: Cents;
  /** Where known. Null when no line carried a cost. */
  costOfGoodsCents: Cents | null;
  grossMarginCents: Cents | null;
  grossMarginPercent: number | null;
}

export function summarize(orders: PosOrder[]): SalesSummary {
  const live = orders.filter((o) => o.state !== "CANCELED");

  const gross = sum(live.map((o) => o.priced.grossSalesCents));
  const discounts = sum(live.map((o) => o.priced.totalDiscountCents));
  const net = sum(live.map((o) => o.priced.netSalesCents));
  const tax = sum(live.map((o) => o.priced.totalTaxCents));
  const charges = sum(live.map((o) => o.priced.totalServiceChargeCents));
  const tips = sum(live.map((o) => sum(o.tenders.map((t) => t.tipCents))));
  const refunds = sum(live.flatMap((o) => o.returns.map((r) => r.totalCents)));
  const items = sum(live.map((o) => sum(o.ticket.lines.map((l) => l.quantity))));

  // Only counted where every line knows its cost; a partial figure
  // would read as a margin and be wrong.
  const costed = live.flatMap((o) => o.ticket.lines);
  const knowsCost = costed.length > 0 && costed.every((l) => l.unitCostCents !== null);
  const cost = knowsCost ? sum(costed.map((l) => (l.unitCostCents ?? 0) * l.quantity)) : null;

  return {
    orderCount: live.length,
    itemsSold: items,
    grossSalesCents: gross,
    discountCents: discounts,
    netSalesCents: net,
    taxCents: tax,
    serviceChargeCents: charges,
    tipCents: tips,
    refundCents: refunds,
    totalCollectedCents: net + charges + tax + tips - refunds,
    averageSaleCents: live.length === 0 ? 0 : Math.round(net / live.length),
    costOfGoodsCents: cost,
    grossMarginCents: cost === null ? null : net - cost,
    grossMarginPercent: cost === null || net === 0 ? null : Math.round(((net - cost) / net) * 1000) / 10,
  };
}

export interface ItemSales {
  name: string;
  variationName: string | null;
  quantity: number;
  grossCents: Cents;
  discountCents: Cents;
  netCents: Cents;
}

export function salesByItem(orders: PosOrder[]): ItemSales[] {
  const byKey = new Map<string, ItemSales>();

  for (const order of orders) {
    if (order.state === "CANCELED") continue;
    for (const line of order.priced.lines) {
      const key = `${line.name}|${line.variationName ?? ""}`;
      const row = byKey.get(key) ?? {
        name: line.name,
        variationName: line.variationName,
        quantity: 0,
        grossCents: 0,
        discountCents: 0,
        netCents: 0,
      };
      row.quantity += line.quantity;
      row.grossCents += line.grossCents;
      row.discountCents += line.discountCents;
      row.netCents += line.grossCents - line.discountCents;
      byKey.set(key, row);
    }
  }

  return [...byKey.values()].sort((a, b) => b.netCents - a.netCents);
}

export function salesByCategory(
  orders: PosOrder[],
  items: PosItem[],
  categories: PosCategory[],
): { name: string; quantity: number; netCents: Cents }[] {
  const categoryOfItem = new Map(items.map((i) => [i.id, i.categoryId]));
  const nameOfCategory = new Map(categories.map((c) => [c.id, c.name]));
  const byCategory = new Map<string, { name: string; quantity: number; netCents: Cents }>();

  for (const order of orders) {
    if (order.state === "CANCELED") continue;
    for (const line of order.ticket.lines) {
      const priced = order.priced.lines.find((p) => p.uid === line.uid);
      if (!priced) continue;
      const categoryId = line.itemId ? categoryOfItem.get(line.itemId) : null;
      // A custom amount belongs to no category, and saying so is more
      // honest than filing it under the first one.
      const name = categoryId ? (nameOfCategory.get(categoryId) ?? "Uncategorised") : "Uncategorised";
      const row = byCategory.get(name) ?? { name, quantity: 0, netCents: 0 };
      row.quantity += priced.quantity;
      row.netCents += priced.grossCents - priced.discountCents;
      byCategory.set(name, row);
    }
  }

  return [...byCategory.values()].sort((a, b) => b.netCents - a.netCents);
}

export function salesByTender(orders: PosOrder[]): { type: TenderType; count: number; amountCents: Cents }[] {
  const byType = new Map<TenderType, { type: TenderType; count: number; amountCents: Cents }>();

  for (const order of orders) {
    if (order.state === "CANCELED") continue;
    for (const tender of order.tenders) {
      const row = byType.get(tender.type) ?? { type: tender.type, count: 0, amountCents: 0 };
      row.count += 1;
      row.amountCents += tender.amountCents + tender.tipCents;
      byType.set(tender.type, row);
    }
  }

  return [...byType.values()].sort((a, b) => b.amountCents - a.amountCents);
}

/** Takings by hour of the day, for staffing. Always all 24, so a quiet hour reads as quiet. */
export function salesByHour(orders: PosOrder[]): { hour: number; orderCount: number; netCents: Cents }[] {
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, orderCount: 0, netCents: 0 }));

  for (const order of orders) {
    if (order.state === "CANCELED") continue;
    const hour = new Date(order.createdAt).getHours();
    if (!Number.isFinite(hour)) continue;
    hours[hour].orderCount += 1;
    hours[hour].netCents += order.priced.netSalesCents;
  }

  return hours;
}

export function salesByTeamMember(
  orders: PosOrder[],
  names: Map<string, string>,
): { teamMemberId: string; name: string; orderCount: number; netCents: Cents }[] {
  const byMember = new Map<string, { teamMemberId: string; name: string; orderCount: number; netCents: Cents }>();

  for (const order of orders) {
    if (order.state === "CANCELED") continue;
    const id = order.teamMemberId ?? "unassigned";
    const row = byMember.get(id) ?? {
      teamMemberId: id,
      name: names.get(id) ?? "Unassigned",
      orderCount: 0,
      netCents: 0,
    };
    row.orderCount += 1;
    row.netCents += order.priced.netSalesCents;
    byMember.set(id, row);
  }

  return [...byMember.values()].sort((a, b) => b.netCents - a.netCents);
}

export function discountsGiven(orders: PosOrder[]): { name: string; count: number; amountCents: Cents }[] {
  const byName = new Map<string, { name: string; count: number; amountCents: Cents }>();

  for (const order of orders) {
    if (order.state === "CANCELED") continue;
    for (const discount of order.priced.discountLines) {
      const row = byName.get(discount.name) ?? { name: discount.name, count: 0, amountCents: 0 };
      row.count += 1;
      row.amountCents += discount.amountCents;
      byName.set(discount.name, row);
    }
  }

  return [...byName.values()].sort((a, b) => b.amountCents - a.amountCents);
}

export function taxesCollected(orders: PosOrder[]): { name: string; amountCents: Cents }[] {
  const byName = new Map<string, { name: string; amountCents: Cents }>();

  for (const order of orders) {
    if (order.state === "CANCELED") continue;
    for (const tax of order.priced.taxLines) {
      const row = byName.get(tax.name) ?? { name: tax.name, amountCents: 0 };
      row.amountCents += tax.amountCents;
      byName.set(tax.name, row);
    }
  }

  return [...byName.values()].sort((a, b) => b.amountCents - a.amountCents);
}

/** Orders within a window, by when the sale happened. */
export function ordersBetween(orders: PosOrder[], fromIso: string, toIso: string): PosOrder[] {
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  return orders.filter((o) => {
    const at = Date.parse(o.createdAt);
    return Number.isFinite(at) && at >= from && at <= to;
  });
}
