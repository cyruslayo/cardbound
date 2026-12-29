// Builds a constellation: reads the drawings in worlds/<name>/, has tools/enforcer.mjs judge every room there is, and writes web/packs/<name>.foldpack.
// Beside it goes core/<name>_tests.blood, the very bytes of the pack as text, so that `blood test` proves what is shipped and the game does not have to
// carry it.
//
//   node tools/build_pack.mjs constellation_02   build that one, then prove it with `blood test` (constellation_01, if none is named)
//   node tools/build_pack.mjs --all              the same for every pack in web/packs/manifest.js, and write web/packs/pars.js, the Par of every slot
//   node tools/build_pack.mjs --all --check      write nothing; fail if a pack is not what its drawings say, or a room fails that is not in quarantine
//   node tools/build_pack.mjs --audit            the same, and tell of each room what every mechanic in it is worth
//   node tools/build_pack.mjs --all --strict     the same as --check, and fail as long as anything is in quarantine
//   node tools/build_pack.mjs --ledger           write EPIPHANY_LEDGER.md from all 63 rooms (also runs on --all)
//   node tools/build_pack.mjs --no-tests         leave out `blood test` (--check never runs it)
//
// All the rooms are judged each time, I to XII inside web/cardbound.wasm too, whatever is being built: a room can also be spoilt by being a copy of another.
// What a drawing says about itself is only ever held against it. The rooms that are known to be bad are in tools/quarantine.json, and leave it one by one.
// Build web/cardbound.wasm first, as the referee is in there. No room is ever made up or altered here.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ALL_LAWS_MASK, LAW_BITS, fromDrawing, readRoom, writePack, writeRoom } from "../web/fold_file.js";
import { PACK_MANIFEST, PACK_TITLES } from "../web/packs/manifest.js";
import { UNSOLVABLE, ask, builtIn, judgeAll, settle, wake } from "./enforcer.mjs";

const args = process.argv.slice(2);
const KNOWN = ["--all", "--check", "--audit", "--strict", "--ledger", "--no-tests"], strange = args.find((arg) => arg.startsWith("--") && !KNOWN.includes(arg));
const fail = (why) => { console.error(`\n${why}. Nothing was written.`); process.exit(1); };
if (strange) fail(`There is no ${strange}`);
const audit = args.includes("--audit"), strict = args.includes("--strict"), ledgerOnly = args.includes("--ledger") && !args.includes("--all") && !args.some((arg) => !arg.startsWith("--"));
const check = args.includes("--check") || audit || strict || ledgerOnly;
const writeLedger = args.includes("--ledger") || (args.includes("--all") && !check);
const noTests = args.includes("--no-tests") || check;
const named = args.find((arg) => !arg.startsWith("--")), everyPack = PACK_MANIFEST.map(({ id }) => id);
const targetsNames = args.includes("--all") || (check && !named) ? everyPack : [named ?? "constellation_01"];
const root = new URL("../", import.meta.url), at = (path) => fileURLToPath(new URL(path, root));

const module = await WebAssembly.compile(readFileSync(at("web/cardbound.wasm")));
const own = await wake(module), { blood, out, give } = own, ROOM = 65536;

// ---- Every room there is, and what is wrong with it ----

const drawings = Object.fromEntries([...new Set([...everyPack, ...targetsNames])].filter((name) => existsSync(at(`worlds/${name}`))).map((name) => [
  name,
  readdirSync(at(`worlds/${name}`)).filter((file) => file.endsWith(".json")).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((file) => {
    const source = JSON.parse(readFileSync(at(`worlds/${name}/${file}`), "utf8"));
    return { ...source, file: writeRoom(fromDrawing(source)) };
  }),
]));
for (const name of targetsNames) if (!drawings[name]?.length) fail(`There are no drawings in worlds/${name}`);
const shipped = builtIn(own), numbered = [...shipped.map((file, slot) => ({ slot, file })), ...Object.values(drawings).flat().map(({ slot, file, allowed_dead_ends: allowed, dead_end_note: note }) => ({ slot, file, allowed, note }))];
if (new Set(numbered.map(({ slot }) => slot)).size !== numbered.length) fail("Two rooms have the same slot");

const judged = await judgeAll(module, numbered), bySlot = new Map(judged.map((room) => [room.slot, room]));
const ledger = JSON.parse(readFileSync(at("tools/quarantine.json"), "utf8")), { wrong, held, clean } = settle(judged, ledger);
if (audit) {
  for (const { numeral, title, board, par, secret, states, dead, laws, notes, trace, defects } of judged) {
    console.log(`\n${numeral} "${title}"  board ${board}, par ${par}${secret ? `, Obelisk ${secret}` : ""}, ${states} states, ${dead} dead ends`);
    console.log(`  ${Object.entries(laws).map(([law, { is }]) => `${law} ${is.toLowerCase().replace("same", "USELESS")}`).join(", ") || "no mechanic at all"}\n  ${trace?.story || "nothing but walking"}`);
    for (const note of notes) console.log(`  note: ${note}`);
    for (const [code, what] of Object.entries(defects)) console.log(`  ${code}: ${what.join(", ")}`);
  }
  console.log("");
}
if (wrong.length) fail(`${wrong.join("\n")}\n\n${wrong.length} of ${judged.length} rooms are not as they should be`);

