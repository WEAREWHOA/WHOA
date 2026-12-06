/**
 * The physics of the rail.
 *
 * Every garment is a pendulum hanging from its hook, and nothing on
 * the rail moves by a CSS transition. That is the whole difference
 * between a rail that looks like a row of pictures and one that looks
 * like it has weight: a transition goes from A to B along a curve
 * somebody chose, and a pendulum goes wherever it was pushed and then
 * takes its own time coming back. Run a hand along it and the garments
 * you touched keep swinging after you have gone. Take one down and it
 * lags behind its own hook on the way out, and the ones either side
 * are still settling when it arrives.
 *
 * WHAT IS SIMULATED, PER GARMENT
 *
 *   swing   rotation about the hook, in the plane of the wall. A real
 *           pendulum: gravity, a little drag, and the acceleration of
 *           the hook itself, which is what makes it trail when the
 *           hanger is slid or carried.
 *   yaw     the twist about the vertical. This is also the FRONT/BACK
 *           turn, which is a spring to a target that moves by half a
 *           turn rather than an animation, so it overshoots and comes
 *           back the way a hanger spun by hand does.
 *   pitch   a small tip towards the room when it is lifted off.
 *   place   where the hook is and how near the garment is, as three
 *           springs, so taking one down can be interrupted half way
 *           and it simply heads for the new target from wherever it is.
 *   squash  a quick give when dye hits it or it lands back on the rail.
 *
 * Neighbours knock into each other when they swing far enough, and
 * shove along the rail when one is dragged into the next.
 *
 * WHY IT IS A CLASS OUTSIDE REACT
 *
 * It writes transforms sixty times a second and none of that is
 * state anybody renders from. React owns which garment is open; this
 * owns where everything is on the way there. It also goes to sleep:
 * when nothing has moved for a moment the loop stops, and the page is
 * not running an animation frame for a rail somebody scrolled past.
 */

export interface BodyEls {
  /** Positioned on the rail by CSS. Gets place and nearness. */
  li: HTMLElement;
  /** Gets swing and pitch. Its transform-origin is the hook. */
  swing: HTMLElement;
  /** Gets yaw and squash. */
  turn: HTMLElement;
  /** The garment's shadow on the wall. */
  shadow: HTMLElement | null;
}

export interface RailLayout {
  /** Each hook's place along the rail, in px from the rail's left end. */
  slots: number[];
  /** How large a garment on the rail is against one taken down. */
  railScale: number;
  /** Where a garment taken down hangs, in px from the rail's top left. */
  stageX: number;
  stageY: number;
  /** The rail's own width. */
  width: number;
  /** A garment's height on the rail, for working out when two collide. */
  hang: number;
  /** A garment's width on the rail. */
  garment: number;
  /**
   * Where the rest go while one is down. They are shoved along the
   * rail out of the way, as you would with a hand: all to the right
   * end when the card sits beside the garment, or parted to both ends
   * when it sits underneath.
   */
  aside: "right" | "split";
}

type Mode = "rail" | "lifting" | "out" | "returning";

interface Body {
  els: BodyEls;
  mode: Mode;
  /** Seconds in the current mode. */
  age: number;
  // Place: offset from its slot, and nearness.
  x: number;
  y: number;
  s: number;
  vx: number;
  vy: number;
  vs: number;
  /** Where a drag wants the hook, as an offset from the slot. */
  drag: number | null;
  // Swing, pitch, yaw, squash.
  th: number;
  om: number;
  pitch: number;
  pitchV: number;
  yaw: number;
  yawV: number;
  yawTarget: number;
  sq: number;
  sqV: number;
  /** Natural frequency squared. Varies a little so they never swing in step. */
  w2: number;
  written: [string, string, string, string, string];
}

interface Tag {
  el: HTMLElement;
  th: number;
  om: number;
  w2: number;
  written: string;
}

