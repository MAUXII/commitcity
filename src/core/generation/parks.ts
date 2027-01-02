import { DECORATION_VARIANT_COUNT } from "@/core/assets";
import type { Decoration, Facing, GroundKind } from "@/core/model";
import { hash53 } from "@/core/random";
import type { BlockRect } from "./grid";
import { noiseField } from "./landscape";
import { MAIN_STREET_BLOCK } from "./packing";

// Parks (ARCHITECTURE.md §6.6): now and then a whole block holds no repository
// and becomes a public space, so the city reads as a city and not as a grid of
// lots. Everything here comes from position hashes, not from repository
// streams, so a park never shifts the buildings or decorations of a repository.
//
// Since 07.0 a park is one of six kinds of place, each laid out like the real
// thing: footpaths from the streets to what the park is for, benches that face
// the paths or the water, lamps along the way, trees in groves rather than
// scattered, and furniture of its own (a statue, a gazebo, swings, a court).

/** What a park adds to the city: water tiles, ground and decorations. */
export interface ParkLayout {
  water: { x: number; y: number }[];
  ground: { x: number; y: number; kind: GroundKind }[];
  decorations: Decoration[];
}

/**
 * - pond: water in a lawn with a promenade round it
 * - plaza: a paved town square round a statue or fountain (small blocks only)
 * - garden: a formal garden of flowerbeds and clipped hedges round a centrepiece
 * - playground: swings, a slide and a climbing frame on sand, benches round it
 * - sports: a football pitch or ball courts
 * - woods: a wooded park with a winding path (a green gap the town grew round)
 * - green: a village common, open lawn with a walk through it, a pavilion or
 *   fountain and groves of ordinary trees (only a small town's square, 07.2)
 */
export type ParkStyle = "pond" | "plaza" | "garden" | "playground" | "sports" | "woods" | "green";
/** Built styles in the order of the roll, twice for ponds and squares. */
const STYLES: readonly ParkStyle[] = [
  "pond",
  "garden",
  "plaza",
  "playground",
  "sports",
  "pond",
  "plaza",
];

/** Park lamps along a walk stand at least this far apart, in tiles (07.1). */
const LAMP_GAP = 2.9;

const roll = (key: string, n: number) => hash53(key) % n;

/**
 * Roughly one block in ten is a park, never one of the first four or the main
 * street, and never two within five blocks of each other in growth order.
 */
export function isParkBlock(owner: string, blockIndex: number): boolean {
  const candidate = (k: number) =>
    k >= 4 && k !== MAIN_STREET_BLOCK && roll(`${owner}:park:${k}`, 10) === 0;
  if (!candidate(blockIndex)) return false;
  for (let k = blockIndex - 1; k > blockIndex - 6 && k >= 4; k--)
    if (isParkBlock(owner, k)) return false;
  return true;
}

/** Blocks of the growth order that may be the town square: those round the main street. */
const SQUARE_FIRST = 2;
const SQUARE_LAST = 6;

interface SquareOption {
  use: string;
  block: { x: number; y: number };
  rect: { w: number; h: number };
}

/**
 * The town square: one block on the main street kept for a public square,
 * so a small town has a heart and not only a street of houses (rolled parks
 * come later, at about one block in ten). It is the first block of the growth
 * order further along the main street (else touching its blocks) that is
 * small enough for a paved square; failing that, the smallest such block,
 * which becomes a formal garden. It depends only on the owner's grid and terrain, never on the
 * repositories, so it is the same block at every size and the town grows
 * round it.
 */
export function townSquare(
  at: (k: number) => SquareOption,
): { index: number; style: ParkStyle } | undefined {
  // The main street runs between the two heart blocks; the blocks beside them
  // across its line front on the same street, further along it.
  const heart = [at(0).block, at(MAIN_STREET_BLOCK).block];
  const across = heart[0]!.x === heart[1]!.x ? "x" : "y";
  const onMainStreet = (p: { x: number; y: number }) =>
    heart.some((h) =>
      across === "x"
        ? p.y === h.y && Math.abs(p.x - h.x) === 1
        : p.x === h.x && Math.abs(p.y - h.y) === 1,
    );
  const all: { index: number; area: number; rect: { w: number; h: number }; along: boolean }[] = [];
  for (let k = SQUARE_FIRST; k <= SQUARE_LAST; k++) {
    const { use, block, rect } = at(k);
    const touches = heart.some((h) => Math.abs(h.x - block.x) + Math.abs(h.y - block.y) === 1);
    if (use !== "build" || Math.min(rect.w, rect.h) < 4 || !touches) continue;
    all.push({ index: k, area: rect.w * rect.h, rect, along: onMainStreet(block) });
  }
  // On the main street if a block there will do, so the square is where the
  // town's houses and shops are; otherwise behind one of its blocks.
  const options = all.some((o) => o.along) ? all.filter((o) => o.along) : all;
  const paved = options.find((o) => styleFits("plaza", o.rect));
  if (paved) return { index: paved.index, style: "plaza" };
  const smallest = options.reduce<(typeof options)[number] | undefined>(
    (best, o) => (!best || o.area < best.area ? o : best),
    undefined,
  );
  return smallest && { index: smallest.index, style: "garden" };
}

/** Repository id used for decorations of the park in the given block. */
export const parkId = (blockIndex: number) => `park:${blockIndex}`;

/** Whether a style fits the block: squares stay small, ponds and sports need room. */
export function styleFits(style: ParkStyle, rect: { w: number; h: number }): boolean {
  const small = Math.min(rect.w, rect.h);
  switch (style) {
    case "plaza":
      return rect.w * rect.h <= 42;
    case "pond":
      return small >= 5;
    case "playground":
      return small >= 4 && rect.w * rect.h <= 64;
    case "sports":
      return small >= 4;
    case "garden":
      return small >= 4;
    case "woods":
    case "green":
      return small >= 4;
  }
}

/**
 * The park's style, rolled from the block; styles in `avoid` (those of the
 * parks nearby) are passed over while another one fits, so two neighbouring
 * parks are different places.
 */
