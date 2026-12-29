// General keyed Save v2 (`folded_atlas_v2`) for Cardbound: The Folded Atlas.
// Losslessly migrates legacy `folded_atlas_v1` saves (preserving all stars, Obelisks,
// best scores, lore, said, audio/UI preferences, and Obverse TP state without mutating v1
// or triggering retroactive Story Machine spam). Zero dependencies.

export const SAVE_KEY_V1 = "folded_atlas_v1";
export const SAVE_KEY_V2 = "folded_atlas_v2";
export const SOUND_MODES = ["full", "foley", "muted"];

const toText = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const fletcher = (bytes, len = bytes.length) => {
  let a = 0, b = 0;
  for (let i = 0; i < len; i++) { a = (a + bytes[i]) % 255; b = (b + a) % 255; }
  return a + b * 256;
};
const takeU16 = (bytes, at) => bytes[at] + bytes[at + 1] * 256;
const putU16 = (out, n) => { out.push(n & 255, (n >> 8) & 255); };

/** Stable, index-independent key for a movable or fixed world prop based on its initial TORS position. */
export const stablePropId = (sheetName, thing) => `${sheetName}_${thing.kind}_${thing.col}_${thing.row}`;
/** Stable, index-independent key for a bridge based on its initial glyph position. */
export const stableBridgeId = (sheetName, bridge) => `${sheetName}_br_${bridge.glyph.col}_${bridge.glyph.row}`;

export function blankSheetSave(world, sheetName) {
  const pos = world ? [world.home.col, world.home.row] : [16, 12];
  return { pos, props: {}, bridges: {}, seen: "", visited: [], unveiled: false, heard: [], claimed: [], tp: "" };
}

export function blankSaveV2() {
  return {
    version: 2,
    activeSheet: "obverse",
    sheets: {
      obverse: blankSheetSave(null, "obverse"),
      reverse: blankSheetSave(null, "reverse"),
    },
    rooms: {},
    lore: [],
    read: [],
    claimed: [],
    sighted: [],
    said: [],
    sound: "full",
    muted: false,
    lines: true,
    fullSights: false,
    crisp: false,
    seenFinale: false,
  };
}

