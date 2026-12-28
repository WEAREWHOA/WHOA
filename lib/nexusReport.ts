import "server-only";

import { assessNexus, type NexusRow, type StateSales } from "@/lib/nexus";
import { getSupabase } from "@/lib/supabase";

/**
 * Sales by state, out of the order mirror.
 *
 * Counted over two calendar years, because the thresholds read "in
 * the current or preceding calendar year" and a state crossed last
 * year counts this year even if this year is quiet.
 *
 * COMPLETED ORDERS ONLY, and shipped ones at that. An abandoned or
 * cancelled order is not a sale, and a collected one was not shipped
 * anywhere, so neither has anything to do with nexus in another
 * state.
 */
export async function salesByState(now = new Date()): Promise<StateSales[]> {
  const thisYear = now.getUTCFullYear();
  const from = new Date(Date.UTC(thisYear - 1, 0, 1)).toISOString();

  const byState = new Map<string, StateSales>();

  // Paged, because two years of orders is more than one PostgREST
  // response and a report that silently stops at a thousand rows is
  // worse than no report.
  const PAGE = 1000;
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await getSupabase()
      .from("square_orders")
      .select("ship_state, ship_country, total_money_cents, created_at, state")
      .gte("created_at", from)
      .not("ship_state", "is", null)
      .order("created_at")
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error(`Couldn't read orders by state: ${error.message}`);

    const rows = (data ?? []) as {
      ship_state: string | null;
      ship_country: string | null;
      total_money_cents: number | null;
      created_at: string | null;
      state: string | null;
    }[];

    for (const row of rows) {
      // Only the United States has state nexus thresholds, and a
      // Canadian province in this column would otherwise be counted
      // as if it were one.
      if ((row.ship_country ?? "US") !== "US") continue;
      if (row.state && row.state !== "COMPLETED") continue;

      const code = row.ship_state?.trim().toUpperCase();
      if (!code || code.length !== 2) continue;

      const year = row.created_at ? new Date(row.created_at).getUTCFullYear() : thisYear;
      const current = year === thisYear;

      const held = byState.get(code) ?? {
        state: code,
        thisYearCents: 0,
        lastYearCents: 0,
        thisYearOrders: 0,
        lastYearOrders: 0,
      };

      const cents = Math.max(0, Math.round(row.total_money_cents ?? 0));
      if (current) {
        held.thisYearCents += cents;
        held.thisYearOrders += 1;
      } else {
        held.lastYearCents += cents;
        held.lastYearOrders += 1;
      }
      byState.set(code, held);
    }

    if (rows.length < PAGE) break;
  }

  return [...byState.values()];
}

/** The report, ready for the screen. */
export async function nexusReport(now = new Date()): Promise<NexusRow[]> {
  return assessNexus(await salesByState(now));
}