export function parkStyle(
  owner: string,
  rect: { w: number; h: number },
  blockIndex: number,
  avoid: readonly ParkStyle[] = [],
): ParkStyle {
  const fits = STYLES.filter((s) => styleFits(s, rect));
  const fresh = fits.filter((s) => !avoid.includes(s));
  const styles = fresh.length ? fresh : fits.length ? fits : (["garden"] as const);
  return styles[roll(`${owner}:park-style:${blockIndex}`, styles.length)]!;
}

const SIDES = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;

/** The furniture of one park, placed tile by tile so nothing overlaps. */
class Plan {
  readonly decorations: Decoration[] = [];
  readonly water: { x: number; y: number }[] = [];
  private readonly ground = new Map<string, { x: number; y: number; kind: GroundKind }>();
  private readonly taken = new Set<string>();
  /** Where the park's lamps stand, for spacing them along the walks. */
  private readonly lamps: { x: number; y: number }[] = [];
  /** Footpath tiles and their look; hubs join paths without a path drawn. */
  private readonly paths = new Map<string, { x: number; y: number; look: number }>();
  private readonly hubs = new Set<string>();
  /** Hubs with a landing of path under their centrepiece, and its look. */
  private readonly landings = new Map<string, number>();
  /** Path tiles on the park's edge, open toward the street on that side. */
  private readonly gates = new Map<string, number>();
  readonly id: string;

  constructor(
    readonly owner: string,
    readonly rect: BlockRect,
    readonly blockIndex: number,
  ) {
    this.id = parkId(blockIndex);
  }

  key = (x: number, y: number) => `${x},${y}`;
  inside = (x: number, y: number) =>
    x >= this.rect.x &&
    y >= this.rect.y &&
    x < this.rect.x + this.rect.w &&
    y < this.rect.y + this.rect.h;
  edge = (x: number, y: number) =>
    x === this.rect.x ||
    y === this.rect.y ||
    x === this.rect.x + this.rect.w - 1 ||
    y === this.rect.y + this.rect.h - 1;
  free = (x: number, y: number) => this.inside(x, y) && !this.taken.has(this.key(x, y));
  isPath = (x: number, y: number) => this.paths.has(this.key(x, y));
  /** A value in [0, n) from the tile and a salt. */
  r = (x: number, y: number, n: number, salt = "pick") =>
    roll(`${this.owner}:park:${this.blockIndex}:${x},${y}:${salt}`, n);
  /** A value in [0, n) for the whole park. */
  pick = (salt: string, n: number) => roll(`${this.owner}:park:${this.blockIndex}:${salt}`, n);

  put(x: number, y: number, kind: string, variant?: number, extra: Partial<Decoration> = {}) {
    if (!this.free(x, y)) return false;
    const size = extra.size ?? 1;
    for (let dx = 0; dx < size; dx++)
      for (let dy = 0; dy < size; dy++) if (!this.free(x + dx, y + dy)) return false;
    for (let dx = 0; dx < size; dx++)
      for (let dy = 0; dy < size; dy++) this.taken.add(this.key(x + dx, y + dy));
    this.decorations.push({
      x,
      y,
      kind,
      variant: variant ?? this.r(x, y, DECORATION_VARIANT_COUNT, "variant"),
      repoId: this.id,
      ...extra,
    });
    return true;
  }

  /**
   * A bench in look `look` facing side `side` (0 +x, 1 +y, 2 −x, 3 −y). The side
   * is kept apart from the look, so the view turns the bench with the map.
   */
  bench(x: number, y: number, look: number, side: number) {
    return this.put(x, y, "bench", look, { side: side as Facing });
  }

  /**
   * A park lamp in look `look` standing against side `side` of its tile: at the
   * edge of the path beside it, or facing what it lights (Milestone 07.1), so
   * its light falls on the walk and not on the grass a tile away.
   */
  lamp(x: number, y: number, look: number, side: number) {
    if (!this.put(x, y, "lamp", look, { side: side as Facing })) return false;
    this.lamps.push({ x, y });
    return true;
  }

  /** Whether a park lamp stands within `reach` tiles of (x, y). */
  lampNear(x: number, y: number, reach: number) {
    return this.lamps.some((l) => Math.hypot(l.x - x, l.y - y) < reach);
  }

  /** Keeps a tile clear of furniture and planting. */
  reserve(x: number, y: number) {
    if (this.free(x, y)) this.taken.add(this.key(x, y));
  }

  setGround(x: number, y: number, kind: GroundKind) {
    if (this.inside(x, y)) this.ground.set(this.key(x, y), { x, y, kind });
  }

  addWater(x: number, y: number) {
    if (!this.free(x, y)) return;
    this.taken.add(this.key(x, y));
    this.water.push({ x, y });
  }

  /** Lays path on a tile; a tile already taken by something else is left alone. */
  path(x: number, y: number, look: number) {
    const k = this.key(x, y);
    if (this.paths.has(k) || this.hubs.has(k)) return;
    if (!this.free(x, y)) return;
    this.taken.add(k);
    this.paths.set(k, { x, y, look });
  }

  /** A tile the paths lead into without a path drawn on it (a fountain, a gazebo). */
  hub(x: number, y: number) {
    this.hubs.add(this.key(x, y));
  }

  /**
   * A hub whose centrepiece stands on a landing of path joining the paths that
   * lead into it, so a walker never crosses grass to reach the fountain or the
   * pavilion (07.2 round 2, P2-02). The landing lies under the centrepiece.
   */
  landing(x: number, y: number, look: number) {
    this.hub(x, y);
    this.landings.set(this.key(x, y), look);
  }

  /** A straight run of path from (x0, y0) to (x1, y1), along x first, then y. */
  line(x0: number, y0: number, x1: number, y1: number, look: number) {
    const sx = Math.sign(x1 - x0);
    const sy = Math.sign(y1 - y0);
    let x = x0;
    let y = y0;
    this.path(x, y, look);
    while (x !== x1) {
      x += sx;
      this.path(x, y, look);
    }
    while (y !== y1) {
      y += sy;
      this.path(x, y, look);
    }
  }

