// People walking through the streets (city life, 05.0; redrawn in 06.2, slimmed
// in 06.7, true to life since the 06.7 follow-up). Drawn by hand at double
// detail (density 2) from small templates, at the city's own scale: a person
// is as tall beside a bus door or a house door as in life.
import { Canvas, type Hex } from "./kit";

type Rgb = readonly [number, number, number];
const unhex = (h: Hex): Rgb => [
  parseInt(h.slice(0, 2), 16),
  parseInt(h.slice(2, 4), 16),
  parseInt(h.slice(4, 6), 16),
];
const hex = ([r, g, b]: Rgb): Hex =>
  [r, g, b]
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const scale = (c: Hex, k: number): Hex => {
  const [r, g, b] = unhex(c);
  return hex([r * k, g * k, b * k]);
};

/** Looks a walker comes in (each outfit in two palettes); the renderer picks one per route. */
export const WALKER_LOOKS = 20;
/** Frames of a step: contact, passing, the other contact, passing. */
export const WALKER_FRAMES = 4;
/** The sprite's row the feet stand on (8 world pixels down; renderer WALKER_FEET). */
const FEET = 16;
/** Rows from the top of the head to the soles. */
const TALL = 9;

interface Look {
  skin: Hex;
  hair: Hex;
  top: Hex;
  /** The middle column of the chest, rows 2 to 4 (a shirt under a jacket, a tie). */
  chest?: readonly Hex[];
  legs: Hex;
  shoes: Hex;
  /** A skirt or a dress over rows 5–6, the legs below in `stockings`. */
  skirt?: Hex;
  stockings?: Hex;
  /** Shorts: the legs show skin below row 6. */
  shorts?: boolean;
  /** A coat from the waist to the knee (rows 5–6). */
  coat?: boolean;
  /** Hair down to the shoulders. */
  long?: boolean;
  hat?: Hex;
  backpack?: Hex;
  bag?: Hex;
  /** The same outfit in other colours: looks 10–19. */
  alt?: Partial<Look>;
}

