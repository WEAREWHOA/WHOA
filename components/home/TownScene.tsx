/**
 * The eight cover scenes, drawn rather than photographed.
 *
 * WHY THESE ARE NOT PICTURES
 *
 * The cover used to be seven photographs of the same shop, which had
 * two problems. Two of the eight entries had no photograph at all and
 * sat there as flat colour, and the other six were six shelves of
 * stock in the same light: at the size a cover panel actually renders
 * you could not tell the hat wall from the record rack, so the cover
 * read as one texture instead of eight destinations.
 *
 * A drawn scene fixes the thing a better photograph could not. Each
 * one is a different OBJECT — a shopfront, a stage, a turntable, a
 * map — so the panels are told apart by silhouette before anybody
 * reads a word of the type.
 *
 * HOW THEY ARE BUILT
 *
 * Inline SVG, in the --pk-* overworld palette the game at /whoakemon
 * draws its tiles with, so the front page and the game agree about
 * what WHOA Town is made of. Every scene also reaches for --tone,
 * --tone-deep and --tone-edge, which .wt-panel sets per entry: the
 * sky and the trim of each scene are that entry's own colour without
 * anything being passed in, and recolouring an entry stays a one-line
 * change in whoatown.css.
 *
 * No <img>, no JavaScript and no client component. Eight photographs
 * were eight requests and about 300KB; this is markup that arrives
 * with the page, scales to any cell without a second asset, and is
 * sharp on a phone.
 *
 * THE BOX IS THE SHAPE OF THE CELL, which is the thing that went
 * wrong first. These were drawn at 4:3 and sliced into the grid, and
 * the grid is nothing like 4:3: at desktop width every cell but one
 * is about 2:1, and the wide one is about 4:1. Slicing a 4:3 drawing
 * into those crops the sky and the ground off and leaves a building
 * jammed edge to edge. So each scene declares the box it was drawn
 * in — 100x50 for the seven, 200x50 for the route — and slice then
 * has almost nothing left to cut.
 *
 * THE ANIMATION is CSS on groups inside the SVG, every piece of it
 * a transform or an opacity so it composites, and all of it off
 * under prefers-reduced-motion (see the end of whoatown.css). It is
 * deliberately small: a flag, a record, a few bouncing bars. Eight
 * tiles all moving at once on the busiest page of the site would be
 * a fruit machine, so each scene has one or two things alive in it
 * and everything else holds still.
 */

export type SceneName =
  | "shop"
  | "whoadega"
  | "events"
  | "game"
  | "art"
  | "music"
  | "crew"
  | "map";

/** The outline every solid shape carries. Chunky, and the same dark
 *  everywhere, which is what makes a flat fill read as a sprite. */
const INK = "var(--pk-ink, #243018)";

function Sky() {
  return (
    <>
      <rect x="0" y="0" width="100" height="50" fill="var(--tone, #8ede6a)" />
      <rect x="0" y="0" width="100" height="22" fill="#fffdf5" opacity="0.32" />
    </>
  );
}

/** The grass the scene stands on, with the game's two lighter patches. */
function Ground({ y }: { y: number }) {
  return (
    <>
      <rect x="0" y={y} width="100" height={50 - y} fill="var(--pk-grass, #a4dc78)" />
      <rect x="0" y={y} width="100" height="1.4" fill="var(--pk-tree-dark, #2a7340)" opacity="0.5" />
      <circle cx="14" cy={y + 7} r="4.5" fill="var(--pk-grass-2, #abe081)" />
      <circle cx="78" cy={y + 10} r="6" fill="var(--pk-grass-2, #abe081)" />
    </>
  );
}

function Cloud({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity="0.92">
      <circle cx="0" cy="0" r="4" fill="#fffdf5" />
      <circle cx="5" cy="1.2" r="5.2" fill="#fffdf5" />
      <circle cx="10.5" cy="0.4" r="3.6" fill="#fffdf5" />
    </g>
  );
}