  /** The middle tile of the park's side `side`, as the start of a path in. */
  gate(side: number, look: number) {
    const t = this.gateTile(side);
    this.path(t.x, t.y, look);
    if (this.isPath(t.x, t.y)) this.gates.set(this.key(t.x, t.y), side);
    return t;
  }

  /** Opens an edge tile's path toward the street on `side`. */
  gateAt(x: number, y: number, side: number) {
    if (this.isPath(x, y) && this.edge(x, y)) this.gates.set(this.key(x, y), side);
  }

  /** Walks from a gate inward until it meets a path or a taken tile. */
  walkIn(from: { x: number; y: number }, side: number, look: number, max = 99) {
    const d = SIDES[(side + 2) % 4]!;
    let { x, y } = from;
    for (let i = 0; i < max; i++) {
      const nx = x + d.x;
      const ny = y + d.y;
      if (!this.inside(nx, ny) || this.edge(nx, ny)) break;
      const k = this.key(nx, ny);
      if (this.paths.has(k) || this.hubs.has(k)) break;
      if (!this.free(nx, ny)) break;
      this.path(nx, ny, look);
      x = nx;
      y = ny;
    }
    return { x, y };
  }

  /**
   * A path from the gate on `side` to the nearest free tile where `goal` holds
   * (beside what the park is for), the shortest way over free tiles inside the
   * edge. Without a way from that side, the next side is tried.
   */
  connect(side: number, look: number, goal: (x: number, y: number) => boolean, otherSides = true) {
    for (let i = 0; i < (otherSides ? 4 : 1); i++)
      if (this.connectFrom((side + i) % 4, look, goal)) return true;
    return false;
  }

  /** The keys of the path tiles laid so far. */
  pathKeys(): Set<string> {
    return new Set(this.paths.keys());
  }

  private connectFrom(side: number, look: number, goal: (x: number, y: number) => boolean) {
    const g = this.gateTile(side);
    if (!this.free(g.x, g.y)) return false;
    const prev = new Map<string, string | null>([[this.key(g.x, g.y), null]]);
    const queue: { x: number; y: number }[] = [g];
    let end: { x: number; y: number } | null = goal(g.x, g.y) ? g : null;
    while (queue.length && !end) {
      const t = queue.shift()!;
      for (const d of SIDES) {
        const x = t.x + d.x;
        const y = t.y + d.y;
        const k = this.key(x, y);
        if (prev.has(k) || !this.free(x, y) || this.edge(x, y)) continue;
        prev.set(k, this.key(t.x, t.y));
        if (goal(x, y)) {
          end = { x, y };
          break;
        }
        queue.push({ x, y });
      }
    }
    if (!end) return false;
    const way: string[] = [];
    for (let k: string | null = this.key(end.x, end.y); k; k = prev.get(k) ?? null) way.push(k);
    for (const k of way.reverse()) {
      const [x, y] = k.split(",").map(Number) as [number, number];
      this.path(x, y, look);
    }
    this.gates.set(this.key(g.x, g.y), side);
    return true;
  }

  /** The middle tile of the park's side `side`. */
  gateTile(side: number) {
    const { x: x0, y: y0, w, h } = this.rect;
    const mx = x0 + Math.floor((w - 1) / 2);
    const my = y0 + Math.floor((h - 1) / 2);
    return side === 0
      ? { x: x0 + w - 1, y: my }
      : side === 1
        ? { x: mx, y: y0 + h - 1 }
        : side === 2
          ? { x: x0, y: my }
          : { x: mx, y: y0 };
  }

  /** Whether a tile has a taken tile of the given set beside it. */
  besideAny(x: number, y: number, set: ReadonlySet<string>) {
    return SIDES.some((d) => set.has(this.key(x + d.x, y + d.y)));
  }

  /** The sides a path tile goes on through (as `layout` will link them), as bits 1 << side. */
  pathLinks(x: number, y: number) {
    if (!this.isPath(x, y)) return 0;
    let links = 0;
    SIDES.forEach((d, s) => {
      const k = this.key(x + d.x, y + d.y);
      if (this.paths.has(k) || this.hubs.has(k)) links |= 1 << s;
    });
    const gate = this.gates.get(this.key(x, y));
    if (gate !== undefined) links |= 1 << gate;
    return links;
  }

  /** The side from (x, y) toward the nearest path tile beside it, if any. */
  towardPath(x: number, y: number): number | null {
    for (let s = 0; s < 4; s++) if (this.isPath(x + SIDES[s]!.x, y + SIDES[s]!.y)) return s;
    return null;
  }