const LOOKS: readonly Look[] = [
  // A man in a red T-shirt and jeans.
  {
    skin: "e2b48c",
    hair: "5a3a24",
    top: "b8403a",
    legs: "3c4c6c",
    shoes: "2c2622",
    alt: { skin: "b8825a", hair: "1e1a18", top: "5c6e8a", legs: "4a4640" },
  },
  // A woman in a teal top and a navy skirt, long dark hair.
  {
    skin: "c88e64",
    hair: "2a1e1a",
    top: "2e8a86",
    legs: "c88e64",
    shoes: "3a2420",
    skirt: "2c3456",
    stockings: "c88e64",
    long: true,
    bag: "8a5a34",
    alt: { top: "c89a3a", skirt: "4a3a30", hair: "7a4a2a" },
  },
  // A man in a dark suit, white shirt and tie.
  {
    skin: "f0c8a4",
    hair: "1e1a18",
    top: "3c4046",
    chest: ["eeeae2", "a0302c", "a0302c", "3c4046"],
    legs: "34383e",
    shoes: "1a1816",
    alt: {
      top: "2c3448",
      legs: "2c3448",
      chest: ["eeeae2", "3a5a8a", "3a5a8a", "2c3448"],
      skin: "8a5a3c",
    },
  },
  // A woman in a coral top and jeans, fair hair.
  {
    skin: "f0c8a4",
    hair: "d8b060",
    top: "e07a5e",
    legs: "4a5c80",
    shoes: "e8e4dc",
    long: true,
    alt: { top: "6aa07a", hair: "a8682e", skin: "e0b48e" },
  },
  // A student in a green hoodie and khakis, with a backpack.
  {
    skin: "8a5a3c",
    hair: "1a1614",
    top: "4e7e46",
    legs: "a89870",
    shoes: "3a3430",
    backpack: "3a4a6a",
    alt: { top: "8a3a3e", backpack: "2e2e30", skin: "e8c09a", hair: "6a4428" },
  },
  // An older woman in a plum coat, grey hair, a handbag.
  {
    skin: "e8c0a0",
    hair: "b8b4ae",
    top: "7a3e6a",
    legs: "3a3a40",
    shoes: "2a2224",
    coat: true,
    bag: "2e2a2a",
    alt: { top: "3e5a6e", hair: "e4e0d8", bag: "7a4a2a" },
  },
  // A runner in a white tee and black shorts, a red cap.
  {
    skin: "b07a52",
    hair: "2a201a",
    top: "e4e6e8",
    legs: "26262c",
    shoes: "c83c34",
    shorts: true,
    hat: "c83c34",
    alt: { top: "3a78b0", shoes: "e8e4dc", hat: "26262c", skin: "e8c09a" },
  },
  // A man in a light blue shirt and navy chinos, fair hair.
  {
    skin: "f2cca8",
    hair: "c8a060",
    top: "8ab0d8",
    legs: "2c3450",
    shoes: "5a3a26",
    alt: { skin: "d8a47c", hair: "6a4a30", top: "e6e2d6", legs: "6a6a72" },
  },
  // A woman in a red dress, dark hair.
  {
    skin: "e0b08a",
    hair: "3a2418",
    top: "c0383c",
    legs: "e0b08a",
    shoes: "2a1a1a",
    skirt: "c0383c",
    stockings: "e0b08a",
    long: true,
    alt: {
      top: "3a6a5a",
      skirt: "3a6a5a",
      hair: "c8a060",
      skin: "f0c8a4",
      legs: "f0c8a4",
      stockings: "f0c8a4",
    },
  },
  // A man in a beige trench coat and a brown hat.
  {
    skin: "d8a47c",
    hair: "4a3426",
    top: "c4aa7a",
    chest: ["eeeae2", "c4aa7a", "c4aa7a", "c4aa7a"],
    legs: "4a4a50",
    shoes: "2a2420",
    coat: true,
    hat: "5a4232",
    alt: {
      top: "4a4c52",
      chest: ["eeeae2", "4a4c52", "4a4c52", "4a4c52"],
      hat: "26262a",
      skin: "b07a52",
    },
  },
];

/*
 * Templates, columns −2…2 (the middle is the sprite's centre), rows from the top
 * of the head. "toward" walks toward the camera, turned to the right (view side
 * 0); "away" walks away from it, turned to the right (side 3). The other two
 * sides are their mirror images. Codes: H hair, S skin, T top, A sleeve (a: the
 * far arm), K hand (k: the far one), C chest column, P legs, p the shadow
 * between the legs, F shoes.
 *
 * True to life (06.7 follow-up, the owner: people were giants beside a bus
 * door): 9 rows, 1.8 m at 5 px per metre upright, the height of an adult in
 * shoes; three pixels across the shoulders (about 0.6 m), the arms the outer
 * two of them; the head two rows; the legs three rows, a long stride on the
 * last.
 */
const HEAD = {
  toward: ["..H..", "..S.."],
  away: ["..H..", "..H.."],
} as const;
/** Rows 2–5: shoulders and arms, chest, waist with the hands. */
const TORSO = {
  toward: [".ACA.", ".ACA.", ".ACA.", ".KPK."],
  away: [".ATA.", ".ATA.", ".ATA.", ".KPK."],
} as const;
/** Rows 6–8 per frame: a stride, and the legs passing each other. */
const LEGS = {
  toward: [
    [".PpP.", ".P.P.", "F...F"],
    ["..P..", "..P..", "..F.."],
  ],
  away: [
    [".PpP.", ".P.P.", "F...F"],
    ["..P..", "..P..", "..F.."],
  ],
} as const;

/** Light from the upper left: columns left of the middle are lit, right are shaded. */
const COLUMN_LIGHT = [1.1, 1.05, 1, 0.88, 0.78];

