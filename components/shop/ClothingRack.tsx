"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { formatCents } from "@/lib/money";
import { isOutOfStock, PREORDER_LABEL } from "@/lib/stock";
import { useCart } from "@/components/cart/CartProvider";

// ─── layout constants ──────────────────────────────────────────────────────────
// Desktop and mobile item widths are set here and referenced in the
// transform math below, so the carousel stays proportional at any size.
const DESKTOP_W = 180;
const MOBILE_W = 140;
const GAP = 20; // pixels between adjacent rack slots

// How much each step away from center shrinks and fades an item.
const SCALE_STEP = 0.11;
const OPACITY_STEP = 0.22;
const MAX_SIDE = 2; // items visible on each side of center

function scaleFor(d: number) {
  return Math.max(0.65, 1 - Math.abs(d) * SCALE_STEP);
}

function opacityFor(d: number, detailOpen: boolean) {
  if (detailOpen) return d === 0 ? 1 : 0.1;
  return Math.max(0.4, 1 - Math.abs(d) * OPACITY_STEP);
}

function minPriceCents(p: Product): number {
  const prices = p.variations.map((v) => v.priceCents);
  return prices.length ? Math.min(...prices) : 0;
}

// ─── hanger SVG ───────────────────────────────────────────────────────────────
function Hanger({ dim }: { dim?: boolean }) {
  const c = dim ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.55)";
  return (
    <svg viewBox="0 0 100 54" className="w-full" aria-hidden fill="none">
      {/* hook */}
      <path
        d="M50 4 C50 4 58 4 58 13 C58 20 50 21 50 21 C50 21 42 20 42 13 C42 4 50 4 50 4"
        stroke={c}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* stem */}
      <line x1="50" y1="21" x2="50" y2="30" stroke={c} strokeWidth="2.5" strokeLinecap="round" />
      {/* shoulders */}
      <path d="M50 30 L7 50 M50 30 L93 50" stroke={c} strokeWidth="2.5" strokeLinecap="round" />
      {/* bar */}
      <line x1="5" y1="51" x2="95" y2="51" stroke={c} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ─── scrolling ticker ─────────────────────────────────────────────────────────
function Ticker({ products }: { products: Product[] }) {
  // Double the content so the seamless loop never shows a gap.
  const text = products.map((p) => p.name).join("  •  ");
  const doubled = `${text}  •  ${text}  •  `;

  return (
    <div className="rack-ticker overflow-hidden border-t border-white/[0.08] bg-black/30 py-2.5 select-none">
      <div className="rack-ticker-track whitespace-nowrap text-[0.65rem] font-bold tracking-[0.2em] text-white/40 uppercase">
        {doubled}
      </div>
    </div>
  );
}

