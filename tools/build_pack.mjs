// Builds a constellation: reads the drawings in worlds/<name>/, has Blood's own referee judge each room (up to 200,000 states),
// proves every declared mechanic ablation via Blood's law-switch referee, and writes web/packs/<name>.foldpack.
// Beside it goes core/<name>_tests.blood, the very bytes of the pack as text, so that `blood test` proves what is shipped and the game does not have to
// carry it.
//
//   node tools/build_pack.mjs                    build constellation_01, then prove it with `blood test`
//   node tools/build_pack.mjs constellation_02   the same for another one
//   node tools/build_pack.mjs --all --check      check every pack in web/packs/manifest.js without writing anything
//   node tools/build_pack.mjs --check            write nothing, and fail if what is there is not what the drawings say
//   node tools/build_pack.mjs --no-tests         leave out `blood test`
//
// Build web/cardbound.wasm first, as the referee is in there. No room is ever made up or altered here: one that is not flawless stops the build.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ALL_LAWS_MASK, LAW_BITS, fromDrawing, writePack, writeRoom } from "../web/fold_file.js";
import { PACK_MANIFEST, PACK_TITLES } from "../web/packs/manifest.js";

const args = process.argv.slice(2);
const check = args.includes("--check");
const all = args.includes("--all");
const noTests = args.includes("--no-tests");
const targetsNames = all ? PACK_MANIFEST.map((p) => p.id) : [args.find((arg) => !arg.startsWith("--")) ?? "constellation_01"];
const root = new URL("../", import.meta.url), at = (path) => fileURLToPath(new URL(path, root));
const UNSOLVABLE = 1, VERIFIED = 2, DEEP_STATES = 200000, ROOM = 65536;

const blood = (await WebAssembly.instantiate(readFileSync(at("web/cardbound.wasm")), {})).instance.exports;
blood.__wasm_call_ctors?.();
const into = blood.blood_alloc(ROOM, 16) >>> 0, out = blood.blood_alloc(ROOM, 16) >>> 0;
const give = (bytes) => { new Uint8Array(blood.memory.buffer, into, bytes.length).set(bytes); return [into, bytes.length]; };
const fail = (why) => { console.error(`\n${why}. Nothing was written.`); process.exit(1); };

for (const name of targetsNames) {
  const sources = readdirSync(at(`worlds/${name}`))
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => JSON.parse(readFileSync(at(`worlds/${name}/${file}`), "utf8")));

  const rooms = sources.map((source) => {
    const file = writeRoom(fromDrawing(source));
    if (!blood.folded_referee_deepen(...give(file), DEEP_STATES, out, 8)) fail("The referee did not answer");
    const [status, fault, par, states, dead, restless, cell, secret] = new Uint32Array(blood.memory.buffer, out, 8);
    const allowedDead = Number.isInteger(source.allowed_dead_ends) && source.allowed_dead_ends >= 0 ? source.allowed_dead_ends : 0;
    if (allowedDead > 0 && (!source.dead_end_note || !String(source.dead_end_note).trim())) {
      fail(`${source.numeral} "${source.title}" declares allowed_dead_ends=${allowedDead} without a dead_end_note`);
    }
    if (status !== VERIFIED || dead > allowedDead || restless) {
      fail(`${source.numeral} "${source.title}" is not flawless: verdict ${status}, fault ${fault} at cell ${cell}, ${dead} dead ends (allowed ${allowedDead}), restless ${restless}`);
    }
    if ((file[4] === 3) !== (secret > 0)) fail(`${source.numeral} "${source.title}" has an Obelisk that nobody can come to`);
    if (source.epiphany !== undefined && (typeof source.epiphany !== "string" || !source.epiphany.trim())) {
      fail(`${source.numeral} "${source.title}" has an empty epiphany field`);
    }
    const ablationResults = [];
    if (Array.isArray(source.ablations) && source.ablations.length > 0) {
      if (typeof blood.folded_referee_verify_laws !== "function") {
        fail(`cardbound.wasm does not export folded_referee_verify_laws; rebuild core first`);
      }
      for (const law of source.ablations) {
        const bit = LAW_BITS[law];
        if (!bit) fail(`${source.numeral} "${source.title}" declares unknown ablation law "${law}"`);
        const mask = (ALL_LAWS_MASK ^ bit) >>> 0;
        if (!blood.folded_referee_verify_laws(...give(file), DEEP_STATES, mask, out, 8)) fail(`Law referee did not answer for ${source.numeral} without ${law}`);
        const [abStatus, , abPar, abStates] = new Uint32Array(blood.memory.buffer, out, 8);
        if (abStatus !== UNSOLVABLE) {
          fail(`${source.numeral} "${source.title}" claimed ablation "${law}" is NOT strictly required (status ${abStatus}, par ${abPar}, states ${abStates})`);
        }
        ablationResults.push(law);
      }
    }
    const code = new TextDecoder().decode(new Uint8Array(blood.memory.buffer, out, blood.folded_write_code(...give(file), out, ROOM)).slice());
    if (code !== Buffer.from(file).toString("base64url")) fail(`${source.numeral} has another code in Blood than here`);
    return { ...source, file, code, par, secret, states, dead, ablationResults };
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

  console.table(Object.fromEntries(rooms.map(({ numeral, title, front, par, secret, states, dead, file, code, ablationResults }) => [
    numeral,
    {
      title,
      size: `${front[0].length}x${front.length}`,
      par,
      "secret par": secret || "",
      states,
      "dead ends": dead,
      ablations: ablationResults.join(",") || "-",
      bytes: file.length,
      "code letters": code.length,
    },
  ])));
  console.log(`${name}.foldpack: ${pack.length} bytes, ${rooms.length} rooms, ${(pack.length / rooms.length).toFixed(1)} bytes a room`);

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
