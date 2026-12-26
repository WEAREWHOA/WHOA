import { parseScanned } from "@/lib/artQr";
import type { PosItem, PosVariation } from "@/lib/pos/types";

/**
 * Turning something scanned into a line on the ticket.
 *
 * THE REGISTER DOES NOT FOLLOW THE LINK. This is the whole reason the
 * lookup lives here rather than in the /q/<code> route: when a till
 * scans a tag, nothing opens, nothing navigates, and the sale in
 * progress is not disturbed. The camera hands over a string, this turns
 * it into an item, and the item goes on the ticket the cashier is
 * already building. A register that navigated away mid-sale to "open"
 * a product would be unusable.
 *
 * THREE THINGS CAN BE SCANNED and all three arrive as the same string:
 *
 *   A WHOA QR tag      /q/<code> printed on a consignment label, or on
 *                      anything else we have labelled. Resolved through
 *                      the code index.
 *   A SKU              what a wedge scanner reads off our own tickets.
 *   A barcode          the GTIN on a manufactured product.
 *
 * Tried in that order, because a QR tag is the only one of the three
 * that is unambiguously ours, and because a code index miss should not
 * silently fall through to a SKU that happens to look the same.
 *
 * Pure, and takes the catalogue as an argument: it can be exercised
 * against a made-up shop, and the draft register and the real one can
 * use the same resolver over different data.
 */

export type ScanMatch =
  | { kind: "item"; item: PosItem; variation: PosVariation; via: "qr" | "sku" | "barcode" }
  /** Ours, but not pointing at anything this register can sell. */
  | { kind: "unknown-code"; code: string }
  /** Not a code, a SKU or a barcode we recognise. */
  | { kind: "unreadable"; text: string };

/**
 * QR code to variation id.
 *
 * A plain map rather than a lookup function so the resolver stays pure
 * and synchronous: the real register loads the index from
 * product_qr_codes once and hands it over, and the draft builds it from
 * the showcase catalogue.
 */
export type CodeIndex = ReadonlyMap<string, string>;

function findVariation(
  items: readonly PosItem[],
  match: (v: PosVariation) => boolean,
): { item: PosItem; variation: PosVariation } | undefined {
  for (const item of items) {
    const variation = item.variations.find(match);
    if (variation) return { item, variation };
  }
  return undefined;
}

export function resolveScan(
  scanned: string,
  items: readonly PosItem[],
  codeIndex: CodeIndex,
): ScanMatch {
  const text = scanned.trim();
  if (!text) return { kind: "unreadable", text };

  // 1. One of our tags.
  const code = parseScanned(text);
  if (code) {
    const variationId = codeIndex.get(code);
    if (variationId) {
      const found = findVariation(items, (v) => v.id === variationId);
      if (found) return { kind: "item", ...found, via: "qr" };
    }
    // A real tag whose item this register cannot see. Said as its own
    // outcome rather than "unreadable", because the two need different
    // answers at the counter: one is "try again", the other is "this is
    // ours but something is out of sync".
    return { kind: "unknown-code", code };
  }

  // 2. A SKU, as printed on our own labels. Case and spacing are
  //    forgiven because a wedge scanner and a human do not agree on
  //    either.
  const tidy = text.toUpperCase().replace(/[\s-]+/g, "");
  const bySku = findVariation(items, (v) => (v.sku ?? "").toUpperCase().replace(/[\s-]+/g, "") === tidy);
  if (bySku) return { kind: "item", ...bySku, via: "sku" };

  // 3. A manufacturer's barcode.
  const digits = text.replace(/\D+/g, "");
  if (digits.length >= 8) {
    const byBarcode = findVariation(items, (v) => (v.barcode ?? "") === digits);
    if (byBarcode) return { kind: "item", ...byBarcode, via: "barcode" };
  }

  return { kind: "unreadable", text };
}

/**
 * The flash on the register after a scan.
 *
 * Here rather than in the component so the store can produce one
 * without importing a client component, and so both the draft register
 * and the real one say the same things.
 */
export interface ScanFeedback {
  tone: "ok" | "bad";
  text: string;
}

/** What the register says about a scan, in the words a cashier reads. */
export function scanMessage(match: ScanMatch): string {
  switch (match.kind) {
    case "item":
      return `${match.item.name}${match.variation.name === "Regular" ? "" : ` · ${match.variation.name}`}`;
    case "unknown-code":
      return `Tag ${match.code} is one of ours, but nothing in this register matches it.`;
    case "unreadable":
      return "That is not a tag, a SKU or a barcode we know.";
  }
}