// ─── detail panel ─────────────────────────────────────────────────────────────
function DetailPanel({
  product,
  onClose,
}: {
  product: Product;
  onClose: () => void;
}) {
  const [imgIdx, setImgIdx] = useState(0);
  const [added, setAdded] = useState(false);
  const { addLine } = useCart();
  const outOfStock = isOutOfStock(product);
  const singleVariation = product.variations.length === 1;

  // Reset image index whenever the displayed product changes.
  useEffect(() => {
    setImgIdx(0);
  }, [product.id]);

  function handleQuickAdd() {
    if (!singleVariation) return;
    const v = product.variations[0];
    addLine({
      variationId: v.id,
      productId: product.id,
      productName: product.name,
      variationName: v.name,
      priceCents: v.priceCents,
      imageUrl: product.imageUrl,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  }

  const imgUrls = product.imageUrls.length ? product.imageUrls : product.imageUrl ? [product.imageUrl] : [];
  const viewLabels = ["FRONT", "BACK", "DETAIL", "ALT"];

  return (
    <div className="rack-detail-panel border-t border-white/[0.08] px-4 pb-8 pt-5">
      <div className="mx-auto flex max-w-xs flex-col items-center gap-5">
        {/* back */}
        <button
          type="button"
          onClick={onClose}
          className="self-start text-[0.65rem] font-bold tracking-[0.15em] text-white/40 uppercase transition hover:text-white/80"
        >
          ← BACK TO RACK
        </button>

        {/* image view toggle */}
        {imgUrls.length > 1 && (
          <div className="flex gap-2">
            {imgUrls.slice(0, 4).map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setImgIdx(i)}
                className={`rounded-full px-3 py-1 text-[0.6rem] font-bold tracking-[0.12em] uppercase transition ${
                  imgIdx === i
                    ? "bg-white text-black"
                    : "border border-white/20 text-white/50 hover:border-white/40 hover:text-white/80"
                }`}
              >
                {viewLabels[i] ?? `VIEW ${i + 1}`}
              </button>
            ))}
          </div>
        )}

        {/* product image */}
        <div className="relative w-full overflow-hidden rounded-2xl" style={{ aspectRatio: "4/5" }}>
          {imgUrls[imgIdx] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imgUrls[imgIdx]}
              alt={product.name}
              className="h-full w-full object-cover"
              style={{ transition: "opacity 0.25s ease" }}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-surface-raised">
              <span className="font-display text-2xl text-white/30">WHOA</span>
            </div>
          )}
        </div>

        {/* name + price */}
        <div className="text-center">
          <h3 className="font-display text-2xl tracking-wide text-white">{product.name}</h3>
          <p className="mt-1 text-sm font-semibold text-flame-2">
            {formatCents(minPriceCents(product))}
          </p>
        </div>

        {/* actions */}
        <div className="flex w-full flex-col gap-3">
          {singleVariation ? (
            <button
              type="button"
              onClick={handleQuickAdd}
              className="btn-flame w-full rounded-full py-3 text-sm font-bold tracking-[0.08em] uppercase"
            >
              {added ? "Added ✓" : outOfStock ? PREORDER_LABEL : "Add to Cart"}
            </button>
          ) : (
            <Link
              href={`/shop/${product.slug || product.id}`}
              className="btn-flame block w-full rounded-full py-3 text-center text-sm font-bold tracking-[0.08em] uppercase"
            >
              {outOfStock ? PREORDER_LABEL : "See Options"}
            </Link>
          )}

          <Link
            href={`/shop/${product.slug || product.id}`}
            className="text-center text-[0.65rem] font-semibold tracking-[0.15em] text-white/35 uppercase underline-offset-4 transition hover:text-white/70 hover:underline"
          >
            See full details →
          </Link>
        </div>
      </div>
    </div>
  );
}

