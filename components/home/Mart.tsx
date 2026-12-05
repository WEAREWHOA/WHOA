"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useCart } from "@/components/cart/CartProvider";
import type { GameCatalogue, GameItem } from "@/components/whoakemon/shopData";
import { formatCents } from "@/lib/money";

/**
 * The counter you can actually buy from.
 *
 * Same catalogue loader the WHOAkémon shop counter and the /gta
 * storefront both use, because the alternative is a third trimmed
 * copy of the Square catalogue drifting from the other two. Real
 * products, real prices, real photos, and BUY adds a line to the
 * site's own cart rather than a pretend one.
 *
 * It is a sibling of components/gta/StoreFront rather than a shared
 * component with a theme prop. gta.css opens by saying that page is
 * deletable whole, and a homepage whose shop counter lives inside a
 * page marked disposable is a homepage with a trap in it. The shared
 * part, which is the part that could actually go wrong, is the
 * loader and the cart; this is markup and class names over the top.
 */
export default function Mart({ catalogue }: { catalogue: GameCatalogue }) {
  const { addLine } = useCart();
  const [tab, setTab] = useState<string>("ALL");
  const [bought, setBought] = useState<string | null>(null);

  const tabs = useMemo(() => ["ALL", ...catalogue.categories], [catalogue.categories]);
  const shown = useMemo(
    () =>
      tab === "ALL"
        ? catalogue.items
        : catalogue.items.filter((i) => i.categories.includes(tab)),
    [catalogue.items, tab],
  );

  if (catalogue.error) {
    return <p className="wt-shut">{catalogue.error}</p>;
  }

  return (
    <>
      <div className="wt-tabs" role="tablist" aria-label="Departments">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className="wt-tab"
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="wt-rack">
        {shown.map((item) => (
          <Item key={item.id} item={item} bought={bought} onBuy={setBought} addLine={addLine} />
        ))}
      </div>

      {shown.length === 0 && <p className="wt-shut">Nothing on this shelf today.</p>}
    </>
  );
}

function Item({
  item,
  bought,
  onBuy,
  addLine,
}: {
  item: GameItem;
  bought: string | null;
  onBuy: (id: string | null) => void;
  addLine: ReturnType<typeof useCart>["addLine"];
}) {
  const [pick, setPick] = useState(0);
  const chosen = item.variations[pick] ?? item.variations[0];
  const many = item.variations.length > 1;

  // Whether the price has to be repeated inside each option.
  //
  // Normally it does not: the price sits above the picker and updates
  // with it. But a garment whose XXL costs more than its M is a
  // garment where collapsing the variations into a closed dropdown
  // hides the one thing you would compare them on, so in that case
  // each option carries its own price and nothing is hidden.
  const pricesDiffer =
    many && new Set(item.variations.map((v) => v.priceCents)).size > 1;

  return (
    <article className="wt-item">
      <div className="wt-item-shot">
        {item.imageUrl ? (
          // Square's own photo, at the size this grid actually renders.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt={item.name} loading="lazy" decoding="async" />
        ) : (
          <div className="wt-item-none" aria-hidden>
            ?
          </div>
        )}
      </div>

      <div className="wt-item-body">
        <h3 className="wt-item-name">{item.name}</h3>
        {item.blurb && <p className="wt-item-blurb">{item.blurb}</p>}
        <p className="wt-item-price">{formatCents(chosen.priceCents)}</p>

        {/* A select rather than a row of chips.
            Square's variation names are whatever the shop typed into
            the register — "Acid Wash / XXL", "Black - Large" — and a
            dozen of those as wrapping pills made every card as tall as
            its longest option list, so the grid came out ragged and the
            BUY buttons never lined up. Closed, a dropdown is one line
            whatever the shop called things. It is also the native
            control, so it gets the phone's own picker wheel for free. */}
        {many && (
          <select
            className="wt-pick"
            aria-label={`Options for ${item.name}`}
            value={pick}
            onChange={(e) => setPick(Number(e.target.value))}
          >
            {item.variations.map((v, i) => (
              <option key={v.id} value={i}>
                {pricesDiffer ? `${v.name} — ${formatCents(v.priceCents)}` : v.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          className="wt-buy"
          data-done={bought === item.id ? "yes" : "no"}
          onClick={() => {
            addLine({
              variationId: chosen.id,
              productId: item.id,
              productName: item.name,
              variationName: chosen.name,
              priceCents: chosen.priceCents,
              imageUrl: item.imageUrl,
            });
            onBuy(item.id);
          }}
        >
          {bought === item.id ? "In the bag" : "Buy"}
        </button>

        <Link className="wt-full" href={`/shop/${item.slug}`}>
          Full listing &rsaquo;
        </Link>
      </div>
    </article>
  );
}
