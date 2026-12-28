import { formatCents } from "@/lib/money";
import { HOME_STATE, needsAttention, type NexusRow } from "@/lib/nexus";

/**
 * Where the shop is getting close to owing sales tax.
 *
 * QUIET WHEN THERE IS NOTHING TO SAY, which is most of the time and is
 * the point. A panel that shows twelve green rows every day is a panel
 * nobody reads on the day one of them turns red. When nothing is
 * close, this is one line saying so.
 *
 * The full table is still there underneath for anybody who wants it,
 * because "how much do we sell to Texas" is a reasonable question on
 * its own.
 */

export default function SalesTaxNexus({ rows }: { rows: NexusRow[] }) {
  const attention = needsAttention(rows);
  const thisYear = new Date().getUTCFullYear();

  return (
    <section className="card-surface mt-8 rounded-2xl p-5">
      <span className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">Sales tax</span>
      <h3 className="font-display mt-1 text-xl">Where we might owe it next</h3>
      <p className="mt-1 text-sm text-muted">
        We collect in {HOME_STATE} because we are here. Everywhere else, tax is only owed once
        sales into that state pass its threshold, so this watches the ones getting close. Shipped
        orders only, over {thisYear - 1} and {thisYear}, which is the window the thresholds are
        measured over.
      </p>

      {rows.length === 0 ? (
        <p className="mt-4 rounded-lg border border-border px-4 py-3 text-sm text-muted">
          No orders shipped outside {HOME_STATE} yet, so there is nothing to watch.
        </p>
      ) : attention.length === 0 ? (
        <p className="border-tier-icon bg-tier-icon/15 text-ok-ink mt-4 rounded-lg border px-4 py-3 text-sm">
          Nothing close. The busiest is {rows[0].state} at{" "}
          {formatCents(Math.max(rows[0].thisYearCents, rows[0].lastYearCents))} against a{" "}
          {formatCents(rows[0].threshold.salesCents)} threshold.
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {attention.map((row) => (
            <li
              key={row.state}
              className={`rounded-lg border px-4 py-3 text-sm ${
                row.standing === "over"
                  ? "border-flame-1/40 bg-flame-1/10 text-flame-ink"
                  : "border-flame-2/40 bg-flame-2/10 text-flame-ink"
              }`}
            >
              <p className="font-semibold">
                {row.state} · {Math.round(row.fraction * 100)}% of its threshold
              </p>
              <p className="mt-1">{row.note}</p>
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[0.65rem] tracking-wide text-muted uppercase">
                <th className="py-1 pr-4">State</th>
                <th className="py-1 pr-4">{thisYear}</th>
                <th className="py-1 pr-4">{thisYear - 1}</th>
                <th className="py-1 pr-4">Orders</th>
                <th className="py-1">Threshold</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.state} className="border-t border-border">
                  <td className="py-1 pr-4 font-semibold">{row.state}</td>
                  <td className="py-1 pr-4">{formatCents(row.thisYearCents)}</td>
                  <td className="py-1 pr-4">{formatCents(row.lastYearCents)}</td>
                  <td className="py-1 pr-4">{row.thisYearOrders + row.lastYearOrders}</td>
                  <td className="py-1 text-muted">
                    {formatCents(row.threshold.salesCents)}
                    {row.assumedThreshold ? " (assumed)" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-xs text-muted">
        A guide, not advice, and it changes nothing by itself. Thresholds vary by state and move;
        anything marked assumed is the common $100,000 rather than a figure we have checked. The
        other way to gain nexus is a physical presence, which includes selling at an event in
        another state, and no report can see that.
      </p>
    </section>
  );
}