/** Decodes a Blood `TP` (v2/v3) byte array into keyed Save v2 sheet state (self-healing if new props were added). */
export function decodeTPToSheet(bytes, world, sheetName) {
  const sheet = blankSheetSave(world, sheetName);
  if (!bytes || !world || bytes.length < 10 || bytes[0] !== 84 || bytes[1] !== 80) return sheet;
  const ver = bytes[2];
  if (ver < 2 || ver > 3) return sheet;
  const body = bytes.length - 2;
  if (fletcher(bytes, body) !== takeU16(bytes, body)) return sheet;
  const { width, height } = world, area = width * height;
  const hasObelisks = world.obelisks.length > 0 && ver === 3;
  const thingsCount = world.things.length;
  const bridgesCount = world.bridges.length;
  const conchesCount = world.conches.length;
  const claimsCount = hasObelisks ? world.obelisks.length : 0;

  // Handle legacy TP tail-growth: older Obverse saves had fewer trailing things (Phase 10: -10, Phase 11A/R1: -7),
  // and older Reverse saves had 1 or 2 fewer trailing conches (pre-12B Conch #12, pre-11B Conch #11).
  const fullLen = 8 + thingsCount * 2 + bridgesCount + conchesCount + claimsCount + Math.ceil(area / 8) + 2;
  let storedThings = thingsCount;
  let storedConches = conchesCount;
  if (sheetName === "obverse" && ver === 3 && bytes.length - 2 < fullLen) {
    const diff = fullLen - (bytes.length - 2);
    if (diff >= 14 && diff % 2 === 0 && thingsCount >= 7) storedThings = thingsCount - 7;
    if (bytes.length - 2 < 8 + storedThings * 2 + bridgesCount + conchesCount + claimsCount + Math.ceil(area / 8) + 2 && thingsCount >= 10) storedThings = thingsCount - 10;
  } else if (sheetName === "reverse" && ver === 2 && bytes.length - 2 < fullLen && conchesCount >= 1) {
    // The count of visited rooms comes right after the clouds, so only the true number of shells makes the whole file add up.
    storedConches = conchesCount - 1;
  }
  if (sheetName === "reverse" && ver === 2) {
    for (let n = conchesCount; n >= Math.max(0, conchesCount - 2); n--) {
      const at = 8 + thingsCount * 2 + bridgesCount + n + claimsCount + Math.ceil(area / 8);
      if (at + 2 <= body && at + 2 + takeU16(bytes, at) * 2 === body) { storedConches = n; break; }
    }
  }
  const marksAt = 8 + storedThings * 2;
  const shellsAt = marksAt + bridgesCount;
  const stonesAt = shellsAt + storedConches;
  const cloudsAt = stonesAt + claimsCount;
  const roomsAt = cloudsAt + Math.ceil(area / 8);
  if (body < roomsAt + 2) return sheet;

  sheet.unveiled = bytes[3] === 1;
  const posCell = takeU16(bytes, 6);
  sheet.pos = [posCell % width, Math.floor(posCell / width)];
  for (let i = 0; i < storedThings; i++) {
    const cell = takeU16(bytes, 8 + i * 2);
    const col = cell % width, row = Math.floor(cell / width);
    const thing = world.things[i];
    if (thing) sheet.props[stablePropId(sheetName, thing)] = [col, row];
  }
  for (let i = 0; i < bridgesCount; i++) {
    const bridge = world.bridges[i];
    if (bridge) sheet.bridges[stableBridgeId(sheetName, bridge)] = bytes[marksAt + i] === 1;
  }
  for (let i = 0; i < storedConches; i++) {
    if (bytes[shellsAt + i] === 1) sheet.heard.push(world.conches[i].voice);
  }
  for (let i = 0; i < claimsCount; i++) {
    if (bytes[stonesAt + i] === 1) sheet.claimed.push(i);
  }
  sheet.seen = toText(bytes.subarray(cloudsAt, roomsAt));
  const visitedCount = takeU16(bytes, roomsAt);
  if (roomsAt + 2 + visitedCount * 2 === body) {
    for (let i = 0; i < visitedCount; i++) sheet.visited.push(takeU16(bytes, roomsAt + 2 + i * 2));
  }
  sheet.tp = toText(bytes);
  return sheet;
}

/** Encodes a keyed Save v2 sheet state back into Blood `TP` bytes using the target world's current mark. */
export function encodeSheetToTP(sheet, world, sheetName, worldMark = null) {
  if (!sheet || !world) return null;
  // Prefer the exact Blood-written TP bytes when present (guarantees exact checksum + mark match).
  if (sheet.tp && typeof sheet.tp === "string") {
    try { return toBytes(sheet.tp); } catch { /* Fall through to keyed rebuild. */ }
  }
  if (worldMark === null) return null;
  const { width, height } = world, area = width * height;
  const ver = world.obelisks.length > 0 ? 3 : 2;
  const out = [84, 80, ver, sheet.unveiled ? 1 : 0];
  putU16(out, worldMark);
  const [px, py] = sheet.pos ?? [world.home.col, world.home.row];
  putU16(out, py * width + px);
  for (const thing of world.things) {
    const saved = sheet.props?.[stablePropId(sheetName, thing)];
    const [tx, ty] = Array.isArray(saved) ? saved : [thing.col, thing.row];
    putU16(out, ty * width + tx);
  }
  for (const bridge of world.bridges) {
    out.push(sheet.bridges?.[stableBridgeId(sheetName, bridge)] ? 1 : 0);
  }
  for (const conch of world.conches) {
    out.push(sheet.heard?.includes(conch.voice) ? 1 : 0);
  }
  if (ver === 3) {
    for (let i = 0; i < world.obelisks.length; i++) out.push(sheet.claimed?.includes(i) ? 1 : 0);
  }
  const seenBytes = sheet.seen ? toBytes(sheet.seen) : new Uint8Array(Math.ceil(area / 8));
  for (let i = 0; i < Math.ceil(area / 8); i++) out.push(seenBytes[i] ?? 0);
  const visited = Array.isArray(sheet.visited) ? sheet.visited : [];
  putU16(out, visited.length);
  for (const room of visited) putU16(out, room);
  putU16(out, fletcher(out, out.length));
  return Uint8Array.from(out);
}