const STEP = 1 / 120;
const LIFT = 15;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class RailPhysics {
  private bodies: Body[] = [];
  private tags: Tag[] = [];
  private layout: RailLayout | null = null;
  private raf = 0;
  private last = 0;
  private carry = 0;
  private quiet = 0;
  private reduced: boolean;
  private openIndex: number | null = null;
  /** Where each hook is shoved to while one is down. Empty when none is. */
  private asideX: number[] = [];

  constructor(reduced: boolean) {
    this.reduced = reduced;
  }

  setReduced(reduced: boolean) {
    this.reduced = reduced;
    this.wake();
  }

  setBodies(els: BodyEls[]) {
    this.bodies = els.map((e, i) => ({
      els: e,
      mode: "rail",
      age: 9,
      x: 0,
      y: 0,
      s: this.layout?.railScale ?? 1,
      vx: 0,
      vy: 0,
      vs: 0,
      drag: null,
      th: 0,
      om: 0,
      pitch: 0,
      pitchV: 0,
      yaw: 0,
      yawV: 0,
      yawTarget: 0,
      sq: 0,
      sqV: 0,
      // About a second a swing, give or take a tenth.
      w2: 34 * (0.86 + ((i * 37) % 10) * 0.03),
      written: ["", "", "", "", ""],
    }));
  }

  setTags(els: HTMLElement[]) {
    const old = new Map(this.tags.map((t) => [t.el, t]));
    this.tags = els.map((el, i) => {
      const kept = old.get(el);
      if (kept) return kept;
      return {
        el,
        // They arrive already moving, as if they had just been let go.
        th: (i % 2 === 0 ? 1 : -1) * 0.16,
        om: (i % 2 === 0 ? -1 : 1) * 1.4,
        w2: 44 * (0.85 + ((i * 53) % 10) * 0.035),
        written: "",
      };
    });
    this.wake();
  }

  /**
   * New measurements. The first call also puts every garment where
   * it belongs, with no travel, so the rail the server drew and the
   * rail this takes over are the same picture.
   */
  setLayout(layout: RailLayout) {
    const first = this.layout === null;
    this.layout = layout;
    for (const b of this.bodies) {
      if (first || b.mode === "rail") {
        b.s = b.mode === "out" ? 1 : layout.railScale;
        b.vs = 0;
      }
    }
    this.shoveAside();
    if (first) this.write();
    this.wake();
  }

  private shoveAside() {
    const l = this.layout;
    const o = this.openIndex;
    this.asideX = [];
    if (!l || o === null) return;
    // Bunched: a third of a garment apart, which is how hangers sit
    // when they have been pushed up against each other.
    const pitch = Math.max(14, l.garment * 0.34);
    const lo = l.garment * 0.5 + 6;
    const hi = l.width - l.garment * 0.5 - 6;
    const n = this.bodies.length;
    const right: number[] = [];
    const left: number[] = [];
    for (let i = 0; i < n; i++) {
      if (i === o) continue;
      if (l.aside === "split" && i < o) left.push(i);
      else right.push(i);
    }
    left.forEach((i, j) => {
      this.asideX[i] = lo + j * pitch;
    });
    right.forEach((i, j) => {
      this.asideX[i] = hi - (right.length - 1 - j) * pitch;
    });
  }

  /** Which garment is taken down. Everything else heads back to the rail. */
  setOpen(index: number | null) {
    if (index === this.openIndex) return;
    this.openIndex = index;
    this.shoveAside();
    this.bodies.forEach((b, i) => {
      if (i === index) {
        if (b.mode === "rail" || b.mode === "returning") {
          b.mode = b.mode === "rail" ? "lifting" : "out";
          b.age = 0;
          b.drag = null;
          // Tips towards you as it comes off the hook.
          b.pitchV -= 2.4;
        }
      } else if (b.mode === "lifting" || b.mode === "out") {
        b.mode = "returning";
        b.age = 0;
        // Goes back the right way round.
        b.yawTarget = Math.round(b.yawTarget / (2 * Math.PI)) * 2 * Math.PI;
      }
    });
    // The ones next to it feel it leave.
    if (index !== null) {
      this.kick(index - 1, 0.5);
      this.kick(index + 1, -0.5);
    }
    this.wake();
  }

  /** Half a turn, always the same way round, so it spins rather than flaps. */
  setFace(index: number, back: boolean) {
    const b = this.bodies[index];
    if (!b) return;
    const turns = Math.round(b.yawTarget / Math.PI);
    const showingBack = Math.abs(turns % 2) === 1;
    if (showingBack !== back) b.yawTarget = (turns + 1) * Math.PI;
    this.wake();
  }

  /** A shove. Positive swings the hem to the left. */
  kick(index: number, swing: number, yaw = 0, squash = 0) {
    const b = this.bodies[index];
    if (!b) return;
    b.om = clamp(b.om + swing, -7, 7);
    b.yawV += yaw;
    b.sqV += squash;
    this.wake();
  }

  /**
   * A hand passing across a garment. `dx` is how far the pointer moved
   * and `low` is how far down the garment it was, 0 at the hook and 1
   * at the hem: the same push does more the further from the pivot it
   * lands, which is why brushing the hems sets the rail going and
   * brushing the hooks hardly does.
   */
  brush(index: number, dx: number, low: number, side: number) {
    const b = this.bodies[index];
    if (!b || this.reduced) return;
    // One event can report a very long way: a pointer arriving from
    // another window, a touch turned into a mouse. A hand moves a
    // few tens of pixels between frames and no further.
    const d = clamp(dx, -36, 36);
    const reach = 0.25 + 0.75 * clamp(low, 0, 1);
    // In the hand it is steadier than on the rail.
    const held = b.mode === "rail" ? 1 : 0.45;
    b.om = clamp(b.om - d * 0.016 * reach * held, -4.5, 4.5);
    // Off centre, it turns as well as swings.
    b.yawV = clamp(b.yawV + d * 0.02 * clamp(side, -1, 1) * held, -4, 4);
    this.wake();
  }

  brushTag(index: number, dx: number) {
    const t = this.tags[index];
    if (!t || this.reduced) return;
    t.om = clamp(t.om - clamp(dx, -36, 36) * 0.05, -9, 9);
    this.wake();
  }

  kickTag(index: number, swing: number) {
    const t = this.tags[index];
    if (!t) return;
    t.om = clamp(t.om + swing, -9, 9);
    this.wake();
  }

  /** Slide a hanger along the rail. `offset` is px from where it lives. */
  drag(index: number, offset: number | null) {
    const b = this.bodies[index];
    const l = this.layout;
    if (!b || !l || b.mode !== "rail") return;
    if (offset === null) {
      b.drag = null;
    } else {
      const slot = l.slots[index] ?? 0;
      b.drag = clamp(slot + offset, l.width * 0.05, l.width * 0.95) - slot;
    }
    this.wake();
  }

  /** The little swing everything has when the rail first comes into view. */
  intro() {
    if (this.reduced) return;
    this.bodies.forEach((b, i) => {
      b.om += (i % 2 === 0 ? 1 : -1) * (0.9 + ((i * 29) % 7) * 0.12);
      b.yawV += (i % 3) - 1;
    });
    this.wake();
  }

  wake() {
    this.quiet = 0;
    if (this.raf || typeof window === "undefined") return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick = (now: number) => {
    // A tab that was in the background comes back with one enormous
    // frame. Capped, or everything on the rail would be flung.
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;

    let moving = false;
    if (this.reduced) {
      this.snap();
    } else {
      this.carry += dt;
      while (this.carry >= STEP) {
        moving = this.step(STEP) || moving;
        this.carry -= STEP;
      }
    }
    this.write();

    this.quiet = moving ? 0 : this.quiet + dt;
    // Assigned either way, and only here: a kick from inside the step
    // calls wake(), which must find a frame already booked rather than
    // book a second one.
    const awake = this.reduced ? false : this.quiet < 0.35;
    this.raf = awake ? requestAnimationFrame(this.tick) : 0;
  };

  private target(b: Body, i: number, l: RailLayout): { tx: number; ty: number; ts: number } {
    const slot = l.slots[i] ?? 0;
    switch (b.mode) {
      case "lifting":
        return { tx: 0, ty: -LIFT, ts: l.railScale * 1.05 };
      case "out":
        return { tx: l.stageX - slot, ty: l.stageY, ts: 1 };
      case "returning":
        return { tx: 0, ty: -LIFT, ts: l.railScale };
      default: {
        const aside = this.asideX[i];
        return { tx: aside !== undefined ? aside - slot : (b.drag ?? 0), ty: 0, ts: l.railScale };
      }
    }
  }

  /** Reduced motion: everything is simply where it is going. */
  private snap() {
    const l = this.layout;
    if (!l) return;
    this.bodies.forEach((b, i) => {
      if (b.mode === "lifting") b.mode = "out";
      if (b.mode === "returning") b.mode = "rail";
      const { tx, ty, ts } = this.target(b, i, l);
      b.x = tx;
      b.y = ty;
      b.s = ts;
      b.vx = b.vy = b.vs = 0;
      b.th = b.om = b.pitch = b.pitchV = b.sq = b.sqV = 0;
      b.yaw = b.yawTarget;
      b.yawV = 0;
    });
    for (const t of this.tags) t.th = t.om = 0;
  }

  private step(dt: number): boolean {
    const l = this.layout;
    if (!l) return false;
    const n = this.bodies.length;
    const spacing = n > 1 ? Math.abs((l.slots[1] ?? 0) - (l.slots[0] ?? 0)) : l.width;
    let moving = false;

    // What neighbours do to each other. Worked out for the whole rail
    // before anything moves, so the order of the garments does not
    // decide who wins.
    const shove = new Array<number>(n).fill(0);
    const knock = new Array<number>(n).fill(0);
    for (let i = 0; i + 1 < n; i++) {
      const a = this.bodies[i];
      const b = this.bodies[i + 1];
      // While one is down the rest are bunched on purpose, and a rule
      // that keeps hangers apart would spend the whole time undoing it.
      if (a.mode !== "rail" || b.mode !== "rail" || this.openIndex !== null) continue;

      // Hooks: two hangers cannot occupy the same bit of rail.
      const hookA = l.slots[i] + a.x;
      const hookB = l.slots[i + 1] + b.x;
      const minHook = spacing * 0.4;
      if (hookB - hookA < minHook) {
        const push = (minHook - (hookB - hookA)) * 260;
        shove[i] -= push;
        shove[i + 1] += push;
      }

      // Hems: two garments swung into each other. Positive swing puts
      // the hem to the LEFT, hence the minus.
      const hemA = hookA - l.hang * Math.sin(a.th);
      const hemB = hookB - l.hang * Math.sin(b.th);
      const minHem = Math.min(spacing, l.hang * 0.72) * 0.74;
      if (hemB - hemA < minHem) {
        const pen = (minHem - (hemB - hemA)) / l.hang;
        const closing = (a.om - b.om) * -1;
        const force = pen * 190 + Math.max(0, closing) * 2.2;
        knock[i] += force;
        knock[i + 1] -= force;
      }
    }

    for (let i = 0; i < n; i++) {
      const b = this.bodies[i];
      b.age += dt;

      // Off the hook first, then away. And on the way back, over the
      // rail first, then down on to it.
      if (b.mode === "lifting" && b.age > 0.12) {
        b.mode = "out";
        b.age = 0;
      }
      if (b.mode === "returning" && Math.abs(b.x) < 10 && Math.abs(b.s - l.railScale) < 0.03) {
        b.mode = "rail";
        b.age = 0;
        // It lands with a clack and a small swing of its own.
        b.sqV += 1.6;
        b.om += (i % 2 === 0 ? 1 : -1) * 0.5;
        this.kick(i - 1, 0.28);
        this.kick(i + 1, -0.28);
      }

      const { tx, ty, ts } = this.target(b, i, l);
      const dragging = b.drag !== null && b.mode === "rail" && this.openIndex === null;
      // Carried by a hand, or pushed along the rail by one: either
      // way it is a longer, softer journey than settling into place.
      const carried = b.mode === "out" || b.mode === "returning" || Math.abs(tx - b.x) > 40;

      // Place. A dragged hook follows the hand almost rigidly; a
      // carried one is given a softer ride so the arrival is not a
      // snap.
      const kx = dragging ? 420 : carried ? 62 : 150;
      const cx = 2 * Math.sqrt(kx) * (dragging ? 1 : carried ? 0.86 : 0.7);
      const ax = kx * (tx - b.x) - cx * b.vx + (dragging ? 0 : shove[i]);
      b.vx += ax * dt;
      b.x += b.vx * dt;

      const ky = carried ? 70 : 190;
      const ay = ky * (ty - b.y) - 2 * Math.sqrt(ky) * (carried ? 0.9 : 0.52) * b.vy;
      b.vy += ay * dt;
      b.y += b.vy * dt;

      const as = 78 * (ts - b.s) - 2 * Math.sqrt(78) * 0.92 * b.vs;
      b.vs += as * dt;
      b.s += b.vs * dt;

      // Swing. The last term is the hook's own acceleration: push the
      // pivot right and the weight below it is left behind.
      const lag = clamp(ax / (dragging ? 1000 : 1500), -32, 32);
      // Held by the hook, and arrived, it loses its swing sooner than
      // it does on the rail, where there is nothing to steady it.
      const drag = b.mode === "out" && Math.abs(tx - b.x) < 24 ? 2.3 : 1.35;
      const alpha = -b.w2 * Math.sin(b.th) - drag * b.om + lag + knock[i];
      b.om += alpha * dt;
      b.th = clamp(b.th + b.om * dt, -0.9, 0.9);

      const pitchA = -70 * b.pitch - 7.5 * b.pitchV;
      b.pitchV += pitchA * dt;
      b.pitch += b.pitchV * dt;

      // Yaw is stiffer when it has a turn to make than when it is
      // just being knocked about, so FRONT/BACK is decisive and a
      // brush is lazy.
      const off = b.yawTarget - b.yaw;
      const yawA = 46 * off - 8.4 * b.yawV;
      b.yawV += yawA * dt;
      b.yaw += b.yawV * dt;

      const sqA = -520 * b.sq - 22 * b.sqV;
      b.sqV += sqA * dt;
      b.sq += b.sqV * dt;

      if (
        Math.abs(b.om) > 0.004 ||
        Math.abs(b.th) > 0.0015 ||
        Math.abs(b.vx) > 0.4 ||
        Math.abs(tx - b.x) > 0.3 ||
        Math.abs(b.vy) > 0.4 ||
        Math.abs(ty - b.y) > 0.3 ||
        Math.abs(ts - b.s) > 0.002 ||
        Math.abs(off) > 0.003 ||
        Math.abs(b.yawV) > 0.01 ||
        Math.abs(b.pitch) > 0.002 ||
        Math.abs(b.sq) > 0.002 ||
        b.mode === "lifting" ||
        b.mode === "returning"
      ) {
        moving = true;
      }
    }

    for (const t of this.tags) {
      const alpha = -t.w2 * Math.sin(t.th) - 1.1 * t.om;
      t.om += alpha * dt;
      t.th = clamp(t.th + t.om * dt, -1.1, 1.1);
      if (Math.abs(t.om) > 0.01 || Math.abs(t.th) > 0.003) moving = true;
    }

    return moving;
  }

  private write() {
    const l = this.layout;
    if (!l) return;
    const span = Math.max(0.001, 1 - l.railScale);

    this.bodies.forEach((b, i) => {
      // How far off the wall it is: 0 on the rail, 1 in your hands.
      const near = clamp((b.s - l.railScale) / span, 0, 1);
      const up = b.mode === "rail" ? String(10 + i) : "40";

      const place = `translate3d(calc(-50% + ${b.x.toFixed(2)}px), ${b.y.toFixed(2)}px, 0) scale(${b.s.toFixed(4)})`;
      const swing = `rotateZ(${b.th.toFixed(4)}rad) rotateX(${b.pitch.toFixed(4)}rad)`;
      const turn = `rotateY(${b.yaw.toFixed(4)}rad) scale(${(1 + b.sq).toFixed(4)}, ${(1 - b.sq * 0.7).toFixed(4)})`;
      // The shadow is on the wall, so it does not come forward with
      // the garment: it slides away and down as the garment leaves
      // the wall, narrows as the garment turns edge on, and swings
      // with it.
      const edge = Math.max(0.08, Math.abs(Math.cos(b.yaw)));
      const shade = `translate(${(14 + 20 * near).toFixed(1)}px, ${(18 + 30 * near).toFixed(1)}px) rotate(${b.th.toFixed(4)}rad) scaleX(${edge.toFixed(3)})`;

      const w = b.written;
      if (w[0] !== place) b.els.li.style.transform = w[0] = place;
      if (w[1] !== swing) b.els.swing.style.transform = w[1] = swing;
      if (w[2] !== turn) b.els.turn.style.transform = w[2] = turn;
      if (b.els.shadow && w[3] !== shade) b.els.shadow.style.transform = w[3] = shade;
      if (w[4] !== up) b.els.li.style.zIndex = w[4] = up;
    });

    for (const t of this.tags) {
      const r = `rotate(${t.th.toFixed(4)}rad)`;
      if (t.written !== r) t.el.style.transform = t.written = r;
    }
  }
}
