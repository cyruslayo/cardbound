# Cardbound toolchain notes

Verified on 2026-12-25. Everything here was run on this machine unless it is marked
**documented, not tested**. Blood is pre-alpha with no backward compatibility before 1.0:
re-verify this file after any compiler upgrade.

## Environment

Building on **native Windows, not WSL2**. Blood calls its Windows support experimental.

| Tool | Version / location |
| --- | --- |
| Windows | 11 Pro 10.0.26100, x64, CPU with AVX2 (required) |
| Blood | `blood 0.0.22 (#bf91a928, store vintage #97d9c993)`, in `%LOCALAPPDATA%\Programs\Blood` (on user PATH) |
| Clang | 23.1.7, in `C:\Program Files\LLVM\bin` (**not** on PATH; Blood finds it there) |
| wasm-ld | LLD 23.1.7, same folder (**not** on PATH; Blood finds it there) |
| VS Build Tools 2022 | 17.14, SDK 10.0.26100.0 (needed for native code; native `blood test` works, a Windows `.exe` build was not tested) |
| Node / Python / Git | 22.19.0 / 3.14.3 / 2.53.0 |

WSL2 exists but holds only `podman-machine-default`. It is not used.

## Compile command

Run from `cardbound/core`:

```powershell
blood build cardbound --emit cdylib --target wasm32-unknown-unknown -o ../web/cardbound.wasm
```

`cardbound` is the package name from `package.blood`, not a file. Before building: `blood check`,
`blood lint` and `blood test`. The Act Four (Suit IX) module is 198,600 bytes; Act Three Part 3 (Suit VIII) was
147,612; Part 2 (Suit VII) was 130,937; Part 1 (Suit VI) was 116,021. Acts One and Two shared one of 99,165.

## Tests

`blood test` **works natively on Windows**, from `cardbound/core`. All 246 test runs pass on the default
engine (which is `native`). `--engine vm` also works but took over a minute for Checkpoint 2's 14 tests,
and has not been run since, so use the default. Unchanged tests are reported as `cached`. Tests go in `*_tests.blood` and are left out of the build. A test that takes
`(seed: u64)` runs 8 times, with seeds 0 to 7. One test may take 30 seconds, also when the PC is busy, so the proofs of the
largest spreads are split into parts. The whole suite takes four to five minutes when nothing is cached.

### `blood verify`

There is no `blood verify` command in 0.0.22 (`unknown command 'verify'`) and no `verify` guide topic. What
exists is a library, `pkg/verify`, described in `blood guide testing`: property tests with shrinking, and
exhaustive model checking of a `Model<S, A>` (`init`, `actions`, `step`, `check`) through
`verify.spec(...)` and drivers such as `explore` and `liveness`. A package opts in with
`test_deps: [Dep { name: "verify", source: .Blood }]`, and it runs inside ordinary `blood test` blocks. All
of this is **documented, not tested**. Cards are proven by our own solver, `core/solver.blood`.

## Run in a browser

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory C:\castalia\maze\cardbound\web
```

Open http://127.0.0.1:8000/ and stop the server with Ctrl+C.

## Exporting a function

Smallest example (this was Checkpoint 1's `add.blood`, since removed):

```blood
namespace cardbound

@export("add")
pub fn add(a: i32, b: i32) -> i32 { a + b }
```

Every exported name must also be listed in `core/package.blood` (documented; leaving one out was not tested):

```blood
Package {
    name: "cardbound"
    version: "0.1.0"
    toolchain: "0.0.22"
    caps: []
    ffi: Ffi { symbols: ["add"] }
}
```

- `symbols` takes exact names or a trailing `*` (documented; the `*` form was not tested).
- Exported functions must be non-generic and have no `fails` (documented, not tested).
- Last expression is the return value; no `return` or `;` needed.

## Linear memory

Tested in a throwaway module, not in `core/`. A slice parameter becomes two JS arguments,
`(pointer, length)`:

```blood
@export("sum_bytes")
pub fn sum_bytes(data: [u8]) -> u32 {
    let total: u32 = 0
    for b in data { total += b.to_u32() }
    total
}

@export("fill_bytes")
pub fn fill_bytes(mut out: [u8], value: u8) -> u32 {
    for i in 0..out.len() { out[i] = value }
    out.len().to_u32()
}
```

```js
const e = instance.exports;
const p = e.blood_alloc(4, 16) >>> 0;                    // (bytes, align); 0 means failure
new Uint8Array(e.memory.buffer, p, 4).set([1, 2, 3, 250]);
e.sum_bytes(p, 4) >>> 0;                                 // 256
e.fill_bytes(p, 4, 7);                                   // memory is now 7, 7, 7, 7
e.blood_free(p, 4);                                      // (pointer, bytes)
```

Documented, not tested (`blood guide ffi`):

- Exports cannot return slices. Return a pointer plus a `mut u32` length, or pack both in a `u64`.
- Recreate JS typed-array views after memory grows; old views stop working.
- `mut` slices passed to one call must not overlap.

## State that lasts between calls

**There are no mutable globals.** Both forms were tried and refused:

- `let counter: u32 = 0` at the top level: `syntax_error: a top-level value is a `const``
- Changing a top-level `const`: `invalid_place`

Instead, put the state in a `std.hot` box. Blood owns it and JS holds an opaque `u64` handle. This is
what Blood's own browser UI does (`tools/ui-preview/frame.blood`).

```blood
@export("init")
pub fn init(handle: u64) -> u64 { std.hot.box_new<Game>(Game.new(0)) }