  /** Tiles beside a path, free, in a stable order. */
  besidePath(): { x: number; y: number; side: number }[] {
    const out: { x: number; y: number; side: number }[] = [];
    const { x: x0, y: y0, w, h } = this.rect;
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        if (!this.free(x, y)) continue;
        const side = this.towardPath(x, y);
        if (side !== null) out.push({ x, y, side });
      }
    return out;
  }

  /**
   * Benches every few tiles beside the paths, facing them, and lamps between,
   * away from the park's edge where the street lamps stand.
   */
  furnishPaths(benchLook: number, lampLook: number, every = 3, onEdge = false) {
    const spots = this.besidePath().filter((t) => onEdge || !this.edge(t.x, t.y));
    // Lamps first, spaced along the walk so every stretch of it is lit at night
    // (Milestone 07.1: before, the count along a short path could leave a pond
    // or a wood with none), then benches between them.
    // Lamps stand on the path's own tiles, on the grass verge beside the walk,
    // spaced along it, so each one lights the path (07.1: beside it, a tile off,
    // a lamp could stand a whole tile from a bend's quarter ring).
    const tiles = [...this.paths.values()].sort((p, q) => p.y - q.y || p.x - q.x);
    const start = this.pick("furnish", Math.max(1, tiles.length));
    for (let i = 0; i < tiles.length; i++) {
      const p = tiles[(start + i) % tiles.length]!;
      const links = this.pathLinks(p.x, p.y);
      let ways = 0;
      for (let q = 0; q < 4; q++) if (links & (1 << q)) ways++;
      // Not at a junction or an end, nor on a verge toward the street.
      if (ways !== 2 || this.lampNear(p.x, p.y, LAMP_GAP)) continue;
      const verges = [0, 1, 2, 3].filter((q) => {
        if (links & (1 << q)) return false;
        const d = SIDES[q]!;
        return onEdge || this.inside(p.x + d.x, p.y + d.y);
      });
      if (!verges.length) continue;
      const side = verges[this.r(p.x, p.y, verges.length, "verge")]!;
      this.decorations.push({
        x: p.x,
        y: p.y,
        kind: "lamp",
        variant: lampLook,
        repoId: this.id,
        side: side as Facing,
      });
      this.lamps.push({ x: p.x, y: p.y });
    }
    let n = this.pick("furnish-bench", every);
    for (const t of spots) {
      n++;
      if (n % every === 0) this.bench(t.x, t.y, benchLook, t.side);
    }
  }

  /** Trees in one or two groves round corners of the park, on free tiles. */
  groves(kinds: readonly string[], count: number, reach: number, edgeOnly = false) {
    const { x: x0, y: y0, w, h } = this.rect;
    const corners = [
      [x0, y0],
      [x0 + w - 1, y0],
      [x0, y0 + h - 1],
      [x0 + w - 1, y0 + h - 1],
    ] as const;
    const first = this.pick("grove", 4);
    const chosen = [corners[first]!, corners[3 - first]!].slice(0, count);
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        if (edgeOnly && !this.edge(x, y)) continue;
        const d = Math.min(...chosen.map(([cx, cy]) => Math.hypot(x - cx, y - cy)));
        if (d + this.r(x, y, 100, "grove") / 100 <= reach) {
          const kind = kinds[this.r(x, y, kinds.length, "kind")]!;
          this.put(x, y, kind);
        }
      }
  }

  layout(): ParkLayout {
    // Footpaths link to path, hub and gate neighbours.
    const joins = (x: number, y: number) =>
      this.paths.has(this.key(x, y)) || this.hubs.has(this.key(x, y));
    const landings = [...this.landings].map(([k, look]) => {
      const [x, y] = k.split(",").map(Number) as [number, number];
      return { x, y, look };
    });
    for (const p of [...this.paths.values(), ...landings]) {
      let links = 0;
      SIDES.forEach((d, s) => {
        if (joins(p.x + d.x, p.y + d.y)) links |= 1 << s;
      });
      const gate = this.gates.get(this.key(p.x, p.y));
      if (gate !== undefined) links |= 1 << gate;
      this.decorations.push({
        x: p.x,
        y: p.y,
        kind: "footpath",
        variant: p.look,
        repoId: this.id,
        links,
      });
    }
    const wet = new Set(this.water.map((t) => this.key(t.x, t.y)));
    const ground = [...this.ground.values()].filter((t) => !wet.has(this.key(t.x, t.y)));
    return { water: this.water, ground, decorations: this.decorations };
  }
}

/** A park filling a whole block, in the given style (by default rolled from the block). */
export function parkBlock(
  owner: string,
  rect: BlockRect,
  blockIndex: number,
  style: ParkStyle = parkStyle(owner, rect, blockIndex),
): ParkLayout {
  const plan = new Plan(owner, rect, blockIndex);
  switch (style) {
    case "pond":
      pond(plan);
      break;
    case "plaza":
      plaza(plan);
      break;
    case "garden":
      garden(plan);
      break;
    case "playground":
      playground(plan);
      break;
    case "sports":
      sports(plan);
      break;
    case "woods":
      woods(plan);
      break;
    case "green":
      green(plan);
      break;
  }
  return plan.layout();
}

const centre = (rect: BlockRect) => ({
  cx: rect.x + Math.floor((rect.w - 1) / 2),
  cy: rect.y + Math.floor((rect.h - 1) / 2),
});

/** Water in a lawn: a promenade round it in a large park, a path to the shore in a small one. */
function pond(plan: Plan) {
  const { rect, owner, blockIndex } = plan;
  const { x: x0, y: y0, w, h } = rect;
  const big = Math.min(w, h) >= 7;
  const shore = noiseField(`${owner}:pond:${blockIndex}`, 2.5);
  const inset = big ? 2 : 1;
  const mx = x0 + (w - 1) / 2;
  const my = y0 + (h - 1) / 2;
  const look = plan.pick("look", 2);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plan.setGround(x, y, "lawn");
  const inOval = (x: number, y: number) => {
    const ex = (x - mx) / ((w - 2 * inset) / 2);
    const ey = (y - my) / ((h - 2 * inset) / 2);
    return ex * ex + ey * ey < 0.7 + 0.5 * shore(x, y);
  };
  // A big pond's shore is smoothed once (a tile is water where most of the
  // nine round it are), so the promenade that follows it has no kinks.
  const smooth = (x: number, y: number) => {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (inOval(x + dx, y + dy)) n++;
    return n >= 5;
  };
  // Gates on two opposite sides, or all four in a big park. Round a small
  // pond the tile inside each gate stays dry, so the path runs two tiles in
  // and meets the water at a landing rather than stopping at the street.
  const sides = big && Math.min(w, h) >= 9 ? [0, 1, 2, 3] : plan.pick("gates", 2) ? [0, 2] : [1, 3];
  const landings = sides.map((s) => {
    const g = plan.gateTile(s);
    const d = SIDES[(s + 2) % 4]!;
    return {
      s,
      g,
      inner: { x: g.x + d.x, y: g.y + d.y },
      shore: { x: g.x + 2 * d.x, y: g.y + 2 * d.y },
    };
  });
  const dry = new Set(big ? [] : landings.map((l) => `${l.inner.x},${l.inner.y}`));
  for (let y = y0 + inset; y < y0 + h - inset; y++)
    for (let x = x0 + inset; x < x0 + w - inset; x++)
      if (!dry.has(`${x},${y}`) && (big ? smooth(x, y) : inOval(x, y))) plan.addWater(x, y);
  const wet = new Set(plan.water.map((t) => `${t.x},${t.y}`));
  const nearWater = (x: number, y: number) => SIDES.some((d) => wet.has(`${x + d.x},${y + d.y}`));
  const shoreSide = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (wet.has(`${x + dx},${y + dy}`)) return true;
    return false;
  };
  if (big) {
    // The promenade follows the shore all round, one tile from the water, so
    // it is shaped by the pond and not by the block (07.0 review, P1-01).
    for (let y = y0 + 1; y < y0 + h - 1; y++)
      for (let x = x0 + 1; x < x0 + w - 1; x++)
        if (!wet.has(`${x},${y}`) && shoreSide(x, y)) plan.path(x, y, look);
  }
  // Each gate joins the promenade the shortest way; round a small pond its
  // path runs in to the landing, open toward the water.
  const ring = plan.pathKeys();
  if (big)
    for (const s of sides) plan.connect(s, look, (x, y) => plan.besideAny(x, y, ring), false);
  else
    for (const l of landings) {
      plan.path(l.g.x, l.g.y, look);
      plan.gateAt(l.g.x, l.g.y, l.s);
      plan.path(l.inner.x, l.inner.y, look);
      if (wet.has(`${l.shore.x},${l.shore.y}`)) plan.hub(l.shore.x, l.shore.y);
    }
  // Lamps and benches beside the promenade, facing it and the water beyond;
  // reeds where the shore is left free.
  plan.furnishPaths(plan.pick("bench", 2), 0, 3, true);
  for (let y = y0 + 1; y < y0 + h - 1; y++)
    for (let x = x0 + 1; x < x0 + w - 1; x++)
      if (plan.free(x, y) && nearWater(x, y) && plan.r(x, y, 2) === 1) plan.put(x, y, "reeds");
  // Along the street: a row of trees, thicker in two groves.
  plan.groves(["tree", "tree", "birch", "bush"], 2, big ? 2.2 : 1.6, true);
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      if (!plan.edge(x, y)) continue;
      const n = (x - x0 + y - y0) % 4;
      if (n === 0) plan.put(x, y, plan.r(x, y, 3) ? "tree" : "birch");
      else if (plan.r(x, y, 5, "fill") === 0) plan.put(x, y, "bush");
    }
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++)
      if (plan.r(x, y, 8, "flowers") === 0) plan.put(x, y, "flowers");
}

