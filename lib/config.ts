/**
 * Houses and their colors — change them here and the whole app follows.
 * Each color is the shield color of the house crest. Some crest colors are
 * too light to carry white text (Waterford's sky blue is 1.7:1 on white), so
 * anywhere text sits on or in a house color, use `houseInk(color)` instead
 * of the raw color. Dots, bars, chart marks and tints use the raw color.
 */
export const HOUSE_CONFIG = [
  { id: "cork", name: "Cork", color: "#C4203B" },
  { id: "dublin", name: "Dublin", color: "#305CDE" },
  { id: "limerick", name: "Limerick", color: "#009A44" },
  { id: "waterford", name: "Waterford", color: "#87CEEB" },
] as const;

export const APP_NAME = "VC House Points";
export const SCHOOL_NAME = "Vancouver College";

export const GRADES = [7, 8, 9, 10, 11, 12] as const;

/**
 * Accent for school-wide charts (totals, per-event, per-grade) — anything
 * that is not about one house. Deliberately outside the house palette so a
 * whole-school bar never reads as "that's one house's".
 */
export const CHART_ACCENT = "#0D9488";

function parseHex(color: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]) {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const inkCache = new Map<string, string>();

/**
 * The house color, darkened just enough to hold white text on top of it and
 * to read as text on white or on a light house tint (≥ 5.5:1 against white,
 * which leaves room for the tints). Colors that already pass come back
 * unchanged, so Cork and Dublin keep their crest color exactly.
 */
export function houseInk(color: string): string {
  const cached = inkCache.get(color);
  if (cached) return cached;
  const rgb = parseHex(color);
  if (!rgb) return color;
  let out = rgb;
  for (let k = 1; k >= 0.2; k -= 0.02) {
    out = rgb.map((v) => Math.round(v * k)) as [number, number, number];
    if (1.05 / (luminance(out) + 0.05) >= 5.5) break;
  }
  const hex = "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
  inkCache.set(color, hex);
  return hex;
}

function toHex(rgb: [number, number, number]) {
  return "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb([h, s, l]: [number, number, number]): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

export interface HouseShades {
  /** The crest colour itself: dots, bars, split segments. */
  base: string;
  /** Saturated mid-tone used to tint dark surfaces (light crests are too
   *  pale to tint with directly — Waterford's sky blue would turn grey). */
  src: string;
  /** Text on light surfaces (see houseInk). */
  ink: string;
  /** Text and accents on dark surfaces. */
  tint: string;
  /** Primary-button fill on dark surfaces. */
  pale: string;
  /** Deep page/card colour that carries white text in either mode. */
  deep: string;
}

const shadeCache = new Map<string, HouseShades>();

/** Every shade the design derives from one house colour. */
export function houseShades(color: string): HouseShades {
  const cached = shadeCache.get(color);
  if (cached) return cached;
  const rgb = parseHex(color) ?? [120, 113, 108];
  const white: [number, number, number] = [255, 255, 255];
  const [h, s] = rgbToHsl(rgb);
  const light = luminance(rgb) > 0.3;
  const src = light ? toHex(hslToRgb([h, Math.max(s, 0.9), 0.45])) : toHex(rgb);
  const shades: HouseShades = {
    base: toHex(rgb),
    src,
    ink: houseInk(color),
    tint: toHex(mixRgb(rgb, white, light ? 0.3 : 0.5)),
    pale: toHex(mixRgb(rgb, white, light ? 0.55 : 0.75)),
    deep: toHex((parseHex(src) ?? rgb).map((v) => v * 0.28) as [number, number, number]),
  };
  shadeCache.set(color, shades);
  return shades;
}

/**
 * CSS variables for an element that is about one house; pair with the
 * .text-house / .bg-house-* classes in globals.css.
 */
export function houseVars(color: string | undefined): React.CSSProperties {
  const s = houseShades(color ?? "#78716c");
  return {
    "--house": s.base,
    "--house-src": s.src,
    "--house-ink": s.ink,
    "--house-tint": s.tint,
    "--house-pale": s.pale,
    "--house-deep": s.deep,
  } as React.CSSProperties;
}

/** Houses that ship with a crest artwork in public/crests. */
export const CREST_IDS = new Set(["cork", "dublin", "limerick", "waterford"]);
