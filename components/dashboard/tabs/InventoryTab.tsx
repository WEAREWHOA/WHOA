import Link from "next/link";

import CatalogueImportButton from "@/components/dashboard/CatalogueImportButton";
import CheckoutStylePanel from "@/components/dashboard/CheckoutStylePanel";
import SquarePushPanel from "@/components/dashboard/SquarePushPanel";
import type { CatalogueSource } from "@/lib/shopSettings";
import type { LineItemStyle } from "@/lib/checkoutOrder";

import { adjustStockAction, seedStockAction, setStockAction } from "@/app/inventory/actions";
import type { StockLine, StockMovement } from "@/lib/inventoryAdmin";
import {
  FILTERS,
  LOW_STOCK,
  countFor,
  isLow,
  isOut,
  type StockFilter,
  type StockSummary,
} from "@/lib/inventoryFilters";
import type { stuckPushes } from "@/lib/channelSync";

/**
 * The stock we keep, and every hand that moved it.
 *
 * Square has been the book and is moving out. This is where a count is
 * corrected now, and the ledger beside it is the thing Square used to
 * provide: without it the only answer to "why does this say three" is
 * a shrug, and that gets asked the first time a number looks wrong.
 *
 * PLAIN FORMS, NO CLIENT STATE, on purpose. This is read in a
 * stockroom on a phone with one bar of signal, so every control here
 * is a form or a link and works with the JavaScript still loading.
 * That is also why the label checkboxes carry `form="labelForm"`:
 * ticking boxes needs them in one form, and a form cannot be nested
 * inside the per-row forms that already set the counts.
 */

const ERRORS: Record<string, string> = {
  invalid: "That didn't come through — try again.",
  quantity: "A count has to be a whole number, zero or more.",
  short: "There isn't enough on the shelf to take that off it.",
  "nothing-ticked": "Tick the lines you want labels for first.",
  labels: "Couldn't make those labels — try again.",
  server: "Something went wrong saving that — try again.",
};

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const PAGE = 200;

/** Keep the search and the filter when a link changes one of them. */
function withParams(current: { q: string; filter: StockFilter; history: string }, patch: Partial<{ q: string; filter: StockFilter; history: string }>): string {
  const next = { ...current, ...patch };
  const search = new URLSearchParams();
  if (next.q) search.set("q", next.q);
  if (next.filter !== "all") search.set("filter", next.filter);
  if (next.history) search.set("history", next.history);
  const qs = search.toString();
  return qs ? `/portal/inventory?${qs}` : "/portal/inventory";
}

