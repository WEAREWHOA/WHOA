"use client";

import { useMemo } from "react";

import { DEMO_CATEGORIES } from "@/lib/pos/demo";
import { formatMoney } from "@/lib/pos/money";
import {
  discountsGiven,
  salesByCategory,
  salesByHour,
  salesByItem,
  salesByTeamMember,
  salesByTender,
  summarize,
  taxesCollected,
} from "@/lib/pos/reports";
import type { PosDraft } from "./usePosDraft";

/**
 * What the day did.
 *
 * GROSS, NET AND COLLECTED ARE SHOWN SEPARATELY and labelled, because
 * they are three different numbers and the difference between them is
 * where a shop's understanding of its own trading lives. Tax and tips
 * are money being held for somebody else, so they sit outside net sales
 * rather than inside it: see the note at the top of lib/pos/reports.ts.
 *
 * Every figure is computed from the orders by the same functions a real
 * report would use. Nothing here is a fixture.
 */
export default function ReportsScreen({ pos }: { pos: PosDraft }) {
  const orders = pos.orders;
  const summary = useMemo(() => summarize(orders), [orders]);
  const byItem = useMemo(() => salesByItem(orders).slice(0, 8), [orders]);
  const byCategory = useMemo(
    () => salesByCategory(orders, pos.items, DEMO_CATEGORIES),
    [orders, pos.items],
  );
  const byTender = useMemo(() => salesByTender(orders), [orders]);
  const byHour = useMemo(() => salesByHour(orders).filter((h) => h.orderCount > 0), [orders]);
  const byMember = useMemo(
    () => salesByTeamMember(orders, new Map(pos.team.map((t) => [t.id, t.name]))),
    [orders, pos.team],
  );
  const discounts = useMemo(() => discountsGiven(orders), [orders]);
  const taxes = useMemo(() => taxesCollected(orders), [orders]);

  const peak = Math.max(1, ...byHour.map((h) => h.netCents));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <h2 className="font-display text-xl tracking-wide">Today</h2>
      <p className="mt-1 text-sm text-muted">
        {summary.orderCount} sales · {summary.itemsSold} items
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Net sales" value={formatMoney(summary.netSalesCents)} big />
        <Stat label="Collected" value={formatMoney(summary.totalCollectedCents)} />
        <Stat label="Average sale" value={formatMoney(summary.averageSaleCents)} />
        <Stat
          label="Gross margin"
          value={summary.grossMarginPercent === null ? "—" : `${summary.grossMarginPercent}%`}
        />
      </div>

      <div className="card-surface mt-4 rounded-xl p-4">
        <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">How it adds up</h3>
        <dl className="mt-2 space-y-1 text-sm">
          <Row label="Gross sales" value={formatMoney(summary.grossSalesCents)} />
          <Row label="Discounts" value={`−${formatMoney(summary.discountCents)}`} />
          <Row label="Net sales" value={formatMoney(summary.netSalesCents)} strong />
          <Row label="Service charges" value={formatMoney(summary.serviceChargeCents)} />
          <Row label="Tax collected" value={formatMoney(summary.taxCents)} muted />
          <Row label="Tips" value={formatMoney(summary.tipCents)} muted />
          <Row label="Refunds" value={`−${formatMoney(summary.refundCents)}`} />
          <Row label="Total collected" value={formatMoney(summary.totalCollectedCents)} strong />
        </dl>
        <p className="mt-3 text-xs text-muted">
          Tax and tips sit outside net sales because they are being held for somebody else. Counting
          them as revenue overstates a shop like this by about a tenth.
        </p>
      </div>

      {byHour.length > 0 && (
        <section className="mt-5">
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">By hour</h3>
          {/* h-full on the column matters: a percentage height resolves
              against the parent's height, and a flex child sized by its
              content has none, so the bars collapsed to nothing. */}
          <div className="mt-2 flex h-28 items-stretch gap-1">
            {byHour.map((h) => (
              <div key={h.hour} className="flex h-full flex-1 flex-col justify-end gap-1">
                <div
                  className="bg-flame-2/70 border-flame-2 w-full rounded-t border-t-2"
                  style={{ height: `${Math.max(3, (h.netCents / peak) * 100)}%` }}
                  title={`${h.hour}:00 — ${formatMoney(h.netCents)}`}
                />
                <span className="shrink-0 text-center text-[0.55rem] text-muted">{h.hour}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <TwoUp>
        <Panel title="Top items">
          {byItem.map((i) => (
            <Row
              key={`${i.name}-${i.variationName}`}
              label={`${i.name}${i.variationName ? ` · ${i.variationName}` : ""} ×${i.quantity}`}
              value={formatMoney(i.netCents)}
            />
          ))}
        </Panel>
        <Panel title="By category">
          {byCategory.map((c) => (
            <Row key={c.name} label={`${c.name} ×${c.quantity}`} value={formatMoney(c.netCents)} />
          ))}
        </Panel>
      </TwoUp>

      <TwoUp>
        <Panel title="By payment">
          {byTender.map((t) => (
            <Row
              key={t.type}
              label={`${tenderName(t.type)} ×${t.count}`}
              value={formatMoney(t.amountCents)}
            />
          ))}
        </Panel>
        <Panel title="By team member">
          {byMember.map((m) => (
            <Row key={m.teamMemberId} label={`${m.name} ×${m.orderCount}`} value={formatMoney(m.netCents)} />
          ))}
        </Panel>
      </TwoUp>

      <TwoUp>
        <Panel title="Discounts given">
          {discounts.length === 0 ? (
            <p className="text-sm text-muted">None today.</p>
          ) : (
            discounts.map((d) => (
              <Row key={d.name} label={`${d.name} ×${d.count}`} value={`−${formatMoney(d.amountCents)}`} />
            ))
          )}
        </Panel>
        <Panel title="Tax collected">
          {taxes.map((t) => (
            <Row key={t.name} label={t.name} value={formatMoney(t.amountCents)} />
          ))}
        </Panel>
      </TwoUp>
    </div>
  );
}

function tenderName(type: string): string {
  if (type === "SQUARE_GIFT_CARD") return "Gift card";
  if (type === "OTHER") return "Other";
  return type.charAt(0) + type.slice(1).toLowerCase();
}

function Stat({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div className="card-surface rounded-xl p-3">
      <p className="text-[0.65rem] font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className={`font-display mt-1 tracking-wide ${big ? "text-2xl" : "text-xl"}`}>{value}</p>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card-surface rounded-xl p-4">
      <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{title}</h3>
      <dl className="mt-2 space-y-1 text-sm">{children}</dl>
    </div>
  );
}

function TwoUp({ children }: { children: React.ReactNode }) {
  return <div className="mt-4 grid gap-3 lg:grid-cols-2">{children}</div>;
}

function Row({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-3 ${strong ? "border-border border-t pt-1 font-semibold" : ""} ${
        muted ? "text-muted" : ""
      }`}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className="shrink-0">{value}</span>
    </div>
  );
}
