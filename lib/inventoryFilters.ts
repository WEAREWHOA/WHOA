/**
 * Narrowing a few thousand lines down to the ones worth looking at.
 *
 * WHY THIS EXISTS. The INVENTORY tab listed the whole catalogue in
 * alphabetical order, two hundred rows at a time, and the only way to
 * find what had run out was to read it. Alphabetical order is the
 * right default for "where is that thing" and the wrong one for every
 * other reason somebody opens a stock screen, which is nearly always
 * one of: what is out, what is nearly out, what has never been
 * counted, and what is not being counted at all.
 *
 * Pure, and in its own file rather than in lib/inventoryAdmin.ts,
 * which reaches for Supabase the moment it is imported. These rules
 * are the kind that quietly drift (is zero "low"? is an untracked line
 * "out"?), so they are worth being able to exercise with a made-up
 * shop.
 */

import type { StockLine } from "@/lib/inventoryAdmin";

/**
 * Where "nearly out" starts.
 *
 * Three, chosen for a shop this size: a rail with three of a size left
 * is one good Saturday from empty, and a number much higher would put
 * most of the catalogue in a list meant to be short enough to act on.
 */
export const LOW_STOCK = 3;

export type StockFilter =
  | "all"
  | "attention"
  | "out"
  | "low"
  | "unseen"
  | "untracked"
  | "consignment"
  | "unlabelled";

export const FILTERS: { id: StockFilter; label: string; blurb: string }[] = [
  { id: "all", label: "Everything", blurb: "The whole catalogue, alphabetically." },
  {
    id: "attention",
    label: "Needs attention",
    blurb: "Out, nearly out, or never counted. The short list worth working through.",
  },
  { id: "out", label: "Out of stock", blurb: "Counted, and the count is zero." },
  { id: "low", label: `${LOW_STOCK} or fewer`, blurb: "Still sellable, nearly gone." },
  { id: "unseen", label: "Never counted", blurb: "In the catalogue, no row in the stock book." },
  {
    id: "untracked",
    label: "Not counted",
    blurb: "Deliberately untracked: made to order, or a service.",
  },
  {
    id: "consignment",
    label: "Consignment",
    blurb: "Work we are holding for an artist. On our shelf, not our stock.",
  },
  { id: "unlabelled", label: "No label", blurb: "Nothing tagged yet, so nothing to scan." },
];

export function isStockFilter(value: string | undefined): value is StockFilter {
  return FILTERS.some((f) => f.id === value);
}

/**
 * Whether a line is one somebody should do something about.
 *
 * AN UNTRACKED LINE IS NEVER OUT OF STOCK, which is the subtle one. A
 * made-to-order item sits at a quantity of zero for ever and is
 * perfectly fine; putting it in the "out of stock" list would bury the
 * real ones under it and teach everybody to ignore the list.
 */
export function isOut(line: StockLine): boolean {
  return line.tracked && !line.unseen && line.quantity <= 0;
}

export function isLow(line: StockLine): boolean {
  return line.tracked && !line.unseen && line.quantity > 0 && line.quantity <= LOW_STOCK;
}

export function needsAttention(line: StockLine): boolean {
  return isOut(line) || isLow(line) || line.unseen;
}

export interface FilterInput {
  query?: string;
  filter?: StockFilter;
  /** Variation ids that already carry a live label. */
  labelled?: ReadonlySet<string>;
}

/**
 * Search and filter together, in that order.
 *
 * Search first because it is what somebody typed, so it should narrow
 * everything else rather than be narrowed by it: "tee" plus "out of
 * stock" means the tees that are out, not the out-of-stock lines that
 * happen to be tees. Same set either way; the order is stated so the
 * next person does not have to work it out.
 */
export function filterStockLines(lines: StockLine[], input: FilterInput): StockLine[] {
  const needle = (input.query ?? "").trim().toLowerCase();
  const filter = input.filter ?? "all";
  const labelled = input.labelled ?? new Set<string>();

  const searched = needle
    ? lines.filter(
        (line) =>
          line.productName.toLowerCase().includes(needle) ||
          line.variationName.toLowerCase().includes(needle) ||
          (line.sku ?? "").toLowerCase().includes(needle),
      )
    : lines;

  switch (filter) {
    case "all":
      return searched;
    case "attention":
      return searched.filter(needsAttention);
    case "out":
      return searched.filter(isOut);
    case "low":
      return searched.filter(isLow);
    case "unseen":
      return searched.filter((l) => l.unseen);
    case "untracked":
      return searched.filter((l) => !l.tracked);
    case "consignment":
      return searched.filter((l) => l.consignmentCode !== null);
    case "unlabelled":
      return searched.filter((l) => !labelled.has(l.variationId));
  }
}

/** The numbers above the list, so the filters say how much is behind them. */
export interface StockSummary {
  total: number;
  counted: number;
  unseen: number;
  out: number;
  low: number;
  untracked: number;
  consignment: number;
  unlabelled: number;
}

export function summarise(lines: StockLine[], labelled: ReadonlySet<string>): StockSummary {
  return {
    total: lines.length,
    counted: lines.filter((l) => !l.unseen).length,
    unseen: lines.filter((l) => l.unseen).length,
    out: lines.filter(isOut).length,
    low: lines.filter(isLow).length,
    untracked: lines.filter((l) => !l.tracked).length,
    consignment: lines.filter((l) => l.consignmentCode !== null).length,
    unlabelled: lines.filter((l) => !labelled.has(l.variationId)).length,
  };
}

export function countFor(filter: StockFilter, s: StockSummary): number {
  switch (filter) {
    case "all":
      return s.total;
    case "attention":
      return s.out + s.low + s.unseen;
    case "out":
      return s.out;
    case "low":
      return s.low;
    case "unseen":
      return s.unseen;
    case "untracked":
      return s.untracked;
    case "consignment":
      return s.consignment;
    case "unlabelled":
      return s.unlabelled;
  }
}