export default function InventoryTab({
  lines,
  total,
  summary,
  labels,
  movements,
  query,
  filter,
  history,
  stuck,
  saved,
  seeded,
  error,
  catalogueSource,
  ourProductCount,
  checkoutStyle,
  squarePushOn,
}: {
  lines: StockLine[];
  total: number;
  summary: StockSummary;
  /** Variation id to its live code, for the lines that carry one. */
  labels: Record<string, string>;
  movements: StockMovement[];
  query: string;
  filter: StockFilter;
  /** A variation id when the ledger below is one line's rather than the shop's. */
  history: string;
  stuck: Awaited<ReturnType<typeof stuckPushes>>;
  saved?: boolean;
  seeded?: string;
  error?: string;
  /** Which catalogue the shop is reading. See lib/shopSettings.ts. */
  catalogueSource: CatalogueSource;
  /** How many products our own tables hold, or null if unreadable. */
  ourProductCount: number | null;
  /** Whether checkout still names Square's catalogue objects. */
  checkoutStyle: LineItemStyle;
  /** Whether our products are still sent out to Square. */
  squarePushOn: boolean;
}) {
  // The whole catalogue is three forms a row, which is a lot of page on
  // a phone in a stockroom. Show the first screenful and let the search
  // and the filters reach the rest, rather than making everyone wait
  // for everything.
  const shown = lines.slice(0, PAGE);
  const names = new Map(lines.map((l) => [l.variationId, `${l.productName} · ${l.variationName}`]));
  const here = { q: query, filter, history };
  const historyName = history ? (names.get(history) ?? history) : null;

  return (
    <div>
      <span className="text-xs font-semibold tracking-[0.2em] text-muted uppercase">Inventory</span>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
        <h3 className="font-display text-2xl">What we have</h3>
        {/* THE WAY IN TO THE CATALOGUE. This screen answers "how many";
            that one answers "what is it and what does it cost". They
            read the same tables from opposite ends, and before it
            existed the only answer to the second question was Square's
            dashboard. */}
        <Link href="/portal/inventory/products" className="ba-btn">
          PRODUCTS
        </Link>
      </div>
      <p className="mt-1 text-sm text-muted">
        The count the website sells against, and the only place a number changes by hand. A sale
        rung up on Square hardware comes off here too, through the order it arrives on. To change a
        name, a price or a photo, open PRODUCTS.
      </p>

      {error && (
        <p className="border-flame-1/40 bg-flame-1/10 text-flame-ink mt-4 rounded-lg border px-4 py-3 text-sm">
          {ERRORS[error] ?? ERRORS.server}
        </p>
      )}
      {stuck.length > 0 && (
        <div className="border-flame-1/40 bg-flame-1/10 mt-4 rounded-lg border px-4 py-3 text-sm">
          <p className="text-flame-ink font-semibold">
            {stuck.length} {stuck.length === 1 ? "listing is" : "listings are"} not reaching the
            other shops.
          </p>
          <ul className="mt-1 text-xs text-muted">
            {stuck.slice(0, 5).map((s) => (
              <li key={`${s.channel}-${s.variationId}`}>
                {s.channel} · {names.get(s.variationId) ?? s.variationId}
                {s.lastError ? ` · ${s.lastError}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {saved && (
        <p className="border-flame-2/40 bg-flame-2/10 text-flame-ink mt-4 rounded-lg border px-4 py-2 text-sm">
          Saved.
        </p>
      )}
      {seeded && (
        <p className="border-flame-2/40 bg-flame-2/10 text-flame-ink mt-4 rounded-lg border px-4 py-2 text-sm">
          Copied {seeded} counts across from Square.
        </p>
      )}

      <form method="get" className="mt-6 flex flex-wrap items-center gap-2">
        <input
          name="q"
          defaultValue={query}
          placeholder="Search by product, option or SKU"
          aria-label="Search the catalogue"
          className="border-border-strong bg-surface-raised min-w-0 flex-1 rounded-lg border px-4 py-2 text-sm outline-none focus:border-flame-2"
        />
        {/* Searching keeps the filter you are already in, rather than
            quietly dropping you back into the whole catalogue. */}
        {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
        <button type="submit" className="ba-btn">
          SEARCH
        </button>
        {query && (
          <Link href={withParams(here, { q: "" })} className="text-sm text-muted hover:text-flame-ink">
            Clear
          </Link>
        )}
      </form>

      {/* ───── What is worth looking at ─────
          Alphabetical order is the right default for "where is that
          thing" and the wrong one for every other reason somebody
          opens a stock screen. */}
      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const n = countFor(f.id, summary);
          const on = filter === f.id;
          return (
            <Link
              key={f.id}
              href={withParams(here, { filter: f.id })}
              title={f.blurb}
              aria-current={on ? "page" : undefined}
              // Without this the name runs together as "NEEDS
              // ATTENTION4", which is what a screen reader would say.
              aria-label={`${f.label}, ${n.toLocaleString()}`}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold tracking-wide uppercase transition-colors ${
                on
                  ? "border-flame-2 bg-flame-2/15 text-flame-ink"
                  : n === 0
                    ? "border-border text-muted"
                    : "border-border-strong hover:border-flame-2/60"
              }`}
            >
              {f.label}
              <span className="ml-1.5 font-normal">{n.toLocaleString()}</span>
            </Link>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted">
        {FILTERS.find((f) => f.id === filter)?.blurb}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted">
          {query || filter !== "all"
            ? `${lines.length.toLocaleString()} of ${total.toLocaleString()} shown`
            : `${summary.counted.toLocaleString()} counted`}
          {!query && filter === "all" && summary.unseen > 0
            ? ` · ${summary.unseen.toLocaleString()} never counted`
            : ""}
        </span>
        <form action={seedStockAction}>
          <button type="submit" className="ba-btn">
            COPY FROM SQUARE
          </button>
        </form>
        {/* A plain link, not a form. It is a download, and a download
            that works with JavaScript off is one fewer thing to be
            broken on a phone in a stockroom. */}
        <a href="/portal/inventory/export" className="ba-btn" download>
          EXPORT CSV
        </a>
      </div>

      {/* Said plainly rather than left to be discovered. This button is
          safe today and becomes destructive on cutover day, and the
          difference is not visible from the button itself. */}
      <p className="mt-2 text-xs text-muted">
        Copying is safe while Square is still selling: it restates what Square says. Stop using it
        once the shop sells against this table, or it will overwrite real sales with Square&apos;s
        older view. The export is these counts keyed by SKU, which is the column every other
        shop&apos;s bulk upload matches on.
      </p>

      {/* ───── Filling in somebody else's sheet ─────
          The job this removes is dull and real: TikTok hands you a
          sheet of your own listings and you type a number into every
          row by reading it off another screen. */}
      <div className="mt-8 rounded-xl border border-border p-4">
        <h4 className="font-semibold">Fill in a stock sheet</h4>
        <p className="mt-1 text-sm text-muted">
          Download the restock sheet from TikTok (or anywhere else that wants your numbers), save
          it as CSV, and upload it here. You get back a quantity column in the same row order,
          ready to paste straight into their sheet. We never change their file, so whatever shape
          they want it in stays intact.
        </p>

        <form
          action="/portal/inventory/restock"
          method="post"
          encType="multipart/form-data"
          className="mt-4 flex flex-wrap items-center gap-3"
        >
          <input
            type="file"
            name="sheet"
            accept=".csv,text/csv"
            required
            aria-label="The stock sheet to fill in"
            className="text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-surface-raised file:px-4 file:py-2 file:text-xs file:font-semibold file:uppercase file:tracking-wide"
          />
          <button type="submit" className="ba-btn">
            FILL IT IN
          </button>
        </form>

        <p className="mt-2 text-xs text-muted">
          Rows we can&apos;t match come back empty with a reason next to them, never as a zero: a
          zero in a stock column means sold out, and a typo in a SKU should not delist a product.
        </p>
      </div>

      <CatalogueImportButton source={catalogueSource} products={ourProductCount} />
      <CheckoutStylePanel style={checkoutStyle} />
      <SquarePushPanel on={squarePushOn} />

      {/* ───── Labels ─────
          The form the row checkboxes belong to. It sits here, above the
          list, so the button is reachable without scrolling past two
          hundred rows; the boxes join it by id. */}
      <form
        id="labelForm"
        action="/portal/inventory/labels"
        method="post"
        className="mt-8 rounded-xl border border-border p-4"
      >
        <h4 className="font-semibold">Print labels</h4>
        <p className="mt-1 text-sm text-muted">
          Tick the lines you want tagged, then print. Each label carries a QR code, the price and
          the SKU. Scanned at the till it rings that exact option up; scanned by a shopper it opens
          the product page.
        </p>
        {/* Carried through so printing does not also reset what the
            person was looking at. */}
        {query && <input type="hidden" name="q" value={query} />}
        {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
        <button type="submit" className="ba-btn mt-3">
          PRINT THE TICKED LINES
        </button>
        <p className="mt-2 text-xs text-muted">
          A line that already has a code keeps it: printing again is a reprint of the same sticker,
          not a second one. Up to 60 to a sheet. There is deliberately no &ldquo;label
          everything&rdquo;: a code is a permanent identifier for a thing on a shelf, and minting
          one for the whole catalogue would create identifiers for stickers nobody prints.
        </p>
      </form>

      <h4 className="mt-8 font-semibold">Counts</h4>
      {lines.length === 0 ? (
        <p className="an-empty">
          {query || filter !== "all"
            ? "Nothing matches that."
            : "Nothing in the catalogue yet. Copy from Square above once the catalogue has synced."}
        </p>
      ) : (
        <div className="mt-3 flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border">
          {shown.map((line) => {
            const code = labels[line.variationId];
            return (
              <div key={line.variationId} className="flex flex-wrap items-center gap-3 p-3">
                <input
                  type="checkbox"
                  form="labelForm"
                  name="variationId"
                  value={line.variationId}
                  aria-label={`Print a label for ${line.productName} ${line.variationName}`}
                  className="shrink-0"
                />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {line.productName}
                    {isOut(line) && (
                      <span className="text-flame-ink ml-2 text-[0.65rem] font-bold tracking-wide uppercase">
                        Out
                      </span>
                    )}
                    {isLow(line) && (
                      <span className="text-flame-ink ml-2 text-[0.65rem] font-bold tracking-wide uppercase">
                        {line.quantity} left
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {line.sku ? `${line.sku} · ` : ""}
                    {line.variationName}
                    {line.unseen && " · never counted"}
                    {!line.tracked && " · not tracked"}
                    {/* Whose it is. A consignment piece is on our shelf
                        and is not our stock, and the difference matters
                        the moment somebody writes one off. */}
                    {line.consignmentCode && ` · consignment (${line.consignmentCode})`}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {code ? (
                      <span className="font-mono tracking-wider">{code}</span>
                    ) : (
                      <span>no label yet</span>
                    )}
                    {" · "}
                    <Link
                      href={withParams(here, {
                        history: history === line.variationId ? "" : line.variationId,
                      })}
                      className="underline hover:text-flame-ink"
                    >
                      {history === line.variationId ? "all movements" : "its history"}
                    </Link>
                  </p>
                </div>

                {/* One in and one out, for a breakage or a found box, next
                    to the number so it does not need a form filling in. */}
                <form action={adjustStockAction} className="flex items-center gap-1">
                  <input type="hidden" name="variationId" value={line.variationId} />
                  <input type="hidden" name="delta" value="-1" />
                  <button
                    type="submit"
                    aria-label={`One fewer ${line.productName}`}
                    className="border-border-strong flex h-8 w-8 items-center justify-center rounded-full border text-sm hover:text-flame-ink"
                  >
                    −
                  </button>
                </form>

                <span className="font-display w-10 text-center text-lg">
                  {line.tracked ? line.quantity : "∞"}
                </span>

                <form action={adjustStockAction} className="flex items-center gap-1">
                  <input type="hidden" name="variationId" value={line.variationId} />
                  <input type="hidden" name="delta" value="1" />
                  <button
                    type="submit"
                    aria-label={`One more ${line.productName}`}
                    className="border-border-strong flex h-8 w-8 items-center justify-center rounded-full border text-sm hover:text-flame-ink"
                  >
                    +
                  </button>
                </form>

                <form action={setStockAction} className="flex items-center gap-2">
                  <input type="hidden" name="variationId" value={line.variationId} />
                  <input
                    name="quantity"
                    type="number"
                    min={0}
                    step={1}
                    defaultValue={line.quantity}
                    aria-label={`Set the count for ${line.productName}`}
                    className="border-border-strong bg-surface-raised w-20 rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-flame-2"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    <input type="checkbox" name="tracked" defaultChecked={line.tracked} />
                    Counted
                  </label>
                  <button type="submit" className="ba-btn">
                    SET
                  </button>
                </form>
              </div>
            );
          })}
          {lines.length > shown.length && (
            <p className="p-3 text-sm text-muted">
              Showing the first {PAGE} of {lines.length.toLocaleString()}. Search or filter above
              to reach the rest.
            </p>
          )}
        </div>
      )}

      <h4 className="mt-10 font-semibold">
        {historyName ? `Movements: ${historyName}` : "Recent movements"}
      </h4>
      <p className="mt-1 text-sm text-muted">
        {historyName ? (
          <>
            Every change to this one line.{" "}
            <Link href={withParams(here, { history: "" })} className="underline hover:text-flame-ink">
              Back to the whole shop
            </Link>
            .
          </>
        ) : (
          "Every change, and what caused it. This is what Square used to keep for us."
        )}
      </p>
      {movements.length === 0 ? (
        <p className="an-empty">
          {historyName ? "This one has never moved." : "Nothing has moved yet."}
        </p>
      ) : (
        /* A list rather than a table. The columns a ledger needs are the
           ones that fall off the right edge of a phone, and this gets
           read in a stockroom more than at a desk. */
        <ul className="mt-3 flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border">
          {movements.map((m) => (
            <li key={m.id} className="flex items-start gap-3 p-3">
              <span className="font-display text-flame-ink w-12 shrink-0 text-right text-lg">
                {m.delta > 0 ? `+${m.delta}` : m.delta}
              </span>
              <div className="min-w-0">
                <p className="text-sm">{names.get(m.variationId) ?? m.variationId}</p>
                <p className="text-xs text-muted">
                  {[
                    `left ${m.quantityAfter}`,
                    m.reason,
                    m.reference,
                    when(m.createdAt),
                    m.actor ?? "system",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-xs text-muted">
        Low means {LOW_STOCK} or fewer. An untracked line is never counted as out: a made-to-order
        piece sits at zero for ever and is perfectly fine, and putting it in that list would bury
        the real ones.
      </p>
    </div>
  );
}