// ---- Auto-generated EPIPHANY_LEDGER.md ----

if (writeLedger) {
  const COMPANION_NAMES = ["Vesper", "Mason", "Wraith"];
  const LAND_NAMES = ["Paper Citadel", "Prism Canyons", "Mirror Archipelago", "Tiderunner Shoals"];
  const BUILTIN_REGION = (slot) => (slot <= 2 ? "Obverse / Paper Citadel" : slot <= 5 ? "Obverse / Prism Canyons" : slot <= 8 ? "Obverse / Mirror Archipelago" : slot <= 10 ? "Obverse / Tiderunner Shoals" : "Obverse / Antipode");
  const sourceBySlot = new Map(Object.values(drawings).flat().map((d) => [d.slot, d]));
  const fileBySlot = new Map(numbered.map((n) => [n.slot, n.file]));
  const escapeCell = (s) => String(s ?? "").replaceAll("|", "\\|").replaceAll("\r\n", " ").replaceAll("\n", " ").trim();
  const lines = [
    "<!-- AUTO-GENERATED BY tools/build_pack.mjs — DO NOT HAND-EDIT -->",
    "",
    "# Cardbound: The Folded Atlas — Epiphany Ledger",
    "",
    `- **Total Rooms:** ${judged.length} (${clean.length} clean / ${held.length} quarantined)`,
    "",
    "| Numeral | Title | Sheet/Sanctuary | Companions | Mechanics | Par | States | Dead Ends | Epiphany / Core Idea | Status |",
    "| --- | --- | --- | --- | --- | --- | ---: | ---: | --- | --- |",
  ];
  for (const room of [...judged].sort((a, b) => a.slot - b.slot)) {
    const src = sourceBySlot.get(room.slot);
    const draft = readRoom(fileBySlot.get(room.slot));
    const cast = [...new Set(draft.things.filter((t) => t.kind <= 2).map((t) => t.kind))].sort().map((k) => COMPANION_NAMES[k]).join(", ") || "Vesper";
    const sheet = src ? (src.sheet === 1 ? "Reverse" : "Obverse") : "Obverse";
    const region = src ? `${sheet} / ${src.sanctuary ?? LAND_NAMES[src.star?.land ?? 0] ?? "Atlas"}` : BUILTIN_REGION(room.slot);
    const mech = Object.entries(room.laws).map(([law, { is }]) => (is === "REQUIRED" ? law : `${law}(${is.toLowerCase()})`)).join(", ") || "none";
    const parStr = room.secret ? `${room.par} (Obelisk ${room.secret})` : `${room.par}`;
    const pct = room.states ? ((room.dead / room.states) * 100).toFixed(1) : "0.0";
    const deadStr = `${room.dead} (${pct}%)`;
    const epiphany = src?.epiphany ?? src?.idea ?? room.trace?.story ?? "Built-in room";
    const defectCodes = Object.keys(room.defects);
    const status = defectCodes.length ? `QUARANTINED (${defectCodes.join(", ")})` : "CLEAN";
    lines.push(`| ${room.numeral} | ${escapeCell(room.title)} | ${escapeCell(region)} | ${escapeCell(cast)} | ${escapeCell(mech)} | ${parStr} | ${room.states} | ${deadStr} | ${escapeCell(epiphany)} | ${status} |`);
  }
  lines.push("");
  writeFileSync(at("EPIPHANY_LEDGER.md"), lines.join("\n"));
  console.log(`Wrote EPIPHANY_LEDGER.md (${judged.length} rooms: ${clean.length} clean / ${held.length} quarantined)`);
}