/** A paved town square round a monument, trees in a row round it, a café on one side. */
function plaza(plan: Plan) {
  const { rect } = plan;
  const { x: x0, y: y0, w, h } = rect;
  if (Math.max(w, h) >= 2 * Math.min(w, h)) {
    longPlaza(plan);
    return;
  }
  const { cx, cy } = centre(rect);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plan.setGround(x, y, "plaza");
  const monument = plan.pick("monument", 4);
  if (monument === 3) plan.put(cx, cy, "fountain", 2);
  else plan.put(cx, cy, "statue", monument);
  // Benches round the monument facing it, flowerbeds on its diagonals.
  if (Math.min(w, h) >= 5) {
    const bed = plan.pick("bed", 3);
    SIDES.forEach((d, s) => plan.bench(cx + d.x, cy + d.y, plan.pick("bench", 2), (s + 2) % 4));
    for (const [dx, dy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const)
      plan.put(cx + dx, cy + dy, "flowerbed", bed);
  }
  // A café with tables under parasols along one long side.
  const long = w >= h ? "x" : "y";
  const cafe = plan.pick("cafe", 2);
  const arrangement = plan.pick("cafe-plan", 3);
  const towardEnd = plan.pick("cafe-end", 2) === 1;
  const bloom = plan.pick("bloom", DECORATION_VARIANT_COUNT);
  const tree = plan.pick("tree", 2) ? "tree" : "blossom";
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      if (!plan.edge(x, y)) continue;
      const corner = (x === x0 || x === x0 + w - 1) && (y === y0 || y === y0 + h - 1);
      if (corner) {
        // Against the side toward the square's long middle.
        plan.lamp(x, y, 1, long === "x" ? (x === x0 ? 0 : 2) : y === y0 ? 1 : 3);
        continue;
      }
      const onCafeSide =
        long === "x" ? y === (cafe ? y0 : y0 + h - 1) : x === (cafe ? x0 : x0 + w - 1);
      if (onCafeSide) {
        // The café's tables come in one of a few arrangements, never one even
        // row the whole length (07.0 review, P2-03): two small groups, a
        // cluster toward one end, or tables every other tile with a gap.
        const at = long === "x" ? x - x0 : y - y0;
        const len = long === "x" ? w : h;
        const table =
          arrangement === 0
            ? at % 3 !== 0
            : arrangement === 1
              ? (towardEnd ? len - 1 - at : at) <= Math.ceil(len / 2) - 1
              : at % 2 === 1 && at !== Math.floor(len / 2);
        if (table) plan.put(x, y, "patio");
        else plan.reserve(x, y);
      } else if ((x + y) % 2 === 0) plan.put(x, y, tree, tree === "blossom" ? bloom : undefined);
    }
}

/**
 * A square twice as long as it is wide (07.2 review, P2-01): not one row of
 * café tables and one of trees the whole length, but three places along it.
 * The monument stands in the middle with benches round it; café tables are
 * grouped at one end under a pair of trees, flowerbeds and blossom at the
 * other, and a few trees mark the long sides between them.
 */