function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-1.5" y="2" width="3" height="7" fill="var(--pk-door, #8c4f22)" stroke={INK} strokeWidth="1" />
      <circle cx="0" cy="-1" r="6.6" fill="var(--pk-tree-dark, #2a7340)" stroke={INK} strokeWidth="1.2" />
      <circle cx="-2.2" cy="-2.8" r="3.2" fill="var(--pk-tree, #3f9a52)" />
      <circle cx="1.9" cy="-3.8" r="2.2" fill="var(--pk-tree-light, #63b96c)" />
    </g>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.001 — WHOA SHOP. A shopfront with a striped awning, a rail of
   garments in the window and a pennant over the roof. The pennant
   and the garments are the only things that move.
   ─────────────────────────────────────────────────────────────── */
function ShopScene() {
  return (
    <>
      <Sky />
      <Cloud x={72} y={8} s={0.85} />
      <Ground y={38} />

      {/* Pennant, off to the left where there is sky to put it in */}
      <rect x="23.4" y="0" width="1.2" height="8" fill={INK} />
      <g className="wt-sway" style={{ transformOrigin: "24px 1px" }}>
        <path d="M24.6 1 L34 3.4 L24.6 5.8 Z" fill="var(--tone-edge, #9c3a06)" stroke={INK} strokeWidth="0.9" />
      </g>

      {/* Building */}
      <rect x="18" y="6" width="64" height="32" fill="#f4e7cc" stroke={INK} strokeWidth="1.5" />
      <rect x="18" y="6" width="64" height="5.2" fill="var(--tone-edge, #9c3a06)" stroke={INK} strokeWidth="1.5" />
      <circle cx="32" cy="8.6" r="1.3" fill="#ffe9a8" />
      <circle cx="50" cy="8.6" r="1.3" fill="#ffe9a8" />
      <circle cx="68" cy="8.6" r="1.3" fill="#ffe9a8" />

      {/* Awning: six stripes and a scalloped hem */}
      <g>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <rect
            key={i}
            x={14 + i * 12}
            y="11.2"
            width="12"
            height="7.6"
            fill={i % 2 === 0 ? "var(--tone-deep, #e05a12)" : "#fffdf5"}
          />
        ))}
        <rect x="14" y="11.2" width="72" height="7.6" fill="none" stroke={INK} strokeWidth="1.5" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <circle
            key={i}
            cx={20 + i * 12}
            cy="18.8"
            r="2.6"
            fill={i % 2 === 0 ? "var(--tone-deep, #e05a12)" : "#fffdf5"}
            stroke={INK}
            strokeWidth="1.1"
          />
        ))}
      </g>

      {/* Window, with a rail of garments swaying behind the glass */}
      <rect x="23" y="23" width="29" height="15" fill="var(--pk-window, #8fc9e8)" stroke={INK} strokeWidth="1.3" />
      <rect x="25" y="26" width="25" height="0.9" fill={INK} />
      <g className="wt-sway-slow" style={{ transformOrigin: "37px 26px" }}>
        <rect x="27" y="26.6" width="6" height="8" rx="1" fill="#2f2f33" stroke={INK} strokeWidth="0.7" />
        <rect x="35" y="26.6" width="6" height="9" rx="1" fill="var(--tone-deep, #e05a12)" stroke={INK} strokeWidth="0.7" />
        <rect x="43" y="26.6" width="6" height="7" rx="1" fill="#fffdf5" stroke={INK} strokeWidth="0.7" />
      </g>

      {/* Door */}
      <rect x="60" y="23" width="15" height="15" fill="var(--pk-door, #8c4f22)" stroke={INK} strokeWidth="1.3" />
      <circle cx="63" cy="31" r="1.1" fill="#ffe9a8" />
    </>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.002 — WHOADEGA. The corner store: two faces so it reads as a
   corner, and a neon sign that buzzes.
   ─────────────────────────────────────────────────────────────── */
