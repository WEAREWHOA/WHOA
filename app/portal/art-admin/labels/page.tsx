import Link from "next/link";
import type { Metadata } from "next";

import PrintButton from "@/components/portal/PrintButton";
import { isCode, normaliseCode } from "@/lib/artQr";
import { lookUpCode } from "@/lib/artRetail";
import { getArtProductById, getSellerName } from "@/lib/artCollective";
import { formatCents } from "@/lib/money";
import { requirePortalTab } from "@/lib/portalAccess";
import { qrSvgs } from "@/lib/qrSvg";

/**
 * Labels, to be printed and stuck on things.
 *
 * ONE SHEET, PRINTED FROM THE BROWSER. No label-printer driver, no PDF
 * pipeline, no new dependency: a shop with a laser printer and a sheet
 * of sticker paper can tag a dozen pieces, and a shop with a Brother
 * label printer can print the same page to it. Anything cleverer would
 * be a second system to keep working.
 *
 * The layout is in print CSS rather than in the component, because what
 * matters here only exists on paper: no site chrome, no colours that
 * cost ink, nothing that breaks a label across a page boundary, and a
 * grid that fits the common 2 x 4 inch sticker sheet.
 *
 * WHAT IS ON A LABEL, and why each thing is:
 *
 *   The QR square   what gets scanned, and the only part that has to be
 *                   exact. See lib/qrSvg.ts.
 *   The code        eight characters, printed large enough to read out
 *                   over a counter when the square will not scan.
 *   The piece       title and artist, because a sticker face-down in a
 *                   drawer is otherwise anonymous.
 *   The price       so it can go on a shelf without a second tag.
 *   The SKU         for anyone reconciling against Square by hand.
 */

export const metadata: Metadata = {
  title: "Labels · WHOA",
  robots: { index: false, follow: false },
};

export default async function LabelSheetPage(props: PageProps<"/portal/art-admin/labels">) {
  await requirePortalTab("art-admin");
  const params = await props.searchParams;

  const raw = typeof params.codes === "string" ? params.codes : "";
  const asked = raw
    .split(",")
    .map((c) => normaliseCode(c))
    .filter((c) => isCode(c))
    // Printing the same label twice on one sheet is a mistake, not a
    // request: a reprint is the same sheet again.
    .filter((c, i, all) => all.indexOf(c) === i)
    .slice(0, 60);

  if (asked.length === 0) return <Empty />;

  const found = (await Promise.all(asked.map((c) => lookUpCode(c)))).filter((c) => c !== undefined);
  const svgs = await qrSvgs(found.map((c) => c.code));

  // One lookup per distinct product rather than per label, so a size
  // run of six does not read the same row six times.
  const productIds = [...new Set(found.map((c) => c.artProductId).filter((id) => id !== null))];
  const products = new Map(
    (await Promise.all(productIds.map((id) => getArtProductById(id)))).flatMap((p) =>
      p ? [[p.id, p] as const] : [],
    ),
  );
  const artistNames = new Map(
    await Promise.all(
      [...new Set([...products.values()].map((p) => p.ambassadorCode))].map(
        async (code) => [code, await getSellerName(code)] as const,
      ),
    ),
  );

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
            href="/portal/art-admin/intake"
            className="border-border-strong rounded-full border px-5 py-2.5 text-xs font-semibold tracking-wide uppercase"
          >
            Back to intake
          </Link>
        </div>
      </div>

      <div className="labels grid grid-cols-2 gap-4 sm:grid-cols-3">
        {found.map((code) => {
          const product = code.artProductId ? products.get(code.artProductId) : undefined;
          const variant = product?.variants.find((v) => v.label === code.variantLabel);
          const priceCents = variant?.priceCents ?? product?.priceCents ?? 0;
          return (
            <div key={code.code} className="label rounded-lg border border-border-strong bg-white p-3 text-black">
              <div
                className="qr mx-auto aspect-square w-full max-w-[9rem]"
                // The SVG comes from the qrcode library, built from a
                // code this app minted and validated against the
                // alphabet. Nothing from a user reaches it.
                dangerouslySetInnerHTML={{ __html: svgs[code.code] ?? "" }}
              />
              <p className="mt-2 text-center font-mono text-sm font-bold tracking-[0.2em]">
                {code.code}
              </p>
              <p className="mt-1 truncate text-center text-[0.7rem] font-semibold">
                {product?.name ?? "Unknown piece"}
                {code.variantLabel ? ` · ${code.variantLabel}` : ""}
              </p>
              <p className="truncate text-center text-[0.65rem]">
                {product ? (artistNames.get(product.ambassadorCode) ?? product.ambassadorCode) : ""}
              </p>
              <p className="mt-1 text-center text-[0.75rem] font-bold">
                {priceCents > 0 ? formatCents(priceCents) : ""}
              </p>
              {code.sku && (
                <p className="truncate text-center font-mono text-[0.55rem] text-neutral-600">
                  {code.sku}
                </p>
              )}
            </div>
          );
        })}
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

function Empty() {
  return (
    <div className="card-surface rounded-2xl p-8">
      <h1 className="font-display text-2xl tracking-wide">Nothing to print</h1>
      <p className="mt-2 text-sm text-muted">
        Labels are printed from the intake queue: tag a piece and it offers you its labels.
      </p>
      <Link
        href="/portal/art-admin/intake"
        className="btn-flame mt-6 inline-block rounded-full px-6 py-3 text-xs font-semibold tracking-wide uppercase"
      >
        Intake queue
      </Link>
    </div>
  );
}
