import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import PrintButton from "@/components/portal/PrintButton";
import { getArtProductById, getSellerName } from "@/lib/artCollective";
import { isCode, normaliseCode } from "@/lib/artQr";
import { describeVariations } from "@/lib/inventoryAdmin";
import { formatCents } from "@/lib/money";
import { requirePortal } from "@/lib/portalAccess";
import { lookUpCodes, type QrCode } from "@/lib/productCodes";
import { qrSvgs } from "@/lib/qrSvg";

/**
 * Labels, to be printed and stuck on things.
 *
 * ONE SHEET, PRINTED FROM THE BROWSER. No label-printer driver, no PDF
 * pipeline, no new dependency: a shop with a laser printer and a sheet
 * of sticker paper can tag a dozen things, and a shop with a Brother
 * label printer can print the same page to it. Anything cleverer would
 * be a second system to keep working.
 *
 * OPEN TO TWO TABS, which is why it lives here rather than under
 * art-admin where it started. The intake prints tags for consignment
 * pieces as they come in; the inventory tab prints them for WHOA's own
 * stock. Same sheet, same codes, same table.
 *
 * The layout is in print CSS rather than in the component, because
 * what matters here only exists on paper: no site chrome, no colours
 * that cost ink, nothing that breaks a label across a page boundary,
 * and a grid that fits a common sticker sheet.
 *
 * WHAT IS ON A LABEL, and why each thing is:
 *
 *   The QR square   what gets scanned, and the only part that has to be
 *                   exact. See lib/qrSvg.ts.
 *   The code        eight characters, printed large enough to read out
 *                   over a counter when the square will not scan.
 *   The thing       name and option, because a sticker face-down in a
 *                   drawer is otherwise anonymous.
 *   The price       so it can go on a shelf without a second tag.
 *   The SKU         for anyone reconciling against Square by hand.
 */

export const metadata: Metadata = {
  title: "Labels · WHOA",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** One label's worth of facts, whichever side of the shop it came from. */
interface LabelFacts {
  code: string;
  title: string;
  option: string | null;
  who: string | null;
  priceCents: number;
  sku: string | null;
}

export default async function LabelSheetPage(props: PageProps<"/portal/labels">) {
  // Either tab, because both print from this sheet. requirePortalTab
  // takes one tab and there is no honest single answer here: whoever
  // can work the intake or the stock book can print a label for it.
  const access = await requirePortal();
  if (!access.can["art-admin"] && !access.can.inventory) redirect("/portal");

  const params = await props.searchParams;
  const raw = typeof params.codes === "string" ? params.codes : "";
  const back = typeof params.back === "string" && params.back.startsWith("/portal/")
    ? params.back
    : "/portal/inventory";

  const asked = raw
    .split(",")
    .map((c) => normaliseCode(c))
    .filter((c) => isCode(c))
    // Printing the same label twice on one sheet is a mistake, not a
    // request: a reprint is the same sheet again.
    .filter((c, i, all) => all.indexOf(c) === i)
    .slice(0, 60);

  if (asked.length === 0) return <Empty back={back} />;

  const found = await lookUpCodes(asked);
  const facts = await describe(found);
  const svgs = await qrSvgs(found.map((c) => c.code));

  return (
    <div className="label-sheet">
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl tracking-wide">
            {found.length} {found.length === 1 ? "label" : "labels"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Print onto sticker paper. Each one scans to its own item: a till rings it up, a shopper
            gets the product page.
          </p>
        </div>
        <div className="flex gap-2">
          <PrintButton codes={found.map((c) => c.code)} />
          <Link
            href={back}
            className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase"
          >
            Back
          </Link>
        </div>
      </div>

      <div className="labels grid grid-cols-2 gap-4 sm:grid-cols-3">
        {facts.map((fact) => (
          <div
            key={fact.code}
            className="label rounded-lg border border-border-strong bg-white p-3 text-black"
          >
            <div
              className="qr mx-auto aspect-square w-full max-w-[9rem]"
              // Built by the qrcode library from a code this app minted
              // and validated against the alphabet. No user input
              // reaches it.
              dangerouslySetInnerHTML={{ __html: svgs[fact.code] ?? "" }}
            />
            <p className="mt-2 text-center font-mono text-sm font-bold tracking-[0.2em]">
              {fact.code}
            </p>
            <p className="mt-1 truncate text-center text-[0.7rem] font-semibold">
              {fact.title}
              {fact.option ? ` · ${fact.option}` : ""}
            </p>
            {fact.who && <p className="truncate text-center text-[0.65rem]">{fact.who}</p>}
            <p className="mt-1 text-center text-[0.75rem] font-bold">
              {fact.priceCents > 0 ? formatCents(fact.priceCents) : ""}
            </p>
            {fact.sku && (
              <p className="truncate text-center font-mono text-[0.55rem] text-neutral-600">
                {fact.sku}
              </p>
            )}
          </div>
        ))}
      </div>

      {found.length < asked.length && (
        <p className="no-print border-flame-1/40 bg-flame-1/10 text-flame-ink mt-6 rounded-lg border px-4 py-3 text-sm">
          {asked.length - found.length} of the codes asked for are not in the system and were left
          off the sheet.
        </p>
      )}
    </div>
  );
}

/**
 * Turn codes into the words on a sticker.
 *
 * A code points at a Square variation, an art product, or both. The
 * variation is preferred when there is one, because that is what the
 * shop actually sells and what the price on the label has to match;
 * the art product fills in the artist's name, which Square has nowhere
 * to keep.
 *
 * Batched: one catalogue read and one artist read for the whole sheet
 * rather than two per label.
 */
async function describe(codes: QrCode[]): Promise<LabelFacts[]> {
  const variations = await describeVariations(
    codes.map((c) => c.squareVariationId).filter((id) => id !== null),
  );

  const productIds = [...new Set(codes.map((c) => c.artProductId).filter((id) => id !== null))];
  const products = new Map(
    (await Promise.all(productIds.map((id) => getArtProductById(id)))).flatMap((p) =>
      p ? [[p.id, p] as const] : [],
    ),
  );
  const artists = new Map(
    await Promise.all(
      [...new Set([...products.values()].map((p) => p.ambassadorCode))].map(
        async (code) => [code, await getSellerName(code)] as const,
      ),
    ),
  );

  return codes.map((code) => {
    const variation = code.squareVariationId ? variations.get(code.squareVariationId) : undefined;
    const product = code.artProductId ? products.get(code.artProductId) : undefined;
    const variant = product?.variants.find((v) => v.label === code.variantLabel);

    return {
      code: code.code,
      title: variation?.productName ?? product?.name ?? "Unknown item",
      option: code.variantLabel ?? variation?.variationName ?? null,
      who: product ? (artists.get(product.ambassadorCode) ?? product.ambassadorCode) : null,
      priceCents: variation?.priceCents || variant?.priceCents || product?.priceCents || 0,
      sku: code.sku ?? variation?.sku ?? variant?.sku ?? null,
    };
  });
}

function Empty({ back }: { back: string }) {
  return (
    <div className="card-surface rounded-2xl p-8">
      <h1 className="font-display text-2xl tracking-wide">Nothing to print</h1>
      <p className="mt-2 text-sm text-muted">
        Labels are printed from a list: tick what you want tagged on the INVENTORY tab, or tag a
        piece in the drop-off intake, and either one offers you its labels.
      </p>
      <Link
        href={back}
        className="btn-flame mt-6 inline-block rounded-full px-6 py-3 text-xs font-semibold tracking-wide uppercase"
      >
        Back
      </Link>
    </div>
  );
}
