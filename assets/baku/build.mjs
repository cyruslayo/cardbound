// Rebuilds every miniature from its Baku source, checks it, and puts it in web/assets/.
//
//   node assets/baku/build.mjs                     all of them, at once
//   node assets/baku/build.mjs skiff moon_prop     only these
//   node assets/baku/build.mjs --sheet             also renders contact sheets into assets/baku/sheets/ (slow, on the CPU)
//
// Needs Baku 0.7.5. It looks for ba in %BAKU_BA%, then in ~/.local/baku, then in %LOCALAPPDATA%\baku.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { inspect } from "./verify.mjs";

const VERSION = "0.7.5", ASSETS = ["cartographer", "skiff", "lantern_prop", "moon_prop", "wraith", "key_prop", "arch_kit", "observatory_props", "atlas_props", "mason", "citadel_kit", "canyon_kit", "archipelago_kit", "shoals_kit", "torus_props", "sanctuary_pavilion", "secret_obelisk", "mending_props", "citadel_env", "hall4_env", "tide_env", "canyon_env", "mirror_env", "cairn_env", "spine_env", "torus_vistas"], MOST_TRIANGLES = 4000;
/** Tighter limits for what is new since the first four. Each piece of the arch kit is repeated all over a card, so it has a limit of its own, as have the island kits. */
const LIMITS = { cartographer: 3000, wraith: 3000, key_prop: 450, observatory_props: 2000, atlas_props: 2800, mason: 3000, citadel_kit: 2400, canyon_kit: 2400, archipelago_kit: 2400, shoals_kit: 2400, torus_props: 2200, sanctuary_pavilion: 650, secret_obelisk: 380, mending_props: 450, citadel_env: 5200, hall4_env: 5200, tide_env: 5200, canyon_env: 5200, mirror_env: 4800, cairn_env: 4600, spine_env: 5400, torus_vistas: 3800 };
/** The most triangles in one piece of a kit. */
const MOST_IN_A_PIECE = { arch_kit: 320, citadel_kit: 280, canyon_kit: 280, archipelago_kit: 280, shoals_kit: 280 };
const here = dirname(fileURLToPath(import.meta.url)), web = join(here, "../../web/assets"), run = promisify(execFile);
const ba = [process.env.BAKU_BA, join(homedir(), ".local/baku/current/bin/ba.exe"), join(process.env.LOCALAPPDATA ?? "", "baku/current/bin/ba.exe")].find((path) => path && existsSync(path));
if (!ba) throw new Error(`Baku ${VERSION} was not found. See cardbound/BAKU_NOTES.md, or set BAKU_BA to ba.exe.`);
const { stdout: about } = await run(ba, ["--version"]);
if (!about.startsWith(`ba ${VERSION} `)) throw new Error(`Baku ${VERSION} is needed, but ${ba} is "${about.trim()}"`);

const asked = process.argv.slice(2).filter((word) => !word.startsWith("--")), sheets = process.argv.includes("--sheet");
for (const name of asked) if (!ASSETS.includes(name)) throw new Error(`There is no ${name}. The assets are ${ASSETS.join(", ")}.`);
mkdirSync(web, { recursive: true });
if (sheets) mkdirSync(join(here, "sheets"), { recursive: true });
// Files only move into place once all of them are good. The folder is inside web's parent, so that moving is a rename.
const work = mkdtempSync(join(here, ".build-"));

async function build(name) {
  // A session of its own, so that they run side by side and never touch one that somebody is using.
  const session = `cardbound-${name}-${process.pid}`, path = join(work, `${name}.glb`);
  const params = { path, ...(sheets && { sheet: join(here, "sheets", `${name}.png`) }) };
  try {
    const { stdout } = await run(ba, ["--session", session, "script", join(here, `${name}.js`), "--root", work, "--params", JSON.stringify(params)], { maxBuffer: 1 << 26 });
    const reply = JSON.parse(stdout), seen = inspect(path);
    if (seen.triangles !== reply.result.triangles) throw new Error(`Baku counted ${reply.result.triangles} triangles, but the file has ${seen.triangles}`);
    const most = LIMITS[name] ?? MOST_TRIANGLES;
    if (seen.triangles > most) throw new Error(`${seen.triangles} triangles is over ${most}`);
    if (MOST_IN_A_PIECE[name]) {
      const heavy = Object.entries(seen.parts).filter(([, count]) => count > MOST_IN_A_PIECE[name]).map(([piece, count]) => `${piece} has ${count}`);
      if (heavy.length) throw new Error(`over ${MOST_IN_A_PIECE[name]} triangles in a piece: ${heavy.join(", ")}`);
    }
    if (seen.faults.length) throw new Error(seen.faults.join("; "));
    return { name, path, seen };
  } catch (error) {
    throw new Error(`${name}: ${error.stdout || error.message}`);
  } finally {
    await run(ba, ["--session", session, "session.shutdown"]).catch((error) => console.warn(`${name}: the Baku session did not close: ${error.message}`));
  }
}

try {
  // Waits for all of them, even if one fails, so that every session is closed.
  const done = await Promise.allSettled((asked.length ? asked : ASSETS).map(build)), failed = done.filter(({ reason }) => reason);
  if (failed.length) throw new Error(failed.map(({ reason }) => reason.message).join("\n"));
  const built = done.map(({ value }) => value);
  for (const { name, path } of built) renameSync(path, join(web, `${name}.glb`));
  console.table(Object.fromEntries(built.map(({ name, seen }) => [name, seen.row])));
} finally {
  rmSync(work, { recursive: true, force: true });
}
