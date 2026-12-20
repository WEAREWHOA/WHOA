"use client";

import { useCallback, useMemo, useState } from "react";

import { closeDrawer, drawerTotals, openDrawer, recordEvent } from "@/lib/pos/drawer";
import {
  DEMO_CUSTOMERS,
  DEMO_DISCOUNTS,
  DEMO_ITEMS,
  DEMO_SERVICE_CHARGES,
  DEMO_TAXES,
  DEMO_TEAM,
} from "@/lib/pos/demo";
import { priceTicket } from "@/lib/pos/pricing";
import { commitReturn, quoteReturn, type ReturnRequest } from "@/lib/pos/returns";
import {
  addCustomAmount,
  addItem,
  addLineDiscount,
  addOrderDiscount,
  addServiceCharge,
  applied,
  emptyTicket,
  parkTicket,
  removeLine,
  removeOrderDiscount,
  removeServiceCharge,
  resumeTicket,
  setCustomer,
  setQuantity,
  setTaxExempt,
  uid,
} from "@/lib/pos/ticket";
import type {
  DrawerShift,
  PosDiscount,
  PosItem,
  PosOrder,
  PosServiceCharge,
  PosVariation,
  Tender,
  Ticket,
} from "@/lib/pos/types";

/**
 * Everything the register knows, in one place.
 *
 * ONE STORE, NOT SEVERAL, because the screens are not independent: a
 * sale moves money into the drawer, a refund moves it out, both show up
 * in the reports, and the open tickets have to survive switching tabs.
 * Scattering that across each screen's own state is how a POS ends up
 * with a drawer total that disagrees with its own transaction list.
 *
 * It is all in memory and all made up. Nothing here talks to Square or
 * to Supabase: see lib/pos/demo.ts for why, and for what swapping it
 * out would involve. Everything it computes, though, runs through the
 * real engine in lib/pos, so the numbers on screen are the numbers the
 * real thing would produce.
 */

export type PosScreen = "register" | "orders" | "reports" | "drawer" | "items" | "guide";

export interface PosDraftState {
  screen: PosScreen;
  ticket: Ticket;
  parked: Ticket[];
  orders: PosOrder[];
  shift: DrawerShift;
  cashierId: string;
}

const CLOCK_START = Date.parse("2026-12-20T17:05:00.000Z");
let clockTick = 0;

/**
 * A clock that does not move on its own.
 *
 * Fixed start plus a step per call, so a demo recorded at midnight and
 * one recorded at noon look identical, and so a screenshot taken now
 * still makes sense next week. Real time would also make the reports
 * jump around between renders for no reason the viewer can see.
 */
function now(): string {
  clockTick += 1;
  return new Date(CLOCK_START + clockTick * 37_000).toISOString();
}