function WhoadegaScene() {
  return (
    <>
      <Sky />
      <Cloud x={8} y={7} s={0.72} />

      {/* Pavement */}
      <rect x="0" y="41" width="100" height="9" fill="var(--pk-stone, #a89880)" />
      <rect x="0" y="41" width="100" height="1.3" fill={INK} opacity="0.4" />

      {/* Corner building */}
      <polygon points="12,13 52,8 52,41 12,41" fill="#efe2c6" stroke={INK} strokeWidth="1.5" />
      <polygon points="52,8 88,13 88,41 52,41" fill="#e2d2b0" stroke={INK} strokeWidth="1.5" />
      <polygon points="10,13 52,7 90,13 90,17 52,11 10,17" fill="var(--tone-deep, #2272b4)" stroke={INK} strokeWidth="1.3" />

      {/* Neon sign */}
      <g className="wt-neon">
        <rect x="33" y="18.5" width="34" height="9" rx="2.2" fill="var(--tone-edge, #18507f)" stroke={INK} strokeWidth="1.3" />
        <rect x="36" y="21" width="28" height="4.2" rx="2.1" fill="#8ff0ff" />
        <circle cx="40" cy="23.1" r="1.4" fill="#fffdf5" />
        <circle cx="50" cy="23.1" r="1.4" fill="#fffdf5" />
        <circle cx="60" cy="23.1" r="1.4" fill="#fffdf5" />
      </g>

      {/* Glass front: shelves on the left, a cooler on the right */}
      <rect x="17" y="30" width="27" height="11" fill="var(--pk-window, #8fc9e8)" stroke={INK} strokeWidth="1.3" />
      <rect x="19" y="34" width="23" height="1" fill={INK} opacity="0.38" />
      <rect x="19" y="37.4" width="23" height="1" fill={INK} opacity="0.38" />
      <rect x="56" y="30" width="26" height="11" fill="var(--pk-window, #8fc9e8)" stroke={INK} strokeWidth="1.3" />
      <rect x="59" y="32.4" width="5" height="6.4" fill="var(--tone-deep, #2272b4)" opacity="0.75" />
      <rect x="66" y="32.4" width="5" height="6.4" fill="#ff7a4a" opacity="0.78" />
      <rect x="73" y="32.4" width="5" height="6.4" fill="#ffd34a" opacity="0.78" />

      {/* Door between the two windows */}
      <rect x="46" y="28" width="8" height="13" fill="var(--pk-door, #8c4f22)" stroke={INK} strokeWidth="1.3" />
    </>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.003 — THE EVENTS. A stage: two speaker stacks, a booth, three
   beams and a row of levels bouncing.
   ─────────────────────────────────────────────────────────────── */
function EventsScene() {
  return (
    <>
      <rect x="0" y="0" width="100" height="50" fill="var(--tone-edge, #99204f)" />
      <rect x="0" y="0" width="100" height="50" fill="var(--tone-deep, #e0407f)" opacity="0.45" />

      {/* Beams from the rig */}
      <g className="wt-beams">
        <polygon points="50,5 26,39 40,39" fill="#fffdf5" opacity="0.26" />
        <polygon points="50,5 45,39 56,39" fill="#ffe9a8" opacity="0.3" />
        <polygon points="50,5 60,39 74,39" fill="#8ff0ff" opacity="0.24" />
      </g>

      {/* Lighting bar */}
      <rect x="16" y="2" width="68" height="2.8" rx="1" fill="#2f2f33" stroke={INK} strokeWidth="1" />
      <circle cx="32" cy="6.6" r="2" fill="#ffe9a8" stroke={INK} strokeWidth="0.9" />
      <circle cx="50" cy="6.6" r="2" fill="#8ff0ff" stroke={INK} strokeWidth="0.9" />
      <circle cx="68" cy="6.6" r="2" fill="#ff8fc0" stroke={INK} strokeWidth="0.9" />

      {/* Stage deck */}
      <rect x="0" y="39" width="100" height="11" fill="#2a2430" />
      <rect x="0" y="39" width="100" height="1.4" fill="var(--tone, #ff8fc0)" />

      {/* Speaker stacks */}
      {[14, 74].map((x) => (
        <g key={x}>
          <rect x={x} y="17" width="13" height="22" fill="#2f2f33" stroke={INK} strokeWidth="1.3" />
          <circle cx={x + 6.5} cy="24" r="4" fill="#4a4450" stroke={INK} strokeWidth="1" />
          <circle cx={x + 6.5} cy="24" r="1.5" fill="var(--tone, #ff8fc0)" className="wt-thump" />
          <circle cx={x + 6.5} cy="33.6" r="2.8" fill="#4a4450" stroke={INK} strokeWidth="1" />
        </g>
      ))}

      {/* The booth, and the levels on the front of it */}
      <rect x="36" y="27" width="28" height="12" fill="#3a3340" stroke={INK} strokeWidth="1.3" />
      <rect x="36" y="27" width="28" height="2.6" fill="var(--tone, #ff8fc0)" />
      <g className="wt-eq">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <rect key={i} x={39 + i * 4.2} y="31.4" width="2.6" height="6" fill="#ffe9a8" />
        ))}
      </g>
    </>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.004 — PLAY WHOAkémon. The widest cell by a long way, so this
   one is a route rather than an object, drawn in its own 200x50
   box: path, trees, a signpost and tall grass that rustles.
   ─────────────────────────────────────────────────────────────── */
function GameScene() {
  return (
    <>
      <rect x="0" y="0" width="200" height="50" fill="var(--pk-grass, #a4dc78)" />
      <circle cx="24" cy="8" r="6" fill="var(--pk-grass-2, #abe081)" />
      <circle cx="160" cy="44" r="7" fill="var(--pk-grass-2, #abe081)" />
      <circle cx="112" cy="6" r="4.5" fill="var(--pk-grass-3, #9bd46d)" />

      {/* The path. Narrow, and set high: it is the thing you walk
          along, not the subject. A wide band across the middle left
          the panel reading as a strip of sand. */}
      <rect x="0" y="21" width="200" height="9" fill="var(--pk-path, #e8d8a4)" />
      <rect x="0" y="21" width="200" height="0.9" fill={INK} opacity="0.22" />
      <rect x="0" y="29.1" width="200" height="0.9" fill={INK} opacity="0.22" />
      <circle cx="34" cy="26" r="1.6" fill="var(--pk-path-2, #dfcd97)" />
      <circle cx="104" cy="24" r="1.3" fill="var(--pk-path-2, #dfcd97)" />
      <circle cx="166" cy="27" r="1.8" fill="var(--pk-path-2, #dfcd97)" />

      {/* A hedge of trees along the top, overlapping into one canopy
          the way the game's forest tiles do. */}
      <Tree x={10} y={11} s={1.05} />
      <Tree x={26} y={9} s={0.85} />
      <Tree x={58} y={10} s={0.95} />
      <Tree x={88} y={8} s={0.8} />
      <Tree x={120} y={11} s={1} />
      <Tree x={152} y={9} s={0.88} />
      <Tree x={184} y={10} s={1.05} />

      {/* Signpost on the verge */}
      <rect x="99.2" y="38" width="1.8" height="8" fill="var(--pk-door, #8c4f22)" stroke={INK} strokeWidth="0.8" />
      <rect x="92" y="33" width="16" height="6.4" rx="1.1" fill="var(--pk-sign, #c08f50)" stroke={INK} strokeWidth="1.1" />
      <rect x="94.4" y="34.8" width="11" height="1.1" fill={INK} opacity="0.5" />
      <rect x="94.4" y="36.8" width="7" height="1.1" fill={INK} opacity="0.5" />

      {/* Tall grass, the thing that rustles.
          Two groups per tuft, and that nesting is load-bearing: a CSS
          transform REPLACES an element's transform attribute rather
          than composing with it, so putting the skew on the same <g>
          that carries translate(x y) animated every tuft back to the
          origin and off the panel. The outer one places it, the
          inner one moves. */}
      <g className="wt-rustle">
        {[12, 30, 48, 66, 134, 152, 170, 188].map((x, i) => (
          <g key={x} transform={`translate(${x} 47)`}>
            <g style={{ animationDelay: `${i * 0.28}s` }}>
              <path d="M0 0 C -1.4 -5 -3.4 -7.4 -5 -9.4" stroke="var(--pk-tree, #3f9a52)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
              <path d="M0 0 C 0 -6 0 -9 0 -12" stroke="var(--pk-tree-dark, #2a7340)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
              <path d="M0 0 C 1.4 -5 3.4 -7.4 5 -9.4" stroke="var(--pk-tree, #3f9a52)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            </g>
          </g>
        ))}
      </g>

      {/* Flower specks, the same three the game scatters */}
      <circle cx="78" cy="40" r="1.2" fill="#fcfcfc" />
      <circle cx="82" cy="43" r="1" fill="#f890b0" />
      <circle cx="124" cy="38" r="1.1" fill="#f8e07a" />
      <circle cx="46" cy="37" r="1.1" fill="#fcfcfc" />

      {/* A sparkle in the grass, which is where an encounter starts */}
      <g className="wt-sparkle">
        <path d="M150 33 L151.4 37.6 L156 39 L151.4 40.4 L150 45 L148.6 40.4 L144 39 L148.6 37.6 Z" fill="#fffdf5" />
      </g>
    </>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.005 — ART COLLECTIVE. An easel, a palette and a jar of
   brushes. The canvas drifts, the brushes bob.
   ─────────────────────────────────────────────────────────────── */
function ArtScene() {
  return (
    <>
      <Sky />
      <Ground y={38} />

      {/* Easel */}
      <path d="M31 43 L39 8 M69 43 L61 8 M37 26 L63 26" stroke="var(--pk-door, #8c4f22)" strokeWidth="2.4" strokeLinecap="round" />

      {/* Canvas */}
      <rect x="29" y="5" width="42" height="22" fill="#fffdf5" stroke={INK} strokeWidth="1.6" />
      <g className="wt-paint">
        <circle cx="42" cy="13" r="5.6" fill="var(--tone-deep, #e0a808)" opacity="0.95" />
        <circle cx="55" cy="17" r="6.4" fill="var(--tone-edge, #8f6a04)" opacity="0.78" />
        <path d="M32 22 Q42 16 51 22 T69 20" stroke="#e0407f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <rect x="34" y="8" width="9" height="3.2" rx="1.6" fill="#2272b4" />
      </g>
      <rect x="29" y="5" width="42" height="22" fill="none" stroke={INK} strokeWidth="1.6" />

      {/* Palette */}
      <g transform="translate(15 40)">
        <ellipse cx="0" cy="0" rx="11" ry="6.6" fill="var(--pk-wall, #d8a868)" stroke={INK} strokeWidth="1.2" />
        <ellipse cx="3.6" cy="1" rx="2.4" ry="1.6" fill="var(--pk-grass, #a4dc78)" />
        <circle cx="-5.6" cy="-1.8" r="1.9" fill="#e0407f" />
        <circle cx="-1" cy="-3" r="1.9" fill="#2272b4" />
        <circle cx="-6.4" cy="2.6" r="1.7" fill="#ffd34a" />
      </g>

      {/* Brush jar */}
      <g transform="translate(85 36)">
        <g className="wt-bob">
          <rect x="-4" y="-14" width="1.7" height="12" fill="var(--pk-door, #8c4f22)" />
          <rect x="-4.4" y="-15.4" width="2.4" height="2.4" fill="#e0407f" />
          <rect x="0" y="-16.4" width="1.7" height="14.4" fill="var(--pk-door, #8c4f22)" />
          <rect x="-0.4" y="-17.8" width="2.4" height="2.4" fill="#2272b4" />
          <rect x="4" y="-13" width="1.7" height="11" fill="var(--pk-door, #8c4f22)" />
          <rect x="3.6" y="-14.4" width="2.4" height="2.4" fill="#8ff0ff" />
        </g>
        <rect x="-6.4" y="-3.4" width="12.8" height="9" rx="1.3" fill="var(--pk-window, #8fc9e8)" stroke={INK} strokeWidth="1.2" />
      </g>
    </>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.006 — MUSIC COLLECTIVE. A turntable that turns, a speaker that
   thumps and two notes going up.
   ─────────────────────────────────────────────────────────────── */
function MusicScene() {
  return (
    <>
      <rect x="0" y="0" width="100" height="50" fill="var(--tone-edge, #412878)" />
      <rect x="0" y="0" width="100" height="28" fill="var(--tone-deep, #6b45c4)" opacity="0.6" />
      <rect x="0" y="41" width="100" height="9" fill="#241a3d" />
      <rect x="0" y="41" width="100" height="1.4" fill="var(--tone, #b49bf0)" />

      {/* Deck */}
      <rect x="9" y="17" width="47" height="24" rx="2" fill="#3a3350" stroke={INK} strokeWidth="1.5" />
      <circle cx="29" cy="29" r="10.4" fill="#1d1830" stroke={INK} strokeWidth="1.2" />
      <g className="wt-spin" style={{ transformOrigin: "29px 29px" }}>
        <circle cx="29" cy="29" r="9.2" fill="#15121f" />
        <circle cx="29" cy="29" r="6.2" fill="none" stroke="#2f2846" strokeWidth="0.9" />
        <circle cx="29" cy="29" r="3.4" fill="var(--tone, #b49bf0)" />
        <rect x="28.5" y="20.4" width="1" height="2.8" fill="#4a4268" />
      </g>
      {/* Tonearm */}
      <path d="M47 19.6 L39.6 27.4" stroke="#d6d0e8" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="47" cy="19.6" r="1.9" fill="#d6d0e8" stroke={INK} strokeWidth="0.9" />
      {/* Mixer faders */}
      <rect x="45" y="31.6" width="8" height="7.4" rx="0.9" fill="#241f36" stroke={INK} strokeWidth="0.9" />
      <rect x="46.2" y="33.2" width="5.4" height="1.2" fill="var(--tone, #b49bf0)" />
      <rect x="46.2" y="35.8" width="5.4" height="1.2" fill="#ffd34a" />

      {/* Speaker stack */}
      <rect x="64" y="13" width="23" height="28" fill="#2f2945" stroke={INK} strokeWidth="1.5" />
      <circle cx="75.5" cy="22" r="6.4" fill="#443c63" stroke={INK} strokeWidth="1.1" />
      <circle cx="75.5" cy="22" r="2.6" fill="var(--tone, #b49bf0)" className="wt-thump" />
      <circle cx="75.5" cy="34.4" r="4" fill="#443c63" stroke={INK} strokeWidth="1.1" />
      <circle cx="75.5" cy="34.4" r="1.5" fill="#ffd34a" />

      {/* Two notes rising */}
      <g className="wt-rise">
        <g transform="translate(58 12)">
          <rect x="2.2" y="-6" width="1.3" height="6.6" fill="#fffdf5" />
          <ellipse cx="0.9" cy="0" rx="2.3" ry="1.8" fill="#fffdf5" />
        </g>
      </g>
      <g className="wt-rise wt-rise-late">
        <g transform="translate(92 11) scale(0.8)">
          <rect x="2.2" y="-6" width="1.3" height="6.6" fill="#ffd34a" />
          <ellipse cx="0.9" cy="0" rx="2.3" ry="1.8" fill="#ffd34a" />
        </g>
      </g>
    </>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.007 — THE CREW. Three sprites on the path, bobbing out of
   phase, under a banner.
   ─────────────────────────────────────────────────────────────── */
function CrewScene() {
  return (
    <>
      <Sky />
      <Cloud x={76} y={6} s={0.62} />
      <Ground y={34} />
      <rect x="0" y="34" width="100" height="16" fill="var(--pk-path, #e8d8a4)" opacity="0.6" />

      {/* Banner on two poles */}
      <rect x="15.2" y="3" width="1.7" height="34" fill="var(--pk-door, #8c4f22)" />
      <rect x="83.1" y="3" width="1.7" height="34" fill="var(--pk-door, #8c4f22)" />
      <path d="M16 4 H84 V13 L50 10.6 L16 13 Z" fill="var(--tone-edge, #7d5612)" stroke={INK} strokeWidth="1.3" />
      <circle cx="34" cy="8" r="1.9" fill="#fffdf5" />
      <circle cx="50" cy="8.3" r="1.9" fill="#fffdf5" />
      <circle cx="66" cy="8" r="1.9" fill="#fffdf5" />

      {/* Three of the crew. Same sprite, three palettes, three phases. */}
      {[
        { x: 32, hair: "#2f2f33", fit: "var(--tone-deep, #bf8a30)", d: "0s" },
        { x: 50, hair: "#8c4f22", fit: "#e0407f", d: "0.42s" },
        { x: 68, hair: "#d6c7a1", fit: "#2272b4", d: "0.84s" },
      ].map((p) => (
        <g key={p.x} className="wt-bob" style={{ animationDelay: p.d }}>
          <g transform={`translate(${p.x} 24)`}>
            {/* legs */}
            <rect x="-3.4" y="13" width="2.6" height="5.6" fill="#3a3340" />
            <rect x="0.8" y="13" width="2.6" height="5.6" fill="#3a3340" />
            {/* body */}
            <rect x="-4.8" y="3.6" width="9.6" height="10.2" rx="1.5" fill={p.fit} stroke={INK} strokeWidth="1.1" />
            {/* arms */}
            <rect x="-7" y="5" width="2.2" height="6.6" rx="1.1" fill={p.fit} stroke={INK} strokeWidth="0.9" />
            <rect x="4.8" y="5" width="2.2" height="6.6" rx="1.1" fill={p.fit} stroke={INK} strokeWidth="0.9" />
            {/* head */}
            <circle cx="0" cy="-1.4" r="5" fill="#f6d2ae" stroke={INK} strokeWidth="1.1" />
            <path d="M-5 -2.4 A5 5 0 0 1 5 -2.4 Z" fill={p.hair} />
            <circle cx="-1.9" cy="-0.7" r="0.8" fill={INK} />
            <circle cx="1.9" cy="-0.7" r="0.8" fill={INK} />
          </g>
        </g>
      ))}
    </>
  );
}

/* ───────────────────────────────────────────────────────────────
   No.008 — THE MAP. A folded chart with a coastline and four pins
   that drop in turn.
   ─────────────────────────────────────────────────────────────── */
function MapScene() {
  return (
    <>
      <Sky />
      <rect x="0" y="0" width="100" height="50" fill="var(--tone-deep, #27a4ae)" opacity="0.3" />

      {/* The chart, tilted a little so it reads as paper on a table */}
      <g transform="rotate(-2.5 50 25)">
        <rect x="8" y="4" width="84" height="42" rx="2" fill="#f6efd8" stroke={INK} strokeWidth="1.6" />
        <rect x="8" y="4" width="84" height="42" fill="var(--pk-water, #5aa8d8)" opacity="0.26" />
        {/* fold lines */}
        <path d="M36 4 V46 M64 4 V46" stroke={INK} strokeWidth="0.8" opacity="0.22" />
        {/* a landmass */}
        <path
          d="M16 33 Q24 20 34 22 Q42 13 54 17 Q66 11 74 20 Q82 28 78 38 Q58 43 40 40 Q24 42 16 33 Z"
          fill="var(--pk-grass, #a4dc78)"
          stroke={INK}
          strokeWidth="1.2"
        />
        {/* a route across it */}
        <path d="M24 33 Q38 27 50 31 T72 25" stroke="var(--pk-path-2, #dfcd97)" strokeWidth="2" fill="none" strokeDasharray="2.8 2.8" strokeLinecap="round" />
        {/* compass */}
        <circle cx="81" cy="11" r="4.6" fill="#fffdf5" stroke={INK} strokeWidth="1.1" />
        <path d="M81 7.4 L82.5 11 L81 14.6 L79.5 11 Z" fill="var(--tone-edge, #166a72)" />
      </g>

      {/* The pins. Nested for the same reason the grass is: the outer
          <g> places the pin, the inner one is what hops. */}
      <g className="wt-pins">
        {[
          { x: 30, y: 31, d: "0s" },
          { x: 50, y: 26, d: "0.5s" },
          { x: 66, y: 34, d: "1s" },
          { x: 42, y: 39, d: "1.5s" },
        ].map((p) => (
          <g key={`${p.x}-${p.y}`} transform={`translate(${p.x} ${p.y})`}>
            <g style={{ animationDelay: p.d }}>
              <ellipse cx="0" cy="0.6" rx="3" ry="1.1" fill={INK} opacity="0.2" />
              <path d="M0 0 C -3.8 -4.4 -3.8 -7 0 -9.6 C 3.8 -7 3.8 -4.4 0 0 Z" fill="var(--tone-edge, #166a72)" stroke={INK} strokeWidth="1" />
              <circle cx="0" cy="-6.4" r="1.7" fill="#fffdf5" />
            </g>
          </g>
        ))}
      </g>
    </>
  );
}

/**
 * Each scene with the box it was drawn in.
 *
 * Seven are 2:1, which is what a cover cell is at desktop width.
 * The route is 4:1 because its cell is two columns wide and one row
 * tall; drawing it in the same box as the others and letting slice
 * sort it out was what cropped the trees off the top of it.
 */
const SCENES: Record<SceneName, { box: string; Scene: () => React.JSX.Element }> = {
  shop: { box: "0 0 100 50", Scene: ShopScene },
  whoadega: { box: "0 0 100 50", Scene: WhoadegaScene },
  events: { box: "0 0 100 50", Scene: EventsScene },
  game: { box: "0 0 200 50", Scene: GameScene },
  art: { box: "0 0 100 50", Scene: ArtScene },
  music: { box: "0 0 100 50", Scene: MusicScene },
  crew: { box: "0 0 100 50", Scene: CrewScene },
  map: { box: "0 0 100 50", Scene: MapScene },
};

export default function TownScene({ name }: { name: SceneName }) {
  const { box, Scene } = SCENES[name];
  return (
    <svg
      className="wt-panel-scene"
      viewBox={box}
      preserveAspectRatio="xMidYMid slice"
      // Decorative. The panel's own title and kicker are the label,
      // and a description of the drawing here would be read out twice.
      aria-hidden
      focusable="false"
    >
      <Scene />
    </svg>
  );
}