/** Lossless migration from `folded_atlas_v1` to `folded_atlas_v2`. Leaves v1 untouched. */
export function migrateV1ToV2(v1, obverseWorld = null, validVoices = null) {
  const v2 = blankSaveV2();
  if (!v1 || typeof v1 !== "object") return v2;
  v2.sound = SOUND_MODES.includes(v1.sound) ? v1.sound : (v1.muted === true ? "muted" : "full");
  v2.muted = v2.sound === "muted";
  v2.crisp = v1.crisp === true;
  v2.lines = v1.lines !== false;
  v2.fullSights = v1.fullSights === true;
  for (const list of ["lore", "read"]) {
    if (Array.isArray(v1[list])) {
      v2[list] = [...new Set(v1[list].filter((v) => Number.isInteger(v) && v >= 0 && (!validVoices || validVoices(v))))];
    }
  }
  for (const list of ["claimed", "sighted"]) {
    if (Array.isArray(v1[list])) v2[list] = [...new Set(v1[list].filter((n) => Number.isInteger(n) && n >= 0))];
  }
  if (Array.isArray(v1.said)) {
    v2.said = [...new Set(v1.said.filter((id) => typeof id === "string" && id.length > 0 && id.length <= 24))];
  }
  for (const [id, moves] of Object.entries(v1.best ?? {})) {
    if (Number.isInteger(moves) && moves > 0) {
      v2.rooms[id] = { solved: true, best: moves, secret: v2.rooms[id]?.secret ?? 0 };
    }
  }
  for (const [id, moves] of Object.entries(v1.secrets ?? {})) {
    if (Number.isInteger(moves) && moves > 0) {
      v2.rooms[id] = { solved: Boolean(v2.rooms[id]?.solved), best: v2.rooms[id]?.best ?? 0, secret: moves };
    }
  }
  if (typeof v1.world === "string" && v1.world.length > 0) {
    try {
      const bytes = toBytes(v1.world);
      v2.sheets.obverse = obverseWorld ? decodeTPToSheet(bytes, obverseWorld, "obverse") : { ...blankSheetSave(null, "obverse"), tp: v1.world };
    } catch {
      v2.sheets.obverse.tp = "";
    }
  }
  return v2;
}

/** Hydrates convenient `best` / `secrets` / `world` compatibility views backed directly by Save v2 `rooms` and `sheets`. */
export function attachSaveCompat(save) {
  const best = {};
  const secrets = {};
  for (const [id, entry] of Object.entries(save.rooms ?? {})) {
    if (entry?.best > 0) best[id] = entry.best;
    if (entry?.secret > 0) secrets[id] = entry.secret;
  }
  save.best = best;
  save.secrets = secrets;
  return save;
}

/** Flushes `save.best` / `save.secrets` compatibility maps back into canonical `save.rooms`. */
export function syncRoomsFromCompat(save) {
  const rooms = save.rooms ?? (save.rooms = {});
  const ids = new Set([...Object.keys(rooms), ...Object.keys(save.best ?? {}), ...Object.keys(save.secrets ?? {})]);
  for (const id of ids) {
    const b = Number.isInteger(save.best?.[id]) && save.best[id] > 0 ? save.best[id] : 0;
    const s = Number.isInteger(save.secrets?.[id]) && save.secrets[id] > 0 ? save.secrets[id] : 0;
    if (b || s) rooms[id] = { solved: b > 0, best: b, secret: s };
    else delete rooms[id];
  }
}