/**
 * A person walking: variant (4 × look + side) × 4 + frame, the side the way they
 * walk in view space as for cars (0 +x, 1 +y, 2 −x, 3 −y). Canvas 64 × 32, feet
 * on row 16.
 */
export function walker(variant: number): Canvas {
  const frame = variant % WALKER_FRAMES;
  const side = Math.floor(variant / WALKER_FRAMES) % 4;
  const index = Math.floor(variant / (4 * WALKER_FRAMES)) % WALKER_LOOKS;
  const base = LOOKS[index % LOOKS.length]!;
  const look: Look = index >= LOOKS.length ? { ...base, ...base.alt } : base;
  const facing = side === 0 || side === 1 ? "toward" : "away";
  const mirror = side === 1 || side === 2;
  const stride = frame % 2 === 0;
  const rows: string[][] = [...HEAD[facing], ...TORSO[facing], ...LEGS[facing][stride ? 0 : 1]].map(
    (r) => [...r],
  );
  const put = (r: number, x: number, code: string) => {
    if (r >= 0 && r < TALL && x >= -2 && x <= 2) rows[r]![x + 2] = code;
  };
  // The far arm (right of the figure walking toward the camera, left of one
  // walking away) is half hidden by the body: darker. On a stride the near
  // hand swings up a row, forward.
  const far = facing === "toward" ? 1 : -1;
  for (let r = 2; r <= 4; r++) put(r, far, "a");
  put(5, far, "k");
  if (stride) {
    put(4, -far, "K");
    put(5, -far, ".");
  }
  if (look.coat) for (let r = 5; r <= 6; r++) for (let x = -1; x <= 1; x++) put(r, x, "T");
  if (look.skirt) {
    put(5, 0, "Q");
    // The hem flares over whichever leg is out.
    for (let x = -1; x <= 1; x++) put(6, x, "Q");
  }
  if (look.long) {
    if (facing === "away") put(2, 0, "H");
    else put(1, -1, "H");
  }
  if (look.hat) {
    if (look.shorts) {
      // A cap, its peak forward.
      put(0, 0, "X");
      put(0, far, "X");
    } else for (let x = -1; x <= 1; x++) put(0, x, "X");
  }
  if (look.backpack) {
    if (facing === "away") for (let r = 2; r <= 4; r++) put(r, 0, "B");
    else put(2, -far, "B");
  }
  if (look.bag) {
    const hand = rows.findIndex((r) => r[2 - far] === "K");
    put(hand + 1, -2 * far, "G");
  }
  const colour = (code: string, r: number): Hex | null => {
    switch (code) {
      case "H":
        return r === 0 ? scale(look.hair, 1.12) : look.hair;
      case "S":
      case "K":
        return look.skin;
      case "T":
        return look.top;
      case "C":
        return look.chest?.[r - 2] ?? look.top;
      case "A":
        return scale(look.top, 0.92);
      case "a":
        return scale(look.top, 0.74);
      case "k":
        return scale(look.skin, 0.8);
      case "U":
        return scale(look.top, 0.84);
      case "P":
      case "p": {
        const leg =
          (look.skirt && r >= 7) || (look.shorts && r >= 7)
            ? (look.stockings ?? look.skin)
            : look.legs;
        return code === "p" ? scale(leg, 0.7) : r === 5 ? scale(leg, 0.82) : leg;
      }
      case "F":
        return look.shoes;
      case "Q":
        return r === 6 ? scale(look.skirt!, 0.88) : look.skirt!;
      case "X":
        return look.hat!;
      case "B":
        return look.backpack!;
      case "G":
        return look.bag!;
      default:
        return null;
    }
  };
  const c = new Canvas(64, 32);
  const top = FEET - TALL + 1;
  for (let r = 0; r < TALL; r++)
    for (let i = 0; i < 5; i++) {
      const code = rows[r]![mirror ? 4 - i : i]!;
      const base = colour(code, r);
      if (!base) continue;
      c.set(32 + i - 2, top + r, scale(base, COLUMN_LIGHT[i]!));
    }
  return c;
}
