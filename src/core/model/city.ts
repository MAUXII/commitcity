import type { Family, Variant } from "@/core/assets";

/**
 * A side of a footprint: 0 = +x, 1 = +y, 2 = -x, 3 = -y. Same numbering as `Side`
 * in `src/core/view`, so the view can rotate it by adding the orientation.
 */
export type Facing = 0 | 1 | 2 | 3;

export type Footprint = 1 | 2 | 3 | 4;

/**
 * The complete, orientation-independent description of a city (ARCHITECTURE.md
 * §4.3). World coordinates are integer tiles; (0, 0) is the city center.
 */
export interface CityModel {
  generatorVersion: number;
  catalogVersion: string;
  /** Inclusive tile bounds of the ground. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  ground: GroundTile[];
  roads: RoadTile[];
  buildings: Building[];
  decorations: Decoration[];
  aggregates: Aggregate[];
}

/** `repoId` of a house of the contribution calendar: "month:" and the month. */
export const MONTH_PREFIX = "month:";

export interface Building {
  /** The repository it stands for, or `month:YYYY-MM` for a house of the contribution calendar. */
  repoId: string;
  manifestId: string;
  /** Back (top) corner of the footprint. */
  origin: { x: number; y: number };
  footprint: Footprint;
  family: Family;
  /** Side that faces the road. */
  facing: Facing;
  level: number;
  variant: Variant;
  isAnnex: boolean;
  /**
   * 1, 2 or 3 for the extra wings a busy repository grows beside its main
   * building (ARCHITECTURE.md §6.5); absent for the main building. Every wing
   * shows the same repository.
   */
  wing?: number;
}

/** Road shapes are not stored; the view layer derives them from neighbors. */
/**
 * What a road is, for its look: a city `street` (sidewalks, markings), a
 * `residential` street, an `avenue` or a `rural` road out of town, a dirt
 * `track`, or a farm `lane` (04.3).
 */
export type RoadKind = "street" | "residential" | "avenue" | "rural" | "track" | "lane";

export const ROAD_KINDS: readonly RoadKind[] = [
  "street",
  "residential",
  "avenue",
  "rural",
  "track",
  "lane",
];

export interface RoadTile {
  x: number;
  y: number;
  /** Absent for a city `street`. */
  kind?: RoadKind;
  /**
   * Height of the road in world pixels; absent when 0. Roads climb between
   * terraces (generation/levels.ts): across a road its surface is level.
   */
  h?: number;
}

export type GroundKind =
  | "grass"
  /** A mown back garden (yards.ts), a shade brighter than the grass round it. */
  | "lawn"
  | "meadow"
  | "forest"
  | "dirt"
  | "pavement"
  /** Stone paving of a town square (07.0). */
  | "plaza"
  /** Concrete hardstanding of an industrial yard (04.5). */
  | "yard"
  | "water"
  | "field"
  | "rocks"
  | "sand";

/**
 * What a water tile belongs to, stored as its ground `variant` (the index here):
 * the renderer draws each with its own shores.
 */
export const WATER_BODIES = ["sea", "lake", "river", "canal", "pond"] as const;
export type WaterBody = (typeof WATER_BODIES)[number];

export interface GroundTile {
  x: number;
  y: number;
  kind: GroundKind;
  variant: number;
  /** Height above sea level in world pixels; absent when 0 (generation/terrain.ts). */
  h?: number;
  /**
   * Set on a level terrace (a lot, a park, a road): the tile is flat at its
   * height `h`, and a retaining wall stands wherever the ground beside it is lower
   * or higher, instead of the ground sloping into it (generation/levels.ts).
   */
  level?: true;
}

export interface Decoration {
  x: number;
  y: number;
  kind: string;
  variant: number;
  /** Repository whose lot the decoration belongs to. */
  repoId: string;
  /** Side of the square of tiles it stands on, from (x, y); absent for one tile. */
  size?: number;
  /**
   * For a divider between gardens (yards.ts): it runs along the tile's +x edge
   * (0) or +y edge (1). The view draws it on whichever of the two tiles it
   * divides has it on its + side, with the variant for that edge.
   */
  edge?: 0 | 1;
  /**
   * For a piece that runs along one axis of the map (a driveway, 04.4): 0 along
   * x, 1 along y. The view picks the drawing for the axis as it appears on screen.
   */
  axis?: 0 | 1;
  /**
   * For a piece that stands against one side of its tile (a flight of front
   * steps, 04.5): that side, as a building's `facing` (0 +x, 1 +y, 2 −x, 3 −y).
   * The view picks the drawing for the side as it appears on screen.
   */
  side?: Facing;
  /**
   * For a footpath through a park (07.0): the sides of its tile the path goes on
   * through, as bits 1 << side (0 +x, 1 +y, 2 −x, 3 −y). The view turns them with
   * the map and picks the drawing for that shape.
   */
  links?: number;
}

export interface Aggregate {
  origin: { x: number; y: number };
  repoIds: string[];
}