// ─── main component ───────────────────────────────────────────────────────────
export default function ClothingRack({ products }: { products: Product[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [selected, setSelected] = useState<Product | null>(null);
  const touchStartX = useRef<number | null>(null);
  const isMobile = useRef(false);

  useEffect(() => {
    isMobile.current = window.innerWidth < 640;
  }, []);

  const count = products.length;

  const navigate = useCallback(
    (dir: 1 | -1) => {
      setActiveIndex((i) => ((i + dir) % count + count) % count);
      setSelected(null);
    },
    [count],
  );

  function handleItemClick(distanceFromCenter: number, product: Product) {
    if (distanceFromCenter === 0) {
      setSelected((prev) => (prev?.id === product.id ? null : product));
    } else {
      setActiveIndex(products.indexOf(product));
      setSelected(null);
    }
  }

  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 40) return;
    navigate(dx < 0 ? 1 : -1);
  }

  // Build the visible window: center ± MAX_SIDE, wrapping.
  const slots = Array.from({ length: MAX_SIDE * 2 + 1 }, (_, i) => {
    const d = i - MAX_SIDE;
    const idx = ((activeIndex + d) % count + count) % count;
    return { d, product: products[idx] };
  });

  const itemW = isMobile.current ? MOBILE_W : DESKTOP_W;

  return (
    <div className="relative w-full overflow-hidden rounded-2xl bg-[#0a0806]">
      {/* rack rod */}
      <div
        className="mx-8 mt-8 h-[3px] rounded-full"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.12) 20%, rgba(255,255,255,0.3) 50%, rgba(255,255,255,0.12) 80%, transparent 100%)",
        }}
      />

      {/* carousel */}
      <div
        className="relative flex items-start justify-center"
        style={{ height: 320, marginTop: -6 }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {slots.map(({ d, product }) => {
          const scale = scaleFor(d);
          const opacity = opacityFor(d, Boolean(selected));
          const isCenter = d === 0;
          const translateX = d * (itemW + GAP);
          const translateY = selected && isCenter ? -10 : 0;
          const zIndex = isCenter ? 10 : Math.max(1, 6 - Math.abs(d));

          return (
            <button
              key={`${d}-${product.id}`}
              type="button"
              aria-label={product.name}
              onClick={() => handleItemClick(d, product)}
              className="absolute flex flex-col items-center focus:outline-none"
              style={{
                top: 0,
                left: "50%",
                width: itemW,
                transform: `translateX(calc(-50% + ${translateX}px)) translateY(${translateY}px) scale(${scale})`,
                opacity,
                transition: "transform 0.4s cubic-bezier(0.25,0.46,0.45,0.94), opacity 0.4s ease",
                transformOrigin: "top center",
                zIndex,
              }}
            >
              {/* hanger */}
              <div style={{ width: itemW * 0.65, marginBottom: -6 }}>
                <Hanger dim={!isCenter} />
              </div>

              {/* thread from hanger hook to rod */}
              <div
                style={{
                  width: 1.5,
                  height: 10,
                  background: isCenter ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.15)",
                  marginBottom: -4,
                  flexShrink: 0,
                }}
              />

              {/* product image card */}
              <div
                className="overflow-hidden rounded-xl"
                style={{
                  width: itemW,
                  height: 220,
                  boxShadow: isCenter
                    ? "0 24px 60px -12px rgba(255,122,0,0.28), 0 8px 24px rgba(0,0,0,0.65)"
                    : "0 8px 24px rgba(0,0,0,0.5)",
                  transition: "box-shadow 0.4s ease",
                }}
              >
                {product.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center bg-surface-raised"
                    aria-hidden
                  >
                    <span className="font-display text-xl text-white/30">WHOA</span>
                  </div>
                )}
              </div>

              {/* name tag — only on center item when no detail open */}
              {isCenter && !selected && (
                <p
                  className="mt-3 max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-center text-[0.6rem] font-bold tracking-[0.15em] text-white/60 uppercase"
                  style={{ width: itemW }}
                >
                  {product.name}
                </p>
              )}
            </button>
          );
        })}

        {/* prev arrow */}
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Previous item"
          className="absolute left-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/60 backdrop-blur-sm transition hover:border-white/30 hover:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>

        {/* next arrow */}
        <button
          type="button"
          onClick={() => navigate(1)}
          aria-label="Next item"
          className="absolute right-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/60 backdrop-blur-sm transition hover:border-white/30 hover:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      </div>

      {/* dot indicators */}
      {count > 1 && (
        <div className="mt-2 flex justify-center gap-1.5 pb-2">
          {Array.from({ length: Math.min(count, 10) }, (_, i) => {
            // For large catalogs, show dots for a window around active.
            const dotIndex = count <= 10 ? i : i + Math.max(0, activeIndex - 4);
            const isActive = count <= 10 ? i === activeIndex : dotIndex === activeIndex;
            return (
              <span
                key={i}
                className={`rounded-full transition-all ${
                  isActive ? "w-4 bg-flame-2" : "w-1.5 bg-white/20"
                }`}
                style={{ height: 6 }}
              />
            );
          })}
        </div>
      )}

      {/* detail panel — slides in when an item is selected */}
      <div
        style={{
          maxHeight: selected ? 800 : 0,
          opacity: selected ? 1 : 0,
          overflow: "hidden",
          transition: "max-height 0.45s cubic-bezier(0.25,0.46,0.45,0.94), opacity 0.3s ease",
        }}
      >
        {selected && <DetailPanel product={selected} onClose={() => setSelected(null)} />}
      </div>

      {/* ticker */}
      <Ticker products={products} />
    </div>
  );
}
