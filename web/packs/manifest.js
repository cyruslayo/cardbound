// Shared pack manifest and formatting helpers for browser and Node (tools/build_pack.mjs).
// Zero dependencies.

export const PACK_MANIFEST = [
  { id: "constellation_01", title: "Constellation Wave 1" },
  { id: "constellation_02", title: "Constellation Wave 2" },
  { id: "constellation_03", title: "Constellation Wave 3" },
  { id: "constellation_04", title: "Constellation Wave 4" },
  { id: "constellation_05", title: "Constellation Wave 5" },
  { id: "constellation_06", title: "Reverse Halls 2–3: Lock & Glass" },
  { id: "constellation_07", title: "Reverse Halls 4-6: Crease, Seam & Lamps" },
  { id: "constellation_08", title: "Reverse Hall 7: The Unstitched Vault" },
];

export const PACKS = PACK_MANIFEST.map((p) => p.id);
export const PACK_TITLES = Object.fromEntries(PACK_MANIFEST.map((p) => [p.id, p.title]));

/** Explicit allowlist of the 5 Wave 2 Obelisk room IDs (XXI–XXV, slots 20..24) counted toward the Antipode Arch's 6-Obelisk gate. */
export const OBELISK_ROOM_IDS = [20, 21, 22, 23, 24];

const ROMAN_TABLE = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

/** Formats positive integers (1..3999) as Roman numerals, handling XL, L, XC, C, D, M cleanly. */
export function roman(n) {
  let left = Math.floor(Number(n));
  if (!Number.isFinite(left) || left <= 0) return "";
  let text = "";
  for (const [worth, glyph] of ROMAN_TABLE) {
    while (left >= worth) {
      left -= worth;
      text += glyph;
    }
  }
  return text;
}
