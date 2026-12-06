"use client";

import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useCart } from "@/components/cart/CartProvider";
import { DyeEngine, hexToRgb, makeSplats, type DyeLook, type Splat } from "@/components/rack/dye";
import type {
  Rack as RackData,
  RackColorway,
  RackGarment,
} from "@/components/rack/rackData";
import { RailPhysics } from "@/components/rack/railPhysics";
import { formatCents } from "@/lib/money";
import { PREORDER_LABEL, PREORDER_LEAD_TIME } from "@/lib/stock";

/**
 * The rail.
 *
 * One rail, every garment hanging off it, and you shop it the way you
 * shop a rail: run a hand along it, take one down, hold it up, turn it
 * round, see what else it comes in, pick your size, keep it.
 *
 * WHO OWNS WHAT
 *
 * React owns the decisions: which garment is down, which colour and
 * size are picked, what is in the cart. It does not own a single
 * position. Where a garment is, how far it has swung and which way it
 * is facing belong to RailPhysics (railPhysics.ts), which writes
 * transforms straight to the elements; and what colour its cloth is
 * part way through being dyed belongs to DyeEngine (dye.ts), which
 * draws to a canvas laid over the photograph. Neither goes through
 * state, because neither is anything a render depends on.
 *
 * WHY THE GARMENTS NEVER UNMOUNT
 *
 * The obvious build is two views: a rail, and a product view that
 * replaces it. That version cannot do the one thing this is for,
 * because a garment that unmounts and remounts somewhere else cannot
 * travel between the two places, and cannot still be swinging when it
 * gets there. Every garment stays in the same element for the whole
 * visit and "taken down" is where the physics is carrying it.
 *
 * BEFORE THE SCRIPT ARRIVES
 *
 * The server renders the rail as it hangs at rest: photographs at
 * their place on the rail, sized by CSS. The physics takes over from
 * exactly that picture, so there is no jump when it does, and a
 * visitor whose script never arrives still sees a rail above a shop
 * that works.
 *
 * WHAT MAKES IT LOOK REAL, WHICH IS NOT ONLY THE CODE
 *
 * The photography. Every garment shot on a hanger, same wall, same
 * light, same distance, cut out to transparency. The page is built to
 * look its best with those and there is no amount of physics that
 * substitutes for them.
 */

/** How far below the rail a garment hangs once it is taken down, in px. */
const STAGE_DROP = 30;
/** How long the dye takes to go from first splat to dry. */
const DYE_MS = 1750;
/** How long a blob of dye is in the air between the tag and the cloth. */
const FLIGHT_MS = 230;
/** One swing tag and the gap beside it. */
const TAG_PITCH = 34;

type Face = "front" | "back";

interface Parts {
  li?: HTMLElement | null;
  swing?: HTMLElement | null;
  turn?: HTMLElement | null;
  shadow?: HTMLElement | null;
  faceFront?: HTMLElement | null;
  faceBack?: HTMLElement | null;
  front?: HTMLCanvasElement | null;
  back?: HTMLCanvasElement | null;
}

type Register = (id: string, part: keyof Parts, el: HTMLElement | null) => void;

function looksOf(cw: RackColorway): Record<Face, DyeLook> {
  const tint = hexToRgb(cw.tint);
  return { front: { src: cw.front, tint }, back: { src: cw.back, tint } };
}

/** Black or white, whichever can be read on this swatch. */
function inkOn(hex: string | null): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#1c2a14";
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 0.46 ? "#1c2a14" : "#fffdf5";
}

const noSubscribe = () => () => {};

