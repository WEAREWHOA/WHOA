import type { Cents } from "./money";
import type {
  AppliedDiscount,
  PosDiscount,
  PosItem,
  PosServiceCharge,
  PosVariation,
  Ticket,
  TicketLine,
  TicketLineModifier,
} from "./types";

/**
 * The basket, and every way a cashier can change it.
 *
 * IMMUTABLE THROUGHOUT. Every function takes a ticket and returns a new
 * one; nothing is mutated in place. That is not style, it is what makes
 * undo possible, what lets a parked ticket be stored and restored
 * without aliasing the live one, and what stops React from missing a
 * render because the object it is holding changed underneath it.
 *
 * None of this prices anything. Pricing is ./pricing, deliberately
 * separate, so the thing that decides what a customer owes can be
 * tested against a ticket built by hand rather than through a UI.
 */

let counter = 0;

/**
 * Ids for lines and applied discounts.
 *
 * Not crypto.randomUUID: this runs in the browser and in tests, and the
 * only requirement is uniqueness within one ticket. A counter plus a
 * suffix is enough and keeps test output readable.
 */
export function uid(prefix = "l"): string {
  counter += 1;
  return `${prefix}${counter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyTicket(now: string, openedBy: string | null = null): Ticket {
  return {
    id: uid("t"),
    name: null,
    lines: [],
    discounts: [],
    serviceCharges: [],
    customerId: null,
    note: null,
    taxExempt: false,
    createdAt: now,
    updatedAt: now,
    state: "DRAFT",
    openedBy,
  };
}

function touch(ticket: Ticket, now: string): Ticket {
  return { ...ticket, updatedAt: now };
}

/**
 * Add an item.
 *
 * MERGES WITH AN IDENTICAL LINE rather than stacking duplicates, which
 * is what a cashier scanning the same barcode four times expects to
 * see. "Identical" means the same variation with the same modifiers,
 * the same note and no line discount of its own: anything else is a
 * line somebody has deliberately made different, and merging it would
 * quietly throw that work away.
 */
export function addItem(
  ticket: Ticket,
  item: PosItem,
  variation: PosVariation,
  now: string,
  options: { quantity?: number; modifiers?: TicketLineModifier[]; note?: string | null } = {},
): Ticket {
  const quantity = Math.max(1, Math.trunc(options.quantity ?? 1));
  const modifiers = options.modifiers ?? [];
  const note = options.note ?? null;

  const mergeable = ticket.lines.findIndex(
    (line) =>
      line.variationId === variation.id &&
      line.discounts.length === 0 &&
      line.note === note &&
      sameModifiers(line.modifiers, modifiers),
  );

  if (mergeable >= 0) {
    const lines = ticket.lines.map((line, i) =>
      i === mergeable ? { ...line, quantity: line.quantity + quantity } : line,
    );
    return touch({ ...ticket, lines }, now);
  }

  const line: TicketLine = {
    uid: uid(),
    itemId: item.id,
    variationId: variation.id,
    name: item.name,
    variationName: variation.name === item.name ? null : variation.name,
    quantity,
    basePriceCents: variation.priceCents,
    modifiers,
    discounts: [],
    taxIds: item.taxIds,
    taxExempt: item.taxExempt ?? false,
    note,
    itemType: "ITEM",
    unitCostCents: variation.unitCostCents,
  };

  return touch({ ...ticket, lines: [...ticket.lines, line] }, now);
}

/**
 * The "ring up anything" key.
 *
 * Every till needs one, for the thing that is not in the catalog yet.
 * Taxed like an ordinary item unless told otherwise, because the
 * commonest use is a real product somebody has not entered.
 */
export function addCustomAmount(
  ticket: Ticket,
  amountCents: Cents,
  now: string,
  options: { name?: string; taxExempt?: boolean; note?: string | null } = {},
): Ticket {
  const line: TicketLine = {
    uid: uid(),
    itemId: null,
    variationId: null,
    name: options.name?.trim() || "Custom amount",
    variationName: null,
    quantity: 1,
    basePriceCents: Math.max(0, Math.round(amountCents)),
    modifiers: [],
    discounts: [],
    taxIds: [],
    taxExempt: options.taxExempt ?? false,
    note: options.note ?? null,
    itemType: "CUSTOM_AMOUNT",
    unitCostCents: null,
  };
  return touch({ ...ticket, lines: [...ticket.lines, line] }, now);
}

export function setQuantity(ticket: Ticket, lineUid: string, quantity: number, now: string): Ticket {
  const next = Math.trunc(quantity);
  // Zero removes it. A line of nothing is a line a cashier has to
  // notice and delete, which is one more thing to get wrong.
  if (next <= 0) return removeLine(ticket, lineUid, now);
  return touch(
    {
      ...ticket,
      lines: ticket.lines.map((l) => (l.uid === lineUid ? { ...l, quantity: next } : l)),
    },
    now,
  );
}

export function removeLine(ticket: Ticket, lineUid: string, now: string): Ticket {
  return touch({ ...ticket, lines: ticket.lines.filter((l) => l.uid !== lineUid) }, now);
}

export function setLineNote(ticket: Ticket, lineUid: string, note: string | null, now: string): Ticket {
  return touch(
    {
      ...ticket,
      lines: ticket.lines.map((l) => (l.uid === lineUid ? { ...l, note: note?.trim() || null } : l)),
    },
    now,
  );
}

export function setLineModifiers(
  ticket: Ticket,
  lineUid: string,
  modifiers: TicketLineModifier[],
  now: string,
): Ticket {
  return touch(
    {
      ...ticket,
      lines: ticket.lines.map((l) => (l.uid === lineUid ? { ...l, modifiers } : l)),
    },
    now,
  );
}

/** Turn a catalog discount, or a typed-in one, into an applied discount. */
export function applied(
  discount: PosDiscount,
  overrides: { percent?: number; amountCents?: Cents; approvedBy?: string } = {},
): AppliedDiscount {
  return {
    uid: uid("d"),
    discountId: discount.id,
    name: discount.name,
    type: discount.type,
    percent: overrides.percent ?? discount.percent,
    amountCents: overrides.amountCents ?? discount.amountCents,
    scope: discount.scope,
    ...(overrides.approvedBy ? { approvedBy: overrides.approvedBy } : {}),
  };
}

export function addLineDiscount(
  ticket: Ticket,
  lineUid: string,
  discount: AppliedDiscount,
  now: string,
): Ticket {
  return touch(
    {
      ...ticket,
      lines: ticket.lines.map((l) =>
        l.uid === lineUid ? { ...l, discounts: [...l.discounts, discount] } : l,
      ),
    },
    now,
  );
}

export function removeLineDiscount(
  ticket: Ticket,
  lineUid: string,
  discountUid: string,
  now: string,
): Ticket {
  return touch(
    {
      ...ticket,
      lines: ticket.lines.map((l) =>
        l.uid === lineUid
          ? { ...l, discounts: l.discounts.filter((d) => d.uid !== discountUid) }
          : l,
      ),
    },
    now,
  );
}

export function addOrderDiscount(ticket: Ticket, discount: AppliedDiscount, now: string): Ticket {
  return touch({ ...ticket, discounts: [...ticket.discounts, discount] }, now);
}

export function removeOrderDiscount(ticket: Ticket, discountUid: string, now: string): Ticket {
  return touch({ ...ticket, discounts: ticket.discounts.filter((d) => d.uid !== discountUid) }, now);
}

export function addServiceCharge(ticket: Ticket, charge: PosServiceCharge, now: string): Ticket {
  return touch({ ...ticket, serviceCharges: [...ticket.serviceCharges, charge] }, now);
}

export function removeServiceCharge(ticket: Ticket, chargeId: string, now: string): Ticket {
  return touch(
    { ...ticket, serviceCharges: ticket.serviceCharges.filter((c) => c.id !== chargeId) },
    now,
  );
}

export function setCustomer(ticket: Ticket, customerId: string | null, now: string): Ticket {
  return touch({ ...ticket, customerId }, now);
}

export function setTicketNote(ticket: Ticket, note: string | null, now: string): Ticket {
  return touch({ ...ticket, note: note?.trim() || null }, now);
}

export function setTaxExempt(ticket: Ticket, exempt: boolean, now: string): Ticket {
  return touch({ ...ticket, taxExempt: exempt }, now);
}

/** Park it under a name, so the register is free for the next customer. */
export function parkTicket(ticket: Ticket, name: string, now: string): Ticket {
  return touch({ ...ticket, name: name.trim() || "Open ticket", state: "OPEN" }, now);
}

export function resumeTicket(ticket: Ticket, now: string): Ticket {
  return touch({ ...ticket, state: "DRAFT" }, now);
}

export function itemCount(ticket: Ticket): number {
  return ticket.lines.reduce((total, line) => total + line.quantity, 0);
}

export function isEmpty(ticket: Ticket): boolean {
  return ticket.lines.length === 0;
}

function sameModifiers(a: TicketLineModifier[], b: TicketLineModifier[]): boolean {
  if (a.length !== b.length) return false;
  const key = (m: TicketLineModifier) => `${m.modifierId}x${m.quantity}`;
  const left = a.map(key).sort().join("|");
  const right = b.map(key).sort().join("|");
  return left === right;
}
