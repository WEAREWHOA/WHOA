"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useCart } from "@/components/cart/CartProvider";
import { formatCents } from "@/lib/money";
import type { GameCatalogue, GameItem } from "@/components/whoakemon/shopData";

/**
 * The shop you walk into.
 *
 * The same catalogue loader the WHOAkémon counter uses, because the
 * alternative is a second trimmed copy of the Square catalogue that
 * drifts from the first. Real products, real prices, real photos, and
 * the basket is the site's own: the BUY button adds a line to the
 * cart you check out with, not to a pretend one.
 */
export default function StoreFront({ catalogue }: { catalogue: GameCatalogue }) {
  const { addLine } = useCart();
  const [tab, setTab] = useState<string>("ALL");
  const [bought, setBought] = useState<string | null>(null);

  const tabs = useMemo(() => ["ALL", ...catalogue.categories], [catalogue.categories]);
  const shown = useMemo(
    () => (tab === "ALL" ? catalogue.items : catalogue.items.filter((i) => i.categories.includes(tab))),
    [catalogue.items, tab],
  );

  if (catalogue.error) {
    return <p className="gta-shut">{catalogue.error}</p>;
  }

  return (
    <>
      <div className="gta-tabs" role="tablist" aria-label="Departments">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className="gta-tab"
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="gta-rack">
        {shown.map((item) => (
          <Item key={item.id} item={item} bought={bought} onBuy={setBought} addLine={addLine} />
        ))}
      </div>

      {shown.length === 0 && <p className="gta-shut">Nothing on this rack today.</p>}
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

  return (
    <article className="gta-item">
      <div className="gta-item-shot">
        {item.imageUrl ? (
          // Square's own photo, at the size this grid actually renders.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt={item.name} loading="lazy" decoding="async" />
        ) : (
          <div className="gta-item-none" aria-hidden>
            ?
          </div>
        )}
      </div>

      <div className="gta-item-body">
        <h3 className="gta-item-name">{item.name}</h3>
        {item.blurb && <p className="gta-item-blurb">{item.blurb}</p>}
        <p className="gta-item-price">{formatCents(chosen.priceCents)}</p>

        {many && (
          <div className="gta-sizes">
            {item.variations.map((v, i) => (
              <button
                key={v.id}
                type="button"
                className="gta-size"
                aria-pressed={i === pick}
                onClick={() => setPick(i)}
              >
                {v.name}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          className="gta-buy"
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

        <Link className="gta-full" href={`/shop/${item.slug}`}>
          Full listing &rsaquo;
        </Link>
      </div>
    </article>
  );
}
