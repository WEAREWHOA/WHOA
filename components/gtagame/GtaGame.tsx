"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import StoreFront from "@/components/gta/StoreFront";
import { formatCents } from "@/lib/money";
import { WANTED_LEVELS } from "@/lib/gta";
import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";
import type { GameCatalogue } from "@/components/whoakemon/shopData";
import { paintCity } from "./draw";
import {
  COLS,
  ROWS,
  TILE,
  buildCity,
  canStand,
  isPavement,
  tileAtPoint,
} from "./city";

/**
 * WHOADEGA: OCEAN BEACH, the playable one.
 *
 * Deliberately not WHOAkémon. That one is a grid: one square per
 * press, no frame loop, the DOM as the screen, which suits a handheld
 * and would be useless here. This is free movement with a car in it,
 * so it is a canvas and a real loop with a delta time, and the two
 * share nothing but the shop behind the counter.
 *
 * What there is to do: walk out of the shop, get in the car, drive up
 * Newport, come back, go inside and buy something. Driving on the
 * pavement raises the wanted level, which does nothing except go up,
 * which is the correct amount of consequence for a shop's website.
 */

const FOOT_SPEED = 115; // px per second
const FOOT_R = 9;
const CAR_R = 13;
const CAR_ACCEL = 320;
const CAR_BRAKE = 420;
const CAR_MAX = 340;
const CAR_REVERSE = -120;
const CAR_FRICTION = 1.6;
const CAR_TURN = 2.9; // radians per second at full speed
const CAR_ENTER = 52; // how close you must be to get in
const WORLD_W = COLS * TILE;
const WORLD_H = ROWS * TILE;

type Mode = "foot" | "car";

interface Held {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export default function GtaGame({
  catalogue,
  balanceCents,
  signedIn,
}: {
  catalogue: GameCatalogue;
  balanceCents: number;
  signedIn: boolean;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [hint, setHint] = useState("Arrows or WASD to walk. E to use.");
  const [stars, setStars] = useState(0);
  const [inCar, setInCar] = useState(false);

  // Everything the loop mutates lives in refs. State here would be a
  // re-render per frame, which is the classic way to make a canvas
  // game stutter for no reason.
  const held = useRef<Held>({ up: false, down: false, left: false, right: false });
  const actionHeld = useRef(false);
  const world = useRef<HTMLCanvasElement | null>(null);
  const city = useRef(buildCity());
  const mode = useRef<Mode>("foot");
  const player = useRef({ x: 0, y: 0, vx: 0, vy: 0, face: -Math.PI / 2 });
  const car = useRef({ x: 0, y: 0, heading: 0, speed: 0 });
  const heat = useRef(0);
  const shopOpenRef = useRef(false);
  const hintRef = useRef("");

  // Start positions, once.
  useEffect(() => {
    const c = city.current;
    player.current.x = c.spawn.x;
    player.current.y = c.spawn.y;
    car.current.x = c.car.x;
    car.current.y = c.car.y;
    car.current.heading = c.car.heading;
  }, []);

  useEffect(() => {
    shopOpenRef.current = shopOpen;
  }, [shopOpen]);

  const say = useCallback((text: string) => {
    if (hintRef.current === text) return;
    hintRef.current = text;
    setHint(text);
  }, []);

  /** Enter or leave the car, or go through the door. */
  const interact = useCallback(() => {
    if (shopOpenRef.current) return;
    const p = player.current;
    const c = car.current;
    const { door } = city.current;

    if (mode.current === "car") {
      // Every side, then further out, rather than the driver's side
      // and a shrug. One side only meant parking with a wall on the
      // left left you sealed in the car with no way out and no way to
      // say so: a dead end you reach by parking normally.
      const spot = (() => {
        for (const dist of [26, 34, 44]) {
          for (const turn of [Math.PI / 2, -Math.PI / 2, Math.PI, 0]) {
            const a = c.heading + turn;
            const ox = c.x + Math.cos(a) * dist;
            const oy = c.y + Math.sin(a) * dist;
            if (canStand(city.current.grid, ox, oy, FOOT_R)) return { ox, oy };
          }
        }
        return null;
      })();

      if (!spot) {
        // Can only happen if the car is wedged somewhere with no free
        // tile around it at all. Shunt it rather than trap the player.
        c.speed = -60;
        say("Wedged in. Reversing out.");
        return;
      }

      p.x = spot.ox;
      p.y = spot.oy;
      c.speed = 0;
      mode.current = "foot";
      setInCar(false);
      say("Out. E to get back in.");
      return;
    }

    if (Math.hypot(p.x - door.x, p.y - door.y) < TILE * 1.6) {
      setShopOpen(true);
      say("Inside the WHOADEGA.");
      return;
    }

    // Generous on purpose. The car is 36px long, so a radius that only
    // just clears its own body means standing beside the door and
    // being told there is nothing there, which reads as broken rather
    // than as precise.
    if (Math.hypot(p.x - c.x, p.y - c.y) < CAR_ENTER) {
      mode.current = "car";
      setInCar(true);
      say("Up to drive, down to brake and reverse.");
      return;
    }

    say("Nothing here. The pink door is the shop.");
  }, [say]);

  // Keyboard.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "arrowup" || k === "w") held.current.up = true;
      else if (k === "arrowdown" || k === "s") held.current.down = true;
      else if (k === "arrowleft" || k === "a") held.current.left = true;
      else if (k === "arrowright" || k === "d") held.current.right = true;
      else if (k === "e" || k === "enter") {
        if (!actionHeld.current) {
          actionHeld.current = true;
          interact();
        }
      } else if (k === "escape") setShopOpen(false);
      else return;
      // Arrows scroll the page and space is not used here, so only the
      // keys actually handled are swallowed.
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "arrowup" || k === "w") held.current.up = false;
      else if (k === "arrowdown" || k === "s") held.current.down = false;
      else if (k === "arrowleft" || k === "a") held.current.left = false;
      else if (k === "arrowright" || k === "d") held.current.right = false;
      else if (k === "e" || k === "enter") actionHeld.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [interact]);