/** Reads `folded_atlas_v2` from storage, falling back cleanly to lossless `folded_atlas_v1 -> v2` migration. */
export function readSaveV2(storage = localStorage, obverseWorld = null, validVoices = null) {
  let migrated = false;
  try {
    const rawV2 = storage.getItem(SAVE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && parsed.version === 2) {
        const save = blankSaveV2();
        save.activeSheet = parsed.activeSheet === "reverse" ? "reverse" : "obverse";
        save.sound = SOUND_MODES.includes(parsed.sound) ? parsed.sound : (parsed.muted === true ? "muted" : "full");
        save.muted = save.sound === "muted";
        save.crisp = parsed.crisp === true;
        save.lines = parsed.lines !== false;
        save.fullSights = parsed.fullSights === true;
        // Saves from before Phase 13B do not have it, and none of them can have Hall 8 freed.
        save.seenFinale = parsed.seenFinale === true;
        for (const list of ["lore", "read"]) {
          if (Array.isArray(parsed[list])) save[list] = [...new Set(parsed[list].filter((v) => Number.isInteger(v) && v >= 0 && (!validVoices || validVoices(v))))];
        }
        for (const list of ["claimed", "sighted"]) {
          if (Array.isArray(parsed[list])) save[list] = [...new Set(parsed[list].filter((n) => Number.isInteger(n) && n >= 0))];
        }
        if (Array.isArray(parsed.said)) {
          save.said = [...new Set(parsed.said.filter((id) => typeof id === "string" && id.length > 0 && id.length <= 24))];
        }
        for (const [id, entry] of Object.entries(parsed.rooms ?? {})) {
          if (!entry || typeof entry !== "object") continue;
          const best = Number.isInteger(entry.best) && entry.best > 0 ? entry.best : 0;
          const secret = Number.isInteger(entry.secret) && entry.secret > 0 ? entry.secret : 0;
          if (best || secret) save.rooms[id] = { solved: best > 0, best, secret };
        }
        for (const name of ["obverse", "reverse"]) {
          const src = parsed.sheets?.[name];
          if (src && typeof src === "object") {
            save.sheets[name] = {
              pos: Array.isArray(src.pos) && src.pos.length === 2 ? src.pos : [16, 12],
              props: src.props && typeof src.props === "object" ? { ...src.props } : {},
              bridges: src.bridges && typeof src.bridges === "object" ? { ...src.bridges } : {},
              seen: typeof src.seen === "string" ? src.seen : "",
              visited: Array.isArray(src.visited) ? src.visited.filter(Number.isInteger) : [],
              unveiled: src.unveiled === true,
              heard: Array.isArray(src.heard) ? src.heard.filter(Number.isInteger) : [],
              claimed: Array.isArray(src.claimed) ? src.claimed.filter(Number.isInteger) : [],
              tp: typeof src.tp === "string" ? src.tp : "",
            };
          }
        }
        return { save: attachSaveCompat(save), migrated: false };
      }
    }
    const rawV1 = storage.getItem(SAVE_KEY_V1);
    if (rawV1) {
      const save = migrateV1ToV2(JSON.parse(rawV1), obverseWorld, validVoices);
      migrated = true;
      return { save: attachSaveCompat(save), migrated };
    }
  } catch {
    // Unreadable or blocked storage: start afresh.
  }
  return { save: attachSaveCompat(blankSaveV2()), migrated: false };
}

/** Persists canonical `folded_atlas_v2` JSON without serializing duplicate `best` / `secrets` compat maps. */
export function writeSaveV2(save, storage = localStorage) {
  syncRoomsFromCompat(save);
  const { best: _b, secrets: _s, ...canonical } = save;
  canonical.version = 2;
  storage.setItem(SAVE_KEY_V2, JSON.stringify(canonical));
}
