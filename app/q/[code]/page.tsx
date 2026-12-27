import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { getArtProductById } from "@/lib/artCollective";
import { isCode, normaliseCode, outcomeFor } from "@/lib/artQr";
import { lookUpCode } from "@/lib/productCodes";
import { getSessionAmbassadorCode } from "@/lib/auth";
import { productPathById } from "@/lib/catalog";
import { describeVariations } from "@/lib/inventoryAdmin";
import { canWorkTill } from "@/lib/pos/access";
import { getByCode } from "@/lib/store";

/**
 * What a scanned tag does.
 *
 * ONE URL, PRINTED ONCE, AND IT MEANS DIFFERENT THINGS TO DIFFERENT
 * PEOPLE. A QR code is a string on a sticker: it cannot know who is
 * pointing a camera at it. So the decision is made here, at the moment
 * the link is opened, by looking at who opened it:
 *
 *   Staff who work a till   straight to the register with the item on
 *                           the ticket.
 *   Anybody else            the product page, which is what a shopper
 *                           pointing their phone at a price tag wants.
 *
 * THE THIRD CASE NEVER REACHES THIS FILE, and that is the point of it.
 * When the POS itself is doing the scanning, it decodes the code off
 * its own camera frames and adds the line to the ticket it is already
 * on. It does not open this page, does not navigate, and does not lose
 * the sale in progress. See components/pos/draft/ScanInput.tsx.
 *
 * Nothing here is cached: the same URL has to give two different
 * answers depending on the session reading it, and a cached redirect
 * would hand a shopper the register or a cashier the shop page.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Scanned · WHOA",
  // A tag in a shop, not a page anybody should find in a search result.
  robots: { index: false, follow: false },
};

export default async function ScanPage(props: PageProps<"/q/[code]">) {
  const { code: raw } = await props.params;
  const code = normaliseCode(raw);

  if (!isCode(code)) return <Unrecognised code={raw} />;

  const found = await lookUpCode(code);

  // Who is asking. A signed-out scan skips both lookups entirely, which
  // is the overwhelmingly common case: it is a shopper in the shop.
  let staffWithPos = false;
  const session = await getSessionAmbassadorCode();
  if (session) {
    const account = await getByCode(session);
    if (account) staffWithPos = canWorkTill(account.permissions, account.isSuperAdmin);
  }

  const outcome = outcomeFor({
    code,
    known: Boolean(found),
    voided: Boolean(found?.voidedAt),
    staffWithPos,
  });

  switch (outcome.kind) {
    case "unknown":
      return <Unrecognised code={code} />;
    case "retired":
      return <Retired code={code} />;
    case "register":
      // The register takes the code and looks it up itself, rather than
      // being handed a resolved item: it already has to do that for its
      // own camera, so there is one path through the lookup instead of
      // two that can disagree.
      redirect(`/pos/draft?scan=${encodeURIComponent(code)}`);
    // falls through to the shopper's page for everybody else
    case "product":
      break;
  }

  // THE ITEM, NOT THE VARIATION. A product page is a product, and the
  // size is a choice on it: /shop/<variation id> resolves to nothing,
  // because Product.id in lib/catalog.ts is the Square ITEM id. The
  // first version of this read the variation id first and would have
  // 404'd every label printed from the inventory tab.
  //
  // A consignment piece that is tagged but not yet pushed to Square has
  // nothing public to point at at all. That happens in the gap between
  // tagging a piece at the counter and its listing going live, which is
  // minutes, and saying so is better than a 404 on a sticker.
  if (found?.squareItemId) redirect(await productPathById(found.squareItemId));

  // A code that knows its variation but not its item. Should not happen
  // from either of the two screens that mint codes, both of which write
  // the pair; it would from a row put in by hand. One extra read in a
  // rare case beats telling somebody holding a real tag that the thing
  // in their hand is not online.
  if (found?.squareVariationId) {
    const facts = await describeVariations([found.squareVariationId]);
    const itemId = facts.get(found.squareVariationId)?.itemId;
    if (itemId) redirect(await productPathById(itemId));
  }

  if (found?.artProductId) {
    const product = await getArtProductById(found.artProductId);
    if (product?.squareCatalogObjectId) {
      redirect(await productPathById(product.squareCatalogObjectId));
    }
    return <NotListedYet name={product?.name ?? null} />;
  }

  return <NotListedYet name={null} />;
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-lg flex-col justify-center px-6 py-16">
      <div className="card-surface rounded-2xl p-8 text-center">
        <h1 className="font-display text-2xl tracking-wide">{title}</h1>
        <div className="mt-3 space-y-3 text-sm text-muted">{children}</div>
        <Link
          href="/shop"
          className="btn-flame mt-6 inline-block rounded-full px-6 py-3 text-xs font-semibold tracking-wide uppercase"
        >
          Browse the shop
        </Link>
      </div>
    </main>
  );
}

function Unrecognised({ code }: { code: string }) {
  return (
    <Shell title="That tag is not one of ours">
      <p>
        Nothing here matches <span className="font-mono">{code.slice(0, 24)}</span>.
      </p>
      <p>If you scanned a tag in the WHOADEGA, ask whoever is working and they can look it up.</p>
    </Shell>
  );
}

function Retired({ code }: { code: string }) {
  return (
    <Shell title="That tag has been retired">
      <p>
        <span className="font-mono">{code}</span> was a real tag and is not in use any more. The
        piece it was on has probably sold or gone home with its artist.
      </p>
    </Shell>
  );
}

function NotListedYet({ name }: { name: string | null }) {
  return (
    <Shell title={name ? `${name} is not online yet` : "Not online yet"}>
      <p>
        This one is in the shop but its online listing has not gone live. Come and see it, or check
        back shortly.
      </p>
    </Shell>
  );
}
