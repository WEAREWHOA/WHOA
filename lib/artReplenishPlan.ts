/**
 * The arithmetic behind the Replenish window, and the rule about who
 * may move a count.
 *
 * Pure on purpose: no database, no clock, no `server-only`. The same
 * functions run in the browser, where they fill the total in as
 * somebody types, and on the server, where they decide what actually
 * happens. If those two ever disagreed the artist would be shown one
 * number and another would be saved, so there is exactly one copy of
 * the sum.
 */

/** One variation as the window shows it. */
export interface ReplenishLine {
  variationId: string;
  variationName: string;
  /** What the book says right now. Shown, never editable. */
  current: number;
  /** What the artist typed into "adding". */
  adding: number;
}

/**
 * current + adding, which is the field the window fills in for them.
 *
 * NEGATIVES ARE NOT A WAY TO CORRECT A COUNT. This screen adds; it
 * cannot take away. An artist who thinks the number is too high has
 * either sold something outside the shop or is looking at a mistake,
 * and both of those are a conversation with staff rather than a
 * silent edit: letting the owner of the goods write the count down
 * would make shrinkage invisible, which is the one thing a stock book
 * is for. So anything below zero is read as zero.
 */
export function lineTotal(line: { current: number; adding: number }): number {
  return whole(line.current) + whole(line.adding);
}

/** Only the lines somebody actually filled in. */
export function changedLines(lines: ReplenishLine[]): ReplenishLine[] {
  return lines.filter((l) => whole(l.adding) > 0);
}

/** How many units are being added across the whole product. */
export function totalAdded(lines: ReplenishLine[]): number {
  return changedLines(lines).reduce((sum, l) => sum + whole(l.adding), 0);
}

/**
 * Where a replenishment goes, which is the whole safety question.
 *
 * Anything that can be sold in the shop waits for somebody to count it
 * in, exactly as the first drop-off does. Online-only does not, because
 * the artist is holding the goods and nobody else can count them.
 *
 * Note which way the test runs: it asks whether the product sells
 * RETAIL, not whether it sells online. A product that does both is
 * retail for this purpose, because the risk is the shelf count, and a
 * thing that can be rung up at the counter must be on the counter.
 */
export function replenishRoute(product: { sellsRetail: boolean }): "immediate" | "staff-confirm" {
  return product.sellsRetail ? "staff-confirm" : "immediate";
}

/**
 * A whole, non-negative number, whatever arrived.
 *
 * Form fields are strings, a number input accepts "e" and "-", and
 * JSON from a client is whatever the client felt like sending. Every
 * quantity in this file goes through here rather than being trusted.
 */
export function whole(value: unknown): number {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The most that may be added to one variation in one go.
 *
 * Not a business rule so much as a guard against a slipped keyboard:
 * somebody typing their phone number into "adding" should be refused,
 * not have ten thousand prints appear on the shelf.
 */
export const MAX_ADDED_PER_LINE = 1000;

export function tooMany(lines: ReplenishLine[]): ReplenishLine | null {
  return changedLines(lines).find((l) => whole(l.adding) > MAX_ADDED_PER_LINE) ?? null;
}