function longPlaza(plan: Plan) {
  const { rect } = plan;
  const { x: x0, y: y0, w, h } = rect;
  const { cx, cy } = centre(rect);
  const alongX = w >= h;
  const len = alongX ? w : h;
  const wide = alongX ? h : w;
  // Position along the square (0 at the low end) and across it.
  const at = (a: number, b: number) =>
    alongX ? { x: x0 + a, y: y0 + b } : { x: x0 + b, y: y0 + a };
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plan.setGround(x, y, "plaza");
  const monument = plan.pick("monument", 4);
  if (monument === 3) plan.put(cx, cy, "fountain", 2);
  else plan.put(cx, cy, "statue", monument);
  const mid = alongX ? cx - x0 : cy - y0;
  const across = alongX ? cy - y0 : cx - x0;
  // Benches on either side of the monument along the square, facing it.
  const bench = plan.pick("bench", 2);
  for (const d of [-1, 1]) {
    const t = at(mid + d, across);
    const side = alongX ? (d < 0 ? 0 : 2) : d < 0 ? 1 : 3;
    plan.put(t.x, t.y, "bench", bench * 4 + side);
  }
  const cafeEnd = plan.pick("cafe-end", 2) === 1;
  const end = (a: number) => (cafeEnd ? len - 1 - a : a);
  const bloom = plan.pick("bloom", DECORATION_VARIANT_COUNT);
  const bed = plan.pick("bed", 3);
  // The café: tables in pairs with a gap, in the two rows nearest one end,
  // a tree at each side of the terrace.
  const cafeRows = Math.min(3, Math.floor((len - 3) / 2));
  for (let a = 0; a < cafeRows; a++)
    for (let b = 0; b < wide; b++) {
      const t = at(end(a), b);
      const corner = a === 0 && (b === 0 || b === wide - 1);
      if (corner) plan.put(t.x, t.y, "lamp", 1);
      else if ((a + b) % 3 !== 2 && b !== 0 && b !== wide - 1) plan.put(t.x, t.y, "patio");
      else if (a === cafeRows - 1 && (b === 0 || b === wide - 1)) plan.put(t.x, t.y, "tree");
    }
  // The garden end: flowerbeds across the middle, blossom on the corners.
  for (let a = len - cafeRows; a < len; a++)
    for (let b = 0; b < wide; b++) {
      const t = at(end(a), b);
      const last = a === len - 1;
      if (last && (b === 0 || b === wide - 1)) plan.put(t.x, t.y, "lamp", 1);
      else if (b === 0 || b === wide - 1) {
        if (a === len - cafeRows) plan.put(t.x, t.y, "blossom", bloom);
      } else if ((a + b) % 2 === 0) plan.put(t.x, t.y, "flowerbed", bed);
    }
  // Between them, a tree on each long side midway to each end.
  for (const a of [Math.floor((cafeRows + mid) / 2), Math.ceil((mid + len - cafeRows) / 2)])
    for (const b of [0, wide - 1]) {
      const t = at(a, b);
      if (a !== mid && plan.free(t.x, t.y)) plan.put(t.x, t.y, "tree");
    }
}

/**
 * A village common (07.2 review, P2-03): a small town's square while the town
 * has not yet grown round it. Open lawn with a walk through it along its
 * length and one across, a pavilion or fountain where they cross, benches by
 * it, and ordinary trees in a grove or two rather than a formal planting.
 */
function green(plan: Plan) {
  const { rect } = plan;
  const { x: x0, y: y0, w, h } = rect;
  const { cx, cy } = centre(rect);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plan.setGround(x, y, "lawn");
  const look = plan.pick("look", 2);
  const piece = plan.pick("piece", 3);
  if (piece === 2) plan.put(cx, cy, "fountain", 1);
  else plan.put(cx, cy, "pavilion", piece);
  plan.landing(cx, cy, look);
  for (const s of [0, 1, 2, 3]) plan.walkIn(plan.gate(s, look), s, look);
  // Benches facing the centrepiece on its diagonals' path sides.
  const bench = plan.pick("bench", 2);
  for (const t of plan.besidePath())
    if (Math.abs(t.x - cx) + Math.abs(t.y - cy) === 2 && t.x !== cx && t.y !== cy)
      plan.put(t.x, t.y, "bench", bench * 4 + t.side);
  plan.groves(["tree", "tree", "birch", "bush"], 2, Math.min(w, h) >= 6 ? 2.2 : 1.6);
  // A lamp at each gate, on the street side of the first tile beside it.
  for (const t of plan.besidePath())
    if (plan.edge(t.x, t.y) && plan.r(t.x, t.y, 2, "lamp") === 0) plan.put(t.x, t.y, "lamp", 2);
}

/** A formal garden: a cross of paths, flowerbeds along them, clipped hedges, a centrepiece. */
function garden(plan: Plan) {
  const { rect } = plan;
  const { x: x0, y: y0, w, h } = rect;
  const { cx, cy } = centre(rect);
  const look = plan.pick("look", 2);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plan.setGround(x, y, "lawn");
  const piece = plan.pick("piece", 4);
  if (piece === 0) plan.put(cx, cy, "pavilion", 0);
  else if (piece === 1) plan.put(cx, cy, "pavilion", 1);
  else plan.put(cx, cy, "fountain", piece === 2 ? 1 : 0);
  plan.landing(cx, cy, look);
  for (const s of [0, 1, 2, 3]) {
    const g = plan.gate(s, look);
    plan.walkIn(g, s, look);
  }
  const bed = plan.pick("bed", 3);
  const bloom = plan.pick("bloom", DECORATION_VARIANT_COUNT);
  // Symmetric planting: beds along the paths, benches facing the middle, box
  // hedges along the street, blossom trees in the corners, topiaries inside.
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      if (!plan.free(x, y)) continue;
      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      const side = plan.towardPath(x, y);
      const corner = (x === x0 || x === x0 + w - 1) && (y === y0 || y === y0 + h - 1);
      if (corner) plan.put(x, y, "blossom", bloom);
      else if (plan.edge(x, y)) {
        if (side !== null) plan.lamp(x, y, 2, side);
        else plan.put(x, y, "hedge", 0);
      } else if (side !== null && Math.max(dx, dy) === 2 && Math.min(dx, dy) === 1)
        plan.bench(x, y, plan.pick("bench", 2), side);
      else if (side !== null) plan.put(x, y, "flowerbed", bed);
      else if ((dx + dy) % 2 === 0) plan.put(x, y, "hedge", 1 + ((dx + dy) % 4 === 0 ? 0 : 1));
      else plan.put(x, y, "flowers");
    }
}