if (!ledgerOnly) {
// ---- The Par of every room ----

// What the referee found, by slot, for the game to praise by. A slot without a room, or a room without a Par, would shift or blank whatever comes after it.
if (args.includes("--all")) {
  const pars = Array.from({ length: Math.max(...bySlot.keys()) + 1 }, (_, slot) => bySlot.get(slot)?.par);
  const gap = pars.findIndex((par) => !Number.isInteger(par) || par < 1);
  if (gap >= 0) fail(`Slot ${gap} has no Par: the slots have to run from 0 to ${pars.length - 1} without a gap`);
  const text = `// Made by tools/build_pack.mjs --all, and not to be changed by hand.

/** The fewest moves for each room of the Atlas, by its slot, as \`folded_referee_deepen\` in cardbound.wasm finds them. A room that is not here has no par to beat. */
export const ROOM_PARS = Object.freeze([${pars.join(", ")}]);
`;
  if (check) {
    let there = "";
    try { there = readFileSync(at("web/packs/pars.js"), "utf8").replaceAll("\r\n", "\n"); } catch { /* Not there at all. */ }
    if (there !== text) fail("web/packs/pars.js is not what the referee says: run tools/build_pack.mjs --all");
  } else {
    writeFileSync(at("web/packs/pars.js"), text);
  }
  console.log(`pars.js: ${pars.length} Pars, slots 0 to ${pars.length - 1}`);
}

// ---- The packs ----

for (const name of targetsNames) {
  const rooms = drawings[name].map((source) => {
    const { file, slot } = source, { par, secret, states, dead, laws } = bySlot.get(slot);
    if ((file[4] === 3) !== (secret > 0)) fail(`${source.numeral} "${source.title}" has an Obelisk that nobody can come to`);
    if (source.epiphany !== undefined && (typeof source.epiphany !== "string" || !source.epiphany.trim())) fail(`${source.numeral} "${source.title}" has an empty epiphany field`);
    for (const law of source.ablations ?? []) {
      if (law === "fold_order") {
        if (laws.fold_order?.star !== "REQUIRED") fail(`${source.numeral} "${source.title}" claimed ablation "fold_order" is NOT strictly required`);
        continue;
      }
      if (!LAW_BITS[law]) fail(`${source.numeral} "${source.title}" declares unknown ablation law "${law}"`);
      // The finer laws, such as dredging, are only looked into where they are claimed.
      const star = laws[law] ? laws[law].star === "REQUIRED" : ask(own, file, (ALL_LAWS_MASK ^ LAW_BITS[law]) >>> 0).status === UNSOLVABLE;
      if (!star) fail(`${source.numeral} "${source.title}" claimed ablation "${law}" is NOT strictly required`);
    }
    const code = new TextDecoder().decode(new Uint8Array(blood.memory.buffer, out, blood.folded_write_code(...give(file), out, ROOM)).slice());
    if (code !== Buffer.from(file).toString("base64url")) fail(`${source.numeral} has another code in Blood than here`);
    const needs = Object.entries(laws).filter(([, { is }]) => is === "REQUIRED").map(([law]) => law);
    return { ...source, file, code, par, secret, states, dead, needs };
  });

  const pack = writePack(PACK_TITLES[name] ?? name, rooms, rooms.filter(({ star }) => star).map(({ star, slot, sheet = 0 }) => ({ ...star, slot, sheet: star.sheet ?? sheet })));
  const fault = blood.folded_pack_fault(...give(pack));
  if (fault) fail(`Blood refuses the pack: fault ${fault & 255}, in room or star ${fault >> 8}`);

  const lines = Buffer.from(pack).toString("base64url").match(/.{1,120}/g);
  const proof = `/// Made by tools/build_pack.mjs from worlds/${name}/, and not to be changed by hand: the bytes of web/packs/${name}.foldpack as they are shipped, for the
/// proofs in \`pack_tests.blood\`. **This file gives the puzzles away.**
namespace cardbound.folded

/// In pieces of 90 bytes, as no code may be longer than that of a room.
const ${name.toUpperCase()}: [str; ${lines.length}] = [
${lines.map((line) => `    "${line}",`).join("\n")}
]

fn ${name}() -> Vec<u8> {
    let out: Vec<u8> = []
    for line in ${name.toUpperCase()} {
        let letters: Vec<u8> = []
        for i in 0..line.len() { letters.push(line.byte(i)) }
        let .Some(piece) = from_code(letters) else {
            assert false
            return []
        }
        for byte in piece { out.push(byte) }
    }
    out
}
`;

  if (!check) console.table(Object.fromEntries(rooms.map(({ numeral, title, front, par, secret, states, dead, file, code, needs }) => [
    numeral,
    {
      title,
      size: `${front[0].length}x${front.length}`,
      par,
      "secret par": secret || "",
      states,
      "dead ends": dead,
      needs: needs.join(",") || "-",
      bytes: file.length,
      "code letters": code.length,
    },
  ])));
  if (!check) console.log(`${name}.foldpack: ${pack.length} bytes, ${rooms.length} rooms, ${(pack.length / rooms.length).toFixed(1)} bytes a room`);

  const targets = [[`web/packs/${name}.foldpack`, Buffer.from(pack)], [`core/${name}_tests.blood`, Buffer.from(proof)]];
  for (const [path, bytes] of targets) {
    if (check) {
      let there = null;
      try { there = readFileSync(at(path)); } catch { /* Not there at all. */ }
      // Git may have changed how the lines of the text end.
      const same = there && (path.endsWith(".blood") ? there.toString().replaceAll("\r\n", "\n") === bytes.toString() : there.equals(bytes));
      if (!same) fail(`${path} is not what the drawings say: run tools/build_pack.mjs ${name}`);
    } else {
      writeFileSync(at(path), bytes);
    }
  }
  if (!noTests) execFileSync("blood", ["test", "-k", (PACK_TITLES[name] ?? name).replace("Constellation ", "")], { cwd: at("core"), stdio: "inherit" });
}
}

console.log(`${clean.length} clean / ${held.length} quarantined for Recovery Pass 2-3`);
if (strict && held.length) fail(`--strict: ${held.map(({ numeral }) => numeral).join(", ")} still in quarantine`);