export function usePosDraft(seedOrders: PosOrder[]) {
  const [screen, setScreen] = useState<PosScreen>("register");
  const [cashierId, setCashierId] = useState(DEMO_TEAM[0].id);
  const [ticket, setTicket] = useState<Ticket>(() => emptyTicket(now(), DEMO_TEAM[0].id));
  const [parked, setParked] = useState<Ticket[]>([]);
  const [orders, setOrders] = useState<PosOrder[]>(seedOrders);
  const [shift, setShift] = useState<DrawerShift>(() =>
    openDrawer(20000, "2026-12-20T09:00:00.000Z", DEMO_TEAM[0].id, "shift-1"),
  );
  /** The sale just completed, for the receipt screen. */
  const [lastOrder, setLastOrder] = useState<PosOrder | null>(null);
  const [tipCents, setTipCents] = useState(0);

  const priced = useMemo(
    () => priceTicket(ticket, { taxes: DEMO_TAXES, tipCents }),
    [ticket, tipCents],
  );

  // --- the basket ----------------------------------------------------

  const add = useCallback((item: PosItem, variation: PosVariation, quantity = 1) => {
    setTicket((t) => addItem(t, item, variation, now(), { quantity }));
  }, []);

  const addCustom = useCallback((amountCents: number, name?: string) => {
    setTicket((t) => addCustomAmount(t, amountCents, now(), { name }));
  }, []);

  const setQty = useCallback((lineUid: string, quantity: number) => {
    setTicket((t) => setQuantity(t, lineUid, quantity, now()));
  }, []);

  const remove = useCallback((lineUid: string) => {
    setTicket((t) => removeLine(t, lineUid, now()));
  }, []);

  const discountOrder = useCallback((discount: PosDiscount) => {
    setTicket((t) => addOrderDiscount(t, applied(discount), now()));
  }, []);

  const discountLine = useCallback((lineUid: string, discount: PosDiscount, percent?: number) => {
    setTicket((t) => addLineDiscount(t, lineUid, applied(discount, { percent }), now()));
  }, []);

  const undiscount = useCallback((discountUid: string) => {
    setTicket((t) => removeOrderDiscount(t, discountUid, now()));
  }, []);

  const charge = useCallback((serviceCharge: PosServiceCharge) => {
    setTicket((t) =>
      t.serviceCharges.some((c) => c.id === serviceCharge.id)
        ? removeServiceCharge(t, serviceCharge.id, now())
        : addServiceCharge(t, serviceCharge, now()),
    );
  }, []);

  const attachCustomer = useCallback((customerId: string | null) => {
    setTicket((t) => setCustomer(t, customerId, now()));
  }, []);

  const toggleExempt = useCallback(() => {
    setTicket((t) => setTaxExempt(t, !t.taxExempt, now()));
  }, []);

  const clear = useCallback(() => {
    setTicket(emptyTicket(now(), cashierId));
    setTipCents(0);
  }, [cashierId]);

  // --- parked tickets -------------------------------------------------

  const park = useCallback(
    (name: string) => {
      setParked((list) => [...list, parkTicket(ticket, name, now())]);
      setTicket(emptyTicket(now(), cashierId));
      setTipCents(0);
    },
    [ticket, cashierId],
  );

  const resume = useCallback(
    (id: string) => {
      const found = parked.find((t) => t.id === id);
      if (!found) return;
      setParked((list) => list.filter((t) => t.id !== id));
      setTicket(resumeTicket(found, now()));
      setTipCents(0);
    },
    [parked],
  );

  const discard = useCallback((id: string) => {
    setParked((list) => list.filter((t) => t.id !== id));
  }, []);

  // --- taking the money ------------------------------------------------

  /**
   * Finish the sale.
   *
   * Everything that follows a completed sale happens here and nowhere
   * else: the order is recorded, cash tenders hit the drawer, and the
   * receipt is handed to the screen. Doing any of it at the call site
   * is how a cash sale ends up missing from the drawer count.
   */
  const completeSale = useCallback(
    (tenders: Tender[]) => {
      const at = now();
      const order: PosOrder = {
        id: uid("o"),
        receiptNumber: `A-${String(1100 + orders.length).slice(1)}`,
        ticket: { ...ticket, state: "COMPLETED" },
        priced,
        tenders,
        state: "COMPLETED",
        createdAt: at,
        closedAt: at,
        teamMemberId: cashierId,
        customerId: ticket.customerId,
        returns: [],
      };

      setOrders((list) => [order, ...list]);

      const cash = tenders.filter((t) => t.type === "CASH");
      if (cash.length > 0) {
        const total = cash.reduce((s, t) => s + t.amountCents, 0);
        setShift((s) =>
          recordEvent(s, {
            id: uid("ev"),
            type: "CASH_SALE",
            amountCents: total,
            description: `Sale ${order.receiptNumber}`,
            createdAt: at,
            teamMemberId: cashierId,
          }),
        );
      }

      setLastOrder(order);
      setTicket(emptyTicket(at, cashierId));
      setTipCents(0);
      return order;
    },
    [ticket, priced, orders.length, cashierId],
  );

  const refund = useCallback(
    (orderId: string, request: ReturnRequest) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return null;
      const quote = quoteReturn(order, request);
      if (quote.problems.length > 0) return quote;

      const at = now();
      const { order: updated, refund: receipt } = commitReturn(order, quote, request, at, uid("r"));
      setOrders((list) => list.map((o) => (o.id === orderId ? updated : o)));

      const cashBack = quote.tenders
        .filter((t) => t.type === "CASH")
        .reduce((s, t) => s + t.amountCents, 0);
      if (cashBack > 0) {
        setShift((s) =>
          recordEvent(s, {
            id: uid("ev"),
            type: "CASH_REFUND",
            amountCents: cashBack,
            description: `Refund ${order.receiptNumber}`,
            createdAt: at,
            teamMemberId: cashierId,
          }),
        );
      }
      return { ...quote, committed: receipt };
    },
    [orders, cashierId],
  );

  // --- the drawer -------------------------------------------------------

  const drawerEvent = useCallback(
    (type: "PAID_IN" | "PAID_OUT" | "NO_SALE", amountCents: number, description: string) => {
      setShift((s) =>
        recordEvent(s, {
          id: uid("ev"),
          type,
          amountCents,
          description,
          createdAt: now(),
          teamMemberId: cashierId,
        }),
      );
    },
    [cashierId],
  );

  const closeShift = useCallback(
    (countedCents: number, note: string | null) => {
      setShift((s) => closeDrawer(s, countedCents, now(), cashierId, note));
    },
    [cashierId],
  );

  const reopenShift = useCallback(() => {
    setShift(openDrawer(20000, now(), cashierId, uid("shift")));
  }, [cashierId]);

  return {
    // state
    screen,
    setScreen,
    ticket,
    priced,
    parked,
    orders,
    shift,
    totals: drawerTotals(shift),
    cashierId,
    setCashierId,
    lastOrder,
    setLastOrder,
    tipCents,
    setTipCents,
    // reference data
    items: DEMO_ITEMS,
    discounts: DEMO_DISCOUNTS,
    serviceCharges: DEMO_SERVICE_CHARGES,
    customers: DEMO_CUSTOMERS,
    team: DEMO_TEAM,
    taxes: DEMO_TAXES,
    // actions
    add,
    addCustom,
    setQty,
    remove,
    discountOrder,
    discountLine,
    undiscount,
    charge,
    attachCustomer,
    toggleExempt,
    clear,
    park,
    resume,
    discard,
    completeSale,
    refund,
    drawerEvent,
    closeShift,
    reopenShift,
  };
}

export type PosDraft = ReturnType<typeof usePosDraft>;