/** Play equipment on a patch of sand, benches round it, picnic tables and trees. */
function playground(plan: Plan) {
  const { rect } = plan;
  const { x: x0, y: y0, w, h } = rect;
  const { cx, cy } = centre(rect);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plan.setGround(x, y, "lawn");
  // The sand: 2 × 2 in the middle, 3 wide along a long side when there is room.
  const sw = w >= 7 ? 3 : 2;
  const sh = h >= 7 && w < 7 ? 3 : 2;
  const sx = cx - Math.floor((sw - 1) / 2);
  const sy = cy - Math.floor((sh - 1) / 2);
  // One tile of the sand is left open, so the pieces stand apart with room to
  // play round them (07.0 review, P2-05); the path runs up to the sand.
  const pieces = [0, 1, 2, 3, 0, 2];
  const first = plan.pick("pieces", 4);
  const open = plan.pick("open", sw * sh);
  let i = 0;
  for (let y = sy; y < sy + sh; y++)
    for (let x = sx; x < sx + sw; x++) {
      plan.setGround(x, y, "sand");
      plan.hub(x, y);
      if (i === open) {
        plan.reserve(x, y);
        i++;
        continue;
      }
      const look = pieces[(first + i++) % pieces.length]!;
      plan.put(x, y, "playground", look + 4 * plan.r(x, y, 2, "turn"));
    }
  const look = plan.pick("look", 2);
  const sand = new Set<string>();
  for (let y = sy; y < sy + sh; y++) for (let x = sx; x < sx + sw; x++) sand.add(`${x},${y}`);
  const s = plan.pick("gate", 4);
  plan.connect(s, look, (x, y) => plan.besideAny(x, y, sand));
  // Benches round the sand, facing it.
  for (let y = sy - 1; y <= sy + sh; y++)
    for (let x = sx - 1; x <= sx + sw; x++) {
      if (plan.edge(x, y) || !plan.free(x, y)) continue;
      const toSand = x < sx ? 0 : x >= sx + sw ? 2 : y < sy ? 1 : y >= sy + sh ? 3 : -1;
      if (toSand >= 0 && (x === sx - 1 || x === sx + sw) !== (y === sy - 1 || y === sy + sh))
        if (plan.r(x, y, 2) === 0) plan.bench(x, y, plan.pick("bench", 2), toSand);
    }
  // Shade round the edge: trees every other tile, shrubs between.
  const bloom = plan.pick("bloom", DECORATION_VARIANT_COUNT);
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      if (!plan.edge(x, y)) continue;
      if ((x + y) % 2 === 0) {
        const k = plan.r(x, y, 4, "kind");
        plan.put(
          x,
          y,
          k === 0 ? "blossom" : k === 1 ? "birch" : "tree",
          k === 0 ? bloom : undefined,
        );
      } else if (plan.r(x, y, 3, "fill") === 0) plan.put(x, y, "bush");
    }
  let tables = 0;
  for (let y = y0 + 1; y < y0 + h - 1 && tables < 3; y++)
    for (let x = x0 + 1; x < x0 + w - 1 && tables < 3; x++)
      if (plan.r(x, y, 4, "table") === 0 && plan.put(x, y, "picnic", plan.r(x, y, 2, "t")))
        tables++;
  plan.furnishPaths(plan.pick("bench", 2), 2, 3);
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const n = plan.r(x, y, 5, "fill2");
      if (n === 0) plan.put(x, y, "flowers");
      else if (n === 1 && !plan.edge(x, y)) plan.put(x, y, "tree");
    }
}

