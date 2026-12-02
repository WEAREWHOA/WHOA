import { COLS, ROWS, TILE, type Tile } from "./city";

/**
 * The world, painted once.
 *
 * Seventy-two by forty-four tiles is three thousand rectangles, and
 * none of them ever change. Painting them every frame would be three
 * thousand fills a frame for a picture that is identical each time,
 * so the whole city goes onto one offscreen canvas at startup and the
 * loop blits the visible rectangle out of it. That is one draw call
 * per frame for the entire map.
 */

const COLOURS: Record<Tile, string> = {
  w: "#1b6f91",
  s: "#e3cb94",
  r: "#42434b",
  l: "#42434b",
  p: "#a9a79e",
  b: "#2a2b33",
  d: "#e8268f",
  t: "#a9a79e",
  k: "#55575f",
};

/**
 * Roof colours.
 *
 * The first version tinted every building one grey, varying only its
 * brightness, and a whole town of it read as a circuit board. Ocean
 * Beach is low stucco in sun bleached colours, so the roofs are drawn
 * from that instead: washed terracotta, sand, mint, faded blue, off
 * white. Picked by a seeded generator, so the town looks the same
 * every time you come back to it.
 */
const ROOFS = [
  "#8a5a46",
  "#b08a5e",
  "#caa96e",
  "#6f8a76",
  "#55707f",
  "#9a9384",
  "#7c6a7d",
  "#a8775b",
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function paintCity(grid: Tile[]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = COLS * TILE;
  c.height = ROWS * TILE;
  const g = c.getContext("2d")!;
  const rand = rng(90210);

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = grid[y * COLS + x];
      const px = x * TILE;
      const py = y * TILE;

      g.fillStyle = COLOURS[t];
      g.fillRect(px, py, TILE, TILE);

      if (t === "b") {
        g.fillStyle = ROOFS[Math.floor(rand() * ROOFS.length)];
        g.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
        // Sun from the north west, as a lip on two edges. Cheap, and
        // it is what stops a block of flat squares reading as tiles.
        g.fillStyle = "rgba(255,245,220,0.16)";
        g.fillRect(px + 1, py + 1, TILE - 2, 2);
        g.fillStyle = "rgba(0,0,0,0.22)";
        g.fillRect(px + 1, py + TILE - 4, TILE - 2, 3);
        if (rand() > 0.74) {
          // A vent, a skylight, an air conditioner. Something on top.
          g.fillStyle = "rgba(0,0,0,0.3)";
          g.fillRect(px + 9, py + 9, TILE - 18, TILE - 18);
        }
      }

      if (t === "l") {
        // Centre line, dashed down the middle of the tile.
        g.fillStyle = "#d8c04a";
        g.fillRect(px + 6, py + TILE / 2 - 1, TILE - 12, 2);
      }

      if (t === "k") {
        g.strokeStyle = "rgba(255,255,255,0.18)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(px + 0.5, py);
        g.lineTo(px + 0.5, py + TILE);
        g.stroke();
      }

      if (t === "s" && rand() > 0.88) {
        g.fillStyle = "rgba(255,255,255,0.14)";
        g.fillRect(px + rand() * TILE, py + rand() * TILE, 2, 2);
      }

      if (t === "t") {
        // A palm from above: a shadow, a ring of fronds in two greens
        // so the crown has some depth, and the trunk in the middle.
        const cx2 = px + TILE / 2;
        const cy2 = py + TILE / 2;
        g.fillStyle = "rgba(0,0,0,0.22)";
        g.beginPath();
        g.ellipse(cx2 + 3, cy2 + 3, 11, 10, 0, 0, Math.PI * 2);
        g.fill();
        const spin = rand() * Math.PI;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + spin;
          g.fillStyle = i % 2 ? "#2f7d3f" : "#3f9a4c";
          g.beginPath();
          g.ellipse(cx2 + Math.cos(a) * 7, cy2 + Math.sin(a) * 7, 7, 3.2, a, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = "#6b5330";
        g.beginPath();
        g.arc(cx2, cy2, 2.6, 0, Math.PI * 2);
        g.fill();
      }

      if (t === "d") {
        // The door, lit, with a step out onto the pavement.
        g.fillStyle = "#ff52ab";
        g.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
        g.fillStyle = "#0d0d0e";
        g.fillRect(px + 10, py + 12, TILE - 20, TILE - 12);
      }
    }
  }

  // The shop's frontage, so it reads as the place rather than a block
  // with a pink square on it.
  g.fillStyle = "#e8268f";
  g.font = "bold 13px ui-monospace, monospace";
  g.textAlign = "center";
  let doorX = -1;
  let doorY = -1;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === "d") {
      doorX = (i % COLS) * TILE + TILE / 2;
      doorY = Math.floor(i / COLS) * TILE;
      break;
    }
  }
  if (doorX >= 0) g.fillText("WHOADEGA", doorX, doorY + 54);

  return c;
}