  // The loop.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext("2d");
    if (!g) return;

    world.current = paintCity(city.current.grid);

    let raf = 0;
    let last = performance.now();
    let dpr = 1;

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.floor(cv.clientWidth * dpr);
      cv.height = Math.floor(cv.clientHeight * dpr);
    };
    size();
    window.addEventListener("resize", size);

    const frame = (now: number) => {
      // Capped, so a tab coming back from the background does not
      // teleport the car through a building on one enormous step.
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (!shopOpenRef.current) step(dt);
      render(g, cv, dpr);
      raf = requestAnimationFrame(frame);
    };

    const step = (dt: number) => {
      const h = held.current;
      const grid = city.current.grid;

      if (mode.current === "foot") {
        const p = player.current;
        let dx = (h.right ? 1 : 0) - (h.left ? 1 : 0);
        let dy = (h.down ? 1 : 0) - (h.up ? 1 : 0);
        if (dx && dy) {
          // Diagonals must not be faster than straight lines.
          const inv = Math.SQRT1_2;
          dx *= inv;
          dy *= inv;
        }
        if (dx || dy) p.face = Math.atan2(dy, dx);
        const slow = tileAtPoint(grid, p.x, p.y) === "s" ? 0.62 : 1;
        // One axis at a time, so running into a wall at an angle
        // slides along it instead of stopping dead.
        const nx = p.x + dx * FOOT_SPEED * slow * dt;
        if (canStand(grid, nx, p.y, FOOT_R)) p.x = nx;
        const ny = p.y + dy * FOOT_SPEED * slow * dt;
        if (canStand(grid, p.x, ny, FOOT_R)) p.y = ny;
      } else {
        const c = car.current;
        if (h.up) c.speed += CAR_ACCEL * dt;
        else if (h.down) c.speed -= CAR_BRAKE * dt;
        // Rolling resistance, always.
        c.speed -= c.speed * CAR_FRICTION * dt;
        c.speed = Math.max(CAR_REVERSE, Math.min(CAR_MAX, c.speed));

        // Steering scales with how fast you are going, so a parked car
        // cannot spin on the spot.
        const grip = Math.min(1, Math.abs(c.speed) / 90);
        const dir = c.speed < 0 ? -1 : 1;
        if (h.left) c.heading -= CAR_TURN * grip * dir * dt;
        if (h.right) c.heading += CAR_TURN * grip * dir * dt;

        const nx = c.x + Math.cos(c.heading) * c.speed * dt;
        const ny = c.y + Math.sin(c.heading) * c.speed * dt;
        if (canStand(grid, nx, c.y, CAR_R)) c.x = nx;
        else c.speed *= -0.25;
        if (canStand(grid, c.x, ny, CAR_R)) c.y = ny;
        else c.speed *= -0.25;

        // Heat for driving where you should not.
        const on = tileAtPoint(grid, c.x, c.y);
        if (isPavement(on) && Math.abs(c.speed) > 40) heat.current += dt * 0.85;
        else heat.current -= dt * 0.45;
        heat.current = Math.max(0, Math.min(WANTED_LEVELS.length, heat.current));
        const lit = Math.floor(heat.current);
        setStars((s) => (s === lit ? s : lit));

        player.current.x = c.x;
        player.current.y = c.y;
      }
    };

    const render = (g2: CanvasRenderingContext2D, cv2: HTMLCanvasElement, scale: number) => {
      const w = cv2.width;
      const h = cv2.height;
      const viewW = w / scale;
      const viewH = h / scale;
      const focus = mode.current === "car" ? car.current : player.current;
      const camX = Math.max(0, Math.min(WORLD_W - viewW, focus.x - viewW / 2));
      const camY = Math.max(0, Math.min(WORLD_H - viewH, focus.y - viewH / 2));

      g2.setTransform(scale, 0, 0, scale, 0, 0);
      g2.imageSmoothingEnabled = false;
      g2.fillStyle = "#0d0d0e";
      g2.fillRect(0, 0, viewW, viewH);
      if (world.current) {
        g2.drawImage(world.current, camX, camY, viewW, viewH, 0, 0, viewW, viewH);
      }

      g2.save();
      g2.translate(-camX, -camY);

      // The car.
      const c = car.current;
      g2.save();
      g2.translate(c.x, c.y);
      g2.rotate(c.heading);
      g2.fillStyle = "rgba(0,0,0,0.35)";
      g2.fillRect(-16, -9, 36, 20);
      g2.fillStyle = "#e8268f";
      g2.fillRect(-18, -11, 36, 22);
      g2.fillStyle = "#1a1b20";
      g2.fillRect(-4, -9, 12, 18);
      g2.fillStyle = "#ffe9a8";
      g2.fillRect(16, -9, 3, 5);
      g2.fillRect(16, 4, 3, 5);
      g2.restore();

      // Whoever is on foot.
      if (mode.current === "foot") {
        const p = player.current;
        g2.save();
        g2.translate(p.x, p.y);
        g2.fillStyle = "rgba(0,0,0,0.35)";
        g2.beginPath();
        g2.ellipse(0, 5, 9, 5, 0, 0, Math.PI * 2);
        g2.fill();
        g2.fillStyle = "#f4efe4";
        g2.beginPath();
        g2.arc(0, 0, 7.5, 0, Math.PI * 2);
        g2.fill();
        g2.fillStyle = "#1d1d22";
        g2.beginPath();
        g2.arc(0, 0, 5.4, 0, Math.PI * 2);
        g2.fill();
        // A nose, so which way you are facing is readable.
        g2.fillStyle = "#ff7a00";
        g2.beginPath();
        g2.arc(Math.cos(p.face) * 6, Math.sin(p.face) * 6, 2.6, 0, Math.PI * 2);
        g2.fill();
        g2.restore();
      }

      // A marker over the door, so the shop is findable from a street away.
      const d = city.current.door;
      const bob = Math.sin(performance.now() / 300) * 3;
      g2.fillStyle = "#71c247";
      g2.beginPath();
      g2.moveTo(d.x, d.y - 26 + bob);
      g2.lineTo(d.x + 7, d.y - 38 + bob);
      g2.lineTo(d.x - 7, d.y - 38 + bob);
      g2.closePath();
      g2.fill();

      g2.restore();
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
    };
  }, []);

  // Touch: left half steers, right half is the button.
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < window.innerWidth / 2) {
        stick.current = { id: t.identifier, x: t.clientX, y: t.clientY };
      } else {
        interact();
      }
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const s = stick.current;
    if (!s) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== s.id) continue;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      const dead = 14;
      held.current.left = dx < -dead;
      held.current.right = dx > dead;
      held.current.up = dy < -dead;
      held.current.down = dy > dead;
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = stick.current;
    if (!s) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== s.id) continue;
      stick.current = null;
      held.current = { up: false, down: false, left: false, right: false };
    }
  };

  return (
    <div
      ref={shell}
      className="gtag"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <canvas ref={canvas} className="gtag-canvas" />

      <div className="gtag-hud">
        <div className="gtag-stars" aria-label={`Wanted level ${stars} of ${WANTED_LEVELS.length}`}>
          {WANTED_LEVELS.map((offence, i) => (
            <svg key={offence} viewBox="0 0 24 24" data-lit={i < stars ? "yes" : "no"} aria-hidden>
              <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.6 6.1 20.7l1.2-6.6L2.5 9.5l6.6-.9L12 2.5z" />
            </svg>
          ))}
        </div>
        {/* Goes with the card. See lib/whoaCardLaunch.ts. */}
        {WHOA_CARD_IS_LIVE && (
          <p className="gtag-cash">
            {formatCents(balanceCents)}
            <small>{signedIn ? "WHOA card" : "not signed in"}</small>
          </p>
        )}
      </div>

      <p className="gtag-hint">{hint}</p>

      <div className="gtag-pad" aria-hidden>
        <span>{inCar ? "DRIVING" : "ON FOOT"}</span>
        <button type="button" onClick={interact} className="gtag-use">
          E
        </button>
      </div>

      {shopOpen && (
        <div className="gtag-shop" role="dialog" aria-label="The WHOADEGA">
          <div className="gtag-shop-inner">
            <div className="gtag-shop-head">
              <h2>WHOADEGA</h2>
              <button type="button" onClick={() => setShopOpen(false)}>
                Leave
              </button>
            </div>
            <StoreFront catalogue={catalogue} />
          </div>
        </div>
      )}
    </div>
  );
}
