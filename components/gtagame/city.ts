/**
 * Ocean Beach, as a tile grid.
 *
 * Built in code rather than drawn as ASCII art. A city this size is
 * sixty lines of characters where one typo is an invisible wall, and
 * the layout is regular enough to describe as what it is: a beach on
 * the west, one long avenue through the middle, cross streets off it,
 * and blocks of buildings in between.
 *
 * Tiles are one character so the grid stays cheap to read and the
 * renderer can switch on them directly.
 */

export const TILE = 32;
export const COLS = 72;
export const ROWS = 44;

export type Tile =
  | "w" // water
  | "s" // sand
  | "r" // road
  | "l" // road, centre line
  | "p" // pavement
  | "b" // building
  | "d" // the WHOADEGA door
  | "t" // palm
  | "k"; // parking

/** Nothing on wheels or on foot goes through these. */
const SOLID = new Set<Tile>(["w", "b", "t"]);
/** A car on one of these is where it should not be. */
const NOT_FOR_CARS = new Set<Tile>(["p", "s", "d"]);

export interface City {
  grid: Tile[];
  /** Where the player starts, in world pixels. */
  spawn: { x: number; y: number };
  /** Where the car starts. */
  car: { x: number; y: number; heading: number };
  /** The door, in world pixels, centre. */
  door: { x: number; y: number };
}

function idx(x: number, y: number): number {
  return y * COLS + x;
}

function fill(grid: Tile[], x0: number, y0: number, x1: number, y1: number, tile: Tile) {
  for (let y = Math.max(0, y0); y <= Math.min(ROWS - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(COLS - 1, x1); x++) {
      grid[idx(x, y)] = tile;
    }
  }
}

/** Newport runs east to west through the middle. */
const AVENUE_ROAD: [number, number] = [20, 23];
/** The cross streets, by the left column of their carriageway. */
const CROSS = [12, 24, 36, 48, 60];
const CROSS_W = 3;

/**
 * Where buildings may go.
 *
 * Spelled out rather than stepped through in a loop, because the loop
 * is what got it wrong: blocks placed on a 12 tile pitch did not line
 * up with cross streets placed on their own pitch, so the shop ended
 * up built across a road and half the blocks were shaved to two tiles
 * wide. A street takes its carriageway plus a pavement each side, so
 * these are the gaps left between them, worked out once.
 */
const BLOCK_COLS: [number, number][] = [
  [16, 22],
  [28, 34],
  [40, 46],
  [52, 58],
  [64, 71],
];
const BLOCK_ROWS: [number, number][] = [
  [2, 8],
  [11, 17],
  [26, 32],
  [35, 41],
];

/** The WHOADEGA's block, and the car park's. */
const SHOP_BLOCK = { col: 1, row: 2 };
const PARK_BLOCK = { col: 2, row: 2 };

export function buildCity(): City {
  // Pavement everywhere, then the sea, the sand, the blocks and the
  // streets cut into it. Pavement is the right default: it is what is
  // left over between everything else.
  const grid: Tile[] = new Array(COLS * ROWS).fill("p");

  fill(grid, 0, 0, 3, ROWS - 1, "w");
  fill(grid, 4, 0, 8, ROWS - 1, "s");

  BLOCK_COLS.forEach(([x0, x1], ci) => {
    BLOCK_ROWS.forEach(([y0, y1], ri) => {
      const isShop = ci === SHOP_BLOCK.col && ri === SHOP_BLOCK.row;
      const isPark = ci === PARK_BLOCK.col && ri === PARK_BLOCK.row;
      if (isPark) {
        fill(grid, x0, y0, x1, y1, "k");
        return;
      }
      // The shop is shallower than its neighbours so there is room to
      // stand in front of the door without being in the road.
      fill(grid, x0, y0, x1, isShop ? y0 + 4 : y1, "b");
    });
  });

  // Newport Ave, all the way across, over whatever was there.
  fill(grid, 4, AVENUE_ROAD[0], COLS - 1, AVENUE_ROAD[1], "r");
  fill(grid, 4, AVENUE_ROAD[0] + 1, COLS - 1, AVENUE_ROAD[0] + 1, "l");
  fill(grid, 9, AVENUE_ROAD[0] - 1, COLS - 1, AVENUE_ROAD[0] - 1, "p");
  fill(grid, 9, AVENUE_ROAD[1] + 1, COLS - 1, AVENUE_ROAD[1] + 1, "p");

  // The cross streets, with their own pavements.
  for (const cx of CROSS) {
    fill(grid, cx - 1, 0, cx + CROSS_W, ROWS - 1, "p");
    fill(grid, cx, 0, cx + CROSS_W - 1, ROWS - 1, "r");
    fill(grid, cx + 1, 0, cx + 1, ROWS - 1, "l");
  }

  // Palms down the avenue, in the gaps between junctions.
  for (let x = 10; x < COLS - 1; x += 4) {
    const onJunction = CROSS.some((cx) => x >= cx - 2 && x <= cx + CROSS_W + 1);
    if (!onJunction) grid[idx(x, AVENUE_ROAD[0] - 1)] = "t";
  }

  // The door, in the middle of the shop's street frontage.
  const [sx0, sx1] = BLOCK_COLS[SHOP_BLOCK.col];
  const sy0 = BLOCK_ROWS[SHOP_BLOCK.row][0];
  const doorX = Math.floor((sx0 + sx1) / 2);
  grid[idx(doorX, sy0)] = "d";

  return {
    grid,
    // On the pavement outside the door, not in the road.
    spawn: { x: (doorX + 0.5) * TILE, y: (sy0 - 0.5) * TILE },
    // Parked on the avenue right outside, in the near lane. Further
    // down the street it was a hunt: you spawn facing a door, and the
    // first thing to find should be in shot from where you stand.
    car: { x: (doorX + 2.5) * TILE, y: (AVENUE_ROAD[1] - 0.5) * TILE, heading: Math.PI },
    door: { x: (doorX + 0.5) * TILE, y: (sy0 + 0.5) * TILE },
  };
}

export function tileAt(grid: Tile[], x: number, y: number): Tile {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return "b";
  return grid[idx(x, y)];
}

/** Tile under a world-pixel point. */
export function tileAtPoint(grid: Tile[], px: number, py: number): Tile {
  return tileAt(grid, Math.floor(px / TILE), Math.floor(py / TILE));
}

export function isSolid(tile: Tile): boolean {
  return SOLID.has(tile);
}

export function isPavement(tile: Tile): boolean {
  return NOT_FOR_CARS.has(tile);
}

/**
 * Can a circle of this radius sit here?
 *
 * Sampled at the four compass points rather than swept, which is
 * enough at these speeds and tile sizes and is a great deal cheaper
 * than a real sweep. Movement is resolved one axis at a time by the
 * caller, so a corner clip slides instead of sticking.
 */
export function canStand(grid: Tile[], px: number, py: number, r: number): boolean {
  return (
    !isSolid(tileAtPoint(grid, px - r, py)) &&
    !isSolid(tileAtPoint(grid, px + r, py)) &&
    !isSolid(tileAtPoint(grid, px, py - r)) &&
    !isSolid(tileAtPoint(grid, px, py + r))
  );
}