function subscribeReducedMotion(notify: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

export default function Rack({ rack }: { rack: RackData }) {
  const garments = rack.garments;
  const { addLine } = useCart();

  const [openId, setOpenId] = useState<string | null>(null);
  /**
   * The garment the card is about. The same as `openId` while one is
   * down, and still the last one for the moment after it goes back, so
   * the card folds away with its words in it instead of going blank
   * and then folding.
   */
  const [cardId, setCardId] = useState<string | null>(null);
  const [face, setFace] = useState<Face>("front");
  /** The colour chosen for each garment. Drives the tags, sizes and price. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  /**
   * The colour each garment's PHOTOGRAPH is of. Trails `picked` by a
   * moment: the photograph underneath is only swapped once the dye
   * canvas is over it, or the new colour would flash up whole before
   * the first drop landed.
   */
  const [shown, setShown] = useState<Record<string, string>>({});
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<string | null>(null);
  const [dims, setDims] = useState<{ width: number; openW: number; stageX: number; side: boolean } | null>(
    null,
  );

  // False on the server and for the hydrating render, true from then
  // on. The rail is laid out by CSS until it flips.
  const live = useSyncExternalStore(noSubscribe, () => true, () => false);
  const reduced = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );

  const roomRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const parts = useRef(new Map<string, Parts>());
  const tagEls = useRef<(HTMLButtonElement | null)[]>([]);
  const physicsRef = useRef<RailPhysics | null>(null);
  const engineRef = useRef<DyeEngine | null>(null);
  /** The colour each garment is actually showing, or heading for. */
  const visual = useRef<Record<string, string>>({});
  const runs = useRef(new Map<string, { raf: number }>());
  const gesture = useRef<{ id: number; index: number; x: number; dragging: boolean } | null>(null);
  const swallowClick = useRef(false);

  const open = garments.find((g) => g.id === openId) ?? null;
  const openIndex = open ? garments.indexOf(open) : -1;
  const sel = open ?? garments.find((g) => g.id === cardId) ?? null;
  const colorway = sel
    ? (sel.colorways.find((c) => c.id === picked[sel.id]) ?? sel.colorways[0])
    : null;

  const register = useCallback<Register>((id, part, el) => {
    const entry = parts.current.get(id) ?? {};
    (entry as Record<string, HTMLElement | null>)[part] = el;
    parts.current.set(id, entry);
  }, []);

  /* ───── Physics: build, measure, keep measured ───── */

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const probe = probeRef.current;
    const physics = physicsRef.current;
    if (!wrap || !probe || !physics) return;
    const lis = garments.map((g) => parts.current.get(g.id)?.li);
    const first = lis[0];
    if (!first || lis.some((li) => !li)) return;

    const width = wrap.clientWidth;
    const openW = first.offsetWidth;
    const railW = probe.offsetWidth;
    if (width === 0 || openW === 0) return;

    // Wide enough for the card to sit beside the garment, in which
    // case the garment hangs a third of the way along and leaves the
    // right of the rail for it. Whether it is wide enough is a media
    // query, so it is asked of CSS rather than decided twice.
    const side = (sideRef.current?.offsetWidth ?? 0) > 0;
    const stageX = side ? Math.max(openW / 2 + 5 * TAG_PITCH, width * 0.34) : width / 2;

    physics.setLayout({
      // offsetLeft is the hook: each hanger is placed by its left edge
      // and then centred on it by the transform.
      slots: lis.map((li) => li!.offsetLeft),
      railScale: railW / openW,
      stageX,
      stageY: STAGE_DROP,
      width,
      hang: railW * 1.4,
      garment: railW,
      aside: side ? "right" : "split",
    });

    // The card is laid out by CSS but has to start where the garment
    // ends, which only this knows.
    const room = roomRef.current;
    if (room) {
      room.style.setProperty("--rk-card-left", `${Math.round(wrap.offsetLeft + stageX + openW / 2 + 30)}px`);
      room.style.setProperty("--rk-card-top", `${wrap.offsetTop}px`);
    }
    setDims((prev) =>
      prev && prev.width === width && prev.openW === openW && prev.stageX === stageX && prev.side === side
        ? prev
        : { width, openW, stageX, side },
    );
  }, [garments]);

  useLayoutEffect(() => {
    if (!live) return;
    const physics = new RailPhysics(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    physicsRef.current = physics;

    const bodies = garments.flatMap((g) => {
      const p = parts.current.get(g.id);
      return p?.li && p.swing && p.turn
        ? [{ li: p.li, swing: p.swing, turn: p.turn, shadow: p.shadow ?? null }]
        : [];
    });
    physics.setBodies(bodies);
    measure();

    const wrap = wrapRef.current;
    const observer = new ResizeObserver(measure);
    if (wrap) observer.observe(wrap);
    // The garment sizes are in vh as well as vw, and a change of
    // height alone does not resize the rail.
    window.addEventListener("resize", measure);

    // A swing as it comes into view, once, so the first thing the
    // rail does is show that it can.
    let seen: IntersectionObserver | null = null;
    if (wrap) {
      seen = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            physics.intro();
            seen?.disconnect();
          }
        },
        { threshold: 0.35 },
      );
      seen.observe(wrap);
    }

    return () => {
      observer.disconnect();
      seen?.disconnect();
      window.removeEventListener("resize", measure);
      physics.stop();
      physicsRef.current = null;
    };
  }, [live, garments, measure]);

  useEffect(() => {
    physicsRef.current?.setReduced(reduced);
  }, [reduced]);

  useEffect(() => {
    const physics = physicsRef.current;
    if (!physics) return;
    physics.setOpen(openIndex >= 0 ? openIndex : null);
    if (openIndex >= 0) physics.setFace(openIndex, face === "back");
  }, [openIndex, face, live, garments]);

  // The swing tags are pendulums too, and they change with the garment.
  const tagCount = open && open.colorways.length > 1 ? open.colorways.length : 0;
  useEffect(() => {
    const els = tagEls.current.slice(0, tagCount).filter((el): el is HTMLButtonElement => el !== null);
    physicsRef.current?.setTags(els);
  }, [tagCount, openId, dims, live]);

  useEffect(() => {
    const active = runs.current;
    return () => {
      for (const run of active.values()) cancelAnimationFrame(run.raf);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  /* ───── Taking down and putting back ───── */

  const take = useCallback((id: string) => {
    setOpenId((current) => (current === id ? null : id));
    setCardId(id);
    // Always front first. Turning one garment round and then opening
    // another should not show you the back of something you have not
    // seen the front of.
    setFace("front");
    setAdded(null);
  }, []);

  const walk = useCallback(
    (step: 1 | -1) => {
      if (garments.length === 0) return;
      const at = openId ? garments.findIndex((g) => g.id === openId) : -1;
      const next =
        at < 0 ? (step > 0 ? 0 : garments.length - 1) : (at + step + garments.length) % garments.length;
      setOpenId(garments[next].id);
      setCardId(garments[next].id);
      setFace("front");
      setAdded(null);
    },
    [garments, openId],
  );

  // Esc puts it back and the arrows walk the rail, but only while a
  // garment is down or the rail has focus. The rail sits above a shop
  // with a search box in it, and arrow keys belong to whoever is
  // typing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const inside = Boolean(target && roomRef.current?.contains(target));
      if (!openId && !inside) return;

      if (e.key === "Escape" && openId) {
        setOpenId(null);
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      walk(e.key === "ArrowRight" ? 1 : -1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, walk]);

  // Taking one down makes the room taller. If that pushed the size
  // chips off the bottom of the screen, follow them.
  useEffect(() => {
    if (!openId) return;
    const timer = window.setTimeout(() => {
      const room = roomRef.current;
      if (!room) return;
      const box = room.getBoundingClientRect();
      // What the site keeps pinned over the page: the header, and on
      // a phone the tab bar. scrollIntoView knows about neither.
      const top = 84;
      const bottom = window.innerHeight - (window.matchMedia("(max-width: 767px)").matches ? 96 : 16);
      let by = 0;
      // Bring the button into view, but never by pushing the garment
      // out of the top to do it.
      if (box.bottom > bottom) by = Math.min(box.bottom - bottom, box.top - top);
      else if (box.top < top) by = box.top - top;
      if (Math.abs(by) > 4) window.scrollBy({ top: by, behavior: reduced ? "auto" : "smooth" });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [openId, reduced]);

  // Have the other colours ready before anyone asks for them, so the
  // first drop lands on the click rather than after a download.
  useEffect(() => {
    if (!open || open.colorways.length < 2) return;
    const engine = (engineRef.current ??= new DyeEngine());
    if (!engine.supported) return;
    for (const cw of open.colorways) {
      void engine.prepare(cw.front);
      void engine.prepare(cw.back);
    }
  }, [open]);

  // A garment whose first colour has no photograph of its own hangs
  // on the rail dyed from the start.
  useEffect(() => {
    if (!live) return;
    for (const g of garments) {
      const first = g.colorways[0];
      if (!first.tint || visual.current[g.id]) continue;
      const engine = (engineRef.current ??= new DyeEngine());
      const p = parts.current.get(g.id);
      if (!engine.supported || !p?.front || !p.back) continue;
      const looks = looksOf(first);
      void Promise.all([engine.prepare(first.front), engine.prepare(first.back)]).then(() => {
        if (visual.current[g.id] || !p.front || !p.back) return;
        if (engine.paint(p.front, looks.front) && engine.paint(p.back, looks.back)) {
          if (p.faceFront) p.faceFront.dataset.dye = "on";
          if (p.faceBack) p.faceBack.dataset.dye = "on";
        }
      });
    }
  }, [live, garments]);

  /* ───── The dye ───── */

  /** Blobs of dye, from the tag to where each splat is about to land. */
  const throwDye = useCallback((tag: HTMLElement | null, onto: HTMLElement, splats: Splat[], color: string) => {
    const layer = fxRef.current;
    if (!layer || !tag) return;
    const base = layer.getBoundingClientRect();
    const from = tag.getBoundingClientRect();
    const cloth = onto.getBoundingClientRect();
    const x0 = from.left + from.width / 2 - base.left;
    const y0 = from.bottom - from.width / 2 - base.top;

    splats.forEach((s) => {
      const x1 = cloth.left + s.x * cloth.width - base.left;
      const y1 = cloth.top + s.y * cloth.height - base.top;
      const size = 7 + s.r * 26;
      const blob = document.createElement("span");
      blob.className = "rk-blob";
      blob.style.width = blob.style.height = `${size.toFixed(1)}px`;
      blob.style.background = color;
      layer.appendChild(blob);

      // Thrown, so it goes up before it comes down.
      const rise = 26 + Math.abs(x1 - x0) * 0.16;
      const frames = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => ({
        offset: u,
        opacity: u === 1 ? 0.35 : 1,
        transform: `translate(${(x0 + (x1 - x0) * u).toFixed(1)}px, ${(
          y0 +
          (y1 - y0) * u -
          rise * 4 * u * (1 - u)
        ).toFixed(1)}px) translate(-50%, -50%) scale(${(0.55 + 0.75 * u).toFixed(2)})`,
      }));
      const flight = blob.animate(frames, {
        duration: FLIGHT_MS,
        delay: s.at * DYE_MS,
        easing: "cubic-bezier(0.3, 0, 0.75, 1)",
        fill: "backwards",
      });
      flight.onfinish = flight.oncancel = () => blob.remove();
    });
  }, []);

  const dye = useCallback(
    async (garment: RackGarment, index: number, to: RackColorway, tag: HTMLElement | null) => {
      const id = garment.id;
      const p = parts.current.get(id);
      const previous = runs.current.get(id);
      if (previous) cancelAnimationFrame(previous.raf);
      const run = { raf: 0 };
      runs.current.set(id, run);

      // No WebGL, a lost context, or a photograph that would not
      // load: the photograph is swapped and that is all. A colour
      // with no photograph of its own cannot be shown this way, and
      // the tag, the sizes and the price are still right.
      const plain = () => {
        visual.current[id] = to.id;
        if (!to.tint) {
          if (p?.faceFront) p.faceFront.dataset.dye = "off";
          if (p?.faceBack) p.faceBack.dataset.dye = "off";
        }
        setShown((s) => ({ ...s, [id]: to.id }));
      };

      const engine = (engineRef.current ??= new DyeEngine());
      const frontCanvas = p?.front;
      const backCanvas = p?.back;
      if (!engine.supported || !p || !frontCanvas || !backCanvas) return plain();

      // What is on the hanger now. A dye cut short by another click
      // is taken as finished: the new colour goes over the colour it
      // was turning into, not over a half-way state nobody could
      // describe.
      const fromCw =
        garment.colorways.find((c) => c.id === visual.current[id]) ?? garment.colorways[0];
      const a = looksOf(fromCw);
      const b = looksOf(to);
      const ok = await Promise.all(
        [a.front.src, a.back.src, b.front.src, b.back.src].map((src) => engine.prepare(src)),
      );
      if (runs.current.get(id) !== run) return;
      if (ok.includes(false)) return plain();

      const show = () => {
        if (p.faceFront) p.faceFront.dataset.dye = "on";
        if (p.faceBack) p.faceBack.dataset.dye = "on";
        visual.current[id] = to.id;
        setShown((s) => ({ ...s, [id]: to.id }));
      };

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        if (!engine.paint(frontCanvas, b.front) || !engine.paint(backCanvas, b.back)) return plain();
        show();
        return;
      }

      const seed = Math.floor(Math.random() * 1e6);
      const splats = makeSplats(seed);
      const paint = (t: number) =>
        engine.draw(frontCanvas, a.front, b.front, t, splats, seed) &&
        engine.draw(backCanvas, a.back, b.back, t, splats, seed);

      // The canvas goes over the photograph showing exactly what the
      // photograph shows, and only then is the photograph changed.
      if (!paint(0)) return plain();
      show();

      const onto = p.faceFront ?? frontCanvas;
      throwDye(tag, onto, splats, to.swatch ?? to.tint ?? "#888");

      const start = performance.now() + FLIGHT_MS;
      let landed = 0;
      const frame = (now: number) => {
        if (runs.current.get(id) !== run) return;
        const t = Math.min(1, Math.max(0, (now - start) / DYE_MS));
        while (now >= start && landed < splats.length && t >= splats[landed].at) {
          // Each one that lands knocks the garment about a little,
          // away from the side it hit, and less each time.
          const s = splats[landed];
          const weight = landed === 0 ? 1 : 0.55;
          physicsRef.current?.kick(
            index,
            ((s.x - 0.5) * -1.5 - 0.15) * weight,
            (s.x - 0.5) * 2.2 * weight,
            1.3 * weight,
          );
          landed++;
        }
        if (!paint(t)) return plain();
        if (t < 1) run.raf = requestAnimationFrame(frame);
      };
      run.raf = requestAnimationFrame(frame);
    },
    [throwDye],
  );

  const pickColor = useCallback(
    (garment: RackGarment, index: number, to: RackColorway, tagIndex: number) => {
      const current = picked[garment.id] ?? garment.colorways[0].id;
      physicsRef.current?.kickTag(tagIndex, tagIndex % 2 === 0 ? 3.2 : -3.2);
      if (current === to.id) return;
      setPicked((s) => ({ ...s, [garment.id]: to.id }));
      setAdded(null);
      void dye(garment, index, to, tagEls.current[tagIndex] ?? null);
    },
    [picked, dye],
  );

  /* ───── A hand on the rail ───── */

  const hangerAt = (target: EventTarget | null): { index: number; li: HTMLElement } | null => {
    const li = (target as HTMLElement | null)?.closest<HTMLElement>("[data-rk-index]");
    if (!li) return null;
    return { index: Number(li.dataset.rkIndex), li };
  };

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const hit = hangerAt(e.target);
    if (!hit || garments[hit.index]?.id === openId) return;
    gesture.current = { id: e.pointerId, index: hit.index, x: e.clientX, dragging: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (g && g.id === e.pointerId) {
      const dx = e.clientX - g.x;
      // Past this it is a slide along the rail, not a click that
      // wobbled. The pointer is captured so the hanger keeps
      // following when the hand leaves the garment.
      if (!g.dragging && Math.abs(dx) > 7) {
        g.dragging = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      if (g.dragging) physicsRef.current?.drag(g.index, dx);
      return;
    }
    if (e.pointerType !== "mouse") return;
    const hit = hangerAt(e.target);
    if (!hit) return;
    const box = hit.li.getBoundingClientRect();
    physicsRef.current?.brush(
      hit.index,
      e.movementX,
      (e.clientY - box.top) / Math.max(1, box.height),
      ((e.clientX - box.left) / Math.max(1, box.width) - 0.5) * 2,
    );
  }

  function onPointerEnd(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (!g.dragging) return;
    physicsRef.current?.drag(g.index, null);
    // The click that ends a drag is not a request to take it down.
    swallowClick.current = true;
    window.setTimeout(() => {
      swallowClick.current = false;
    }, 0);
  }

  const onTake = useCallback(
    (id: string) => {
      if (swallowClick.current) return;
      take(id);
    },
    [take],
  );

  if (rack.error) {
    return (
      <p className="rk-shut">
        {rack.error} <Link href="/shop">Go to the shop</Link>
      </p>
    );
  }

  /* ───── What is being offered ───── */

  const variants = colorway?.variants ?? [];
  const variant = sel
    ? variants.length === 1
      ? variants[0]
      : (variants.find((v) => v.label === sizes[sel.id]) ?? null)
    : null;
  const preorder = variant ? !variant.inStock : false;
  const prices = new Set(variants.map((v) => v.priceCents));
  const priceCents = variant?.priceCents ?? colorway?.priceCents ?? null;

  function addToCart() {
    if (!variant) return;
    addLine({
      variationId: variant.variationId,
      productId: variant.productId,
      productName: variant.productName,
      variationName: variant.variationName,
      priceCents: variant.priceCents,
      imageUrl: variant.imageUrl,
    });
    setAdded(variant.variationId);
    // A little hop, so the thing you just took agrees that you took it.
    physicsRef.current?.kick(openIndex, 0.7, 0, 2.4);
  }

  // Tags hang from the rail beside the garment. With the card beside
  // it they all go to the left, where the rail is clear. With the card
  // underneath they go to the right while there is room and then to
  // the left, which on a phone is two or three each side. A garment in
  // more colours than fit says so and sends you to its page.
  const tagSpots: number[] = [];
  if (open && dims && tagCount > 0) {
    const edge = dims.openW / 2 + 14;
    const leftRoom = Math.max(0, Math.floor((dims.stageX - edge - 4) / TAG_PITCH));
    const rightRoom = dims.side
      ? 0
      : Math.max(0, Math.floor((dims.width - dims.stageX - edge - 4) / TAG_PITCH));
    for (let i = 0; i < tagCount && i < rightRoom + leftRoom; i++) {
      tagSpots.push(
        i < rightRoom
          ? dims.stageX + edge + i * TAG_PITCH + TAG_PITCH / 2
          : dims.stageX - edge - (i - rightRoom) * TAG_PITCH - TAG_PITCH / 2,
      );
    }
  }
  const hiddenColors = tagCount - tagSpots.length;

  return (
    <div
      className="rk-room"
      ref={roomRef}
      data-open={open ? "yes" : "no"}
      data-live={live ? "yes" : "no"}
      style={{ "--count": garments.length, "--gaps": Math.max(1, garments.length - 1) } as React.CSSProperties}
    >
      {/* Clicking the wall puts the garment back, which is what
          clicking away from a thing you picked up should do. It is a
          div rather than a button because it is the whole wall; the
          keyboard route out of here is Esc, and the button in the
          card. */}
      <div className="rk-wall" onClick={() => setOpenId(null)} aria-hidden data-live={open ? "yes" : "no"} />

      <div className="rk-rail-wrap" ref={wrapRef}>
        <i className="rk-probe" ref={probeRef} aria-hidden />
        <i className="rk-probe rk-probe-side" ref={sideRef} aria-hidden />
        <div className="rk-rail-shadow" aria-hidden />
        <div className="rk-rail" aria-hidden />

        <ul
          className="rk-hangers"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          {garments.map((garment, i) => (
            <Hanger
              key={garment.id}
              garment={garment}
              colorway={garment.colorways.find((c) => c.id === shown[garment.id]) ?? garment.colorways[0]}
              index={i}
              count={garments.length}
              open={openId === garment.id}
              dimmed={Boolean(openId) && openId !== garment.id}
              onTake={onTake}
              register={register}
            />
          ))}
        </ul>

        {/* The colours, as swing tags on the rail next to the garment
            they belong to. A list of real buttons, so the keyboard
            and a screen reader get "Dye it Acid Wash, not pressed"
            rather than a row of coloured rectangles. */}
        {open && tagSpots.length > 0 && (
          <ul className="rk-tags" aria-label={`${open.name} colours`}>
            {tagSpots.map((x, i) => {
              const cw = open.colorways[i];
              const on = cw.id === colorway?.id;
              return (
                <li key={`${open.id}-${cw.id}`} className="rk-tag-slot" style={{ left: `${x}px` }}>
                  <button
                    type="button"
                    className="rk-tag"
                    ref={(el) => {
                      tagEls.current[i] = el;
                    }}
                    style={
                      {
                        "--len": `${46 + ((i * 2) % 3) * 17}px`,
                        "--swatch": cw.swatch ?? "#d8c8a2",
                        "--tag-ink": inkOn(cw.swatch ?? "#d8c8a2"),
                        "--i": i,
                      } as React.CSSProperties
                    }
                    aria-pressed={on}
                    aria-label={on ? `${cw.name}, the colour showing` : `Dye it ${cw.name}`}
                    title={cw.name}
                    onClick={() => pickColor(open, openIndex, cw, i)}
                    onPointerMove={(e) => {
                      if (e.pointerType === "mouse") physicsRef.current?.brushTag(i, e.movementX);
                    }}
                  >
                    <span className="rk-tag-string" aria-hidden />
                    <span className="rk-tag-body" aria-hidden>
                      <span className="rk-tag-name">{cw.name}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="rk-fx" ref={fxRef} aria-hidden />
      </div>

      {/* The card under the garment. Outside the rail so it is not
          transformed with it, and aria-live so the name of whatever
          you just took down is announced rather than silently
          swapped. */}
      <div className="rk-card" data-show={open ? "yes" : "no"} aria-live="polite" inert={!open}>
        <div className="rk-card-in">
          {sel && colorway && (
            <>
              <div className="rk-card-head">
                {garments.length > 1 && (
                  <button type="button" className="rk-step" onClick={() => walk(-1)} aria-label="Previous garment">
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d="M14.5 6 8.5 12l6 6" />
                    </svg>
                  </button>
                )}
                <p className="rk-card-name">{sel.name}</p>
                {garments.length > 1 && (
                  <button type="button" className="rk-step" onClick={() => walk(1)} aria-label="Next garment">
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d="m9.5 6 6 6-6 6" />
                    </svg>
                  </button>
                )}
              </div>

              <p className="rk-card-meta">
                {sel.colorways.length > 1 && <span>{colorway.name}</span>}
                {priceCents !== null ? (
                  <span className="rk-card-price">
                    {!variant && prices.size > 1 ? "From " : ""}
                    {formatCents(priceCents)}
                  </span>
                ) : (
                  <span>See the shop for price</span>
                )}
                {!colorway.inStock && <span className="rk-card-flag">{PREORDER_LABEL}</span>}
              </p>

              {sel.blurb && <p className="rk-card-blurb">{sel.blurb}</p>}

              {hiddenColors > 0 && (
                <p className="rk-card-note">
                  Comes in {hiddenColors} more {hiddenColors === 1 ? "colour" : "colours"}.{" "}
                  <Link href={colorway.href}>See them all</Link>
                </p>
              )}

              <div className="rk-face-toggle" role="group" aria-label="Which side to show">
                <button type="button" aria-pressed={face === "front"} onClick={() => setFace("front")}>
                  Front
                </button>
                <button type="button" aria-pressed={face === "back"} onClick={() => setFace("back")}>
                  Back
                </button>
              </div>

              {variants.length > 1 && (
                <div className="rk-sizes" role="group" aria-label={colorway.variantLabel}>
                  <span className="rk-sizes-label" aria-hidden>
                    {colorway.variantLabel}
                  </span>
                  {variants.map((v) => (
                    <button
                      key={v.variationId}
                      type="button"
                      className="rk-size"
                      aria-pressed={variant?.variationId === v.variationId}
                      data-stock={v.inStock ? "yes" : "no"}
                      title={v.inStock ? undefined : `${PREORDER_LABEL}: ${PREORDER_LEAD_TIME}`}
                      onClick={() => {
                        setSizes((s) => ({ ...s, [sel.id]: v.label }));
                        setAdded(null);
                      }}
                    >
                      {v.label}
                      {!v.inStock && <span className="rk-sr"> ({PREORDER_LABEL.toLowerCase()})</span>}
                    </button>
                  ))}
                </div>
              )}

              {preorder && (
                <p className="rk-card-note">
                  <strong>{PREORDER_LABEL}.</strong> {PREORDER_LEAD_TIME}
                </p>
              )}

              <div className="rk-card-row">
                {variants.length === 0 ? (
                  <Link className="rk-buy" href={colorway.href}>
                    See availability
                  </Link>
                ) : added && added === variant?.variationId ? (
                  <Link className="rk-buy" href="/cart" data-done="yes">
                    Added · View cart
                  </Link>
                ) : (
                  <button type="button" className="rk-buy" disabled={!variant} onClick={addToCart}>
                    {!variant
                      ? `Pick ${colorway.variantLabel === "Size" ? "a size" : "an option"}`
                      : `${preorder ? PREORDER_LABEL : "Add to cart"} · ${formatCents(variant.priceCents)}`}
                  </button>
                )}
              </div>

              <div className="rk-card-foot">
                {variants.length > 0 && <Link href={colorway.href}>Full details</Link>}
                <button type="button" onClick={() => setOpenId(null)}>
                  Put it back
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <p className="rk-hint" data-show={open ? "no" : "yes"}>
        Run a hand along the rail. Click a piece to take it down.
      </p>
    </div>
  );
}

/**
 * One garment on its hanger.
 *
 * Four nested boxes, each moved by one thing and nothing else, so the
 * physics never has to compose two motions into one transform:
 *
 *   li      where the hook is, and how near the garment is
 *   swing   the pendulum, pivoting on the hook
 *   turn    the twist, and FRONT/BACK
 *   face    a photograph, with the dye canvas over it
 *
 * The button is a clear sheet over the swinging part rather than the
 * part itself, because a button with 3D children is not something
 * every browser agrees about.
 */
const Hanger = memo(function Hanger({
  garment,
  colorway,
  index,
  count,
  open,
  dimmed,
  onTake,
  register,
}: {
  garment: RackGarment;
  colorway: RackColorway;
  index: number;
  count: number;
  open: boolean;
  dimmed: boolean;
  onTake: (id: string) => void;
  register: Register;
}) {
  const id = garment.id;
  const price = garment.colorways[0].priceCents;

  return (
    <li
      className="rk-hanger"
      ref={(el) => register(id, "li", el)}
      data-rk-index={index}
      data-open={open ? "yes" : "no"}
      data-dimmed={dimmed ? "yes" : "no"}
      style={{ "--k": index - (count - 1) / 2 } as React.CSSProperties}
    >
      {/* The shadow on the wall: the garment's own silhouette, blacked
          out and blurred. A second copy of a picture already loaded,
          so it costs a layer and no request. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="rk-shadow"
        ref={(el) => register(id, "shadow", el)}
        src={colorway.front}
        alt=""
        aria-hidden
        draggable={false}
      />

      <div className="rk-swing" ref={(el) => register(id, "swing", el)}>
        <div className="rk-turn" ref={(el) => register(id, "turn", el)}>
          <div className="rk-face" data-side="front" ref={(el) => register(id, "faceFront", el)}>
            {/* The curated hanger shots at the size they are drawn.
                next/image would route them through the optimiser for
                no gain, and the dye needs the same bytes as a
                texture. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="rk-garment" src={colorway.front} alt="" decoding="async" draggable={false} />
            <canvas className="rk-dye" ref={(el) => register(id, "front", el)} aria-hidden />
          </div>
          <div className="rk-face" data-side="back" ref={(el) => register(id, "faceBack", el)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="rk-garment" src={colorway.back} alt="" decoding="async" draggable={false} />
            <canvas className="rk-dye" ref={(el) => register(id, "back", el)} aria-hidden />
          </div>
        </div>

        <button
          type="button"
          className="rk-grab"
          onClick={() => onTake(id)}
          aria-expanded={open}
          aria-label={
            open
              ? `Put ${garment.name} back on the rail`
              : `Take ${garment.name} off the rail${price !== null ? `, ${formatCents(price)}` : ""}`
          }
        />
      </div>
    </li>
  );
});
