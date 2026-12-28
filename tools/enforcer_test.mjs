// Proves that tools/enforcer.mjs can not be talked round: puts bad rooms before the real tools/build_pack.mjs, in copies of the project that are thrown away.
//
//   node tools/enforcer_test.mjs

import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fromDrawing, writeRoom } from "../web/fold_file.js";

const root = fileURLToPath(new URL("../", import.meta.url)), bench = mkdtempSync(join(tmpdir(), "enforcer-"));
const read = (path) => JSON.parse(readFileSync(path, "utf8")), write = (path, data) => writeFileSync(path, JSON.stringify(data));
const find = (home, slot) => {
  for (const pack of readdirSync(join(home, "worlds"))) for (const name of readdirSync(join(home, "worlds", pack))) if (name.startsWith(String(slot + 1).padStart(2, "0"))) return join(home, "worlds", pack, name);
  throw new Error(`No drawing for slot ${slot}`);
};
const boardOf = (room) => createHash("sha256").update(writeRoom(fromDrawing(room))).digest("hex").slice(0, 16);
const redraw = (slot, change) => (home) => { const path = find(home, slot); write(path, change(read(path), home)); };
const reledger = (change) => (home) => { const path = join(home, "tools/quarantine.json"), ledger = read(path); change(ledger.rooms, home); write(path, ledger); };
/** Two columns of nothing at the side, one of which folds over the other. */
const fakeFold = (room) => ({ ...room, front: room.front.map((row) => `${row}__`), lands: Array.isArray(room.lands) ? room.lands.map((row) => `${row}11`) : room.lands, fold: { side: "right", back: room.front.map(() => "_"), lands: 1 } });
/** Quarantine room XV with a synthetic unused fold flap, matching its exact board hash and defect. */
const holdFakeXV = (home) => {
  const path = find(home, 14), bad = fakeFold(read(path));
  write(path, bad);
  reledger((rooms) => { rooms.XV = { title: bad.title, board: boardOf(bad), defects: { UNUSED_MECHANIC: ["fold"] } }; })(home);
  execFileSync(process.execPath, [join(home, "tools/build_pack.mjs"), "constellation_01", "--no-tests"], { stdio: "ignore" });
};

const TRIALS = [
  ["all is clean and zero quarantined", [], ["--all", "--check"], 0, /^69 clean \/ 0 quarantined/m],
  ["--strict passes when quarantine is empty", [], ["--all", "--strict"], 0, /^69 clean \/ 0 quarantined/m],
  ["--strict fails while there is a synthetic quarantine", [holdFakeXV], ["--all", "--strict"], 1, /--strict: XV still in quarantine/],
  ["a flap that does nothing", [redraw(14, fakeFold)], ["--all", "--check"], 1, /XV "Crossed Spectrum" fails: UNUSED_MECHANIC \(fold\)/],
  ["the same, sworn to in the drawing", [redraw(14, (room) => ({ ...fakeFold(room), ablations: ["fold"] }))], ["--all", "--check"], 1, /XV .* fails: UNUSED_MECHANIC \(fold\)/],
  ["the same, when it is built and not only checked", [redraw(14, fakeFold)], ["constellation_01", "--no-tests"], 1, /XV .* fails: UNUSED_MECHANIC \(fold\)[^]*Nothing was written/],
  ["ablations dropped from a drawing", [redraw(32, ({ ablations, front, lands, ...room }) => ({ ...room, front: front.map((r, i) => (i === 4 ? "..oR>>~@__" : r)), lands: lands.map((r) => r) }))], ["--all", "--check"], 1, /XXXIII .* fails: UNUSED_MECHANIC/],
  ["an ablation that is not true", [redraw(14, (room) => ({ ...room, ablations: ["silver"] }))], ["--all", "--check"], 1, /claimed ablation "silver" is NOT strictly required/],
  ["a flap that erases the exit", [redraw(14, (room) => ({ ...room, front: room.front.map((r) => `${r}__`), lands: Array.isArray(room.lands) ? room.lands.map((r) => `${r}11`) : room.lands, fold: { side: "right", back: room.front.map(() => "____"), lands: 1 } }))], ["--all", "--check"], 1, /XV .* fails: .*EXIT_ERASED_BY_FOLD/],
  ["a copy of an earlier room", [(home) => redraw(28, (room) => ({ ...read(find(home, 14)), numeral: room.numeral, slot: room.slot, title: "Quite New", star: room.star }))(home)], ["--all", "--check"], 1, /XXIX "Quite New" fails: CLONE_GROUP \(XV\)/],
  ["a sound room in quarantine", [reledger((rooms, home) => { const room = read(find(home, 14)); rooms.XV = { title: room.title, board: boardOf(room), defects: { UNUSED_MECHANIC: ["gold"] } }; })], ["--all", "--check"], 1, /XV .* is mended: take it out of tools\/quarantine\.json/],
  ["another bad board in a quarantined slot", [holdFakeXV, redraw(14, (room) => ({ ...room, title: "Swapped" }))], ["--all", "--check"], 1, /XV "Swapped" is not the board that was put in quarantine/],
  ["a defect left out of the ledger", [holdFakeXV, reledger((rooms) => { delete rooms.XV.defects.UNUSED_MECHANIC; })], ["--all", "--check"], 1, /XV .* has other defects than the ledger says/],
  ["dead ends without a word as to why", [redraw(44, ({ dead_end_note, ...room }) => room)], ["--all", "--check"], 1, /XLV .* fails: DEAD_END_CAP \(\d+ and only 0 signed for\)/],
];

const only = process.argv[2], trials = TRIALS.filter(([name]) => !only || name.includes(only));
let failed = 0;
const trial = async ([name, changes, args, exit, says], index) => {
  const home = join(bench, String(index));
  for (const path of ["tools", "worlds", "web/packs", "web/fold_file.js", "web/cardbound.wasm"]) cpSync(join(root, path), join(home, path), { recursive: true });
  for (const pack of readdirSync(join(root, "worlds"))) cpSync(join(root, `core/${pack}_tests.blood`), join(home, `core/${pack}_tests.blood`));
  for (const change of changes) change(home);
  const [code, said] = await new Promise((done) => execFile(process.execPath, [join(home, "tools/build_pack.mjs"), ...args], (error, out, err) => done([error?.code ?? 0, out + err])));
  const good = code === exit && says.test(said);
  if (!good) failed++;
  console.log(`${good ? "ok  " : "FAIL"} ${name}${good ? "" : `\n     exit ${code}, and it said:\n${said}`}`);
};
try {
  // Each trial has threads of its own already, so only a few go at a time.
  const queue = trials.map((one, i) => [one, i]);
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await trial(...queue.shift()); }));
} finally { rmSync(bench, { recursive: true, force: true }); }
console.log(`${trials.length - failed} of ${trials.length} hold`);
process.exitCode = failed ? 1 : 0;
