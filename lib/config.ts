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

/** Light tint of a house color for chips and row accents. */
export function houseTint(color: string, pct = 12) {
  return `color-mix(in srgb, ${color} ${pct}%, white)`;
}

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
