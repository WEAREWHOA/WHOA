"use client";

import { useMemo, useState } from "react";

import { DEMO_CATEGORIES } from "@/lib/pos/demo";
import { formatMoney } from "@/lib/pos/money";
import { salesByItem } from "@/lib/pos/reports";
import type { PosDraft } from "./usePosDraft";

/**
 * What is on the shelf.
 *
 * SORTED BY WHAT NEEDS ATTENTION, not alphabetically. A stock screen
 * exists to answer "what am I about to run out of", and a list in
 * name order buries that under the things that are fine. Out of stock
 * first, then low, then everything else.
 *
 * The "sold today" column is the other half of the question: four left
 * is comfortable for something that sells one a week and an emergency
 * for something that sells six a day.
 */
export default function ItemsScreen({ pos }: { pos: PosDraft }) {
  const [query, setQuery] = useState("");
  const soldToday = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of salesByItem(pos.orders)) {
      map.set(row.name, (map.get(row.name) ?? 0) + row.quantity);
    }
    return map;
  }, [pos.orders]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pos.items
      .filter((i) => !q || i.name.toLowerCase().includes(q))
      .map((item) => {
        const tracked = item.variations.every((v) => v.stock !== null);
        const stock = tracked
          ? item.variations.reduce((total, v) => total + (v.stock ?? 0), 0)
          : null;
        return {
          item,
          stock,
          sold: soldToday.get(item.name) ?? 0,
          category: DEMO_CATEGORIES.find((c) => c.id === item.categoryId)?.name ?? "—",
          rank: stock === null ? 3 : stock <= 0 ? 0 : stock <= 4 ? 1 : 2,
        };
      })
      .sort((a, b) => a.rank - b.rank || (a.stock ?? 999) - (b.stock ?? 999));
  }, [pos.items, query, soldToday]);

  const out = rows.filter((r) => r.rank === 0).length;
  const low = rows.filter((r) => r.rank === 1).length;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <h2 className="font-display text-xl tracking-wide">Items</h2>
      <p className="mt-1 text-sm text-muted">
        {out > 0 && <span className="text-flame-ink">{out} out of stock. </span>}
        {low > 0 && <span className="text-flame-ink">{low} running low. </span>}
        {out === 0 && low === 0 && "Everything is comfortably stocked."}
      </p>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search items"
        className="border-border-strong bg-surface-raised mt-3 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-flame-2"
      />

      <div className="border-border mt-3 overflow-hidden rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-surface-raised text-left text-[0.65rem] tracking-wide text-muted uppercase">
            <tr>
              <th className="px-3 py-2 font-semibold">Item</th>
              <th className="hidden px-3 py-2 font-semibold sm:table-cell">Category</th>
              <th className="px-3 py-2 text-right font-semibold">Price</th>
              <th className="px-3 py-2 text-right font-semibold">Sold</th>
              <th className="px-3 py-2 text-right font-semibold">Stock</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {rows.map(({ item, stock, sold, category, rank }) => (
              <tr key={item.id} className="bg-surface">
                <td className="px-3 py-2">
                  <span className="font-medium">{item.name}</span>
                  {item.variations.length > 1 && (
                    <span className="block text-xs text-muted">
                      {item.variations.map((v) => `${v.name} ${v.stock ?? "—"}`).join(" · ")}
                    </span>
                  )}
                </td>
                <td className="hidden px-3 py-2 text-muted sm:table-cell">{category}</td>
                <td className="px-3 py-2 text-right">{formatMoney(item.variations[0].priceCents)}</td>
                <td className="px-3 py-2 text-right text-muted">{sold || "—"}</td>
                <td className="px-3 py-2 text-right">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      rank === 0
                        ? "bg-flame-1/10 text-flame-ink"
                        : rank === 1
                          ? "bg-flame-2/15 text-flame-ink"
                          : "text-muted"
                    }`}
                  >
                    {stock === null ? "Untracked" : stock <= 0 ? "None" : stock}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted">
        Counts here are the showcase&rsquo;s own. The real register reads them from Square and
        writes them back as things sell, so the shop floor, the website and the till never disagree.
      </p>
    </div>
  );
}