@export("tick")
pub fn tick(handle: u64, dt_ms: f32) -> bool {
    let .Some(game) = std.hot.try_box_take<Game>(handle) else { return false }
    defer { std.hot.box_put<Game>(handle, move game) }
    game.motion.tick(dt_ms)
    true
}
```

(`init` is shortened. The real one in `core/api.blood` also resets an existing handle.)

- The handle is a `BigInt` in JS. Pass it back unchanged; `init(0n)` creates a game.
- An invalid handle gives `.None`, not a trap. Two handles stay independent.
- 200,000 input + tick + read calls did not grow memory.

## `mut out: [f32]` works as an export parameter

No byte encoding is needed. **The length JS passes is in elements, not bytes:**

```js
const p = e.blood_alloc(30 * 4, 16) >>> 0;                // bytes
e.read_render_state(game, p, 30);                        // 30 floats
const s = new Float32Array(e.memory.buffer, p, 30);      // make a new view every frame
```

## Card API

| Export | Meaning |
| --- | --- |
| `init(handle) -> handle` | `0n` creates a game on card 0; an existing handle restarts its card with no animation |
| `card_count() -> count` | 48: single cards 0 to 23, spreads 24 to 29, then single cards 30 to 47 |
| `card_suit(card_id) -> suit` | 1 The Inked Suit (ids 0 to 5), 2 The Gilded Suit (ids 6 to 11), 3 The Creased Suit (ids 12 to 17), 4 The Glass Suit (ids 18 to 23), 5 The Sovereign Spread (ids 24 to 29), 6 The Lantern Realm (ids 30 to 35), 7 The Tidal Realm (ids 36 to 41), 8 The Looking-Glass Realm (ids 42 to 47), or 0 for an invalid id |
| `card_crease(card_id) -> crease` | 0 none (also for an invalid id), 1 left flap, 2 right flap |
| `card_has_glass(card_id) -> flag` | 1 if the card comes with the amber glass, or 0 (also for an invalid id) |
| `card_has_lantern(card_id) -> flag` | 1 if the card has the brass lantern beside it, or 0 (also for an invalid id) |
| `card_par(card_id) -> moves` | The solver-checked par, or 0 for an invalid id |
| `read_card_title(card_id, ptr, len) -> bytes` | Writes the title as UTF-8; returns 0 on failure |
| `load_card(handle, card_id) -> ok` | Deals a card fresh; returns 1, or 0 (and changes nothing) for an invalid handle or id |
| `take_events(handle) -> bits` | Returns and clears the events since the last call |
| `input(handle, action) -> bool` | 1 up, 2 right, 3 down, 4 left (on screen), 5 undo, 6 animated reset, 7 fold or unfold, 8 lay or lift the glass, 9 give the move to the other traveller. On a spread, 7 to 9 do nothing, 10 to 12 turn card 0 to 2 by hand, and 20 to 22 slide it (or swap a pair) |
| `tick(handle, dt_ms) -> bool` | Advances the easing; `dt_ms` is limited to 0 to 50 |
| `read_card_layout(handle, ptr, 250) -> count` | Writes the current card's 250 bytes, once per `load_card`; returns 0 on failure or for a spread |
| `read_render_state(handle, ptr, 30) -> count` | Writes 30 floats; returns 0 on failure or for a spread |
| `read_lantern_state(handle, ptr, 272) -> count` | Writes 272 floats (see Lantern); all zero on a single card without a lantern; returns 0 on failure or for a spread |
| `read_tidal_state(handle, ptr, 7) -> count` | Writes 7 floats (see Tides); all zero on a single card without the tide; returns 0 on failure or for a spread |
| `read_looking_glass_state(handle, ptr, 18) -> count` | Writes 18 floats (see Looking-Glass); returns 0 on failure or for a spread |
| `flip_progress(handle) -> f32` | 0 to 1 through a flip or a deal, otherwise 0. The face changes at 0.5. Flip scale x alone can not tell the two halves of a flip apart. Drawing only; no rule reads it |
| `spread_info(card_id, ptr, 6) -> count` | Writes cards, columns, rows, needs a key, plates, and the distance between card centres in rooms; returns 0 for a single card |
| `read_spread_layout(card_id, card, ptr, 250) -> count` | Writes one card of a spread, in the same format as `read_card_layout` |
| `read_spread_state(handle, ptr, 63) -> count` | Writes 63 floats; returns 0 on failure or for a single card |

Layout: 200 edges, `((face * 5 + row) * 5 + col) * 4 + dir`, then 50 tiles,
`(face * 5 + row) * 5 + col`. Codes are in `core/level.blood`.

Floats: 0 displayed face, 1 displayed angle (radians), 2 flip scale x, 3 lift, 4 logical face,
5 logical rot, 6 pawn col, 7 pawn row, 8 bump x, 9 bump y, 10 moves, 11 can undo, 12 won, 13 gate rot,
14 bead count, 15 to 17 first bead's face, col and row, 18 to 20 the second's (zeros if missing),
21 plates total, 22 plates weighted, 23 Gilded Doors open. 22 and 23 follow the beads as displayed: a bead
that is still rolling weighs nothing, so a door opens on screen when the bead lands.
24 fold progress (0 flat to 1 folded), 25 logical folded, 26 and 27 the layout room (0 to 49) of the plate each
bead rests on, or -1. 28 glass progress (0 away to 1 lying on the card), 29 logical glass on.

Events: 1 step, 2 bump, 4 spin, 8 flip, 16 gate unlocked, 32 undo, 64 win, 128 bead rolled,
256 Gilded Doors latched or unlatched, 512 folded or unfolded, 1024 glass laid or lifted,
2048 key picked up, 4096 card slid or two swapped, 8192 mist parted, 16384 Umbral Doors latched or unlatched, 32768 splash,
65536 the skiff drifted,
131072 something went through a portal, 262144 the other traveller has the move. Tapping open water gives 2 + 32768 and costs nothing. A fold or glass move
counts as a move but does not set step; a refused fold gives only 2 and costs nothing. Undo gives only 32, even if beads roll back. Every accepted walk sets step, so a
move onto a pinhole gives step + flip. They are emitted at the input, before the animation plays, so
`web/audio.js` delays the later sounds to match.

Logic changes at once and the picture catches up. So draw gates with **gate rot**, which matches the
displayed face, not logical rot, which may already belong to the other face.

## Beads

- Beads settle at the end of every accepted move, on both faces, down the screen. Nothing else moves them. The skiff drifts in
  the same passes (see Tides).
- A Pinhole with a bead resting on its far side is blocked, because the pawn may not enter a bead's room.
- Solver states are keyed by pawn room, rotation, both beads, the skiff, the fold and the glass, with the two beads sorted.

## Folding

All of it is in `core/folding.blood`.

- **Pieces are stored by the place they are seen at** (face, column, row). Folding never moves a piece; it only
  changes which paper lies there. `visible_cell` answers that for one place.
- The flap is two columns wide, and lands on the next two columns of the front. Folding is refused while the pawn, a
  bead or the skiff is on the flap (either face) or where it lands. Unfolding is refused while one stands on the folded flap.
- The outer border is solid, except for notches on the back along the flap's tip. They lead nowhere until folded.
  An edge between two pieces of paper is crossed only if both sides allow it.
- While folded, a Pinhole on the flap or under it does nothing.
- Beads settle after each fold, so one on the back can start rolling when the flap opens.
- `web/gl_scene.js` draws the flap as its own piece, turning on a hinge along the crease.

## Glass

The rules are in `core/glass.blood`, and `Level.way` in `core/folding.blood` applies them.

- Amber ink (edge code 4) is a wall until the glass covers it. Moon ink (5) is a wall only while it does.
  `read_ink` turns both into a plain wall or gap, so no other rule has to know about them.
- The glass covers only the active face. Beads on the hidden face always read the ink without it. On a folded
  card it covers the flap too, and both sides of the seam are read through it.
- Laying or lifting it is never refused. Beads settle straight afterwards.
- It seals Pinholes as they are entered. Lifting it while standing on one does nothing.
- Folding is refused while it is down, so it is never on the card during a fold or a flip.
- `Level.explore(Allowed { ... })` solves a card with one kind of move forbidden, such as crossing a sealed
  Pinhole. That proves a card needs a particular interaction, which removing a whole mechanic does not.

## Spreads

Suit V runs beside the single-card engine and shares only `Level`, the artwork. The rules are in
`core/spread.blood`, the solver in `spread_solver.blood`, the animation in `spread_motion.blood`, one play in
`spread_game.blood` and the puzzles in `spreads.blood`. A handle holds a `Session` with one game of each kind.

- Slots are numbered `y * 2 + x` on every mat. A Margin Bridge is edge code 6 and the Brass Key tile code 7.
- `Spread.across` is the only place that joins two cards. Pawn, bead and the glow of a bridge all use it.
- With one card tacked down on the 2x2 mat, the other three slots form a line, so the loose cards never change order.
- Inside one card only the edge being left is checked. A Sky-Gate's far side is stored as a wall, so also checking
  the far side would shut every gate. This bug was made and fixed here; a test now guards it.
- `read_spread_state` floats: 0 moves, 1 can undo, 2 won, 3 has key (on screen), 4 needs key, 5 doors open, 6 plates
  weighted, 7 plates total, 8 to 12 the pawn's card, col, row, bump x and bump y, 13 its logical card, 14 bead visible,
  15 to 17 its card, col and row, 18 and 19 the room and card of the plate it rests on, or -1. Then 14 for each of
  three cards, from 20: slot x, slot y, face, angle, flip scale x, lift, pinned, logical rot, gate rot, can turn, slide
  direction or -1, lit bridges (bit `dir * 5 + i`), logical slot, logical face. 62 is 1 when nothing moves.
- A piece on card -1 is between cards: its col and row are rooms from the centre of the top left slot.
- `Spread.explore(Hands { ... })` solves a spread with some kinds of move forbidden, which is how the tests prove what
  each one needs. Making the exit open without a key must shorten a puzzle, or its key does not matter.

## Lantern

- **Ids:** cards 30 to 35 are `CARDS[24]` to `CARDS[29]`; `single_of` in `core/api.blood` maps them. Ids 0 to 29 did not
  move, so old saves still fit.
- **Codes:** edges 7 window and 8 Umbral Door; tiles 8 mist, 9 Shadow Seal, 10 and 11 the `/` and `\` mirrors.
- **Light** (`core/lantern.blood`) comes from the left of the screen, whichever way the card lies, and only through windows
  on that side. It is a pure function of the place, so undo needs nothing extra.
- **Umbral Doors** open while every seal, on both faces, is dark. An open door can only let more light through, so the
  rule asks first whether the seals are dark with the doors open. If opening would light a seal, the door stays shut and
  `Level.umbra_flickers` reports it. A test proves that no reachable place on any card does this.
- **Pawn and mist:** the pawn shades the rooms beyond it, so it can not walk down a beam into mist. It has to come from the
  side or walk towards the light.
- **`read_lantern_state`:** 0 has a lantern, 1 doors open, 2 seals in shadow, 3 seals in all, 4 beam brightness, 5 beam
  count, 6 shadow count, 7 to 31 how lit each room of the displayed face is (row * 5 + col, eased), 32 to 191 up to 40
  beams and 192 to 271 up to 20 shadows, each as from col, from row, to col, to row.
- **Proofs** are in `core/lantern_tests.blood`. `Level.with_optics` lets the solver take away just the pawn's shadow, a
  bead's shadow, amber letting light by or moon ink stopping it.

## Tides

- **Ids:** cards 36 to 41 are `CARDS[30]` to `CARDS[35]`. Ids 0 to 35 did not move. In `CARDS` they are made with
  `Card.tidal(title, par, Extras { ... }, front, back)`.
- **Codes:** tile 12 is water. In a drawing, `W` is water and `V` is water with the skiff on it.
- **Water** (`core/tidal.blood`) keeps the pawn out unless the skiff or a sunken bead is there. The pawn pins a sunken
  bead for as long as it stands on it. Open water does not stop light; the skiff and a sunken bead do.
- **The skiff** drifts in the settling loop of `Level.settle` (at most 20 passes), one room a pass after the beads, and
  carries the pawn if it is aboard. On the active face it goes right on screen, `(1 + 4 - rot) % 4`.
- **On the hidden face** it follows `(1 + rot) % 4`, as specified. So turning the card over never moves the skiff, but
  seen from above through a Pinhole a hidden skiff would be going left.
- **Boarding never sets it off.** Before every move the skiff has already gone as far as it can. It carries the pawn only when
  something else changes while the pawn is aboard: the glass, a door, or a bead that is let go. On XXXVII nothing can,
  so there it is a ferry that is steered from the bank. XXXIX, XL and XLII can not be solved without a ride.
- **Pinholes must go right through.** Never draw one behind water; a test checks both sides of every card.
- **`read_tidal_state`:** 0 has the tide, 1 has a skiff, 2 its face, 3 and 4 its col and row (eased, 140 ms plus 12 for
  each room), 5 pawn aboard, 6 pawn on a sunken bead.
- **On screen** the beads roll and the skiff drifts one after the other. `skiff_goes_first` picks the order in which
  neither goes through the other, forwards and in undo.
- **Proofs** are in `core/tidal_tests.blood`. `Level.tide_needs()` and `Level.with_currents` take away one thing that the
  water does: beads bearing the pawn, beads stopping the skiff, each kind of lock, or carrying the pawn.

## Looking-Glass

- **Ids:** cards 42 to 47 are `CARDS[36]` to `CARDS[41]`. Ids 0 to 41 did not move. In `CARDS` they are made with
  `Card.mirrored(title, par, Extras { ... }, front, back)`.
- **Portals** (`core/looking_glass.blood`): a card has none or two. What comes onto one comes out of the other, once. If
  something stands on the partner, or the flap covers it, the portal is *plugged* and is plain floor.
- **To the other face** a portal turns the card over like a Pinhole, for the traveller that went through. The other
  traveller stays in its room and so ends up on the reverse. Beads never turn the card.
- **Light** goes in at one portal and on from the other in the same direction on the card. Something solid on the partner
  stops it there. Light coming out is tracked apart from light going in, so the result never depends on which ray is
  followed first, and it always ends.
- **The Glass Wraith** crosses open water and unlit mist, casts no shadow, presses no plate, claims no exit, and is not
  moved by gravity or the tide. It is solid to the walker, beads and the skiff, and obeys walls, gates and doors.
- **Whose move:** action 9 costs nothing, leaves nothing to undo, and is refused unless both travellers are face up. When the
  card turns over, whoever is now on top has the move.
- **`read_looking_glass_state`:** 0 has a wraith, 1 who has the move (0 walker, 1 wraith), 2 to 4 the wraith's face, col and
  row, 5 and 6 its bump, 7 has portals, 8 to 10 the face, col and row of portal A and 11 to 13 of B (-1 if covered), 14 and
  15 whether each is plugged, 16 the ripple of a warp (1 fading to 0), 17 the walker's face.
- **The six cards:** XLV also uses Sky-Gates: with no light, water or beads, a spin only matters to gates.
  `blood test` proves which mechanics each card can not be solved without, by taking them away through `Glasswork`.
- **Proofs** are in `core/looking_glass_tests.blood`. One of them holds the artwork, title, par and reachable states of every
  older puzzle to values taken from the Part 2 build.

## 3D host (WebGL2)

Act One replaced the 2D canvas with WebGL2 and GLSL. There are no libraries, texture files or
build step. Four miniatures come from `.glb` files made with Baku; the rest is built in code (see *Miniatures* below).
Blood still decides everything; the host only draws the snapshots it reads.

| File in `web/` | Job |
| --- | --- |
| `main.js` | Loads the wasm, input, HUD, saves, and keeps the on-table buttons over their cards |
| `gl_math.js` | Matrices and easing |
| `gl_meshes.js` | Builds geometry in code: cards, walls, gates, doors and the rest |
| `gl_gltf.js` | Reads `.glb` files, with no library |
| `assets/*.glb` | The traveller, skiff, lantern and moon astrolabe |
| `gl_shaders.js` | All GLSL, including the procedural wood, paper, slate and metal |
| `gl_camera.js` | Diorama (57 degrees) and Overhead (87) views, orbit limits, automatic framing |
| `gl_scene.js` | Turns a Blood snapshot into a list of meshes and matrices |
| `gl_renderer.js` | The context and the drawing passes |

- **Context:** `{ antialias: true, depth: true, stencil: true, alpha: false }`. The stencil buffer marks the Pinholes that
  can be seen through (see below).
- **Passes:** (1) depth from the lantern into a 2048 x 2048 shadow map; (2) solid objects, table last so hidden wood
  costs nothing, with 3x3 PCF shadows; (3) what lies below each open Pinhole; (4) the blended glass; (5) two fog sheets, light shafts
  and dust motes.
- **Units:** 1 is one room; x right, y up, z towards the player. A card's back is its front rolled half a turn.
- **Flips:** the tilt is `acos(flip scale x)`, negative once `flip_progress` reaches 0.5. Walls on the face turned
  down flatten, so the card can lie on the table; so does whatever a folded flap covers.
- **Noise is read from a 256 x 256 table** made at start-up. Computing it per pixel cost 13 to 17 ms a frame on this PC's
  Intel UHD 620; the table brought that to about 8 to 10 ms at 1280 wide.
- **Sharpness adapts:** if frames stay slow the canvas drops resolution, and tries again later.
- A lost graphics context is rebuilt. Without WebGL2 the page shows a message instead of the table.
- **After changing files in `web/`, reload with Ctrl+F5.** The plain Python server lets browsers keep old modules, and a
  mix of old and new ones fails with a `SyntaxError` about a missing export.
- **Testing in headless Edge:** `--use-angle=d3d11 --ignore-gpu-blocklist` uses the real GPU;
  `--use-angle=swiftshader --enable-unsafe-swiftshader` uses software, which works but says nothing about speed.
  Use `localhost` and a separate profile, so saves on `127.0.0.1` are never touched.

## Miniatures (Milestone 1A)

The traveller, skiff, lantern and moon astrolabe are sculpted in Baku and saved as `web/assets/*.glb`. **[BAKU_NOTES.md](BAKU_NOTES.md)** has the
version, the commands, what Baku can and can not do, and each file's size. Nothing in `core/` changed, and playing needs only the `.glb` files.

- **Rebuild:** `node assets/baku/build.mjs` from `cardbound/`, then raise `?v=` in `web/index.html`. **Check the files:** `node assets/baku/verify.mjs`.
- **Loading:** `main.js` fetches all four before it makes the renderer, with the same `?v=` as the scripts. A file that fails is tried once more. If
  it fails again the title says `Could not start:` and names the file. There is no stand-in mesh.
- **`gl_gltf.js`** reads the header, both chunks, node transforms, normals, UVs, vertex colours, 8, 16 and 32-bit indices, and material factors. It
  refuses sparse accessors, outside files and required extensions it does not know. Embedded images are read but **not drawn**, and skins and
  animations are left out; each gives a console warning. The four files have none of these.
- **Drawing:** the parts join the same vertex buffer as everything else, so they cast shadows and are hidden by walls and portals like any piece.
  Surface 8 (`MODEL`) in the shader reads metalness and roughness from the corner.
- **Motion** is still the renderer's: the files are static.
- **Speed** on the UHD 620 in headless Edge, frames a second over 2.7 s, on mains power. The processor read 0.8 of its 2.0 GHz before and after with other programs
  open, and a blank page reached only 52 to 54, so compare the columns rather than reading them as full speed:

| Card | 1280x800, before | 1280x800, with miniatures | 1920x1080, before | 1920x1080, with miniatures |
| --- | --- | --- | --- | --- |
| XXXVI | 60 | 57 | 44 | 34 |
| XLI | 54 | 60 | 38 | 40 |
| LIV | 54 | 60 | 38 | 37 (at 80% sharpness) |

At 1280 wide the median frame was 16.7 ms on both builds. **1080p missed the 50 to 60 target here, before and after.** On battery earlier, two runs of each gave
40 to 48 everywhere, at both sizes and on both builds. One run with GPU timers, also on battery, gave these median milliseconds a frame, before and after: at 1280
wide XXXVI 9.4 and 8.5, XLI 8.5 and 9.8, LIV 9.8 and 10.0; at 1080p 13.2 and 17.5, 17.7 and 21.2, 19.3 and 20.7. So the miniatures probably cost
1 to 4 ms at 1080p. Time it again with the processor at full speed.

## Pinhole portals (Act Two)

A Pinhole is a window onto the other side of its own card. Only `web/` changed for this; Blood already reports all it needs.

- **Alignment:** `layoutBelow` in `gl_meshes.js` moves every room of the hidden face to column `4 - col` and swaps its
  right and left ways out. The ordinary face builder then draws it. Nothing is mirrored with a negative scale, so
  winding and normals stay right. Checked against the real half turn of the card for all 38 card layouts: 1,900 rooms and
  7,600 edges, no mismatch.
- **Hidden Sky-Gates** use the same gate rotation as the visible face with the swapped direction. That is the same as
  the hidden face's own `(4 - rot) % 4`. Spin arrows keep the direction they have on their own face.
- **Below:** the floor is 0.44 of a room under the paper (`DEEP`), and an opening has a radius of 0.36 (`HOLE`). Ink there is
  always shown without the glass, and bridges there are never lit.
- **Order, for each card with an open Pinhole:** clear the stencil; mark all its openings in one draw, with the depth test
  on so walls and pieces stay in front; push the depth inside the marks to the far plane; draw the hidden side inside the
  marks. The colour mask, depth function and stencil test are put back afterwards.
- **The `BELOW` shader never reads the shadow map.** It follows the light back up to the paper and asks whether it came
  through a hole, which gives the round pool of light. At most 3 Pinholes are on one face; the shader has room for 4.
- **When they shut:** an iris closes them as a card starts to turn over. Folded, only the column that is a single sheet
  (front column 4 or 0) stays open; the others show a solid dark plug.
- **Bead on Card IX:** in every position that can be reached, the hidden bead is more than one room from a Pinhole. Use
  Card XII to see one through a window.

Speed on this PC's Intel UHD 620, frames a second, one Act Two run followed directly by one Act One run:

| Card | Act One, 1280 wide | Act Two, 1280 wide | Act One, 1920x1080 | Act Two, 1920x1080 |
| --- | --- | --- | --- | --- |
| V | 58 | 58 | 53 | 44 |
| IX | 55 | 60 | 50 | 50 |
| XX | 54 | 56 | 49 | 50 |
| XXX | 57 | 59 | 39 | 43 |

The portal pass alone took 0.4 to 0.7 ms at 1280 wide and 0.9 to 2.3 ms at 1080p, most on Card V. Later runs were
spoilt by another program using all of the CPU, so this is a single pair of runs. Close other builds before timing.
## Lantern light (Act Three)

- Beams, glints and mist are blended quads drawn after the glass, using the same noise table. There is no raymarching and
  no extra shadow pass. On lantern cards the solid shader is dimmed and gains one point lamp.
- **Speed** on the UHD 620 in headless Edge, frames a second over 300 or 480 frames. Other programs were running, and at 1080p
  every run had a pause of about 0.3 s or longer, Act Two's too, so read these as rough:

| Card | 1280x800 | 1920x1080 |
| --- | --- | --- |
| XXIV, Act Two build | not run | 38 |
| XXIV, this build | 52 | 39 to 40 |
| XXXI | 56 | 42 to 44 |
| XXXVI | 55 | 24, then 38 and 50 |

XXXVI's 24 came in a run with a 2.6 s pause. The 24 and the 50 were drawn at 80% sharpness, the 38 at full sharpness.

## Water, skiff and moon (Act Three, Part 2)

- One fragment shader draws all the water, with no reflection or extra shadow pass. It is made on the first tidal card, so
  other cards never pay for it. Canals are real basins cut into the card, with a bed and stone rims.
- Each room of water knows which sides and corners are shores. Without the corners the colour jumps from room to room.
- The moon stands to the right, the lantern to the left. The camera makes room only for the ones a card has.
- **Speed** on the UHD 620 in headless Edge, frames a second over 150 or 240 frames, several runs. Timings on this PC varied a
  lot from run to run, for the old build too, so read them as ranges:

| Card | 1280x800 | 1920x1080 |
| --- | --- | --- |
| XXXVI, Part 1 build | 38 to 60 | 28 to 40 |
| XXXVI, this build | 37 to 49 | 38 to 40 |
| XXXVII | 47 to 58 | 39 to 56 (the 56 at 80% sharpness) |
| XLII | 36 to 60 | 40 to 54 |

XXXVI was then timed five times on each build at 1280x800, taking turns: the median frame was 16.7 to 16.9 ms on this build and
16.7 to 16.8 ms on Part 1's, apart from one run of 33 ms on Part 1's. So the pauses come from the PC, not from the new code.

## Looking-glass portals (Act Three, Part 3)

- Each portal on the face you see is a stencil window, marked 2 (A) or 3 (B); Pinholes keep 1. Inside it the `BELOW` shader draws
  only the 3x3 rooms around the partner, 0.44 of a room down. There is no shadow pass and no second drawing of the card.
- **Which way round:** a partner on the same face is shown as it lies. One on the other face has east and west swapped, as
  through a Pinhole.
- Inside a window the partner is only a thin ring on the floor. Drawing its whole frame hid the room one is meant to see.
- The wraith is drawn into the depth buffer first and then blended, so its own back does not show through it.
- **Tab** passes the move to the other traveller, but only in play on a card with a wraith. Shift+Tab always moves the focus.
- **Speed** on the UHD 620 in headless Edge over 180 frames, as frames a second / median frame in ms. The idle 1080p run
  began at 3% CPU and kept full sharpness. The two before it had pauses of 0.7 to 1.6 s and fell to 80% sharpness; other
  programs, some of them test browsers left behind, may have been running:

| Card | 1280x800 | 1920x1080, idle PC | 1920x1080, first two runs |
| --- | --- | --- | --- |
| XXXVI, Part 2 build | 47 / 16.7 | 24 / 16.8 | 16 / 33.2 and 14 / 33.1 |
| XXXVI, this build | 50 / 16.7 | 32 / 16.8 | 26 / 17.0 and 13 / 33.3 |
| XLIII | 60 / 16.7 | 39 / 16.7 | 33 / 16.7 and 18 / 16.7 |
| XLV | 52 / 16.7 | 45 / 16.7 | 32 / 16.7 and 13 / 16.9 |
| XLVIII | 52 / 16.7 | 40 / 33.1 | 32 / 16.7 and 23 / 16.7 |

- **Comparing two builds' pictures:** replace `performance.now` and `requestAnimationFrame` with a clock moved by hand. With real
  time the traveller is caught at a different point of its hop each run. This way all 294 pictures of the older cards matched exactly.

## The Grand Confluence (Act Four)

Suit IX is ids 48 to 53, the last six of the 12 in `SPREADS`. It joins the tabletop of Suit V to the three realms. The rules are in
`core/spread_realms.blood` (wraith, portals, skiff) and `core/spread_light.blood` (the lantern), and `spread.blood` holds the rest.
Everything new is off unless a spread sets `lantern` or `tide` or has the tiles for it, so Suit V plays exactly as before.

- The lantern stands left of the whole spread and shines along every row. A card in the left slot shields the one beside it, unless both
  have a bridge there. The moon pulls the skiff to the right, over bridges too, and the skiff takes the pawn along.
- A portal's partner may be on another card. Light and beads keep their direction on screen. A portal is plugged if its partner is
  turned face down or someone is on it.
- A card can not be turned while either traveller is on it. Sliding takes everyone and everything along.
- Exports: `card_count()` is 54, and Suit IX uses the `read_spread_*` functions, plus **`read_spread_elements(handle, out)`**, 547 floats, or 0
  for a single card: 0 has a lantern, 1 Umbral Doors open, 2 seals dark, 3 seals, 4 beams, 5 shadows, 6 has a moon, 7 has a
  skiff, 8 its card (-1 between cards), 9 and 10 its col and row, 11 whether it is face up, 12 pawn aboard, 14 has a wraith, 15 who has the move,
  24 has portals. Beams and shadows, 6 floats each, end the buffer. `core/api.blood` has the whole list.
- `Hands` and `Laws` switch off kinds of moves and single rules, which is how `confluence_tests.blood` proves what a spread needs.
- **XLIX:** a shadow is not strictly needed, as swapping or turning a card darkens the seal too. The proof is that it takes longer without.
- **LII:** the skiff has to cross a bridge, but the pawn does not have to be aboard.
- Portal views on spreads draw the 3x3 rooms around the partner, turning live with its card. Straight from above the opening
  shows only the partner's own room; the walls around it appear in the 3D view.
- **Bug worth remembering:** `#onMat` returns `[x, z]` and `apply` returns `[x, y, z]`. Mixing them up sent NaN to the water shader,
  and the canals went white while the skiff was between two cards. Checking every uniform for NaN along whole solutions finds such things.
- **After changing any script** raise the `?v=` number everywhere in `web/index.html` (the import map and `main.js`). Otherwise a
  browser that has played before may mix old scripts with new ones.
- **Speed** on the UHD 620 in headless Edge over 180 frames, as frames a second. The median frame was 16.7 ms every time:

| Card | 1280x800 | 1920x1080 |
| --- | --- | --- |
| XXXVI, Act Three build, first and last | 60, 60 | 60, 57 |
| XXXVI, this build, second and second to last | 60, 60 | 50, 60 |
| XLIX | 60 | 58 |
| LII | 60 | 51 |
| LIV | 60 | 53 |

## Adding or changing a card

Edit the drawing in `CARDS` (`core/cards.blood`); the legend is above it. Use `Card.creased` for a card that folds and
`Card.glazed` for one with glass, `Card.lit` for one with the lantern, `Card.tidal` for one with the moon, and `Card.mirrored` for
one with portals or the wraith. **That file, `core/spreads.blood`,
`core/card_tests.blood`, `core/lantern_tests.blood`, `core/tidal_tests.blood`, `core/looking_glass_tests.blood` and
`core/confluence_tests.blood` give away the puzzles.** `Level.solve()` in `core/solver.blood` reports
solvability, par, reachable states and dead ends for any level, and `Level.needs()` says which mechanics it
cannot be solved without. `blood test` fails if a stored par is not the exact shortest solution.

## Imports and exports

- **Imports: none.** Instantiate with `{}`. No WASI is needed for `wasm32-unknown-unknown`.
- Exports seen: `memory`, `__wasm_call_ctors`, `blood_alloc`, `blood_free`,
  `__blood_last_trap_ptr`, plus the module's own exports.
- Call `__wasm_call_ctors()` once after instantiating, if it is exported (per the Blood docs).

## Quirks

- **Some export names are taken.** `@export("open")` and `@export("read")` pass `blood check` but fail
  `blood build`: `export symbol collides with a global the unit route's own writers own`.
- `std.f32` has `sin`, `cos`, `abs`, `clamp`, `round`, `is_finite`, `PI`, `HALF_PI` and `TAU`. They need no
  imports in WebAssembly.
- `let` locals are mutable. A method that changes its receiver takes `mut g: Game`; the call is
  just `g.undo()`.
- A `const` can be built by a function call: `CARDS`, an array of cards, is parsed from ASCII drawings this way.
- A `str` parameter is borrowed. To store it in a struct, declare it `move title: str`.
- `for x in [4, 3]` needs a typed first element: `[4i32, 3]`.
- `std.i32.max`, `std.u8.min` and `std.num.abs` do not exist. Use the generic `std.num.max` and `std.num.min`.
- `Map.lookup(key)` gives an `Option`, so `map.lookup(key) ?? fallback` works. `Map.get(key)` fails with `NotFound`.
- `blood lint` advises against `@derive(Copy)` on structs over 64 bytes, and asks for it on smaller all-copy ones. Without it, copy with `.clone()`.
- One `@export` function can not call another. Put the shared part in a plain function.
- A `mut` argument is marked at the call too: `write_layout(level, mut out)`. It can not share a call with a read of the
  same value: copy that into a local first.
- `blood lint` flags public functions with two or more `bool` parameters (group them in a struct, like `Cover`), and
  tests whose every `assert` sits in a branch that may be skipped (count the checks and assert the count).
- **Integer overflow traps.** `add(2147483647, 1)` throws `RuntimeError: unreachable` in JS.
  `@overflow(wrap)` opts a function out (documented, not tested).
- `u32` results arrive signed in JS; use `value >>> 0` (documented, not tested).
- `blood new` rejects `-` in names, although the packages guide allows it.
- Blood's own wasm benchmark docs use `--cdylib`, which `blood build -h` does not list (not tested).
  Use `--emit cdylib`.
- WebAssembly is single-threaded and SIMD128 is on by default (documented, not tested).
- `blood update` does not work on Windows (documented). To upgrade, run the official `install.ps1`
  again and change the `toolchain` pin in `package.blood`.
- Generated state lives in `core/.blood/` and is git-ignored.

## Sources

- Offline: `blood guide`, `blood guide ffi`, `blood guide packages`, `blood guide std`, `blood build -h`
- https://github.com/anomalyco/blood/blob/v0.0.22/docs/targets.md
- https://github.com/anomalyco/blood/blob/v0.0.22/docs/windows-bootstrap.md