/** A football pitch in a big block, ball courts in a smaller one, trees and benches round it. */
function sports(plan: Plan) {
  const { rect } = plan;
  const { x: x0, y: y0, w, h } = rect;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plan.setGround(x, y, "lawn");
  const axis = (w >= h ? 0 : 1) as 0 | 1;
  let field: { x: number; y: number; w: number; h: number };
  if (Math.min(w, h) >= 6) {
    // The pitch toward one end of a long block, ball courts at the other.
    const long = axis === 0 ? w : h;
    const room = long >= 8;
    const shift = room ? 1 - Math.floor((long - 4) / 2) : 0;
    const gap = long >= 10 ? 5 : 4;
    const fx = x0 + Math.floor((w - 4) / 2) + (axis === 0 ? shift : 0);
    const fy = y0 + Math.floor((h - 4) / 2) + (axis === 1 ? shift : 0);
    plan.put(fx, fy, "pitch", 0, { size: 4, axis });
    field = { x: fx, y: fy, w: 4, h: 4 };
    if (room) {
      const look = plan.pick("court", 2);
      const across = axis === 0 ? h : w;
      const n = across - 2 >= 4 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const cx = axis === 0 ? fx + gap : x0 + 1 + (across - 2 - 2 * n) / 2 + 2 * k;
        const cy = axis === 0 ? y0 + 1 + Math.floor((across - 2 - 2 * n) / 2) + 2 * k : fy + gap;
        plan.put(Math.floor(cx), Math.floor(cy), "court", look, { size: 2, axis });
      }
    }
  } else {
    // One or two 2 × 2 courts in a row along the long side.
    const long = axis === 0 ? w : h;
    const n = long >= 7 ? 2 : 1;
    const look = plan.pick("court", 2);
    const span = n * 2;
    const fx = axis === 0 ? x0 + Math.floor((w - span) / 2) : x0 + Math.floor((w - 2) / 2);
    const fy = axis === 0 ? y0 + Math.floor((h - 2) / 2) : y0 + Math.floor((h - span) / 2);
    for (let k = 0; k < n; k++)
      plan.put(axis === 0 ? fx + 2 * k : fx, axis === 0 ? fy : fy + 2 * k, "court", look, {
        size: 2,
        axis: (1 - axis) as 0 | 1,
      });
    field = { x: fx, y: fy, w: axis === 0 ? span : 2, h: axis === 0 ? 2 : span };
  }
  const fieldTiles = new Set<string>();
  for (let dy = 0; dy < field.h; dy++)
    for (let dx = 0; dx < field.w; dx++) fieldTiles.add(`${field.x + dx},${field.y + dy}`);
  const look = plan.pick("look", 2);
  // A walk along one long side of the field, where the courts open onto it,
  // joined to the street; benches beyond it face the play (07.0 review, P1-02).
  const long = field.w >= field.h ? 0 : 1;
  let benchSide = plan.pick("benches", 2);
  const walkAt = (side: number) =>
    long === 0 ? (side ? field.y - 1 : field.y + field.h) : side ? field.x - 1 : field.x + field.w;
  const walkFits = (side: number) => {
    const at = walkAt(side);
    const inside = long === 0 ? at > y0 && at < y0 + h - 1 : at > x0 && at < x0 + w - 1;
    if (!inside) return false;
    // Every tile along the field must be clear (no court in the way).
    for (let k = 0; k < (long === 0 ? field.w : field.h); k++)
      if (long === 0 ? !plan.free(field.x + k, at) : !plan.free(at, field.y + k)) return false;
    return true;
  };

  if (!walkFits(benchSide)) benchSide = 1 - benchSide;
  const span = long === 0 ? field.w : field.h;
  if (walkFits(benchSide)) {
    const at = walkAt(benchSide);
    const tile = (t: number) => (long === 0 ? { x: t, y: at } : { x: at, y: t });
    const start = long === 0 ? field.x : field.y;
    const lo = long === 0 ? x0 : y0;
    const hi = long === 0 ? x0 + w - 1 : y0 + h - 1;
    for (let k = 0; k < span; k++) plan.path(tile(start + k).x, tile(start + k).y, look);
    // The walk runs on to the street at either end where the way is clear.
    let opened = false;
    for (const dir of [-1, 1]) {
      let t = dir < 0 ? start - 1 : start + span;
      while (t >= lo && t <= hi && plan.free(tile(t).x, tile(t).y)) {
        plan.path(tile(t).x, tile(t).y, look);
        t += dir;
      }
      const end = tile(t - dir);
      if (t - dir === (dir < 0 ? lo : hi) && plan.isPath(end.x, end.y)) {
        plan.gateAt(end.x, end.y, long === 0 ? (dir < 0 ? 2 : 0) : dir < 0 ? 3 : 1);
        opened = true;
      }
    }
    const walk = plan.pathKeys();
    if (!opened)
      plan.connect(
        plan.pick("gate", 4),
        look,
        (x, y) => plan.besideAny(x, y, walk) || plan.besideAny(x, y, fieldTiles),
      );
    const out = benchSide ? -1 : 1;
    const face = long === 0 ? (benchSide ? 1 : 3) : benchSide ? 0 : 2;
    for (let k = 0; k < span; k += 2) {
      const [x, y] = long === 0 ? [field.x + k, at + out] : [at + out, field.y + k];
      if (!plan.edge(x, y)) plan.bench(x, y, plan.pick("bench", 2), face);
    }
  } else plan.connect(plan.pick("gate", 4), look, (x, y) => plan.besideAny(x, y, fieldTiles));
  // Floodlights at the field's corners, where the walk leaves room.
  for (const [x, y] of [
    [field.x - 1, field.y - 1],
    [field.x + field.w, field.y - 1],
    [field.x - 1, field.y + field.h],
    [field.x + field.w, field.y + field.h],
  ] as const)
    // Each mast faces along the field's long axis.
    plan.lamp(x, y, 3, axis === 0 ? (x < field.x ? 0 : 2) : y < field.y ? 1 : 3);
  // A row of trees along the street on the long sides.
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const onLong = axis === 0 ? y === y0 || y === y0 + h - 1 : x === x0 || x === x0 + w - 1;
      if (onLong && (x + y) % 2 === 0) plan.put(x, y, plan.r(x, y, 3) ? "tree" : "birch");
      else if (plan.edge(x, y) && plan.r(x, y, 4) === 0) plan.put(x, y, "bush");
    }
}

/** A wooded park: groves of mixed trees, a winding path across, benches and picnic tables on it. */
function woods(plan: Plan) {
  const { rect, owner, blockIndex } = plan;
  const { x: x0, y: y0, w, h } = rect;
  const along = w >= h ? 0 : 1;
  // The path wanders across the long way, one tile at a time.
  const look = 0;
  const from = plan.gate(along === 0 ? 2 : 3, look);
  let { x, y } = from;
  const lateralMax = along === 0 ? y0 + h - 2 : x0 + w - 2;
  const lateralMin = along === 0 ? y0 + 1 : x0 + 1;
  // It drifts to one side for a while, then the other, and runs straight for
  // at least two tiles between sidesteps, so with the curved bends it reads
  // as a walk that swings through the trees (07.0 review, P1-01).
  let since = 0;
  let drift = plan.pick("drift", 2) ? 1 : -1;
  for (let step = 0; step < 200; step++) {
    const atEnd = along === 0 ? x === x0 + w - 1 : y === y0 + h - 1;
    if (atEnd) break;
    const lat = along === 0 ? y : x;
    const canTurn = !plan.edge(x, y) && step > 0 && since >= 2;
    if (canTurn && plan.r(x, y, 3, "wander") === 0) {
      if (plan.r(x, y, 3, "flip") === 0) drift = -drift;
      if (lat + drift < lateralMin || lat + drift > lateralMax) drift = -drift;
      if (along === 0) y += drift;
      else x += drift;
      since = 0;
    } else {
      if (along === 0) x++;
      else y++;
      since++;
    }
    plan.path(x, y, look);
  }
  // Mark the far end as a gate toward the street on that side.
  const far = along === 0 ? 0 : 1;
  plan.gateAt(x, y, far);
  plan.furnishPaths(0, 0, 4);
  let tables = 0;
  for (const t of plan.besidePath())
    if (tables < 2 && !plan.edge(t.x, t.y) && plan.r(t.x, t.y, 6, "table") === 0)
      if (plan.put(t.x, t.y, "picnic", plan.r(t.x, t.y, 2, "t"))) tables++;
  // Trees by noise in stands, with clearings of meadow and wild flowers.
  const stand = noiseField(`${owner}:woods:${blockIndex}`, 3);
  const kinds = ["tree", "tree", "birch", "pine", "autumn", "tree"];
  for (let yy = y0; yy < y0 + h; yy++)
    for (let xx = x0; xx < x0 + w; xx++) {
      plan.setGround(xx, yy, "meadow");
      const n = stand(xx, yy);
      if (n > 0.42) plan.put(xx, yy, kinds[plan.r(xx, yy, kinds.length, "kind")]!);
      else if (n > 0.34) plan.put(xx, yy, "bush");
      else if (plan.r(xx, yy, 4, "fill") === 0) plan.put(xx, yy, "flowers");
    }
}
