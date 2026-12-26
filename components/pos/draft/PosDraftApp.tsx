"use client";

import Link from "next/link";
import { useState } from "react";

import { DEMO_LOCATION } from "@/lib/pos/demo";
import { formatMoney } from "@/lib/pos/money";
import type { PosOrder } from "@/lib/pos/types";
import DrawerScreen from "./DrawerScreen";
import GuideScreen from "./GuideScreen";
import ItemsScreen from "./ItemsScreen";
import OrdersScreen from "./OrdersScreen";
import PaymentSheet from "./PaymentSheet";
import RegisterScreen from "./RegisterScreen";
import ReceiptView from "./ReceiptView";
import ReportsScreen from "./ReportsScreen";
import { usePosDraft, type PosScreen } from "./usePosDraft";

/**
 * The register, assembled.
 *
 * One store at the top (usePosDraft) and six screens reading from it,
 * because the screens are not independent: a sale changes the drawer,
 * a refund changes the reports, and a parked ticket has to survive
 * switching tabs. See the note on the hook.
 *
 * The payment sheet and the receipt are overlays rather than screens,
 * because they are a sale in progress rather than a place to be: the
 * tab bar goes away while money is being taken, which is also what
 * stops somebody wandering off to Reports mid-transaction.
 */
const TABS: { id: PosScreen; label: string }[] = [
  { id: "register", label: "Register" },
  { id: "orders", label: "Transactions" },
  { id: "reports", label: "Reports" },
  { id: "drawer", label: "Drawer" },
  { id: "items", label: "Items" },
  { id: "guide", label: "Guide" },
];

export default function PosDraftApp({
  seedOrders,
  incomingScan,
}: {
  seedOrders: PosOrder[];
  /** A tag scanned on a phone, which sent staff here through /q/<code>. */
  incomingScan?: string | null;
}) {
  const pos = usePosDraft(seedOrders, incomingScan);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<PosOrder | null>(null);

  // Paper, not the overworld green the rest of the site stands on. A
  // register is a working surface somebody stares at all day, and
  // --muted on the field is 3.82:1, which fails; on paper it is
  // 5.52:1, the same as every other panel on the site.
  return (
    <div className="bg-surface flex h-dvh flex-col">
      <header className="border-border flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5">
        <Link
          href="/"
          className="font-display shrink-0 text-sm tracking-wide text-muted hover:text-foreground"
        >
          ← WHOA<span className="text-flame">.</span>
        </Link>

        <div className="min-w-0 text-center">
          <p className="truncate text-xs font-semibold tracking-[0.15em] uppercase">
            {DEMO_LOCATION}
          </p>
          <p className="text-[0.6rem] text-muted">
            Draft register · showcase data ·{" "}
            <button
              type="button"
              onClick={() => pos.setScreen("guide")}
              className="underline hover:text-foreground"
            >
              what is real
            </button>
          </p>
        </div>

        <select
          value={pos.cashierId}
          onChange={(e) => pos.setCashierId(e.target.value)}
          aria-label="Cashier"
          className="border-border-strong bg-surface-raised shrink-0 rounded-lg border px-2 py-1.5 text-xs outline-none focus:border-flame-2"
        >
          {pos.team.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </header>

      {pos.screen === "register" && (
        <RegisterScreen pos={pos} onCharge={() => setPaying(true)} />
      )}
      {pos.screen === "orders" && <OrdersScreen pos={pos} />}
      {pos.screen === "reports" && <ReportsScreen pos={pos} />}
      {pos.screen === "drawer" && <DrawerScreen pos={pos} />}
      {pos.screen === "items" && <ItemsScreen pos={pos} />}
      {pos.screen === "guide" && <GuideScreen pos={pos} />}

      <nav className="border-border bg-surface flex shrink-0 items-stretch overflow-x-auto border-t">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => pos.setScreen(tab.id)}
            aria-current={pos.screen === tab.id ? "page" : undefined}
            className={`flex-1 shrink-0 px-3 py-3 text-[0.65rem] font-semibold tracking-wide uppercase transition-colors ${
              pos.screen === tab.id
                ? "text-flame-ink border-flame-2 border-t-2"
                : "text-muted hover:text-foreground"
            }`}
          >
            {tab.label}
            {tab.id === "orders" && pos.parked.length > 0 && (
              <span className="bg-flame-2/20 text-flame-ink ml-1 rounded-full px-1.5 py-0.5 text-[0.55rem]">
                {pos.parked.length}
              </span>
            )}
          </button>
        ))}
      </nav>

      {paying && (
        <PaymentSheet
          pos={pos}
          onDone={(completed) => {
            setPaying(false);
            // The finished order arrives as an argument. Reading it off
            // the store here would get the previous one: see the note
            // on PaymentSheet's onDone.
            if (completed) setReceipt(completed);
          }}
        />
      )}

      {receipt && (
        <ReceiptView
          order={receipt}
          cashierName={pos.team.find((t) => t.id === receipt.teamMemberId)?.name ?? null}
          onClose={() => {
            setReceipt(null);
            pos.setLastOrder(null);
          }}
        />
      )}
    </div>
  );
}

export { formatMoney };
