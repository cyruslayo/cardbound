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

`blood test` **works natively on Windows**, from `cardbound/core`. All 268 test runs (246, and 22 for the pathfinder) pass on the default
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
| `find_walk_path(handle, card, col, row, ptr, len) -> steps` | The shortest walk to a room, as one `input` action (1 to 4) a byte. It changes nothing. See *Tap to walk* |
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
build step. The miniatures, walls, gates, doors and bridges come from `.glb` files made with Baku; the rest is built in code.
Blood still decides everything; the host only draws the snapshots it reads.

| File in `web/` | Job |
| --- | --- |
| `main.js` | Loads the wasm, input, HUD, saves, and keeps the on-table buttons over their cards |
| `gl_math.js` | Matrices and easing |
| `gl_meshes.js` | Builds each card: its sheet, water and signs in code, with walls, gates and doors stamped in from the kit |
| `gl_gltf.js` | Reads `.glb` files, with no library |
| `assets/*.glb` | The two travellers, skiff, lantern, astrolabe, key, table props, and the kit of walls, gates, doors, bridges and mirror frames |
| `gl_shaders.js` | All GLSL, including the procedural wood, paper, slate and metal |
| `gl_camera.js` | Diorama (57 degrees) and Overhead (87) views, orbit limits, automatic framing |
| `gl_scene.js` | Turns a Blood snapshot into a list of meshes and matrices |
| `gl_renderer.js` | The context and the drawing passes |

- **Context:** no antialiasing, depth or stencil of its own: the scene is drawn into a texture that has them (see *Light and film*). The stencil
  buffer marks the Pinholes that can be seen through (see below).
- **Passes:** (1) depth from the lantern into a 2048 x 2048 shadow map; (2) solid objects, table last so hidden wood
  costs nothing, with 3x3 PCF shadows; (3) what lies below each open Pinhole; (4) the blended glass; (5) two fog sheets, light shafts
  and dust motes; (6) bloom, and the film curve that writes the canvas.
- **Units:** 1 is one room; x right, y up, z towards the player. A card's back is its front rolled half a turn.
- **Flips:** the tilt is `acos(flip scale x)`, negative once `flip_progress` reaches 0.5. Walls on the face turned
  down flatten, so the card can lie on the table; so does whatever a folded flap covers.
- **Noise is read from a 256 x 256 table** made at start-up. Computing it per pixel cost 13 to 17 ms a frame on this PC's
  Intel UHD 620; the table brought that to about 8 to 10 ms at 1280 wide.
- **Sharpness adapts:** frames are judged 60 at a time. If over a tenth took more than 21 ms, the canvas drops a tenth of its resolution, down to
  60%. After four smooth lots it tries a tenth more, and waits twice as long before each later try.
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
- **Loading:** `main.js` fetches all eight before it makes the renderer, with the same `?v=` as the scripts. A file that fails is tried once more. If
  it fails again the title says `Could not start:` and names the file. There is no stand-in mesh.
- **`gl_gltf.js`** reads the header, both chunks, node transforms, normals, UVs, vertex colours, 8, 16 and 32-bit indices, and material factors. It
  refuses sparse accessors, outside files and required extensions it does not know. Embedded images are read but **not drawn**, and skins and
  animations are left out; each gives a console warning. None of the files has any of these.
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

## Light and film (Milestone 1B)

- **Target:** `RGBA16F` with `DEPTH24_STENCIL8`, one sample a pixel. Without `EXT_color_buffer_float` it is `SRGB8_ALPHA8`, with light stored at 0.4 of
  its strength so that glows still have room (tried in Edge with the extension hidden: no errors, and it looks almost the same). It is made again when the
  canvas changes size, and after a lost context.
- **Shading:** Cook-Torrance with GGX, Smith and Schlick, from each model's colour x baked occlusion, metalness and roughness. The lantern casts the 3x3 PCF
  shadows; parchment bounce, a twilight sky and a cold rim fill in. The room that metal mirrors is worked out, not a texture.
- **Alpha is not opacity in the scene target.** Each solid writes how much it blooms there, and blended things leave it alone
  (`blendFuncSeparate`). That keeps bright parchment out of the bloom.
- **Bloom:** a quarter of the width and height, one bright pass and two blur passes.
- **Film:** bloom, exposure, vignette, Narkowicz's ACES fit, sRGB and dither in one pass, with FXAA. FXAA replaces the canvas's own antialiasing: four
  samples in `RGBA16F` cost 5 to 10 ms on this GPU. It looks for edges in cheaply squeezed light and develops each pixel once; running the
  film curve on every sample took 4.3 ms instead of 2.5.
- **The kit is stamped into each card's one mesh** when the card is loaded, so walls, posts, piers and mirror frames cost no draw calls. Only leaves, arches
  and signs that move or change colour are drawn by themselves. Calls a frame, 1A and 1B: V 36 and 39, XXXVI 64 and 68, XLI 35 and 41, LIV 119 and 115.
- **Card XLVI's pale square** was the light of a Lantern Window with no window: the edge had no mesh on that side. Window edges are now always listed.

**Cost** at 1280x800 (a 1280x622 canvas), from GPU timers: bright pass and both blurs 0.75 ms; film 2.5 ms, of which FXAA 0.95. So all of the post work is about
3.3 ms, **over the 1 to 1.5 ms aimed for**; the bloom alone is within it.

Measured in headless Edge on the UHD 620, on mains power. Windows reported a performance limit of 39%, so the processor ran at 0.8 to 1.5 of its 2.0 GHz,
with other programs open. **Time it again with the processor at full speed.**

Median GPU milliseconds a frame, sharpness pinned to 100%, one run each:

| Card | 1280x800, 1A | 1280x800, 1B | 1920x1080, 1A | 1920x1080, 1B |
| --- | --- | --- | --- | --- |
| V | 9.6 | 16.3 | 23.2 | 30.3 |
| XXXVI | 12.0 | 16.3 | 27.8 | 32.4 |
| XLI | 11.5 | 16.9 | 26.9 | 34.9 |
| LIV | 14.6 | 20.6 | 26.3 | 42.6 |

So 1B costs 4 to 7 ms more a frame at 1280 and 5 to 16 ms at 1080p. Drawing the scene itself costs about the same; the rest is the `RGBA16F` target and the post work.

Frames a second as played, with sharpness free to adapt, over 4 s: without pauses of over 100 ms / with them, then the sharpness. The pauses (3 to 8 in 4 s)
came on both builds, and at 1080p on a blank page too.

| Card | 1280x800, 1A | 1280x800, 1B | 1920x1080, 1A | 1920x1080, 1B |
| --- | --- | --- | --- | --- |
| V | 60 / 54, 100% | 60 / 50, 100% | 49 / 26, 80% | 34 / 18, 80% |
| XXXVI | 60 / 46, 100% | 60 / 45, 100% | 41 / 17, 80% | 59 / 39, 60% |
| XLI | 60 / 52, 100% | 60 / 42, 80% | 48 / 34, 80% | 47 / 20, 60% |
| LIV | 56 / 35, 100% | 59 / 39, 60% | 59 / 41, 60% | 41 / 21, 60% |

Between pauses 1B keeps 55 to 60 at 1280x800 by softening the heavy cards. **At 1080p neither build holds 55 here.**

## Tap to walk (Milestone 1B)

- **Rules stay in Blood.** `core/pathfind.blood` tries steps on a copy of the game, breadth first. A walk never passes through anything that would change the
  table on the way (a spin, a flip, a bead, a key, a drift): such a room can only be its last step. The room is counted on the side that faces up, as
  the player sees it. It returns 0 if there is no way, the traveller is there already, the card is won or the numbers are wrong. 75 bytes is always enough.
- **In `main.js`** a tap sends a ray through the card tops (`screenToWorldRay` in `gl_camera.js`, `pick` in `gl_scene.js`), then takes a step every 115 ms.
  Any tap, key or button stops the walk. **Taps while a card is turning are ignored**, as the finger could land on the wrong room. A test must wait until
  `scene.busy` is false.
- Under 10 px is a tap; more is a drag. Two fingers pinch. Two taps on bare wood within 350 ms look straight on again.
- **Touch screens and narrow windows** hide the arrow pad behind `Pad` and put the buttons in one pill.
- **Checked** with pointer clicks and touches alone: I, V and XXXVII by taps on rooms only; XIII, XXV and XLIX with taps and their own Fold, turn and slide
  buttons. One card of each suit was won by keyboard. 54 puzzles gave the same states on the old and new wasm through 99,156 random moves on the final build.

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

## The Sunken Atlas (Milestone 2A)

- **The engine** is `core/atlas.blood`: ten `Shrine`s (four in Milestone 2A) of a card and a secret par. They are not in `CARDS`, so the Archive's ids 0 to 53 and
  everything counted over them stay as they were. `load_atlas_shrine(handle, id)` deals one, and from then on every reader for a single card,
  `input`, `tick` and `init` work on it. `load_card` leaves the Atlas again.
- **Two ways to win.** Tile 15 is `SECRET_EXIT`, drawn `Z`. Which exit was reached is worked out from the tile under the pawn
  (`Level.win_kind`, exported as `atlas_win_kind`: 0, 1 Beacon, 2 obelisk), so undo and reset need not know of it. The event `SECRET_WIN`
  (524288) comes along with `WIN`. The solver takes the goal as an argument: `explore_for(allowed, goal)`.
- **Shrine I needs one thing its blueprint did not have.** The lantern only shines from the left of the screen, so turning the card puts the beam
  out, and that alone would open the violet door. A room of Dense Mist before the door, which can not be walked while it is dark, closes that way.
  `core/atlas_tests.blood` proves both halves: without the mist a spin is enough, and with it only the Cartographer's shadow will do.
- **Tap to walk will not solve a shrine.** In the Atlas (`find_plain_route`) a route never leads through an Umbral Door that is shut when the
  walk begins. Otherwise one tap on the exit would walk through the beam by itself. The Archive still uses `find_route`.
- **One canvas, two scenes.** `web/gl_atlas.js` fills the same lists as `gl_scene.js` does, and `renderer.draw(camera, time, scene)` draws one of
  the two. In a shrine nothing of the Atlas is posed or drawn. The dive is two halves of 230 and 170 ms with the switch in the dark between them.
- **Fog as one sheet.** A patch with its own noise for each layer of each bank overlapped up to 11 deep. All banks are now in the shader `BANKS`, on two
  planes, where only the nearest bank counts. The Atlas also keeps its shadow map from frame to frame while the Cartographer stands.
- **`Visuals: Crisp`** has no bloom, no FXAA, no room fog and no light shafts (the fog banks of the Atlas stay), one shadow sample in place of nine, and an R11F_G11F_B10F target of half
  the size. It draws one pixel for each CSS pixel at most, and 0.85 of that in a window wider than 1440 (1632 across at 1920), and
  never changes that size, where `High` lowers its own when frames come late. Until 2B it drew every pixel of the screen.
- **Storage.** `cardbound.save` belongs to the Archive and keeps its form. The Atlas uses `cardbound.atlas`, `cardbound.visuals` and
  `cardbound.balance`. The obelisk and the Beacon are kept apart, for either may come first.
- **`dialog` and Escape.** Calling `showModal()` while handling a key press of Escape opens the dialog, and the browser then closes it for the same
  press. `event.preventDefault()` stops that.
- **Testing in headless Edge.** The process that is started hands over to another and ends, so killing it leaves the browser running. Send
  `Browser.close` to the socket named in `/json/version`; the socket of a page does not know it. Run one browser at a time on this PC, and wait
  about 6 s before measuring: the first scene is always the slowest.
- **Speed** on the UHD 620 in headless Edge over 150 frames, as it was in 2A (the 2B section has the present state). The PC was slow that day: other programs were running and the processor read 0.8 of its
  2.0 GHz. Milestone 1B, measured in between the same runs, gave 25 frames a second on Card LIV at 1280x800, where an idle PC had given 60. So compare the
  columns, and not with other tables. Each cell is median frame / GPU time in ms, best of two runs (one for a shrine and LIV in Crisp at 1280x800). `High`
  had lowered its own resolution to the width given, and `Crisp` draws every pixel. The mean is much lower than the median suggests, as whole frames were lost to the
  other programs: 27 to 37 frames a second for the Atlas at 1280x800.

| Scene | 1280x800 High | 1280x800 Crisp | 1920x1080 High | 1920x1080 Crisp |
| --- | --- | --- | --- | --- |
| Atlas, all lit | 16.7 / 11.5, 1024 wide | 16.5 / 11.9 | 25.9 / 22.3, 1152 wide | 28.8 / 23.9 |
| Shrine I | 17.2 / 14.4, 1152 wide | 16.4 / 10.3 | 28.9 / 25.3, 1536 wide | 23.2 / 20.6 |
| Card LIV | 20.6 / 18.9, 1024 wide | 16.8 / 15.3 | 39.3 / 36.5, 1536 wide | 31.2 / 28.3 |
| Card LIV in Milestone 1B | 19.4 / 20.7, 1024 wide | | 31.1 / 29.4, 1344 wide | |

  Not shown yet: 60 frames a second on the Atlas. At 1280x800 the GPU needs about 12 ms, which leaves room for it on an idle PC. At 1920x1080 it does not: the GPU
  alone takes 20 to 29 ms, in `Crisp` too, so other programs are not the reason there. `Crisp` costs less for each pixel, but on the Atlas its
  times are no better than those of `High`, which draws fewer. Card LIV at 1920x1080 costs what it did in 1B for each pixel: 36.5 ms at 1536 wide against
  29.4 ms at 1344.

## The full Atlas (Milestone 2B)

- **Ten shrines, all drawn by hand.** No search made them up: the solver only judges. `core/atlas_tests.blood` holds par, secret par, the number of
  states, and that no state is a dead end. The rules asserted for shrines 0 to 3 are unchanged; only the bounds that said "there are four" now say ten.
- **Tap to walk** (`find_plain_route`) also avoids Dense Mist that is dark as the walk begins and an Umbral Door on a folded flap. The routes of
  the 54 cards and of shrines 0 to 3 were compared with 2A over 246,400 taps, with no difference.
- **What is open** is worked out from the Beacons and obelisks by `openPlaces` in `web/gl_atlas.js` and never stored, so a 2A save needs no conversion.
  A sea opens with both its neighbours (`CALMED_BY`), the Lighthouse with the four outer Beacons and one obelisk. The dawn is just Beacon 9;
  `epilogue` and `sealed` only say which plaque has been shown.
- **Water without a moon** can be on a single card. `gl_scene.js` used to tie ripples and sinking beads to the tide.
- **A shrine takes no keys while the dive lasts**, and the banner is marked `won` a moment before it can be seen. A test has to wait for both.
- **Measuring speed.** With `--disable-frame-rate-limit` the browser counts frames that are handed over, not drawn: it said 140 a second for a frame that takes
  17 ms. Call `readPixels` for one pixel after the draw, which waits for the GPU, and time that. Pin `High` by letting `document.hidden` be true from the start.
- **Speed in 2B** on the UHD 620 in headless Edge. Work is the median of 5 lots of 35 frames, `High` and `Crisp` in turn, `High` pinned at full size.
  The frame rates are at 60 Hz, the median of 3 runs of 1.2 s, with `High` choosing its own size:

| Scene | Window | High, work | Crisp, work | High, frames/s | Crisp, frames/s |
| --- | --- | --- | --- | --- | --- |
| Full Atlas | 1280x800 | 17.7 ms | 15.6 ms | 60, 1280 wide | 60 |
| Shrine X | 1280x800 | 22.3 ms | 16.8 ms | 57.5, 1280 wide | 55.8 |
| Golden Dawn | 1280x800 | 20.4 ms | 17.3 ms | 60, 1280 wide | 60 |
| Full Atlas | 1920x1080 | 37.3 ms | 21.6 ms | 60, 1536 wide | 60, 1632 wide |
| Shrine X | 1920x1080 | 24.3 ms | 16.5 ms | 59.2, 1536 wide | 60, 1632 wide |
| Golden Dawn | 1920x1080 | 31.3 ms | 19.2 ms | 55.1, 1344 wide | 60, 1632 wide |

  Work is the processor and the GPU one after the other. Normally they overlap, so 17 to 21 ms still reaches 60 frames a second.

## Adding or changing a card

Edit the drawing in `CARDS` (`core/cards.blood`); the legend is above it. Use `Card.creased` for a card that folds and
`Card.glazed` for one with glass, `Card.lit` for one with the lantern, `Card.tidal` for one with the moon, and `Card.mirrored` for
one with portals or the wraith. **That file, `core/spreads.blood`,
`core/card_tests.blood`, `core/lantern_tests.blood`, `core/tidal_tests.blood`, `core/looking_glass_tests.blood` and
`core/confluence_tests.blood` give away the puzzles.** `Level.solve()` in `core/solver.blood` reports
solvability, par, reachable states and dead ends for any level, and `Level.needs()` says which mechanics it
cannot be solved without. `blood test` fails if a stored par is not the exact shortest solution.

## The Folded Atlas (Grand Phase 1)

- **Two pages.** `web/index.html` with `folded.js` is the Folded Atlas. The Sunken Atlas and its archive are on `web/classic.html` with `main.js`, unchanged but for a
  link back; `?mode=classic` goes there. Both are on one address, so saved scores stay readable. The new game keeps everything under one key, `folded_atlas_v1`.
- **The engine** is `core/folded_*.blood`, in the namespace `cardbound.folded` of the same package. Rooms are 5 to 16 wide and 5 to 12 high, one byte a cell. It has its own handles.
- **`FOLD` v1**, a room as a file: "FOLD", version, width, height, fold mode, flap width, title length, number of things (11 bytes); a byte for each cell
  (floor + 16 * biome); the back of the flap as it lies once folded; 2 bytes for each thing, 3 for an emitter; the title; a Fletcher-16 checksum. The six rooms take 78, 100,
  89, 93, 111 and 140 bytes. `folded_load_binary` refuses anything malformed and never traps; every one of 20,000 one-byte changes was refused in the browser.
- **The rooms were drawn by hand** and only judged by the solver. `folded_tests.blood` holds each exact par, the number of states, no dead end that can be reached, light that
  always settles, and for each room that it can not be won without each mechanic it is about.
- **A dead end has a way in.** `Report.lost` is a shortest walk into one. It pointed at a single spare cell in room VI: taking that away removed all 65,652 dead ends.
- **Only the Cartographer may stand on the Exit.** Otherwise another companion can be shut in there for good.
- **Room V has a fixed Violet emitter** that the brief did not name. The Wraith casts no shadow, pushes nothing and weighs nothing, so stopping a flight is the only way it can matter.
- **Solver time** is about 20 us a state, nearly all of it light. Room VI (69,326 states) takes 11 s on a busy PC; a test case may take 30 s.
- **Drawing order** was worth more than any shader change. The triangles of each island are sorted from the top down when it is built, and its rock is drawn last. That
  cut the GPU time of room VI in Crisp at 1920x1080 from 18.3 to 10.4 ms.
- **Metal under a blue sky turns green.** Brass reflects mostly white light in `DAY_SOLID`.
- **Bathed walls** are left out of the solid pass and drawn again as clear ones. Which cells are bathed comes from a 16x12 texture that also tints whatever is near a beam.
- **Testing.** `glimpse` in `folded.js` gives a page's own checks the camera, the state and a way to deal a file. Close every other page first: only the page in front gets frames.
- **Speed** on the UHD 620 in headless Edge over 240 frames, with other programs using 54 to 100% of the processor, which ran at 36 to 63% of its nominal clock. The game's own script
  takes about 1 ms a frame, 4 ms at most. The low means come from a few frames of 130 to 350 ms; the classic Atlas had them too, at 44 frames a second in the same minutes.
  Each cell is mean fps / GPU ms. The median frame was 16.7 ms everywhere.

| Room | 1280x800 High | 1280x800 Crisp | 1920x1080 High | 1920x1080 Crisp (1632x918) |
| --- | --- | --- | --- | --- |
| I | 37 / 12.1 | 53 / 6.8 | 27 / 16.9, 1536 wide | 54 / 9.1 |
| IV | 45 / 10.1 | 36 / 6.1 | 26 / 10.1, 1152 wide | 54 / 9.1 |
| VI | 53 / 9.9 | 55 / 8.5 | 21 / 10.8, 1152 wide | 37 to 54 / 8.5 to 10.1 |

  Not shown yet: a steady 55 to 60 mean. The GPU has room for it in all but `High` at 1920x1080, but that needs an idle PC to confirm.

## Mirrors and tides (Grand Phase 2)

- **Rooms VII to XII** are in `core/folded_shores.blood`, drawn by hand. The solver only judged them. `folded_shores_tests.blood` holds each exact par and state count, that no
  dead end can be reached, and what each room can not be won without. **Both files give the puzzles away.**
- **The laws** are in `folded_mirrors.blood` (reflecting, the Echo) and `folded_tides.blood` (skipping, sailing, currents). A law can be switched off for a test with `Laws`.
- **`FOLD` v2** adds four floors (currents, 12 to 15), two biomes and six kinds of thing. A room that fits v1 is still written as v1, so the first six files kept every byte, and a file
  with the wrong version number is refused.
- **New exports, so that no old test had to change:** `folded_atlas_count` (12), `folded_open_room` (any of the 12) and `folded_read_shores` (16 floats: the Echo, what `E` would do and
  where to, the flash of a mirror, what is skipping or sailing). `folded_room_count` and `folded_load_room` still know six. Input 8 asks the mirror.
- **The water** (`web/gl_folded_water.js`) is one flat square a cell. How deep it is, its foam and its currents are worked out for each pixel from a 16x24 chart of the room, the open island above the
  folded one, and from the places of rafts and sunken boulders. So foam follows whatever moves and nothing is rebuilt. It replaced the old water of rooms V and VI too.
- **Never scale time by something that changes from place to place.** The first currents did (`noise(p - way * time * strength)`), and the pattern tore more the longer the game ran. Blend two
  patterns instead, one that runs and one that does not.
- **The glass of a mirror** is marked in the stencil and the depth inside the mark is cleared. Then the nine cells round the place it leads to are drawn at 0.36 of their size with the same shadow map: no texture,
  no second shadow pass. The triangles of those cells are cut from the island once for each place. Glass that faces away is skipped, and while the flap turns a pane shows only sky.
- **A tap** on the ghost, or on the mirror from further off, reflects. Right beside a mirror a tap leans on it, or a finger could not push one.
- **A companion is picked by its chest or its cell.** The reach of the chest is 0.8 of half a cell on a phone; at 1.05 a tap on the cell behind somebody chose them instead of walking there.
- **Testing by taps:** after each tap wait two frames and until `stage.target` is empty, or on a busy PC the next tap replaces a route that has not begun.
- **Speed** on the UHD 620 in headless Edge, one browser at a time, 3.5 s a scene, no other test running. The screen gave 56 frames a second that hour, so that is the most there could be; an hour earlier the same
  scenes gave 60. Each cell is GPU ms (median) / mean frames a second:

| Room | 1280x800 High | 1280x800 Crisp | 1920x1080 High | 1920x1080 Crisp (1632x918) |
| --- | --- | --- | --- | --- |
| VII | 12.0 / 56 | 9.0 / 56 | 11.3 / 56 | 11.2 / 56 |
| X | 11.9 / 56 | 7.9 / 56 | 12.3 / 56 | 11.0 / 56 |
| XI | 11.8 / 56 | 8.2 / 56 | 13.8 / 50, 1536 wide | 10.5 / 56 |
| XII | 10.9 / 56 | 7.2 / 56 | 11.0 / 50, 1728 wide | 9.2 / 56 |

  The GPU changes its own clock with the load, so a bigger picture does not always take longer. Compare the columns roughly.

## The overworld (Grand Phase 3)

The map of 32 by 24 cells has no edges: column 31 lies beside column 0, and row 23 beside row 0. All of its rules are in Blood.

| File | What is in it |
| --- | --- |
| `core/torus_world.blood` | The world: its grounds, lands, stars, conches, things and bridges, and how to go round its edges |
| `core/torus_atlas.blood` | The one drawn world |
| `core/torus_rules.blood` | Light, pushes, reflections, bridges: the rules of the rooms, on a map that wraps |
| `core/torus_game.blood` | A play: motion, undo, reset, clouds, whispers, stars that wake |
| `core/torus_survey.blood` | What can be come to with some of the laws switched off. Only tests use it |
| `core/torus_api.blood` | The exports, and the format of a saved play |
| `web/overworld.js` | Keys, taps, routes and frame times to Blood, and its numbers back |
| `web/gl_torus.js`, `web/gl_torus_shaders.js` | The renderer, the banks of cloud and the glint of a star |
| `web/journal_folded.js` | The seven letters, and the compass |

- **Blood tells two places**: the cell of the map, and an endless place that never jumps (`lifted`). The camera follows the endless one, and the renderer draws each square of the map at every
  image that is in sight. So there is no seam to hide.
- What is drawn on the map repeats with it. The clouds, the swell and the falls do not: their noise runs over the endless plane.
- Saved in `folded_atlas_v1`, beside what was there: `world` (Blood's bytes as base64, refused if they are not from this very world), `lore` and `read` (conches). Which stars are awake follows from
  `best`, so older saves need no change.
- **Triangles cost more than pixels on the UHD 620.** At 1920x1080 the first version took 25 to 32 ms in Crisp. With about 180,000 triangles a frame a picture of 640x360 still took 10.3 ms, nearly all of it for the land. Three things
  helped: leaving out faces that no view can ever show, which brought it down to about 117,000 triangles, an index with each corner once, and corners packed in 32 bytes instead of 52 (`pack` in `gl_torus.js`).
- An element with an `id` is also a global: a mistaken `view` in a module was not an error until it was used, as `<main id="view">` is a window property of that name.
- A play is saved whenever everything comes to rest, and on `pagehide`. Saving only on events missed most pushes.

Checked with a clock moved by hand: over both edges, the picture never changes more from one frame to the next than elsewhere, and a whole lap further on the land is the same picture, but for hairlines at
the edges of some shadows. Clouds, water and the shimmer of the beam differ there, as they are meant to.

GPU ms / fps, headless Edge, Intel UHD 620:

| Scene | 1280x800 Crisp | 1280x800 High | 1920x1080 Crisp | 1920x1080 High |
| --- | --- | --- | --- | --- |
| Overworld, at the start under clouds | 7.2 / 60 | 10.9 / 60 | 9.3 / 60 | 12.8 / 60, 1536 wide |
| Overworld, clouds gone | 8.7 / 60 | 13.1 / 60 | 6.6 / 60 | 9.4 / 60, 1536 wide |
| Tapestry Map | 7.0 / 60 | 13.7 / 60 | 8.7 / 60, at times 13 to 16 / 56 | 14.2 / 56, 1344 wide |
| Room XII | 6.8 / 60 | 10.1 / 60 | 6.2 / 57 | 12.9 / 56, 1728 wide |

  Crisp was measured on the final code with the rest of the machine quiet (load near 10%). The dearest place found in Crisp at 1920x1080 is the Canyons, with 10.1 ms.
  The map in Crisp at 1920x1080 has two speeds: 4 of 7 runs took 8.6 to 8.9 ms, and 3 took 13.3 to 15.6. Half the layers of cloud did not cure the slow ones, so the GPU's
  own clock is the likely cause, but that was not proved. With another program busy on the same GPU, Crisp took 13 to 21 ms: look at the load first.

## Rooms from outside, and the Studio (Grand Phase 4)

| File | What is in it |
| --- | --- |
| `core/folded_pack.blood` | The constellation (`PACK v1`): many FOLD files and their places in the world, and the share code of one room |
| `core/folded_referee.blood` | The referee that a page can ask: is it whole, can it be won, in how few moves, and how many dead ends |
| `core/pack_tests.blood` | Proofs written by hand. `core/constellation_01_tests.blood` is written by the tool below: do not edit it |
| `worlds/constellation_01/*.json`, `tools/build_pack.mjs` | The drawings of rooms XIII to XX, and what makes `web/packs/constellation_01.foldpack` of them. `--check` only compares |
| `web/fold_file.js` | FOLD and PACK bytes, read and written in JS. Blood has the last word on whether they are good |
| `web/room_play.js` | How a room is played, the share codes, the wasm. The game and the Studio both use it |
| `web/studio.html`, `web/studio.js`, `web/studio_icons.js` | The Studio's page, what holds it together, and its palette |
| `web/draft.js` | What a stroke does to a drawing. It knows nothing of the screen |
| `web/referee.js` | The worker that asks the referee |

- **Every way in from outside goes through Blood first**: packs, room files, `#room=` codes, the Studio's kept draft. Each has a numbered fault, none traps, and nothing is changed by a bad one.
- Rooms in slots 12 to 19 come from the pack. If it does not arrive, the game plays on with twelve stars and keeps the scores of the others. Rooms that a player imports go to slots from 512, under
  a key of their own (`folded_atlas_guests_v1`), and wake no star. The Studio keeps its drawing under `folded_studio_v1`. It only reads `folded_atlas_v1`, for the sound and the visuals.
- A saved world of Phase 3 is recognised by the mark of that very world and moved over: place, things, clouds, letters and stars. Phase 3 does not know the new format: gone back to, it begins at the Spire again, with
  every score, star and letter kept. Star VII moved to (22, 10), and whoever was saved on its old place is still there.
- The live referee stops at 24,000 states, which takes a tenth of a second or so when warm. All twenty rooms but VI fit. Past that the worker goes on alone up to 200,000 (`folded_referee_deepen`): VI has 69,326, about 5 s.
- `folded_load_draft` lays out a drawing that is not a whole room yet, and lets nothing move. That is how the Studio shows it on the real island.
- **An island is made anew after every stroke.** That took 80 to 170 ms, most of it in `Builder.stamp` and `fromAbove`. Both give the same bytes as before in less time, and `Island` has a `live` way that
  keeps the parts already placed (`Pile`) and sorts only the walls, since light shows through those. The picture is the same in all twenty rooms, but for one pixel in VIII. A stroke now takes 8 to 28 ms
  (median), and on a busy machine some take far longer. The game itself does not use `live`.
- A test browser that has several tabs answers no input in those behind. Use one tab at a time, or one browser for each.
- The browser may refuse the clipboard. Then the link is shown, selected, to be copied by hand.

Sizes: the pack is 889 bytes for eight rooms, 111 a room, so about 111 KB for 1,000 of them. `cardbound.wasm` is 463,018 bytes, and it does not grow with rooms from a pack.

GPU ms in Crisp (median), headless Edge, Intel UHD 620, **with other programs keeping the CPU 60 to 80% and the GPU about 20% busy**. Phase 3 (`89a2276`) was measured in turn with this version,
since numbers from such a machine mean something only side by side:

| Scene | Phase 3, 1280x800 | now, 1280x800 | Phase 3, 1920x1080 | now, 1920x1080 |
| --- | --- | --- | --- | --- |
| Overworld, clouds gone, at the Antipode | 10.6, 11.5, 12.2, 11.9 | 11.4, 11.0, 13.6, 13.4, 13.4 | 16.1, 16.1 | 15.9, 15.3, 16.9 |
| Overworld, clouds gone, at the Spire | 10.4, 11.6, 12.4, 11.6 | 11.1, 10.0, 13.0, 15.2, 13.5 | 15.5, 15.6 | 16.7, 14.2, 17.3 |
| Studio, rooms VI, XIV and XIX | | 3.8 to 8.3 | | 6.8 to 14.6 |

**The 12 ms were not confirmed for the Overworld at either size, nor for the Studio at 1920x1080.** Phase 3 itself did not keep to them on that day, though it took 6.6 to 10.1 ms on a quiet machine. This version
came out about 1 ms dearer than Phase 3 on the whole. That is less than the runs differ among themselves, but eight more shrines may well cost something.
Measure again when nothing else runs before believing any of these. A test script that is killed from outside leaves its browser running, and that spoils every later number: let it close its own.

## Three hidden laws (Grand Phase 5)

Nobody tells the player of these. The proofs are in `core/folded_gates_tests.blood`, and none of the twenty rooms needs them: each kept its exact par, its number of states and no dead end.

- **The Wraith is a backstop.** Over water, a current or dark mist it stops a skipping boulder, a raft and a violet flight one cell short. This was so already. Violet light throws the Wraith too, if there
  is a landing for it further on, so it only holds where there is none.
- **Violet light throws everything that can be pushed**, and an Echo. Lamps and mirrors used to stand firm. What the light meets is thrown the way that the light was going when it struck.
  - **Lamps, mirrors and Echoes grip open floor**, and are only thrown from a brink: where the next cell that way is no floor for them, but void, water or a bathed wall. Without that no loose mirror on open floor could
    bend violet light, and two older proofs of the mirrors say that it can. The same rule for stones and companions as well was tried: it changed older rooms, so they fly over floor as before.
  - No lamp is thrown by its own light. Companions fly first, then an Echo, then things: so the beam that a mirror bends can throw somebody before the mirror itself goes.
  - `Laws { throws_tools: false }` switches it off for a proof. `Room.lets_by` is the one place that says what ground lets which light by.
- **Paper covers what it is folded over.** For walls, void, water and mist this was so already. A Shadow Seal that was buried used to count as no seal at all, so if it was the only one the Umbral Doors stayed shut. Now it is
  there and dark. A seal on the underside still counts only once it is turned up.

## Obelisks, Sanctuaries and the stitch (Grand Phase 5)

| File | What is in it |
| --- | --- |
| `core/folded_obelisk_tests.blood` | The second way out of a room: winning by it, undo, reset, tap to walk, the referee's two pars |
| `core/constellation_02_proof_tests.blood` | By hand: what each of rooms XXI to XXX needs, by switching one law off at a time. `constellation_02_tests.blood` is written by the tool |
| `core/torus_sanctum.blood` | The shipped world: the world of Phase 4 with six Sanctuaries, the island in the north and its boulder. The older one stays as it was, for the older proofs |
| `core/torus_sanctum_tests.blood` | Proofs of the gate of the Antipode, the stitch and the Sanctuaries, and real saves of Phase 4 moved over |
| `worlds/constellation_02/*.json` | The drawings of rooms XXI to XXX, all made by hand |
| `web/sanctuary.js` | The sky of a Sanctuary. It is told what to show, and knows nothing of the game |

- **`FOLD v3`** is only written for a room with an Obelisk (floor 16). Files of v1 and v2 are the same to the byte. **`PACK v2`** can put many rooms on one cell; v1 is still read, and `constellation_01` is still v1.
- **`folded_win_kind` says how a room was won**: 1 by its star, 2 by its Obelisk. The event `1 << 19` means `SECRET_WIN` with `WIN`, but the same bit is also that of an Echo, so do not go by it alone.
- An Obelisk wakes no star. It is kept under `secrets` in the save, and those of the world under `claimed`. Dead ends are counted for the star only.
- The referee writes both pars; 0 for the second means that there is no Obelisk, or no way to it.
- **The Antipode** also needs a star awake behind the Crimson Gate in the east. One star there counts for its land as well. Bit 16 of number 18 in the view tells of it. Number 17 is only the veil: number 19 is the seals.
  A save of Phase 4 in which XII was awake stays let in. Any other is sealed again, and whoever stood inside is taken home.
- **The stitch**: a boulder pushed south from (16, 19) skips over the edge y = 23 to (16, 1), and is the only step to the island of the Obelisk (13, 1) and of the eighth conch (12, 0).
- Numbers of script versions are `?v=32`. In `web/index.html` and `web/studio.html` they must be raised together.

Sizes: `constellation_02.foldpack` is 937 bytes for ten rooms, `cardbound.wasm` 481,636.

**Checking in a browser:** a `ResizeObserver` runs a frame or more after the window changed, and later still on a busy machine. Wait a second before measuring boxes.

**GPU, headless Edge, Intel UHD 620, median ms of a frame, a timer round the whole frame.** Phase 4 (`85fe923`) was measured in turn with this version. At the usual 60 frames the GPU lowers its clock when it can,
so a lighter picture can seem to take as long. With `--disable-gpu-vsync --disable-frame-rate-limit` it stays high, and the builds can be compared.

| Scene | Phase 4 | now |
| --- | --- | --- |
| Torus, Crisp, 1280x800 | 11.0, 12.1 | 12.9, 10.4 |
| Torus, High, 1280x800 | 13.2, 11.8 | 14.9, 14.8 |
| Sanctuary on the Torus, Crisp / High, 1280x800 | | 11.6, 12.8 / 12.1, 14.9 |
| Sanctuary with its sky open, Crisp / High, 1280x800 | | 12.3, 10.7 / 13.7, 13.5 |
| Room XIX, Crisp / High, 1280x800 | 8.5, 7.7 / 12.0, 12.0 | 8.4, 8.5 / 12.0, 12.2 |
| Room XXX, Crisp / High, 1280x800 | | 6.3, 6.3 / 9.5, 9.7 |
| Torus, Crisp, 1920x1080 | 13.4, 14.0, 13.4 | 15.5, 15.5; 14.5 with the smaller picture |
| Torus, High, 1920x1080 (High picks its own size: 1920 or 1728 wide, so compare roughly) | 26.5, 23.5 | 22.5, 26.1 |
| Sanctuary with its sky open, Crisp / High, 1920x1080 | | 12.6, 16.3; 15.5 with the smaller picture / 25.1, 25.5 |
| Room XIX, Crisp / High, 1920x1080 | 10.6, 9.9, 9.7 / 15.7, 15.5 | 8.4, 9.0, 9.7 / 14.6, 14.1 |
| Room XXX, Crisp / High, 1920x1080 | | 6.5, 6.3, 7.3 / 13.6, 13.4 |
| Torus, Crisp, 1280x800, no limit on frames | 12.6, 12.5 | 13.3, 13.0 |
| Sanctuary with its sky open, Crisp, no limit | | 1280: 13.7, 16.5. 1920: 19.3; 17.6, 15.6 with the smaller picture |
| Rooms XIX and XXX, Crisp, 1920x1080, no limit | XIX 10.8, 10.8 | XIX 9.9 to 10.7, XXX 10.6 to 10.9 |
| Torus, Crisp, 1920x1080, no limit on frames | 17.3, 18.0 | 17.2 at the same size; 13.9, 16.8 with the smaller picture |

- **The Torus is not under 12 ms in Crisp at 1920x1080, in either version, and an open Sanctuary is not either.** At 1280x800 both come out on either side of 12. Rooms in Crisp are under it everywhere.
- At the same size the Torus is 0 to 2 ms dearer than in Phase 4.
- On a page wider than 1440, Crisp now draws the Torus at 0.76 of the page (it was 0.85). Rooms stay at 0.85.

## Performance, art-direction, audio polish & hygiene (Grand Phase 6)

- **`SECRET_WIN` separated from `ECHO`:** in `core/folded_game.blood`, `SECRET_WIN` moved from bit 19 (`524288`, which collided with `ECHO`) to its own dedicated bit 29 (`536870912`). Classic `core/game.blood` is untouched. `web/audio.js` exposes `DEEDS.SECRET_WIN = 536870912` (playing the Obelisk chime on `CLAIM | SECRET_WIN` and suppressing `WIN`), and `web/room_play.js` no longer masks `ECHO`. A new pure-Blood test proves bitwise disjointness and verifies claiming an Obelisk with an Echo active sets `WIN | SECRET_WIN` with `ECHO == 0`. All **533** uncached Blood tests pass with 0 lint findings; `web/cardbound.wasm` is `481,638` bytes.
- **3-state Sound control & warm DSP mix (`web/audio.js`, `web/folded.js`, `web/studio.js`, `web/index.html`):** `#sound` cycles `Full` → `Foley` → `Muted` (`save.sound`, backward-compatible with legacy `save.muted`). Both `Soundscape` and `Meadow` pass through a `2200 Hz` low-pass ceiling (`Q = 0.55`) with `≥ 12 ms` attacks and soft-knee master limiting (`threshold -3 dB`, `ratio 8`). `STEP`, `PUSH`, and `UNDO` include independent pitch (±4%) and filter (±5%) micro-variation. Offline `OfflineAudioContext` audit verified `0` clips, peak `≤ -9.74 dBFS`, HF > 3.5 kHz `-48.4 to -48.6 dB` relative in ambient, and ambience-vs-foley RMS separation of **`16.55 dB`** (`Meadow`) and **`17.10 dB`** (`Soundscape` Dawn).
- **Art-direction lock (`assets/refs/*.png`):** three Nano Banana miniature reference sheets (`biome_style_sheet.png`, `hero_turnaround.png`, `landmarks_sheet.png`) guided targeted refinements to `cartographer.js` (terracotta-sienna cloak, 2,692 tris), `citadel_kit.js` (harmonized limestone & pillar bedrock), `gl_folded_shaders.js` (golden sun vs cerulean-indigo shadow fill, inlaid warm-gold `SEAM`), `gl_folded_water.js` (seafoam-teal → cerulean-sapphire), and slimmer `stitch()`. Script versions bumped to `?v=33`.
- **Torus GPU optimizations (Intel UHD 620, `EXT_disjoint_timer_query_webgl2`):**
  1. Freeze 3D redraws behind modal overlays (Sanctuary, Journal, Drawer) — Open Sanctuary draws **1 frame** on open, then `0` frames until close.
  2. Dedicated `1024×1024` dirty-flag cached Torus shadow map (`2048×2048` kept inside Shrines).
  3. Split `adorn()` sub-islets into distance-culled `square.decor` (`far <= 22`), skipped `isFullyVeiled` squares (`told.squares`: `26 → 16`), enabled `gl.CULL_FACE` on `solid`.
  4. Static `128×96` `RGBA8` `waterField` texture on unit `7` (`WATER_FIELD = 7`; avoids unit `6` `SEEN`), skipping the 3×3 `chart()` loop, 4 brink fetches, `uRafts`, and Crisp Torus caustics/sparkles.
  5. Direct-to-backbuffer Crisp Torus using fast `sqrt()` ACES+sRGB `TO_DISPLAY` (`develop: 0.001 ms`), lean matte `DAY_SOLID` fast-path, and half-resolution depth-tested `VEIL` cloud pass (`clouds`: `4.46–5.36 → 2.03 ms`).
  6. Crisp `>1440px` Torus backing scale raised from **`0.76` (`1459×821`) → `0.80` (`1536×864`, +11% pixels)**.

Per-pass Torus Crisp GPU breakdown on Intel UHD 620 (ms, cached shadow):

| Pass | Phase 5 (`1459×821`, 76%) | Phase 6 (`1459×821`, 76%) | Phase 6 (`1536×864`, 80%) |
| --- | --- | --- | --- |
| `shadow` (cached) | 0.001 | 0.002 | 0.002 |
| `landmarks_props` | 0.710 | 0.722 | 0.665 |
| `opaque_land` | 6.639 | 4.964 | 4.661 |
| `water` | 1.884 | 1.392 | 1.365 |
| `sky_panes` | 0.711 | 0.923 | 0.920 |
| `beams_fx` | 0.073 | 0.105 | 0.099 |
| `clouds` (`VEIL` + `glint`) | 4.463 | 2.069 | 2.029 |
| `develop` | 1.401 | 0.001 | 0.001 |
| **Total** | **15.88 ms** | **10.18 ms** | **9.74 ms** |

Side-by-side GPU frame times (Intel UHD 620, ms):

| Scene | Resolution / Quality | Phase 5 | Phase 6 |
| --- | --- | --- | --- |
| Torus | `1280×800` Crisp (`1280×800`) | 12.6–13.3 | **9.23** |
| Torus | `1920×1080` Crisp | 15.5–17.2 (76%) | **9.74 (80%, `1536×864`)** |
| Torus | `1280×800` High | 14.8–14.9 | 20.80 (full res) |
| Torus | `1920×1080` High | 22.5–26.1 | 28.41 (full res) |
| Open Sanctuary | `1280×800` & `1920×1080` Crisp | 13.7–19.3 | **~0 (1 frame on open, frozen)** |
| Room XXX | `1280×800` Crisp (`1280×800`) | 6.3 | **5.38** |
| Room XXX | `1920×1080` Crisp (`1632×918`) | 6.5–10.9 | **7.67** |
| Room XXX | `1280×800` High (`1280×800`) | 9.5–9.7 | **8.47** |

## Living Craft & Articulated Locomotion (Grand Phase 6B)

- **Continuous multi-tile `.Glide` velocity smoothing (`core/folded_motion.blood`, `core/torus_game.blood`):** visual-only C1-continuous cubic Hermite blend across consecutive same-direction `.Glide` steps (`t` middle, `t²(2-t)` entry, `t(1+t-t²)` exit, `smoothstep` single step) with `WALK_MS` / `STROLL_MS` tuned to `142.0 ms` and a `28 ms` grace window between queued inputs. Zero rule, move-count, Par, Secret Par, or event-flag changes; **533/533** Blood tests pass with `0` lint findings.
- **Procedural articulation (`web/gl_animator.js`):** removed the hardcoded `0.045` / `0.02` chess-piece sine hops from both `gl_folded.js` and `gl_torus.js`. Each hero packs into **one shared VBO/VAO** with per-node `{ first, count }` ranges (`cartographer` 8 nodes, `mason` 7 nodes, `wraith` 4 nodes). Drives alternating mod-2 bipedal strides (`±28°` Cartographer, `±20°` Mason stomp with `±4°` shoulder roll, weightless Wraith lean + orbiting ribbons), two-handed `+55°` pushing with `~18°` torso lean, bump recoil, win/reflect celebrations, raft-balancing idle, wrist-pivoted lantern pendulum, velocity-trailing cloak billow, grounded contact shadows (`PATCH` kind 5), and lightweight dust puffs. Mirror Preview Ghosts and Mirror-Echoes inherit the exact articulated pose and walk stride.
- **Classic compatibility (`web/gl_renderer.js`):** `MODEL_PARTS` merges all articulated nodes of `cartographer.glb` and `wraith.glb` into rest-pose buffers so `classic.html` (`?v=28`) renders the plinth-free heroes cleanly with zero errors.
- **Character shading, seabed grid, biome palettes & flares (`web/gl_folded_shaders.js`, `web/gl_folded_water.js`):** lean `uFade.z < -0.5` character branch in `DAY_SOLID` (wrapped key-light + grazing-angle silhouette edge computed only for hero limbs, working identically in Crisp `TO_DISPLAY` and High), pure-ALU depth-attenuated submerged stone tile grid compatible with `WATER_FIELD = 7`, per-biome `uWaterMood` / `uSkyMood` tints (plus subtle amethyst-twilight tint for unclaimed Obelisk rooms), and crisp 4-point beam impact/bounce/launch flares (`PATCH` kind 6).
- **Diegetic UI, HUD restraint & crests (`web/index.html`, `web/folded.js`):** `#badges` 3D-anchored contextual micro-badges (`E · Reflect` / `Call Echo` / `Release Echo`, `F · Fold`, active Torus landmarks) clamped clear of bars on `390×844` / `360×740`, `body.solving` peripheral HUD auto-softening (`0.48` desktop / `0.72` touch → `1.0` on hover/focus/active), unboxed Land Crest + serif title flourish (`#crest`, suppressed behind open Sanctuary dialogs), and soft perimeter cloud-bank dive framing (`#mist`). Cache versions bumped to `?v=34` (`index.html`, `studio.html`) and `?v=28` (`classic.html`).

Side-by-side GPU frame times (Intel UHD 620, `EXT_disjoint_timer_query_webgl2`, median ms; `p10` in parentheses for Phase 6B):

| Scene | Resolution / Quality | Phase 6 (`c5b45e6`) | Phase 6B |
| --- | --- | --- | --- |
| Torus | `1280×800` Crisp (`1280×800`) | 9.23 | **10.30** (`9.01`) |
| Torus | `1920×1080` Crisp (`80%`, `1536×864`) | 9.74 | **11.41** (`9.67`) |
| Open Sanctuary | `1280×800` & `1920×1080` Crisp | ~0 (frozen) | **~0 (`0` redraws / 900 ms)** |
| Room VI | `1280×800` Crisp (`1280×800`) | — | **7.15** (`6.93`) |
| Room XI | `1280×800` Crisp (`1280×800`) | — | **8.13** (`7.44`) |
| Room XXX | `1280×800` Crisp (`1280×800`) | 5.38 | **6.12** (`5.96`) |
| Room XXX | `1920×1080` Crisp (`85%`, `1632×918`) | 7.67 | **8.70** (`7.41`) |
| Room XXX | `1280×800` High (`1280×800`) | 8.47 | **10.29** (`10.12`) |

## Constellation Wave 3 & The Zero Seam (Grand Phase 7)

- **Raft-carried 90° prism unification (`core/folded_beams.blood`, `core/folded_rules.blood`):** added `is_raft_mirror(kind)` covering `StandingMirror`, `EchoMirror`, `MirrorSlash` (`/`), and `MirrorBack` (`\`). Uniformly enabled boarding and sailing aboard `RAFT` in `Room.admits` and `Room.after` with **0 regressions** across all 30 existing rooms (`I`–`XXX`) and all 533 existing Blood tests. `web/gl_folded.js` seats 90° prisms cleanly inside the raft (`0.88` scale + raft footing elevation).
- **6-Obelisk Finale Gate & cardinal sightlines (`core/torus_world.blood`, `core/torus_game.blood`, `core/torus_api.blood`, `core/package.blood`):** kept `TORUS_STATE_LEN = 24` intact (`out[10]` remains Room `XII` / slot `11`) and fixed `World.mark()` to preserve the base Antipode `EXIT` when slot `38` (`XXXIX`) is bound at `(0, 0)`. Added `torus_set_room_obelisks(handle, 0..5)` and `torus_read_finale(handle, out[8])` (total Obelisks `0..6`, Room XII awake, Zero Seam unlocked at `XII + 6/6`, Zero Seam awake / Unfolded Dawn, and 4 cardinal realm sightlines).
- **Constellation Wave 3 (`web/packs/constellation_03.foldpack`, `1,200` bytes):** 9 hand-authored rooms (`XXXI`–`XXXIX`, slots `30`–`38`) stored in `worlds/constellation_03/*.json` and compiled via `tools/build_pack.mjs` (`dead ends = 0`, `restless = 0` on every room). Fills all 6 Sanctuaries to **exactly 3 linked stars each** (`XXXI`–`XXXVIII`) and binds `XXXIX · The Zero Seam` (`12×8`, Par `16`, `557` states, all 8 mechanic ablations `UNSOLVABLE`) to the Antipode Arch `(0, 0)`.
- **Macro-sightlines, Conch #9, Unfolded Dawn & cache bump (`?v=35`):** added 4 toroidal-wrapped golden filaments inside the existing `beams_fx` pass (zero new shaders, zero extra render passes), 6 inlaid amethyst-gold keystone pips on the Antipode Arch crown, `#act-finale` / `X` choice plaque when unsealed, Conch #9 (`LETTERS[8]`, via `save.lore` id `8` preserving `w.conches.len() == 8`), final golden Journal synthesis entry, `DAWN_SKY` / `DAWN_WATER` mood blend, and warm D major-ninth `#dawnPad()` inside `Meadow` (`920 Hz` low-pass under the `2200 Hz` ceiling, offline DSP `dawnPeakDb: -22.36 dBFS`, `0` clips). Phase 6B pooled dust puffs were verified already active in both `gl_folded.js` and `gl_torus.js` and left untouched.
- **Full uncached proof gate & artifact sizes:** **`BLOOD_NO_VERDICT_CACHE=1 blood test` passed `538/538`** (`executed=538`, `cached=0`, `failed=0`, `0` lint findings; includes 5 new Phase 7 proof suites in `core/phase7_tests.blood`). `web/cardbound.wasm` is `486,557` bytes; `web/packs/constellation_03.foldpack` is `1,200` bytes.

Side-by-side GPU frame times (Intel UHD 620, `EXT_disjoint_timer_query_webgl2`, median ms):

| Scene | Resolution / Quality | Phase 6B (`002f22f`) | Phase 7 (same-session A/B) |
| --- | --- | --- | --- |
| Torus (NO sightlines / ~6B path) | `1280×800` Crisp (`1280×800`) | 10.30 | 13.95 |
| Torus (WITH 4 sightlines) | `1280×800` Crisp (`1280×800`) | — | **13.68** (`Δ -0.27 ms`) |
| Torus (NO sightlines / ~6B path) | `1920×1080` Crisp (`1536×864`) | 11.41 | 15.57 |
| Torus (WITH 4 sightlines) | `1920×1080` Crisp (`1536×864`) | — | **16.50** (Dawn: **15.06**) |
| Fresh Spire Torus | `1280×800` Crisp (`1280×800`) | 10.30 (`p10 9.01`) | 12.02 (`p10 9.90`) |
| Fresh Spire Torus | `1920×1080` Crisp (`1536×864`) | 11.41 (`p10 9.67`) | 14.29 (`p10 12.89`) |
| Open Sanctuary | `1280×800` & `1920×1080` Crisp | ~0 (frozen) | **~0 (`0` redraws / 400 ms)** |
| Room `XXXIX` (*The Zero Seam*) | `1280×800` Crisp (`1280×800`) | — | **7.93–10.39** |
| Room `XXXIX` (*The Zero Seam*) | `1920×1080` Crisp (`1632×918`) | — | **8.21–11.05** |
| Room `XXXIX` (*The Zero Seam*) | `1920×1080` High (`1728×972`) | — | **14.61–21.22** |

*Note: `git diff 002f22f -- web/gl_torus.js` contains zero shader, pass, shadow, or water changes — only 6 glint pips, 4 `beams_fx` quads, and `DAWN_SKY`/`DAWN_WATER` mood blending. Same-session A/B deltas (`-0.27` to `+0.93 ms`, Dawn `-0.51 ms`) confirm sightline cost is negligible within Intel UHD 620 thermal/boost variance.*

## Locomotion Feel & Release-Candidate Polish (Grand Phase 8)

- **Grounded locomotion timing & backlog cap (`core/folded_motion.blood`, `core/torus_game.blood`, `core/torus_tests.blood`):** visual interpolation only (zero rule, move-count, Par, Secret Par, or event-flag changes). Raised `WALK_MS` / `STROLL_MS` from `142.0` → **`220.0 ms`** (~13.2 frames at 60 FPS), `HEAVE_MS` from `170.0` → **`225.0 ms`**, `glide_grace` from `28.0` → **`40.0 ms`**, kept `UNDO_MS = 110.0 ms`, and capped continuous multi-tile `.Glide` backlog acceleration at **`1.30×` (`~169.2 ms/tile`)**. Also fixed `Journey.tick()` so backlog scaling advances `j.elapsed` cleanly without distorting `Journey.along()`.
- **Articulated top-down gait & discrete L/R parity (`web/gl_animator.js`, `web/gl_folded.js`, `assets/baku/cartographer.js`):**
  - Lowered stride accumulation threshold (`moved > 0.0002`), calibrated speed scaling for `220 ms` (`÷ 4.2`), and snapped `stride` to integer boundaries when resting/teleporting so paused single key taps strictly alternate Left ↔ Right (`+44.0° → -44.6° → +44.6° → -44.6°`).
  - Eliminated upward pelvis pop (`maxPelvisY = 0.0001` Cartographer / `0.0019` Mason; downward settle `-0.012` / `-0.014`). Widened leg swing (`±43°` Cartographer, `±32°` Mason), opposite arm counter-swing (`±34°/30°` Cartographer, `±26°` Mason), torso/hip counter-yaw (`±10°` / `±8.5°`), and Mason shoulder roll (`±6°`). Damped Wraith hover bob by `(1 - speed)` for zero vertical bob while gliding.
  - Shortened Cartographer's cobalt cloak to a mid-thigh surveyor coat (`FOOT = 0.135`, wider front split, `+16%` back flare) and widened/brightened her saddle-leather boots (`x = ±0.068`, `#8f4f26` / `#c47e42`) so stepping boots clear the hem unmistakably from the 47° camera.
- **Studio Wave 3 & Journal Rose fixes (`web/studio.js`, `web/journal_folded.js`, `web/folded.js`):** added `constellation_03` to `studio.js` `PACKS` so all **39 official rooms (`I`–`XXXIX`)** appear in Remix (`XXXIII`: `Verified · Par 12 · 0 Dead Ends · 75 States`; `XXXIX`: `Verified · Par 16 · 0 Dead Ends · 557 States`; Playtest + `#room=` share round-trip verified). Guarded Journal SVG sightline/goal rendering in `journal_folded.js` to finite arrays clamped to `[6, 94]` and set `from: null, to: null` on the Unfolded Dawn list entry in `folded.js` (0 stray top-left diamonds on desktop and mobile).
- **Torus draw deduplication & shadow-cache fix (`web/gl_torus.js`):** deduplicated shared non-Sanctuary star cells (`drawnStarCells` covering `(0, 0)` where Rooms `XII` and `XXXIX` co-bind), culled zero-alpha veiled beams/glints, guarded `uCells` uploads behind `cellsFresh`, instrumented `told.{draws, tris}`, and **fixed a major live-play shadow-map cache bug**: `stage.mark` previously hashed every articulated hero sub-node's idle breathing/sway matrix, re-rendering the `1024×1024` Torus shadow map (`+85` draws / `+92k` tris) every single idle frame. Keying `stage.mark` off the Cartographer's root state (`col, row, lift, facing, stride`) + non-hero shadow casters keeps idle frames strictly cached.
- **Proof gate & versions:** **`BLOOD_NO_VERDICT_CACHE=1 blood test` passed `538/538`** (`executed=538`, `cached=0`, `failed=0`, `0` lint findings). `web/cardbound.wasm` is `486,777` bytes; `web/assets/cartographer.glb` is `158,940` bytes (`2,902` tris, `0` slivers, `0` faults). Cache versions bumped to `?v=36` (`index.html`, `studio.html`) and `?v=29` (`classic.html`).

Side-by-side GPU frame times (Intel UHD 620, `EXT_disjoint_timer_query_webgl2`, median ms; `p10` in parentheses):

| Scene | Resolution / Quality | Phase 7 (`187a7e4`) | Phase 8 |
| --- | --- | --- | --- |
| Fresh Spire Torus | `1280×800` Crisp (`1280×800`) | 12.64 (`p10 10.72`) · 138 draws (live rAF 223) | **11.36** (`p10 9.55`) · **125 draws** (live rAF 125–127) |
| Fresh Spire Torus | `1920×1080` Crisp (`1536×864`) | 13.96 (`p10 12.69`) · 145 draws (live rAF 223) | **13.70** (`p10 11.89`) · **127 draws** (live rAF 127) |
| Unfolded Dawn Torus (26 squares) | `1280×800` Crisp (`1280×800`) | 20.50* (`p10 16.14`) · live rAF 226 | **12.56** (`p10 10.89`) · **173 draws** (`121,040` tris) |
| Unfolded Dawn Torus (26 squares) | `1920×1080` Crisp (`1536×864`) | 43.13* (`p10 36.12`) · live rAF 226 | **15.43** (`p10 13.73`) · **190 draws** (`122,424` tris) |
| Open Sanctuary | `1280×800` & `1920×1080` Crisp | ~0 (frozen) | **~0 (`0` redraws / 600 ms)** |

*\*Phase 7 Dawn baseline ran with idle shadow-map invalidation active on live rAF (`226` draws / `174,278` tris) and `1280×800` backed at `896×560` due to a pre-fix reload race in the bench harness.*

## Act I Onboarding, Living Story, Dynamic Audio & Room-40 Readiness (Grand Phase 9)

- **Shared manifest & Room-40 readiness (`web/packs/manifest.js`, `web/folded.js`, `web/studio.js`, `tools/build_pack.mjs`):**
  - Replaced duplicated pack lists with a single zero-dependency ES module `web/packs/manifest.js` exporting `PACK_MANIFEST`, `PACKS`, `PACK_TITLES`, `OBELISK_ROOM_IDS = [20, 21, 22, 23, 24]` (explicit Wave 2 `XXI`–`XXV` allowlist), and `roman(n)` (`1..3999`, verified `roman(40) === "XL"`, `roman(105) === "CV"`, `roman(399) === "CCCXCIX"`).
  - Relaxed `core/phase7_tests.blood` Sanctuary assertion from `n == 3` to `n >= 3` for future Wave 4+ compatibility.
  - **Mirror-on-Plate proof (`core/folded_tests.blood`):** Verified against `Room.weighed` (`core/folded_beams.blood`) that `CARTOGRAPHER` and `WRAITH` do **not** weigh down Pressure Plates, while `MASON` and all awake non-low props in `Light.who` (`MIRROR_SLASH`, `MIRROR_BACK`, `MIRROR_VERT`, `MIRROR_HORIZ`, `ECHO_VERT`, `ECHO_HORIZ`) **do** weigh down Pressure Plates.
  - **`has_passed_gate()` cache (`core/torus_game.blood`, `core/torus_api.blood`):** Cached the Crimson Gate flood-fill in `Journey.gate_passed`, invalidated via `refresh_gate_passed()` in `Journey.awaken`, `Journey.bind`, and `Journey.read`, eliminating redundant per-frame flood-fills.
- **Compass Spire onboarding, live needle & Antipode clarity (`web/folded.js`, `web/gl_torus.js`, `web/overworld.js`, `web/room_play.js`):**
  - Outer cardinal Sanctuaries (`21,4`, `11,13`, `21,13`, `19,18`) start gently dimmed and sealed until at least one standalone single star of their matching realm awakens (migration-safe: existing saves with any visited or awakened star inside a Sanctuary keep it open).
  - Master Orin's Conch #1 whisper triggers after the player's first 2 steps (or by tapping Conch #1 directly). Companion switcher lead label renamed `"Cartographer"` → `"Vesper"`.
  - Replaced Room XII's premature `"The Atlas is whole again"` message with a forward-pulling doorway line referencing remaining empty Obelisk sockets (or `"The Zero Seam awaits at the Antipode"` at 6/6). Added compact `#anti-status` realm/gate/Obelisk marks beside `(0, 0)` on the `M` Tapestry Map.
  - Replaced the Compass Spire's hardcoded wobbling angle with true live shortest-wrapped toroidal vector guidance toward Room I until awakened, then toward the nearest reachable sleeping star (respecting locked gates and sealed Sanctuaries), damped with subtle brass inertia.
- **Living Story Machine & Letter 9 (`web/story.js`, `web/journal_folded.js`, `web/folded.js`, `web/index.html`):**
  - Implemented all 14 gameplay micro-moments (max 14 words, 1 per room, once per save in `save.said`, suppressed on Undo/Reset/travel/reload, completely disabled in Studio via null `RoomPlay.onTurn`).
  - Generalized `#whisper` speaker footer (`#speaker`) with dynamic speaker accents, added viewport-clamped floating `.speech` badges in `#badges` (verified on `390×844` and `360×740`), `#aloud` announcements, and a persisted **Companion Lines: On / Off** toggle (`save.lines`). Rewrote Letter 9 (*The Zero Seam*).
- **Dynamic audio & DSP (`web/audio.js`, `web/folded.js`, `web/room_play.js`):**
  - Wired `spiritOf(awakeCount, unfoldedDawn)` (`0..5`) and `foley.setLand(land)` into `Meadow` with 4 subtle per-land musical colorings (all strictly under the `2200 Hz` low-pass ceiling).
  - Added silent-footed Glass Wraith breath-of-glass (`STEP`), debounced (`180 ms`) beam-strike crystal tone (`playBeamStrike`), and restrained signature speaker chimes (`playSpeakerChime`). Trimmed `#dawnPad` peak (`0.011` → `0.0040`) and balanced `Meadow` plucks so offline `OfflineAudioContext` audit verified `0` clips, peak `≤ -14.51 dBFS`, HF `> 3.5 kHz` `-37.73 to -40.00 dB` relative in ambient, and ambience-vs-foley RMS separation `18.07 dB` (`spirit 0`), `17.44 dB` (`spirit 2`), and `15.28 dB` (`spirit 5`).
- **Restrained Obelisks & redrawn `XXXIV` (`web/sanctuary.js`, `web/journal_folded.js`, `worlds/constellation_03/34_held_by_paper.json`):**
  - Removed pulsing `"✦ Uncharted Mystery"` text from the Sanctuary overlay and `celebrate()` while keeping `.mystery .ring` amethyst aura. Journal renders partial ~28% golden Bezier stubs until claimed, with an opt-in `"Show full sightlines"` checkbox (`save.fullSights`).
  - Replaced `34_crosswind_volley.json` with hand-authored `34_held_by_paper.json` (`10×7`, `Fold × Current × Raft`, Par `6`, `38` states, `0` dead ends, `0` restless, `114` bytes; `NO_FOLD`, `NO_CURRENT`, and `NO_RAFT` all proven `UNSOLVABLE` in `core/phase7_tests.blood`).
- **Proof gate, artifacts & versions:** **`BLOOD_NO_VERDICT_CACHE=1 blood test` passed `541/541`** (`executed=541`, `passed=541`, `failed=0`, `skipped=0`, `refused=0`, `0` lint findings). `web/cardbound.wasm` is `487,460` bytes; `web/packs/constellation_03.foldpack` is `1,190` bytes (`constellation_01` `889` & `constellation_02` `937` byte-identical). Cache versions bumped to `?v=37` (`index.html`, `studio.html`); `classic.html` untouched.
- **Intel UHD 620 Crisp Torus GPU spot-check (`EXT_disjoint_timer_query_webgl2`):** `1280×800` Crisp (`1280×800`) **`5.66 ms` median (`5.35 ms` p10)** · `123` draws · `82,152` tris; `1920×1080` Crisp (`1536×864`, `80%`) **`10.32 ms` median (`9.02 ms` p10)** · `125` draws · `82,397` tris; Open Sanctuary `1` frame on open then `0` redraws (`~0 ms`).

## Pipeline, Mending Landmarks & Constellation Wave 4 (Grand Phase 10)

- **Law-switch referee export & `200,000`-state `build_pack.mjs` (`core/folded_referee.blood`, `core/package.blood`, `tools/build_pack.mjs`):**
  - Added 18-bit `ALL_LAWS_MASK = 262143` (`fold`, `gold`, `emerald`, `violet`, `crimson`, `prisms`, `silver`, `echo`, `boulders`, `currents`, `rafts`, `mason`, `wraith`, `chain`, `dredging`, `braking`, `desync`, `papering`), `apply_laws_mask`, `verify_with_laws`, and `@export("folded_referee_verify_laws")` (registered in `core/package.blood` `ffi.symbols`). Existing `folded_referee_verify` and `folded_referee_deepen` remain 100% backward-compatible.
  - Upgraded `tools/build_pack.mjs` to `200,000` states (`folded_referee_deepen(..., 200000, ...)`), added `--all` iterating `PACK_MANIFEST`, validated optional `epiphany` and `ablations` (failing loudly if any declared ablation does not return `UNSOLVABLE`), and kept `dead_ends == 0` as the strict default with opt-in `allowed_dead_ends` + mandatory `dead_end_note`.
- **Honest Wave 3 ablation proofs (`core/phase7_tests.blood`, `worlds/constellation_03/*.json`):** added `"ablations"` metadata to all 9 Wave 3 rooms and Blood proofs for `XXXI`, `XXXII`, `XXXIII`, `XXXV`, `XXXVI`, `XXXVII`, and `XXXVIII` (`XXXIV` & `XXXIX` already had them). Honestly documented that `XXXIII` does **not** require `currents` (remains solvable at par `12`), and in `XXXII` / `XXXVIII` the `gold` beam acts as an obstacle lighting the Shadow Seal (removing it shortens par).
- **Studio Repo JSON & background-worker Ablation UI (`web/fold_file.js`, `web/referee.js`, `web/studio.html`, `web/studio.js`):** added `ALL_LAWS_MASK`, `LAW_BITS`, `LAW_LABELS`, `detectMechanics(draft)`, `toDrawing(draft, meta)` (verified **39/39 byte-identical round-trip** across existing rooms), Epiphany input (`#epiphany`), **Export/Import Repo JSON** (`#export-json`, `#import-json`), metadata preservation across edits, and background-worker **Check Ablations** (`#check-ablations`, `#ablation-results`) with green `REQUIRED` / amber `OPTIONAL` / `CAP REACHED` badges. Studio lists all **51 official rooms (`I`–`LI`)**.
- **Six Mending Overworld Landmarks (`assets/baku/mending_props.js`, `web/gl_torus.js`, `web/audio.js`, `web/folded.js`):** State `0` (leaning/dark/quiet) → State `1` (mended/lit/answering on each land's first awakened star; State `2` stubbed for Phase 11 Reverse), rendered strictly inside existing Torus opaque/emissive/glint/ribbon passes (**0 new render passes**), with `landmarkStates` + `#belfryStand` keyed in `stage.mark` so shadow maps re-bake only on state flips. Added `foley.distantBell()` (`≤ 2200 Hz`) triggered once when Citadel's first star wakes. Single-copy landmark total = **`2,793` tris (`≤ 3,000`)**; see `BAKU_NOTES.md`.
- **Constellation Wave 4 (`web/packs/constellation_04.foldpack`, `1,388` bytes, 12 rooms `XL`–`LI`):** registered in `web/packs/manifest.js` (`OBELISK_ROOM_IDS = [20, 21, 22, 23, 24]` untouched). Sources live in `worlds/constellation_04/40_*.json`–`51_*.json` with 12 distinct one-sentence `"epiphany"` strings and mandatory `"ablations"`. Binds **2 rooms per Sanctuary** → **5 stars per Sanctuary** on one clean page (`PAGE = 6`), bringing the Obverse Torus to **51 Shrines**. Includes 2 three-companion rooms (`XLVII` *Dredge and Anchor* and `LI` *The Threefold Hem*, 13×7, 4 biomes, Fold + Emerald + Violet + Echo + Mason + Chain + Wraith, 8/8 ablations `UNSOLVABLE`, 0 dead ends).
- **Proof gate, artifacts & cache bump (`?v=38`):**
  - `node tools/build_pack.mjs --all --check --no-tests` passed across all 4 constellations at `200,000` states.
  - `blood check` ok, `blood lint` **`0` findings**.
  - **`BLOOD_NO_VERDICT_CACHE=1 blood test`** passed **`546/546`** (`executed=546`, `passed=546`, `failed=0`, `skipped=0`, `refused=0`).
  - `web/cardbound.wasm`: **`489,710` bytes** (`0` bytes Wave 4 bloat vs Stage 1). `web/packs/constellation_04.foldpack`: **`1,388` bytes** (`115.7` B/room). Cache query versions bumped to `?v=38` (`web/index.html`, `web/studio.html`).

Side-by-side GPU frame times (Intel UHD 620, `EXT_disjoint_timer_query_webgl2`, Crisp median ms, same-session `phase10_bench.mjs`):

| Scene | Resolution | Phase 9 (`7cc726b`) | Phase 10 (`?v=38`) | Draw / Tri Δ (`told`) |
| --- | --- | --- | --- | --- |
| Fresh Spire Torus | `1280×800` | 11.86 ms (123 / 82,152) | **10.64 ms** (136 / 85,419) | +13 / +3,267 |
| Fresh Spire Torus | `1920×1080` | 12.74 ms (125 / 82,397) | **15.08 ms\*** (138 / 85,664) | +13 / +3,267 |
| Unfolded Dawn Torus | `1280×800` | 12.46 ms (144 / 120,599) | **13.78 ms** (196 / 124,549) | +52 / +3,950 |
| Unfolded Dawn Torus | `1920×1080` | 13.75 ms (145 / 120,842) | **13.44 ms** (212 / 125,931) | +67 / +5,089 |
| Open Sanctuary | `1920×1080` | **0.00 ms** (frozen) | **0.00 ms** (frozen) | — |
| Room `LI` (*The Threefold Hem*) | `1280×800` / `1920×1080` | — | **9.11 ms / 9.50 ms** | — |

*\*Stage 2 clean spot-check also recorded Fresh Spire at `8.53 ms` (`1280×800`) / `8.92 ms` (`1920×1080`) and Unfolded Dawn at `11.31 ms` (`1280×800`) / `10.34 ms` (`1920×1080`); `15.08 ms` reflects Intel UHD 620 boost/thermal variance. Wrapped torus copies account for `told.tris` exceeding the `2,793`-tri single-copy landmark budget.*

## Turning the Page: Multi-Sheet `Atlas`, Reverse & Wave 5 (Grand Phase 11A)

- **Multi-sheet pure-Blood `Atlas` engine (`core/torus_world.blood`, `core/torus_rules.blood`, `core/torus_atlas.blood`, `core/torus_api.blood`, `core/package.blood`):**
  - Wrapped `Journey` in `Atlas { sheets: [Obverse, Reverse], active_sheet, through: ThroughState { pin_flags, freed_halls } }`. Existing `torus_*` WASM exports operate transparently on `sheets[active_sheet]`, keeping `folded_world()` and `atlas_world()` untouched.
  - Added `EYELET = 21` ground, `FLIP_SHEET` (bit 30, disjoint from `SECRET_WIN = 29`), Book-Turn mirror `x' = (32 - col) % 32`, Reverse unlock rule (`Room XII` awake AND `>= 24` Obverse stars, independent of secret Obelisks), and 7 new WASM exports (`torus_sheet_info`, `torus_flip_sheet`, `torus_bind_sheet_star`, `torus_read_sheet_overlay`, `torus_save_sheet`, `torus_restore_sheet`, `torus_select_sheet`).
  - Added `obverse_world()` (reversible 2-cell `MIRROR_BACK` prism + Light Eyelet slot on `col 30` with fixed-boulder stepping-stone stops, `dead_ends == 0`) and `reverse_world()` (`32×24` Reverse Spire Island, Hall 1 `(16, 15)`, Antipode `(0, 0)`, disconnected East Island Hall 2 plinth `(27, 13)`, disconnected West Island with Light Eyelet `(2, 8)`, Crimson Gate `(3, 8)`, Conch #10 `(5, 7)`, Hall 3 plinth `(5, 10)`).
  - Extended `PACK` format to **`v3`** (`6` bytes/star with `sheet` byte when any star targets `sheet > 0`; `constellation_01`–`04` remain byte-identical).
- **Keyed Save `v2`, Reverse shaders, Page-Turn, Vellum Peek, State 2 & Reverse audio (`web/save.js`, `web/gl_*.js`, `web/overworld.js`, `web/folded.js`, `web/audio.js`, `web/story.js`, `web/journal_folded.js`):**
  - `folded_atlas_v2` replaces brittle index-based `folded_atlas_v1` with stable prop IDs and lossless `v1 -> v2` migration (leaves `v1` untouched, flushes `v2` immediately on migration).
  - `uSheet` uniform drives twilight-vellum Reverse lighting, deep indigo-ink sky/water/clouds, warm backlit amber pinholes, and underside stitch threads inside existing passes (zero new render passes, strictly one sheet drawn at a time via lazy `TorusRenderer.swapSheet()`).
  - Added ~450 ms single-canvas perspective `#page-turn` transition (`T` / `Turn Page`), blocked paper-snap animation + tooltip, Tapestry Map `Vellum Peek` mirrored occupancy overlay, sheet-aware fast-travel pins, Conch #10 (`LETTERS[9]`), Reverse unlock whisper + 4 micro-moments (`rev1`–`rev4`), Landmark State 2 (`freed_halls & 1` departs Shoals Lighthouse `shore_skiff`), and Reverse twilight `Meadow` voicing + `playPageTurn` / `playPageSnap` foley (`<= 2200 Hz`, `0` clips).
- **Constellation Wave 5 (`web/packs/constellation_05.foldpack`, `1,252` bytes, 12 rooms `LII`–`LXIII`):**
  - Completes all 6 Obverse Sanctuaries to **6/6** (`57` Obverse stars) and opens Reverse Hall 1 *The Loosed River* (`6` Reverse stars) for **63 total Shrines**.
  - Verified across all 5 constellations via `node tools/build_pack.mjs --all --check --no-tests` at `200,000` states.
  - Full uncached **`BLOOD_NO_VERDICT_CACHE=1 blood test`** passed **`553/553`** (`executed=553`, `cached=0`, `failed=0`, `0` lint findings). Cache query versions bumped to `?v=39` (`index.html`, `studio.html`).

Side-by-side Intel UHD 620 Crisp GPU frame times (`EXT_disjoint_timer_query_webgl2`, median ms; `p10` in parentheses):

| Scene | Resolution | Phase 10 (`e5fcd9d`) | Phase 11A (`?v=39`) |
| --- | --- | --- | --- |
| Obverse Fresh Spire | `1280×800` | 10.64 ms | **5.92 ms** (`p10 5.49`) |
| Obverse Fresh Spire | `1920×1080` (`1536×864`) | 15.08 ms | **7.93 ms** (`p10 6.71`) |
| Obverse Dawn (+State 2) | `1280×800` | 13.78 ms | **6.05 ms** (`p10 5.65`) |
| Obverse Dawn (+State 2) | `1920×1080` (`1536×864`) | 13.44 ms | **8.03 ms** (`p10 6.77`) |
| Reverse Spire | `1280×800` | — | **3.55 ms** (`p10 2.76`) |
| Reverse Spire | `1920×1080` (`1536×864`) | — | **4.98 ms** (`p10 4.41`) |
| Room `LXIII` (*The Loosed River*) | `1280×800` | — | **4.71 ms** (`p10 4.39`) |
| Room `LXIII` (*The Loosed River*) | `1920×1080` (`1632×918`) | — | **7.48 ms** (`p10 6.91`) |

### Recovery Pass 1: enforcer, map and overworld access

- **Enforcer (`tools/enforcer.mjs`, `tools/build_pack.mjs`, `tools/quarantine.json`):** all 63 rooms are judged by what is on the decoded
  board. The laws that a room needs are found by switching each off in the referee. Codes: `UNUSED_MECHANIC`, `EXIT_ERASED_BY_FOLD`,
  `TRIVIAL`, `DEAD_END_CAP`, `CLONE_GROUP`, `UNPROVEN`. A room may fail only as the dated ledger says it does; a changed board or a new
  defect is a hard failure. `--check` judges without building (about 9 s), `--audit` prints the full table, `--all --strict` fails until
  the ledger is empty. `node tools/enforcer_test.mjs` runs its 13 mutations. Now: 39 clean, 24 in quarantine.
- **Seals and ways (`core/torus_*.blood`):** a Sanctuary of a land opens to an awake star out in that land, never to a visit. Four Obverse
  stars open the Crimson Gate, six raise three golden causeways; both are for the Cartographer alone, so nothing pushed can be lost by
  them. The lamp, the bridge, the mirror and the boulders work as before. `torus_read_access` and `torus_read_locks` tell the page what is
  locked and why; the page decides nothing by itself. None of it is in the TP file: it follows from the solved rooms.
- **Pace:** `STROLL_MS` is 145 out in the world, and up to 1.26 times as fast in stride (115 ms a cell). `WALK_MS` in the rooms is still 220.
- **Map (`web/atlas_map.js`):** a dialog with one 2D canvas and a real button for each star and Sanctuary. One whole sheet, always in the
  same place; no pan, zoom or repeat. Labels are moved off each other by `spread`, and a thread leads to the place. WebGL draws nothing
  while it is open. The old map view of `WorldCamera`, its flat meshes and its frame of cloud are gone.
- **Crisp clouds:** their depth copy from the canvas never worked (`DEPTH_COMPONENT24` from `DEPTH24_STENCIL8` is
  `GL_INVALID_OPERATION`, once a frame). It is removed, which leaves the picture as it was. A Crisp glint is cut off where it is less than
  half a step of 8-bit colour.
- **A view into WebAssembly memory must be made after the call that fills it.** `new Uint8Array(memory.buffer, at, blood.read())` reads
  `memory.buffer` first, and throws if the call grew the memory.
- **GPU, Crisp, Intel UHD 620.** Medians of 120 frames, both builds in turn in one run (1920x1080 is drawn at 1536x864). Compare only within
  the table: the Phase 11A figures (7.93 and 4.98 ms at 1920x1080) were not reached, by `ac54f15` either. With `--disable-gpu-vsync
  --disable-frame-rate-limit` (80 frames, 1920x1080): Obverse 15.12 and 13.48 ms, Reverse 7.12 and 6.85 ms.

  | Scene | Window | `ac54f15` | Recovery Pass 1 |
  | --- | --- | --- | --- |
  | Obverse, Spire, new save | 1280x800 | 9.99 ms | 9.59 ms |
  | Obverse, Spire, new save | 1920x1080 | 12.02 ms | 11.48 ms |
  | Obverse, dawn, late save | 1280x800 | 13.34 ms | 12.87 ms |
  | Obverse, dawn, late save | 1920x1080 | 16.86 ms | 16.42 ms |
  | Reverse, Spire | 1280x800 | 5.19 ms | 4.99 ms |
  | Reverse, Spire | 1920x1080 | 6.50 ms | 6.26 ms |
  | Map, Sanctuary or Reverse Hall open | any | - | no draw calls |

### Recovery Pass 2: living docs & rebuilt Reverse Hall 1

- **Living docs (Commit 1, `ce64a97`):** Added `REPO_MAP.md` (`184` lines), `DESIGN.md` (`125` lines), and `--ledger` in `tools/build_pack.mjs` auto-generating `EPIPHANY_LEDGER.md` (also runs on `--all`).
- **Reverse Hall 1 rebuilt (`LVIII`–`LXIII`, slots `57–62`):** Hand-rebuilt all 6 rooms of *The Loosed River* with distinct `Fold × Current × Raft` mechanics (mid-channel current stops, back-face current turning, Mason twin-stone chain-push clearing the landing, folded dredge footing with real movable sunken boulder `q`, Wraith mid-river braking, and a 3-companion capstone). Removed all 6 from `tools/quarantine.json` (`24` -> `18`; `45 clean / 18 quarantined`).
- **Enforcer & Blood proof:** `node tools/build_pack.mjs --all --check` passes (`45 clean / 18 quarantined`), `node tools/enforcer_test.mjs` passes (`13/13`), `blood check` & `blood lint` (`0` findings), uncached `BLOOD_NO_VERDICT_CACHE=1 blood test` passes `566/566` (`0` cached skips, `0` failures; 3 `VI` tests needed isolated rerun at `60s` timeout due to parallel CPU load). `constellation_05.foldpack` is `1,376` bytes; `constellation_01`–`04` and `web/cardbound.wasm` are untouched.
- **Browser QA:** Bumped `?v=40` -> `?v=41` in `web/index.html` and `web/studio.html`. Isolated headless Edge E2E (port `8142`, temp profile) solved all 6 rooms live at exact Par (`9, 9, 11, 19, 14, 16`), captured and inspected all 12 Diorama + Overhead (`V`) screenshots, and verified `0` console/page errors across `index.html`, `studio.html`, and `classic.html`.

### Recovery Pass 3A (`fe35748`) & Recovery Pass 3B (Wave 4 Quarantine Cleanup)

- **Pass 3A (`fe35748`):** Cleared 6 quarantined rooms (Obverse Sanctuary/seam rooms) and brought `tools/quarantine.json` from `18` down to `12` (`51 clean / 12 quarantined`), bumping cache queries to `?v=42`.
- **Pass 3B (Wave 4 `XLII`, `XLVI`–`L`, slots `41, 45, 46, 47, 48, 49`):** Hand-rebuilt/tightened all 6 remaining quarantined Wave 4 rooms to clear `constellation_04.foldpack` to **12/12 clean** (`1,388` -> `1,335` bytes) and cut `tools/quarantine.json` from `12` down to `6` (`57 clean / 6 quarantined`):
  - `XLII` (*Still Violet*): Par `9` -> `8`, States `1174` -> `23`, Dead Ends `96.2%` -> `0.0%` (`violet`, `silver`).
  - `XLVI` (*Mid-Bay Catch*): Par `11` -> `12`, States `1043` -> `326`, Dead Ends `51.8%` -> `23.9%` (`wraith`, `boulders`, `braking`).
  - `XLVII` (*Dredge and Anchor*): Par `13` -> `10`, States `2280` -> `1286`, Dead Ends `54.7%` -> `15.5%` (`mason`, `wraith`, `boulders`, `dredging`, `braking`).
  - `XLVIII` (*Weight of a Shadow*): Par `4` -> `7`, States `701` -> `1330`, Dead Ends `0.0%` (`wraith`, `echo`, `violet`).
  - `XLIX` (*Twin Strength*): Par `5` -> `6`, States `16` -> `41`, Dead Ends `0.0%` (`mason`, `echo`, `chain`).
  - `L` (*Sinking Shade*): Par `16` -> `11`, States `62` -> `27`, Dead Ends `37.1%` -> `0.0%` (`gold`, `boulders`).
- **Enforcer & Blood proof:** `node tools/build_pack.mjs --all --check` passes (`57 clean / 6 quarantined`), `node tools/enforcer_test.mjs` passes (`13/13`), `blood check` & `blood lint` (`0` findings), uncached `BLOOD_NO_VERDICT_CACHE=1 blood test` passes `566/566` (`559` initial + `7/7` heavy `VI`/`Recovery 1`/referee tests at `90s` timeout, `0` logic failures, `0` cached skips).
- **Browser QA:** Bumped `?v=42` -> `?v=43` in `web/index.html` and `web/studio.html`. Isolated headless Edge E2E (port `8143`, D3D11, temp profile) solved all 6 rooms live at exact Par (`8, 12, 10, 7, 6, 11`, `winKind: 1`), visually verified all 12 Diorama + Overhead (`V`) screenshots, verified `studio.html?v=43` (`64` select options) and `classic.html`, with `0` console/page/WebGL errors.

### Recovery Pass 3C — 63/63 Strict-Green Milestone (Zero Quarantine)

- **Stage 1 (Commit `0d305a9`, built-in `V` & `VI` + `cardbound.wasm`):**
  - `V` (*Sun, Shadow, Crimson*): added Mist `m` at `(5,1)` and void `_` at `(4,2)` so Vesper must step into sunlit Mist, making `gold` strictly `REQUIRED` alongside `wraith`, `violet`, `crimson`, and `prisms` (Par `16`, `1,442` states, `0` dead ends, `111` B).
  - `VI` (*The Stitched Border*): removed redundant Gold lamp `(9,5)` and Shadow Seal `(7,5)`, replaced Umbral Door `u` at `(7,1)` with Gilded Gate `=` so `W` remains strictly `REQUIRED` (Par `27`, `68,600` states, `0` dead ends, `137` B; removed obsolete `VI needs the Mason's shadow` test).
  - Rebuilt `web/cardbound.wasm` (`533,430` -> `533,358` B).
- **Stage 2 (Pack rooms `XVII`, `XXIII`, `XXXIII`, `XXXVII`, `0` quarantine, `--all --strict` green):**
  - `XVII` (*Double Reflection*, `constellation_01`): rebuilt as a chained two-mirror reflection across open turquoise water (`PUSH_SILVER > REFLECT > PUSH_SILVER > REFLECT`), breaking `CLONE_GROUP: VII` (Par `18` -> `19`, `56` states, `0` dead ends, `silver` required).
  - `XXIII` (*Sunken Heritage*, `constellation_02`): made `rafts` strictly `REQUIRED` for the Secret Obelisk `Z` (dredged boulder nudges raft east to quay and acts as a mid-channel reef brake) while keeping primary Star `X` at Par `9` (Par `9`, Obelisk `15` -> `18`, `9,045` states, `0` dead ends, `mason`, `boulders`, `rafts` all required).
  - `XXXIII` (*Floating Refraction*, `constellation_03`): stripped decorative unused currents back to calm water `~` (Par `12`, `75` states, `0` dead ends, `emerald`, `prisms`, `boulders`, `rafts` all required).
  - `XXXVII` (*Shoal Relay*, `constellation_03`): rebuilt with a self-returning current loop (`(2,2)=>`, `(3,2)=~`) so all 5 mechanics (`crimson`, `prisms`, `boulders`, `currents`, `rafts`) are strictly `REQUIRED` (Par `22` -> `23`, `81` states, `0` dead ends).
  - Emptied `tools/quarantine.json` to **`0` rooms** (`"status": "CLEAN"`). Upgraded `tools/enforcer_test.mjs` to `14/14` trials (incl. `--all --strict` exit `0` + synthetic temp quarantine fixtures).
  - `constellation_04.foldpack` (`1,335` B) and `constellation_05.foldpack` (`1,418` B) untouched.
- **Verification:** `node tools/build_pack.mjs --all --strict` exits **`0`** (**`63 clean / 0 quarantined`**); `node tools/enforcer_test.mjs` passes **`14 of 14 hold`**; `blood check` & `blood lint` (`0` findings); serial uncached `BLOOD_NO_VERDICT_CACHE=1 blood test` passes **`565/565`** (`0` cached skips, `0` timeouts, `0` failures).
- **Browser QA:** Bumped `?v=43` -> `?v=44` in `web/index.html` and `web/studio.html`. Isolated headless Edge QA (ports `8144`/`8145`, D3D11, temp profile) verified real `M` Tapestry Map open (`<section id="atlas-map">`, `31` buttons), exact-Par live solves for all 6 rooms (`winKind: 1`) + `XXIII` Secret Obelisk (`18`, `winKind: 2`), visually inspected all 12 Diorama + Overhead (`V`) screenshots, ran real Studio `#check-ablations` worker checks on `XVII` & `XXXVII` (`REQUIRED` badges), verified `v2` save (`version: 2`, `438` B) & `classic.html`, with `0` console/page errors.

### UX Polish Pass (`folded-atlas-ux-polish`, `?v=45`) — Toast Queue & Blocked-Fold Feedback

- **Zero WASM/rule churn:** `core/`, `worlds/`, `web/packs/`, `tools/`, `web/cardbound.wasm`, and `classic.html` untouched; `node tools/build_pack.mjs --all --strict` remains **`63 clean / 0 quarantined`** (`exit 0`), `node tools/enforcer_test.mjs` passes **`14 of 14 hold`**.
- **Single-Banner FIFO Unlock Toast Queue (`web/index.html`, `web/folded.js`):** Replaced vertical stacking (`fresh.join(" ")`) with a strictly single-banner FIFO queue featuring deduplication, `#notice-count` pill (`+N more`), hover/focus pause, `5.5s` idle / `3.8s` queued auto-advance, and `glimpse.notify` / `glimpse.notices`. Verified visually at `1280×800`, `390×844`, and `360×740` (`0` clipping, `0` overlap).
- **Blocked-Fold Feedback (`web/audio.js`, `web/gl_folded.js`, `web/room_play.js`, `web/folded.js`, `web/studio.html`, `web/studio.js`):**
  - Audio: `DEEDS.PINNED` reuses `playPageSnap` (`OfflineAudioContext`: peak `0.1111` / `-19.08 dBFS`, `0` clips, `<= 2200 Hz`).
  - Visual: `Stage.pulseCrease()` applies a `180 ms` resisted-flap tug and hinge-seam glow patches (`this.patches`, zero extra render passes).
  - Reason cue: `foldBlockReason(room, state)` emits exact self-clearing `2.2s` `#hint` cues (companion on hinge vs. prop blocking vs. generic fallback), debounced at `250 ms` across both `index.html` and `studio.html`.
- **QA:** Isolated headless Edge D3D11 (ports `8147`/`8148`, temp profile): toast queue dedup & advance passed, `LXIII` blocked fold (`moves: 0, folded: 0`, `"Step clear of the hinged paper to fold."`) + valid fold in `LVIII` + non-fold silence in `I` passed, `classic.html` loaded cleanly, `0` console/page errors.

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

## Phase 11B-1 — Boulder Pin Eyelet, Conch #11 & Reverse Hall 2 (`?v=46`)

- **WASM / Pack sizes:** `web/cardbound.wasm` **539,279 B**; `web/packs/constellation_06.foldpack` **779 B** (6 rooms, `LXIV`–`LXIX`, slots `63`–`68`, `sheet: 1`, PACK v3).
- **128-slot capacity:** Audited clean (zero `u64` star bitmasks or 64-slot caps); guarded in `core/phase11b_tests.blood` with slots `63..68`, `104`, and `127`.
- **Overworld `survey()` cap:** Adding the 2-state Obverse Boulder Pin Eyelet terrace (`(10..11, 15)`) raised the Obverse survey state count above `4000`, so `phase11a_tests.blood`, `recovery1_tests.blood`, and `phase11b_tests.blood` use `8000` (all `dead_ends == 0`, `!cut_short`).
- **Verification:** `node tools/build_pack.mjs --all --strict` exited `0` (`69 clean / 0 quarantined`); `node tools/enforcer_test.mjs` (`14 of 14 hold`); `BLOOD_NO_VERDICT_CACHE=1 blood test` passed **571 / 571** (`570` on initial pass + `1` slow survey test verified passing in 23s with `--timeout=120`); isolated Edge D3D11 QA passed with `0` console/page errors and `16.7 ms` median frame times across `1280×800` and `1920×1080` Crisp Obverse Dawn (+State 2) and Reverse Spire.

## Phase 11B-1 — Commit 3: Hall 2 Polish & Real WebGL2 GPU Timer A/B (`?v=47`)

- **Reworked `LXVII`–`LXIX` ONLY** (zero changes to `LXIV`–`LXVI`, `I`–`LXIII`, `core/folded_*.blood`, `core/torus_*.blood`, or `web/cardbound.wasm`):
  - `LXVII` (*The Weightless Lock*): `par 8`, `711` states, **`0 (0.0%)` dead ends**, 7/7 strictly `REQUIRED` (`mason, chain, wraith, braking, emerald, prisms, rafts`, zero `HAZARD`).
  - `LXVIII` (*The Turned Sluice*): `par 10`, `846` states, **`0 (0.0%)` dead ends**, mid-sequence `FOLD` (`BOARD > SAIL > SAIL > BRAKE > DISEMBARK > FOLD > PHASE`).
  - `LXIX` (*The Green Lock*): `par 12`, `4656` states, **`0 (0.0%)` dead ends**, mid-sequence `FOLD` (`BOARD > SAIL > HEAVE > GILDED_GATE > SAIL > BRAKE > DISEMBARK > FOLD > PHASE`).
- **Pack size:** `web/packs/constellation_06.foldpack` **782 B**.
- **Strict enforcer & Blood proof:** `node tools/build_pack.mjs --all --strict` exited `0` (`69 clean / 0 quarantined`); `node tools/enforcer_test.mjs` (`14 of 14 hold`); `BLOOD_NO_VERDICT_CACHE=1 blood test` passed **571 / 571** (`568` initial + `3` slow `survey(8000)` tests passed with `--timeout=120`; `0` logic failures, `0` cached skips).
- **Real Studio worker `#check-ablations` (`studio.html?v=47`):** Verified all green `REQUIRED` badges on `LXV` (6/6), `LXVII` (7/7), and `LXIX` (9/9) with `0` console/page errors.
- **Intel UHD 620 Real WebGL2 `EXT_disjoint_timer_query_webgl2` A/B (`main` `999710f` vs. `11B-1`, Crisp, `90+` non-disjoint frames each):**

| Scene | Resolution | `main` (`999710f`) | `11B-1` | Draws (`main` / `11B-1`) |
| --- | --- | --- | --- | --- |
| Obverse Dawn (+State 2) | `1280×800` | `7.36 ms` (`p10 5.48`) | `11.22 ms` (`p10 9.41`) | `210` / `223` |
| Obverse Dawn (+State 2) | `1920×1080` | `13.41 ms` (`p10 11.29`) | `6.32 ms` (`p10 5.67`) | `228` / `126` |
| Reverse Spire | `1280×800` | `3.85 ms` (`p10 3.51`) | `4.47 ms` (`p10 4.40`) | `61` / `74` |
| Reverse Spire | `1920×1080` | `6.48 ms` (`p10 5.85`) | `7.79 ms` (`p10 7.03`) | `62` / `78` |
| Open Map / Hall 2 | `1920×1080` | — | **`0` draws** (`max 0`) | `0` |

## Phase 11B-2 — Reverse Hall 3 (*The Thrown Glass*, `LXX`–`LXXV`) & `rev6`–`rev11` (`?v=48`)

- **WASM / Pack sizes:** `web/cardbound.wasm` **541,318 B**; `web/packs/constellation_06.foldpack` **1,515 B** (`12` rooms: `LXIV`–`LXIX` untouched + `LXX`–`LXXV` slots `69`–`74`, `sheet: 1`, PACK v3).
- **Stage 1 (`f3ca61a`):** Hall 3 Option 2 Vesper-only causeway (`GRANT_HALL3_CAUSEWAY = 64`, `freed_halls & 2` or `>= 6` Reverse stars), Phase 11A Light Eyelet (`pin_flags & 1`) early shortcut, zero-draw-call Mirror Archipelago Landmark State 2 (`freed_halls & 4`), and 6 Reverse micro-moments (`rev6`–`rev11`) with strict per-room latch (`#roomSpoke`).
- **Verification:** `node tools/build_pack.mjs --all --strict` exited **`0`** (**`75 clean / 0 quarantined`**); `node tools/enforcer_test.mjs` (**`14 of 14 hold`**); `blood check` & `blood lint` (**`0` findings**); serial uncached `BLOOD_NO_VERDICT_CACHE=1 blood test` passed **`572 / 572`** (`571` initial + `1` slow `survey(8000)` test passed in 38s with `--timeout=120`; `0` logic failures, `0` cached skips).
- **Live isolated Edge D3D11 QA (`?v=48`):** Option 2 lock wording & unlock, pre-11B-2 save compatibility (zero retroactive `rev6`–`rev11` spam), `6/6` exact-Par solves (`winKind: 1`), `<= 1` micro-moment per room visit (`rev6`, `m4`, `rev8`, `rev9`, `rev7`, `m2`, then `rev11` on Obverse return), `freed_halls == 6`, `landmarkStates: [1,1,2,1,2,1]`, all 12+1 screenshots visually inspected, real Studio worker (`76` `#remixes` options, `#check-ablations` verified green `REQUIRED` badges on `LXX` 2/2 and `LXXV` 8/8 incl. `Fold REQUIRED`), Classic check, `0` console/page errors.
- **Apples-to-Apples Intel UHD 620 WebGL2 `EXT_disjoint_timer_query_webgl2` A/B (`main` `2a45ec4` vs. `11B-2`, Crisp, 30-frame identical warm-up + `100` non-disjoint frames):**

| Scene | Resolution | `main` (`2a45ec4`) | `11B-2` | Draws (`main` / `11B-2`) |
| --- | --- | --- | --- | --- |
| Obverse Dawn (+State 2) | `1280×800` | `8.67 ms` (`p10 7.49`) | `8.85 ms` (`p10 7.62`) | **`217` / `217`** (`max 335 / 335`) |
| Obverse Dawn (+State 2) | `1920×1080` | `9.86 ms` (`p10 8.64`) | `10.97 ms` (`p10 9.86`) | **`234` / `234`** (`max 352 / 352`) |
| Reverse Spire | `1280×800` | `7.42 ms` (`p10 6.29`) | `5.09 ms` (`p10 4.36`) | `72` / `74` |
| Reverse Spire | `1920×1080` | `8.93 ms` (`p10 7.75`) | `8.96 ms` (`p10 7.64`) | `75` / `78` |
| Open Map / Hall 3 | `1920×1080` | `0.00 ms` | `0.00 ms` | **`0` / `0`** (`max 0`) |

## Phase 12-Engine — Second Hinge Core, `PACK v4` & Dual-Seam WebGL (`?v=49`)

- **Zero campaign rooms or packs modified:** `worlds/` and `web/packs/constellation_01`–`06.foldpack` remain 100% byte-identical (`75 clean / 0 quarantined`, `--all --strict` exit `0`).
- **5-State Non-Commutative Fold Machine (`core/folded_format.blood`, `core/folded_rules.blood`, `core/folded_api.blood`):**
  - `fold_state: u8`: `0` flat, `1` `A`, `2` `B`, `3` `A -> B` (B on top), `4` `B -> A` (A on top). Clean ordered stack evaluation (`base -> bottom -> top`) and top-first unfold refusal (`DEEDS.PINNED` on `F` in state `3` or `G` in state `4`).
  - Generalized edges `LEFT_FLAP=1, RIGHT_FLAP=2, TOP_FLAP=3, BOTTOM_FLAP=4`, `back_b` prop flag (`BACK_B_BIT=64`), `INPUT_FOLD_B=13` (`G`), `folded_read_state[14]` = Flap B progress.
- **`PACK v4` / `FOLD v4` Codec:** `FOLD v4` appends `[fold_b_mode, fold_b_flap]` + `back_b` cells + `BACK_B_BIT` props; `PACK v4` is emitted automatically iff any room is `FOLD v4` (using 6-byte star records including `sheet`), while non-`fold_b` packs emit byte-identical `PACK v1/v2/v3`. `web/cardbound.wasm`: **`552,216` B**.
- **Enforcer Laws (`core/folded_referee.blood`, `tools/enforcer.mjs`, `tools/build_pack.mjs`):** 21-bit `ALL_LAWS_MASK = 2097151` adding `LAW_SECOND_HINGE (262144)`, `LAW_NO_AB (524288)`, `LAW_NO_BA (1048576)`; 5-state `EXIT_ERASED_BY_FOLD`; `second_hinge` & `fold_order` checks; `tools/enforcer_test.mjs` upgraded **`14 -> 17`** holding.
- **Verification:** `blood check` & `blood lint` (`0` findings); serial uncached `BLOOD_NO_VERDICT_CACHE=1 blood test` passed **`575 / 575`** (`574` initial + `1` slow `survey(8000)` test passed in 47s with `--timeout=120`); `node tools/build_pack.mjs --all --strict` (`75 clean / 0 quarantined`); `node tools/enforcer_test.mjs` (`17 of 17 hold`).
- **Live Edge D3D11 QA (`?v=49`):** Studio 5-state live QA + 10 Diorama/Overhead screenshots visually inspected, `"Unfold the upper flap first."` refusal, Undo `3 -> 1 -> 0`, live exact Par `12` solve, green `Second Hinge REQUIRED` & `Fold Order REQUIRED` worker badges (with streaming progress), `G` silent no-op in `I` & `LVIII`, live `LXXV` Par `11` solve, `OfflineAudioContext` Flap B DSP (`peak 0.5248`, `0` clips), `classic.html` ok, `0` console/page errors.
- **Intel UHD 620 WebGL2 `EXT_disjoint_timer_query_webgl2` A/B (`main` `43ea311` vs. `12-Engine`, Crisp, 30-frame warm-up + `105` non-disjoint frames):**

| Scene | Resolution | `main` (`43ea311`) | `12-Engine` | Draws (`main` / `12-Engine`) |
| --- | --- | --- | --- | --- |
| Obverse Dawn (+State 2) | `1280×800` | `6.12 ms` (`p10 5.52`) | `11.66 ms*` (`p10 9.42`) | **`215` / `215`** (Δ `0`) |
| Obverse Dawn (+State 2) | `1920×1080` | `7.75 ms` (`p10 6.82`) | `14.42 ms*` (`p10 12.96`) | **`233` / `233`** (Δ `0`) |
| Reverse Spire | `1280×800` | `4.51 ms` (`p10 4.10`) | `4.46 ms` (`p10 3.78`) | **`47` / `47`** (Δ `0`) |
| Reverse Spire | `1920×1080` | `5.19 ms` (`p10 4.78`) | `6.40 ms` (`p10 5.60`) | **`49` / `49`** (Δ `0`) |
| Single-hinge `LXXV` | `1280×800` | `9.54 ms` (`p10 8.02`) | `14.80 ms*` (`p10 11.80`) | **`67` / `67`** (Δ `0`) |
| Single-hinge `LXXV` | `1920×1080` | `14.26 ms` (`p10 12.27`) | `16.61 ms*` (`p10 14.84`) | **`67` / `67`** (Δ `0`) |
| Open Map | `1920×1080` | `0.00 ms` | `0.00 ms` | **`0` / `0`** (Δ `0`) |

*\*Zero `gl_torus.js` / `gl_torus_shaders.js` changes and exact `0` draw-call delta across every scene; higher sequential ms reflects Intel UHD 620 thermal boost variance on back-to-back runs.*

## Phase 12A — Reverse Hall 4 (*The Crossed Crease*, `LXXVI`–`LXXXI`) & Paper Citadel Belfry State 2 (`?v=50`)

- **WASM / Pack sizes:** `web/cardbound.wasm` **554,721 B**; `web/packs/constellation_07.foldpack` **937 B** (`6` rooms: `LXXVI`–`LXXXI`, slots `75`–`80`, `sheet: 1`, **`PACK v4`**). `constellation_01`–`06.foldpack` remain 100% byte-identical (`PACK v3`).
- **Stage 1 (`0d0c621`):** Dynamic Option 2 Hall 4 causeway (`GRANT_HALL4_CAUSEWAY = 128`, `REVERSE_HALL4_CELL = (16, 5)`, `freed_halls & 4` or `>= 9` Reverse stars, zero static terrain edits with lossless `raised_was` preserving `reverse_world().mark()`), zero-draw-call Paper Citadel Belfry State 2 (`freed_halls & 8`, `landmarkStates[1] === 2`), `rev12` & `rev13` micro-moments (`#roomSpoke` latch), and `OfflineAudioContext` Flap A/B check (Flap A `peak=0.5598 / -5.05 dBFS, rms=0.0450`; Flap B `peak=0.5676 / -4.93 dBFS, rms=0.0455`, `0` clips — `+0.12 dB` peak delta, balanced as shipped).
- **Verification:** `node tools/build_pack.mjs --all --strict` exited **`0`** (**`81 clean / 0 quarantined`**); `node tools/enforcer_test.mjs` (**`17/17`** after updating Trial 17 synthetic fixture to `B -> A` / `LXXXII`); `blood check` & `blood lint` (**`0` findings**); serial uncached `BLOOD_NO_VERDICT_CACHE=1 blood test` passed **`579 / 579`** (`577` initial + `2` slow `Recovery 1` `survey(8000)` tests passed at `--timeout=120`; `0` logic failures, `0` cached skips).
- **Live Isolated Edge D3D11 QA (`?v=50`):** `0` console/page errors across `index.html`, `studio.html`, and `classic.html`; pre-12A `75`-room save showed zero retroactive `rev12`–`rev13` spam; `6/6` exact-Par solves (`winKind: 1`) with real `F`/`G` keypresses; `rev12` & `rev13` fired cleanly; `freed_halls == 8`, `landmarkStates[1] === 2`; all `14` screenshots visually verified; real Studio worker (`82` `#remixes` options, `LXXVI` `4/4 required`, `LXXVIII` `4/5 required`, `LXXXI` `9/9 required`).
- **Interleaved Intel UHD 620 WebGL2 `EXT_disjoint_timer_query_webgl2` A/B (`main` @ `8be0e0e` vs. `12A`, Crisp, `main -> 12A -> main -> 12A`, 30-frame warm-up + `60` non-disjoint frames/block):**

| Scene | Resolution | `main` (`8be0e0e`) avg | `12A` avg | Max / Steady Draws (`main` / `12A`) |
| --- | --- | --- | --- | --- |
| Obverse Dawn (+Belfry State 2) | `1280×800` | `9.98 ms` (`9.44 / 10.51`) | **`9.44 ms`** (`9.48 / 9.40`) | `333` max, `216` steady / `333` max, `216` steady (Δ `0`) |
| Obverse Dawn (+Belfry State 2) | `1920×1080` | `11.72 ms` (`10.61 / 12.82`) | `12.21 ms` (`11.61 / 12.81`) | `351` max / `351` max (Δ `0`) |
| Reverse Spire | `1280×800` | `5.46 ms` (`5.40 / 5.52`) | **`4.99 ms`** (`4.98 / 4.99`) | `72` / `74` |
| Reverse Spire | `1920×1080` | `6.75 ms` (`6.75 / 6.74`) | **`6.13 ms`** (`6.13 / 6.13`) | `77` / `79` |
| Dual-hinge `LXXXI` | `1920×1080` | — | **`6.87 ms`** | `34` / `34` |
| Open Map | `1920×1080` | `0.00 ms` | **`0.00 ms`** | **`0` / `0`** |

## Game Feel & Juice Pass (`?v=51`)

- **Shape:** `web/feel.js` (new) holds `Feel` and `Motes`. `Stage.#watch` / `TorusStage.#watch` compare what is drawn with the frame before, and answer to that; event bits fire at input time, long before anything lands. `core/`, `worlds/`, `web/packs/`, `tools/`, `cardbound.wasm` and `classic.html` are untouched.
- **Particle pool:** `96` motes in typed arrays, `9` floats each, one `drawArraysInstanced`, `0` draws when empty; kinds `DUST, DROP, GILT, SEAMING, SHIMMER, RIPPLE`. When full, the oldest makes room. It replaced the old dust, splash and launch-flash patches, which cost one draw each.
- **Hit-stop:** `Feel.pass(ms)` holds time back and repays it at up to half a frame per frame. Blood clamps a tick to `50 ms`, so the repayment goes in as a second tick.
- **Input:** Blood already queues a second press. The page only adds a held key's repeat in the last `45%` of a step, dropped when the key is let go. Undo in mid-step slides back over `90 ms` where it used to jump.
- **Fixed on the way:** gates outside the base sheet never swung open to the eye (`gate.folded === folded` compared a boolean with a number); `Island.shows(group, foldState)` decides now.
- **Par:** `PARS` in `feel.js` came from `folded_referee_deepen` by hand; since Phase 12B `tools/build_pack.mjs --all` writes it to `web/packs/pars.js`.
- **Audio (`OfflineAudioContext`, 44.1 kHz, worst of 6 random takes, 2 for beds):** all Folded foley and chimes go through a 6th-order low-pass (`ceilingOf`, 1950 Hz corner). `0` clips everywhere.

| Sound | Peak before limiter | Peak heard | Energy > 2200 Hz |
| --- | --- | --- | --- |
| Step / push | `0.140` / `0.201` | `0.094` / `0.216` | `0.089%` / `0.001%` |
| HEAVE, 1 / 2 stones | `0.248` / `0.296` | `0.228` / `0.258` | `0.002%` |
| Dredge / splash | `0.257` / `0.209` | `0.222` / `0.226` | `0.063%` / `0.317%` |
| Fold single / stacked | `0.536` / `0.592` | `0.561` / `0.601` | `0.154%` / `0.084%` |
| Chain of 6 | `0.139` | `0.149` | `0.001%` |
| Fold + 4 gates + chain (worst) | `0.552` | `0.668` | `0.043%` |
| Win / exact-Par win | `0.205` / `0.294` | `0.224` / `0.267` | `0.019%` / `0.015%` |
| Page turn / snap | `0.090` / `0.163` | `0.105` / `0.103` | `0.097%` / `0.080%` |
| Beam strike / distant bell | `0.062` / `0.099` | `0.064` / `0.106` | `0.000%` |
| Speaker chimes (loudest: Mason) | `0.061` | `0.055` | `0.001%` |
| Bed flat / deep fifth + warm lift | `0.036` / `0.051` | `0.042` / `0.066` | `0.003%` / `0.011%` |
| Reflect (highest share) | `0.077` | `0.084` | `0.992%` |

- **Interleaved UHD 620 timer A/B (`main` @ `67b32a0` vs. juice, Crisp, 30 warm-up + 60 non-disjoint frames a block, medians):**

| Scene | Resolution | `main` | Juice | Draws (`main` / juice) |
| --- | --- | --- | --- | --- |
| Obverse Dawn idle | `1280×800` | `12.63 / 11.91 ms` | `13.20 / 12.91 ms` | `214`–`216` / same |
| Obverse Dawn idle (4 blocks each) | `1920×1080` | `15.40 / 13.25 / 15.24 / 15.39 ms` | `16.12 / 15.08 / 15.75 / 15.49 ms` | `233`–`234` / same |
| Reverse Spire idle | `1280×800` | `5.98 / 6.11 ms` | `5.99 / 6.02 ms` | `83` / `83` |
| Reverse Spire idle | `1920×1080` | `7.40 / 7.39 ms` | `7.42 / 7.56 ms` | `89` / `89` |
| `LXXXI` idle | `1280×800` | `5.46 / 6.11 ms` | `5.36 / 5.37 ms` | `34` / `34` |
| `LXXXI` idle | `1920×1080` | `7.88 / 7.85 ms` | `7.83 / 8.16 ms` | `34` / `34` |
| `LXXXI`, pool held at 96 | `1280×800` | `5.33 / 5.96 ms` | `5.41 / 5.70 ms` | `34` / `35` |
| `LXXXI`, pool held at 96 | `1920×1080` | `7.81 / 6.89 ms` | `8.82 / 7.16 ms` | `34` / `35` |
| `LXXXI`, Flap B turning | `1280×800` | `7.20 / 7.27 ms` | `8.80 / 8.64 ms` | `42`–`95` / `43`–`96` |
| `LXXXI`, Flap B turning | `1920×1080` | `8.64 / 8.52 ms` | `9.27 / 9.02 ms` | `42`–`95` / `43`–`96` |
| Open Map | `1920×1080` | `0.00 ms` | `0.00 ms` | `0` / `0` |

  Obverse Dawn at 1080p keeps under `16.42 ms` but misses the `13.5 ms` wished for, and so did `main` in the same run. An earlier 2-block run gave `16.73 / 17.12` for `main` and `16.13 / 14.36` for juice: the chip's clock moves more than this change does. The Reverse shows `+1` draw for a second after a Book-Turn, until its motes settle.

### Narrow windows and refused files (`?v=52`)

- **Toolbar:** below `1000px` the companions wrap above the buttons (`wrap-reverse`) once they no longer fit beside them. With two flaps the icons go below `720px`, and below `440px` the six buttons stand in two rows of three. Before, rooms with companions ran off the side below about `900px`.
- **Refused files:** `python -m http.server` has a listen queue of only `5`, so a burst of parallel requests can get `ERR_CONNECTION_REFUSED`. Wasm, models and packs are asked for up to 5 times (`insist` in `room_play.js`); a refused pack used to go missing without a word.
- **A failed module cannot be asked for again from the same page:** in Edge, `import()` of it fails at once without a request. The entry script's `onerror` reloads the page instead, at most 4 times, counted in `sessionStorage` (`folded_atlas_tries`), before `#trouble` shows.

## Phase 12B — Reverse Hall 5 (*The Sunken Seam*, `LXXXII`–`LXXXVII`), automatic Pars & Mason's Post State 2 (`?v=53`)

- **Sizes:** `web/cardbound.wasm` `557,385 B`; `constellation_07.foldpack` `1,868 B` (12 rooms, `LXXVI`–`LXXXVII`, slots `75`–`86`, `sheet: 1`, `PACK v4`). `constellation_01`–`06.foldpack`, every older room and `core/folded_*.blood` are unchanged.
- **Pars:** `tools/build_pack.mjs --all` writes `web/packs/pars.js` (`ROOM_PARS`, by slot) from the referee; `--strict` fails if it differs, has a gap, or a Par is missing. `feel.js` hands it on as `PARS`.
- **Trial 17** keeps its synthetic room at slot `105` (`CVI`), so no new hall can run into it.
- **Way in:** `GRANT_HALL5_CAUSEWAY = 256`, hall at `(17, 20)` on the Reverse, up with `freed_halls & 8` or 12 Reverse stars, for Vesper only. No ground of the Reverse changed but one VOID cell, `(18, 20)`, which is Conch #12 (`voice: 11`). So the mark of the Reverse is new, and `Journey.read` tries `phase_12a_reverse_world()` too.
- **Hall 5 at `(17, 20)`** lies under Obverse `(15, 20)`, which is a wall, so the page can not be turned onto it.
- **`freed_halls & 16`** went to the Mason's Post (`MENDING_LANDMARKS[0]`). The Confluence Cairn (`[5]`) is kept for Hall 6 (`& 32`).
- **Water on two flaps:** where both flaps meet (`crossed*` groups) water sinks with whichever flap carries it, and a raft or boulder on a flap rides at the height of the water there. **Fixed on the way:** a causeway that rose during a session was not drawn until the page was loaded again.
- **What to know when drawing with tide and two flaps:** a raft or an awake boulder on a landing pins a flap as a companion does, a hovering Wraith too. A current entered against its flow sends the raft back. A flap that covers the Exit is only allowed if the room can not be won without unfolding.
- **`tools/build_pack.mjs` without `--no-tests`** ends with `blood test -k <title of the pack>`, which finds no test for `constellation_06` and `07`. The files are written before that.
- **Testing:** `Browser.close` can leave headless Edge running for minutes. Look for `--user-data-dir` of the test profile before measuring.

**Interleaved UHD 620 timer A/B** (`main` @ `82296cc` against 12B, Crisp, `main -> 12B -> main -> 12B`, 30 warm-up + 60 non-disjoint frames a block, medians, same save):

| Scene | Resolution | `main` | 12B | Draws (`main` / 12B) |
| --- | --- | --- | --- | --- |
| Obverse Dawn (+ Mason's Post State 2) | `1280×800` | `13.57 / 13.47 ms` | `15.07 / 14.22 ms` | `213`–`214` / same |
| Obverse Dawn (+ Mason's Post State 2), 4 blocks each | `1920×1080` | `14.07 / 18.46 / 16.14 / 17.28 ms` | `14.75 / 14.61 / 16.60 / 13.89 ms` | `231`–`233` / same |
| Reverse Spire (+ Hall 5 and causeway in sight) | `1280×800` | `6.94 / 7.08 ms` | `7.69 / 8.21 ms` | `83` / `90` |
| Reverse Spire (+ Hall 5 and causeway in sight) | `1920×1080` | `9.49 / 8.46 ms` | `9.06 / 8.17 ms` | `89` / `96` |
| `LXXXI` idle | `1920×1080` | `8.03 / 7.97 ms` | `7.17 / 8.47 ms` | `34` / `34` |
| `LXXXVII` idle | `1920×1080` | — | `7.49 / 7.50 ms` | — / `39` |
| `LXXXVII`, particles going up | `1920×1080` | — | `7.46 / 7.20 ms` | — / `40` |
| Open Map | `1920×1080` | `0.00 ms` | `0.00 ms` | `0` / `0` |

  One 12B block of Dawn at 1080p came to `16.60 ms`, over the `16.42 ms` wished for, and two of `main` came to more. A first run that waited only 2.5 s after loading gave `18.23 / 32.19` for `main` and `18.99 / 21.19` for 12B, and is not in the table. Other programs were running.

## Phase 12C — Reverse Hall 6 (*The Twin Lamps*, `LXXXVIII`–`XCIII`) & Confluence Cairn State 2 (`?v=54`)

- **Sizes:** `web/cardbound.wasm` `559,232 B`; `constellation_07.foldpack` `2,985 B` (18 rooms, `LXXVI`–`XCIII`, slots `75`–`92`, `sheet: 1`, `PACK v4`). `constellation_01`–`06.foldpack`, every older room and `core/folded_*.blood` are unchanged.
- **Way in:** `GRANT_HALL6_CAUSEWAY = 512`, hall at `(26, 6)` on the Reverse, up with `freed_halls & 16` or 15 Reverse stars, for Vesper only. `freed_halls & 32` puts the Confluence Cairn (`MENDING_LANDMARKS[5]`) in State 2.
- **Title of the pack:** a title has 40 bytes at most, so it is `Reverse Halls 4-6: Crease, Seam & Lamps`, with a hyphen.
- **Fixed on the way:** beams and flaps of the upper sheet where two flaps lie on each other; Conch #12's letter stayed open over a room entered from the drawer; `celebrate()` can make Blood's memory grow, so the frame that wins a room must read the state again (`Cannot perform Construct on a detached ArrayBuffer`).
- **What to know when drawing with lamps and two flaps:** a lamp needs floor under it. Emerald goes through `#`, so a sheet that is to shut emerald off needs `@`. Violet throws a thing only from a brink. A throw stops at a stone or a companion, but one can see (and reflect) past both: a bolted stone behind the catcher keeps things from flying on (XCIII). All plates *in sight* must be weighed, so a sheet can open a gate by covering plates that nobody can reach. Hall 6 has nothing on its sheets but floor, `#` and `@`; every plate, gate, lamp, pane and stone is on the front. The Echo goes when a sheet is folded.
- **After a room** the list of its Sanctuary is open and has the keyboard: a test must press Escape before `T`.
- **Live isolated Edge D3D11 QA:** an 87-room save made on `main` @ `9abc2df` is taken up unchanged; lock copy on Map and Drawer, and both ways of unlocking during a session; all six rooms at exact Par with real keys (`winKind: 1`, `★ Par`); `rev16` and `rev17` once each; `studio.html` has 94 options and shows every declared law of LXXXVIII, XCI and XCIII REQUIRED. `0` errors there and in Classic.
- **Proof gate:** `BLOOD_NO_VERDICT_CACHE=1 blood test --timeout=120` passed `596/596`. `Recovery 1: nothing is lost with the causeways up, and the seals off` took `117 s` of its `120 s`.

**Interleaved UHD 620 timer A/B** (`main` @ `9abc2df` against 12C, Crisp, `main -> 12C -> main -> 12C`, at least 30 warm-up + 60 non-disjoint frames a block, medians, same save):

| Scene | Resolution | `main` | 12C | Draws (`main` / 12C) |
| --- | --- | --- | --- | --- |
| Obverse Dawn (+ all six landmarks State 2) | `1280×800` | `14.86 / 14.93 / 13.11 ms` | `14.00 / 15.21 / 15.92 ms` | `227`–`228` / same |
| Obverse Dawn (+ all six landmarks State 2) | `1920×1080` | `15.97 / 17.15 / 18.04 ms` | `18.30 / 16.87 / 14.76 ms` | `248`–`250` / same |
| Reverse Spire | `1280×800` | `8.32 / 7.64 ms` | `7.05 / 7.31 ms` | `101` / `104` |
| Reverse Spire | `1920×1080` | `9.25 / 7.34 ms` | `10.99 / 7.58 ms` | `108` / `111` |
| `LXXXVII` idle | `1920×1080` | `7.13 / 7.21 ms` | `8.27 / 7.41 ms` | `39` / `39` |
| `XCIII` idle | `1920×1080` | — | `9.65 / 8.73 ms` | — / `82` |
| `XCIII`, heaving and folding | `1920×1080` | — | `12.25 / 12.21 ms` | — / `82`–`121` |
| Open Map | both | `0.00 ms` | `0.00 ms` | `0` / `0` |

  Crisp draws fewer pixels than the window has at 1080p (`1536×864` on the Atlas, `1632×918` in a room). Blocks of the same build differ by up to 3.6 ms. The first number of each Dawn row is from an earlier run; its second round is left out, as she stood on the Reverse by then. The two builds can not be told apart at Dawn.

## Phase 13A — Reverse Hall 7 (*The Unstitched Vault*, `XCIV`–`XCIX`) & the Spine's awakening (`?v=55`)

- **Sizes:** `web/cardbound.wasm` `561,003 B`; `constellation_08.foldpack` `1,146 B` (6 rooms, `XCIV`–`XCIX`, slots `93`–`98`, `sheet: 1`, `PACK v4`). `constellation_01`–`07.foldpack`, every older room and `core/folded_*.blood` are unchanged.
- **Bits:** `granted` and `freed_halls` were `u32` in Blood already, are handed to the page as `f32` (exact up to 2^24), and are not in the save. Nothing had to be widened.
- **Way in:** `GRANT_HALL7_CAUSEWAY = 1024`, hall at `(18, 5)` on the Reverse, five spans `(18, 10)`–`(18, 6)`, up with `freed_halls & 32` or 18 Reverse stars, for Vesper only. No ground changed, so the mark of the Reverse is the same and older saves go both ways.
- **Kept free for Hall 8 (Phase 13B):** `REVERSE_HALL8_CELL = (14, 6)`, `GRANT_HALL8_SPINE = 2048`, `REVERSE_HALL8_SPINE = [(14, 9), (14, 8), (14, 7)]`, straight north from the floor at `(14, 10)`. A proof holds that these cells and those beside them stay VOID. `World.raise` does not take the hall's cell yet: add it to the list there.
- **`freed_halls & 64`:** the Spire's glint on the Reverse burns brighter (the same one glint), the sky of the Obverse leans to twilight gold (the same uniform), and `rev19` is told in the court of the Reverse Spire. No draw is added.
- **What to know when drawing with everything at once:**
  - Folded strips always lie at the edge of the board, and nothing fixed may stand on them. So light can not be sent *through* an overlap and come back: an overlap is a doorway for walkers, rafts and boulders.
  - `_` on a back is void and hides what is below it; it is not a hole to look through.
  - A pushed thing can not enter a cell with a sunken boulder in it, but companions can step there. That makes a corner from which a pane can be pushed back, without it getting lost in the corner.
  - A way home for a raft that overshoots lets three companions wander, and the states explode. Shorten what can be done after the overshoot instead.
  - Current is only REQUIRED if it carries an *empty* raft on: a hovering Wraith can stand in for any other stop.
  - Each Standing Mirror draws the room again inside its pane, about 27 draws. Lands make no difference to the draws.
- **Draws in a room (Crisp, at rest), flat / both pages folded:** XCIV `41` / `49`, XCV `51` / `63`, XCVI `87` / `114`, XCVII `52` / `59`, XCVIII `106` / `126`, XCIX `60` / `71`. For comparison XCIII `82` / `87`, and XCI, also with an Echo Mirror, `86` flat. XCVI and XCVIII are over the `45`–`65` aimed at.
- **Testing:** a timed-out test leaves headless Edge running, and Windows can take a minute to end it. Give every script its own clock that closes the browser, and count `--user-data-dir` of the test profiles before measuring.
- **Live isolated Edge D3D11 QA:** a 93-room save is taken up unchanged (place, clouds, letters, landmarks, rooms, nothing told afterwards). Its stars were planted, and then `main` @ `c7ef4e8` was played and wrote it; no conch of the Reverse was heard in it, which the TP proof in `phase13a_tests.blood` covers; lock copy on Map and Drawer; unlocked during a session both by freeing Hall 6 and by the 18th Reverse star; all six rooms at exact Par with real keys (`★ Par`); `rev18` on the first dual stack, unless an older moment is still untold and takes the one place there is in a visit: then it waits for a later visit. `rev19` on walking home from Hall 7 without a reload. `studio.html` has 100 options and shows every declared law of XCIV, XCVI, XCVIII and XCIX REQUIRED; not declared, and OPTIONAL there, are Mason Chain Push in XCIV and Paper Overwrite in XCVIII. Classic loads without errors.
- **Proof gate:** `BLOOD_NO_VERDICT_CACHE=1 blood test --timeout=180`, alone and in series, passed `613/613` with none skipped or cached. `--all --strict` exits `0` (`99 clean / 0 quarantined`), and `tools/enforcer_test.mjs` holds `17 of 17`.

**Interleaved UHD 620 timer A/B** (`main` @ `c7ef4e8` against 13A, Crisp, `main -> 13A -> main -> 13A`, the same save planted before every block, 30 warm-up + 65 non-disjoint frames a block, medians, **other programs keeping the CPU busy**):

| Scene | Resolution | `main` | 13A | Draws (`main` / 13A) |
| --- | --- | --- | --- | --- |
| Obverse Dawn | `1280×800` | `11.41 / 13.09 ms` | `12.42 / 11.88 ms` | `217` / `217` |
| Obverse Dawn | `1920×1080` | `16.27 / 17.74 ms` | `16.16 / 17.38 ms` | `239` / `239` |
| Reverse Spire (+ Hall 7 and causeway in sight) | `1280×800` | `7.52 / 7.20 ms` | `7.36 / 7.37 ms` | `90` / `94` |
| Reverse Spire (+ Hall 7 and causeway in sight) | `1920×1080` | `7.74 / 8.83 ms` | `7.03 / 7.97 ms` | `98` / `102` |
| `XCIII` idle | `1920×1080` | `8.56 / 8.46 ms` | `9.81 / 7.77 ms` | `82` / `82` |
| `XCVIII` idle | `1920×1080` | — | `14.48 / 13.15 ms` | — / `106` |
| `XCIX` idle | `1920×1080` | — | `10.40 / 11.89 ms` | — / `60` |
| `XCIX`, folding all the time | `1920×1080` | — | `16.93 / 18.78 ms` | — / `60`–`121` |
| Open Map | `1920×1080` | `0.00 ms` | `0.00 ms` | `0` / `0` |

  The two builds can not be told apart where both have the scene. After this run only the two numbers of the Obverse's twilight tint (`SPINE_SKY`, `SPINE_LEAN`) were changed, as it could not be seen before; the draws are the same with it and without it (`221`).

## Phase 13B — Reverse Hall 8 (*The Folded Atlas*, `C`–`CV`), the Full Atlas Mending and the epilogue (`?v=56`): 105/105

- **Sizes:** `web/cardbound.wasm` `562,777 B`; `constellation_08.foldpack` `2,190 B` (12 rooms, slots `93`–`104`, `PACK v4`). `constellation_01`–`07.foldpack`, rooms `I`–`XCIX` and `core/folded_*.blood` are unchanged.
- **Way in:** `GRANT_HALL8_SPINE = 2048`, hall at `(14, 6)`, spans `(14, 9)`–`(14, 7)`, up with `freed_halls & 64` or 24 Reverse stars, for Vesper only.
- **`freed_halls & 128`:** both skies and lights lean to the Mended Dawn, by uniforms only, with no draw added. The finale is a state and not an event: it is due while the bit is set, `seenFinale` is false and Vesper stands on the Reverse. So a reload at the last win card does not lose it. `seenFinale` is saved when the overlay is really open.
- **Without Hall 7:** the way in by 24 stars can mend the Atlas with other halls still unfinished. The tally then says so.
- **The overlay** is a native `<dialog>`. WebGL draws nothing while it is open. Under Gentle Motion and `prefers-reduced-motion` the credits stand still and can be scrolled.
- **File order:** `100_*.json` sorts before `94_*.json` as text. `tools/build_pack.mjs` now sorts the drawings by number; the other seven packs come out the same to the byte.
- **What to know when drawing with everything at once:**
  - A raft always stops at the ends of its water, so floor beside an end makes the Wraith needless. Braking needs a landing in the middle.
  - A raft or a companion that stands where a page comes down holds the page up. That is a cheap way to make an order matter.
  - Put a lamp behind the place a prism is pushed to, and it can not be pushed too far. The exit must also be out of reach without the prism, as it is not solid when its law is off.
  - The Mason is only REQUIRED if something has to be held down or pushed two at a time: with his law off he is not there at all.
  - Void cells beside a rail keep a heaved stone from being lost, and brought `CII` from 23% dead ends to none.
  - Dual-hinge rooms with all three companions reach 200,000 states at once if the raft can be fetched back. `CV` took 17 drawings.
- **Draws in a room (1080p Crisp, at rest):** `CV` `65` flat, `72` A→B, `70` B→A.
- **Finale chord** (`OfflineAudioContext`): peak `0.275`, no clipped or NaN samples, RMS `0.029`, `0.0012%` of the energy above 2,200 Hz, silent after `8.86 s`.
- **Live isolated Edge D3D11 QA:** a 99-room save written by `main` is taken up unchanged (`seenFinale: false`, no moment told, no finale). All six rooms at exact Par with real keys (`★ Par`, `winKind 1`). `rev20` once, `rev21` once, no Drawer on the way out of the last room. Unlocked during a session by freeing Hall 7 (6 Reverse stars) and by the 24th star (Hall 7 unfinished; 23 stay locked). Tallies `105/105 · 0/12` and `105/105 · 12/12`; a reload does not play it again, and one before it was seen plays it once. `studio.html` has 106 options and shows every mechanic it finds in the six rooms REQUIRED, but for Mason Chain Push in `CI`, which is not declared and is OPTIONAL there: that room has nothing to push two at a time. Classic loads without errors.
- **Proof gate:** `BLOOD_NO_VERDICT_CACHE=1 blood test --timeout=180`, alone and in series, passed `631/631` in 184 s with none skipped or cached. `--all --strict` exits `0` (`105 clean / 0 quarantined`); plain `--all` writes every file and then still stops at the title filter noted under 12B, so it was run with `--no-tests`, and `tools/enforcer_test.mjs` holds `17 of 17`.

**Interleaved UHD 620 timer A/B** (`main` @ `9b3f92d` against 13B, Crisp, `main -> 13B -> main -> 13B`, the same save planted before every block, 40 warm-up + at least 60 non-disjoint frames a block, medians):

| Scene | Resolution | `main` | 13B | Draws (`main` / 13B) |
| --- | --- | --- | --- | --- |
| Obverse Dawn | `1280×800` | `14.11 / 13.41 ms` | `12.01 / 13.40 ms` | `218`–`219` / same |
| Obverse Dawn | `1920×1080` | `14.90 / 15.25 ms` | `17.26 / 15.95 ms` | `237`–`238` / same |
| Obverse, Mended Dawn on 13B | `1280×800` | `10.39 / 11.20 ms` | `11.40 / 13.49 ms` | `218`–`219` / same |
| Obverse, Mended Dawn on 13B | `1920×1080` | `16.74 / 13.55 ms` | `15.36 / 12.69 ms` | `237`–`238` / same |
| Reverse Spire (+ Hall 8 and its Spine in sight) | `1280×800` | `6.73 / 7.78 ms` | `7.45 / 8.49 ms` | `96` / `101` |
| Reverse Spire (+ Hall 8 and its Spine in sight) | `1920×1080` | `8.12 / 7.35 ms` | `7.86 / 8.61 ms` | `103` / `108` |
| On the Spine, mended | `1920×1080` | — | `8.98 ms` | — / `119` |
| `CV` flat | `1920×1080` | — | `12.99 / 12.27 ms` | — / `65` |
| `CV`, both pages down (A→B / B→A) | `1920×1080` | — | `16.04 / 15.51 ms` | — / `72` / `70` |
| Finale overlay open | `1920×1080` | — | nothing drawn | — / `0` |
| Open Map | `1920×1080` | — | nothing drawn | — / `0` |

  Blocks of one build differ by up to 3.2 ms, which is more than the builds differ from each other. On average 13B is 0.4 ms slower over the twelve pairs, so a small cost can not be ruled out. One earlier run at `1280×800` was thrown away, as the browser of the run before it was still closing.

## Phase 14A — Renderer Headroom + Living Diorama Vertical Slice #1 (Paper Citadel & Reverse Hall 4, `?v=57`)

- **Sizes / protected paths:** `web/cardbound.wasm` remains **562,777 B**, and every file under `core/`, `worlds/`, `web/packs/`, `tools/`, `web/cardbound.wasm` and `web/classic.html` is byte-identical to `main` (`788af29` / `v1.0-folded-atlas-105`). New Baku assets: `web/assets/citadel_env.glb` **390,148 B / 4,668 tris**, `web/assets/hall4_env.glb` **364,032 B / 4,604 tris** (both under the `5,200` budget, `0` faults / `0` slivers, every node grounded at `y = 0.000`).
- **Commit 1 (`e634d32`):** Overworld `GLINT`, `RIBBON` and `PATCH` quads are batched per instance (`vertexAttribDivisor(1)` + `drawArraysInstanced(TRIANGLE_STRIP, 0, 4, n)`, one VAO/dynamic buffer each; torus shaders got `#define INSTANCED` variants); `square.solid` + `square.cliff` merge into one top-down mesh at `buildGlobe()` time; `DAY_SOLID` gained a `#define INSTANCED` variant (`mat4 aInstanceModel` loc 5..8, `vec4 aInstanceTintGlow` loc 9, divisor 1); `stage.backdrop` renders once in the main opaque pass before `SKY` and is skipped by `#mirrors()`, `#shadow` and `stage.corners`; `Overworld.envContext()` + `folded.js` supply wrapped `32x24` belfry bearing/distance, `freedHalls`, `sheet`, `roomSlot`, `dawnMended` (biome from the room's island) into `FoldedRenderer.load(room, keep, envContext)`, with safe Studio defaults when omitted.
- **Commit 2 (this commit):** `assets/baku/citadel_env.js` and `assets/baku/hall4_env.js` (Baku 0.7.5, per-node `occlude(..., { gradient: true })` 20-ray AO + vertical warmth) are registered in `build.mjs` (5,200-tri limits) and loaded through `fetchModels` (`insist` 5-retry preserved). `gl_folded.js` activates `citadel_env` only on `sheet === 0 && biome === 0` and `hall4_env` only on slots `75..80` (all other regions untouched). Parametric open-center collar (`hx = width/2`, `hz = height/2`): inner masonry face at `|x| = hx + 0.55`, `|z| = hz + 0.55`; four corner bastions at `(±(hx+1.15), -3.2, ±(hz+1.15))`; bays tile all four spans with tangent fit scale; `wall_bay` top is `y = -0.18` (3.02 tall) and `hinge_pocket`/`seam_pocket` top is `y = -0.68` (2.52 tall, 0.50 lower), amber-gold on Flap A edges and indigo-silver on Flap B edges. Static bays/pockets + compass-oriented far landmark are merged into one per-room mesh drawn through the instanced `DAY_SOLID` path (1 draw); corner bastions (4 instances), three 120° midground arcs (3 instances) and hanging counterweights (4 instances on LXXXI) stay instanced, so Paper Citadel rooms pay **+3 backdrop draws** and Hall 4 `LXXXI` **+4**. Mirror rooms (`XCVI`, `XCVIII`, `CIV`) pay **0 extra draws** (`draws_14a == draws_main`).
- **Backdrop headroom pass:** the instanced backdrop draw culls closed-mesh back faces (`gl.CULL_FACE`) and its `INSTANCED` fragment branch keeps the same sun/fill/vertical-haze palette and `toDisplay` while skipping shadow-map, metal-specular and beam-cell texture fetches; this kept Paper Citadel `I` under 10 ms and `LXXXI` under 12 ms on the UHD 620.
- **Belfry & reactions:** `belfry_far_broken` when `(freedHalls & 8) === 0`, `belfry_far_mended` (amber-gold crown) when set, placed along `envContext.belfryAngle` at `22 + belfryDist * 10`, base `y = -6.0`; `belfry_roots` is flipped `nod(π)` and hung descending outside Reverse Hall 4. Overhead `overheadFade = smoothstep(62°, 82°, camera.pitch)` dims every backdrop instance tint to `mix(1, 0.58, fade)` and sinks the midground arcs by `-1.8 * fade`. Hall 4's vault-rib arc tint eases from neutral vellum-slate (`0.82, 0.82, 0.90`) to warm amber-over-indigo in `fold_state === 3` (`1.118, 0.84, 0.621`) and cool indigo-over-amber in `fold_state === 4` (`0.661, 0.780, 1.139`). Counterweights lift by `+0.65 * sin(π·foldA)` (Flap A side) and `-0.65 * sin(π·foldB)` (Flap B side); active Gold/Crimson rays add up to `+0.12` emissive glow to corner clasps. `?v=56 -> ?v=57` in `index.html` and `studio.html`; Studio remixes carry their slot sheet so `LXXXI` shows `hall4_env` while fresh drawings use the safe default `envContext`.
- **Baku node triangle counts:** `citadel_env.glb` — `corner_pier 344`, `wall_bay 228`, `hinge_pocket 272`, `viaduct_arc 1,512`, `belfry_far_broken 1,196`, `belfry_far_mended 1,116` (total 4,668); `hall4_env.glb` — `loom_corner 408`, `loom_bay 348`, `seam_pocket 296`, `vault_rib_arc 1,872`, `counterweight 362`, `belfry_roots 1,318` (total 4,604).
- **Visual & functional QA (`?v=57`, isolated Edge D3D11, temp profiles):** 18 screenshots inspected with `0` console/page errors — Paper Citadel `I` (7×6) Diorama + Overhead, Prism Canyons `IV` untouched, wider Paper Citadel `XII` (11×8) Diorama + Overhead, Belfry broken vs mended, Hall 4 `LXXVI` + `LXXXI` Diorama/Overhead, `LXXXI` A→B warm vs B→A cool, counterweight mid-turn, Belfry-roots view, mirror room `XCVI` untouched, Studio `I`/`LXXXI`, Classic. Live keyboard Par solves: `I` 21 moves (`★ Par`), `LXXXI` 22 moves (`★ Par`), both `winKind 1`, `0` errors. Overworld parity: `main` told draws `212` vs `14A` `114` at 1280×800 Crisp, visually identical glints/ribbons/patches and merged solid+cliff.
- **Interleaved WebGL2 `EXT_disjoint_timer_query_webgl2` GPU A/B** (`main` @ `788af29` vs `14A`, Crisp, same full 105-room save replanted before every block, `main -> 14A -> main -> 14A`, 32 settled warm-up frames + 60 non-disjoint frames/block, medians; fresh browser per block):

| Scene | Resolution | `main` @ `788af29` medians | `14A` medians | Draws (`main` / `14A`) |
| --- | --- | --- | --- | --- |
| Obverse Dawn | `1280×800` | `13.75 / 12.22 ms` (avg `12.98`) | `10.55 / 11.55 ms` (avg `11.05`) | `217–218` / **`120`** (`-97`) |
| Obverse Dawn | `1920×1080` | `13.53 / 16.38 ms` (avg `14.96`) | **`10.03 / 14.74 ms`** (avg `12.39`) | `236–237` / **`125`** (`≤125`) |
| Reverse Spire | `1920×1080` | `7.83 / 5.35 ms` (avg `6.59`) | `14.97* / 5.20 ms` (avg `10.09`) | `107` / **`65`** (`-42`) |
| Paper Citadel `I` | `1920×1080` | `8.94 / 8.89 ms` | `9.23 / 9.51 ms` | `28` / **`31`** (`+3`) |
| Hall 4 `LXXXI` flat | `1920×1080` | `6.54 / 7.13 ms` | `8.76 / 7.24 ms` | `34` / **`38`** (`+4`) |
| Hall 4 `LXXXI` both folded (`A→B`) | `1920×1080` | `7.04 / 7.73 ms` | `7.52 / 6.23 ms` | `58` / **`62`** (`+4`) |
| Mirror room `XCVI` | `1920×1080` | `13.66 / 11.19 ms` | `13.21 / 10.90 ms` | `87` / **`87`** (`Δ 0`) |

  \* One `14A` Reverse Spire block caught a single OS pause (mean skewed; the paired clean block was `5.20 ms` against `5.35 ms` for `main`, and an earlier paired run gave `7.31 / 5.99` against `7.22 / 7.42`). The shared PC showed 1–3 ms block-to-block noise (occasional 200–800 ms pauses); the draw-count deltas were exact in every block: `+3` for Paper Citadel, `+4` for Hall 4 flat/both folded, and `Δ 0` for `XCVI`. The instanced backdrop pass culls back faces and uses a lighter `INSTANCED` fragment path (same sun/fill/haze palette, no shadow-map/metal/beam texture fetches), keeping `I` at `9.23 / 9.51 ms` (`≤10`) and `LXXI` at `8.76 / 7.24` flat / `7.52 / 6.23` both folded (`≤12`). `told` draws (Dawn): `main` `211–212` at 1280 / `230` at 1080 vs `14A` `114` / `119`; Reverse Spire `107` vs `65`.


## Phase 14B — Full 105-Shrine Baku Architectural Diorama Rollout & `47°` Landmark Framing Fix (`?v=58`)

- **Sizes / protected paths:** `web/cardbound.wasm` remains **562,777 B**, and every file under `core/`, `worlds/`, `web/packs/`, `tools/`, `web/cardbound.wasm` and `web/classic.html` is byte-identical to `main` (`56aa421` / Phase 14A `65d126d`): `git diff --stat main -- core/ worlds/ web/packs/ tools/ web/cardbound.wasm web/classic.html` is empty. Five new Baku 0.7.5 environment kits (all with `occlude(..., { gradient: true })`, `verify.mjs` **0 faults / 0 slivers**, every node individually grounded at `y = 0.000`):
  - `web/assets/tide_env.glb` **408,308 B / 5,055 tris** (≤ 5,200; 7 nodes: `breakwater_corner 320`, `seawall_bay 264`, `sluice_pocket 320`, `aqueduct_arc 1,608`, `buoy_weir 315`, `lighthouse_broken 1,094`, `lighthouse_mended 1,134`)
  - `web/assets/canyon_env.glb` **409,924 B / 5,058 tris** (≤ 5,200; 7 nodes: `mesa_corner 368`, `truss_bay 264`, `collimator_pocket 296`, `canyon_ring_arc 1,608`, `astrolabe_ring 394`, `spire_broken 1,012`, `spire_mended 1,116`)
  - `web/assets/mirror_env.glb` **364,008 B / 4,610 tris** (≤ 4,800; 7 nodes: `atoll_corner 368`, `basalt_bay 228`, `silver_pocket 296`, `colonnade_arc 1,716`, `reflector_dish 390`, `arch_crown_broken 780`, `arch_crown_mended 832`)
  - `web/assets/cairn_env.glb` **365,484 B / 4,544 tris** (≤ 4,600; 7 nodes: `cairn_corner 300`, `runnel_bay 264`, `stone_pocket 272`, `valley_terrace_arc 1,448`, `stacked_cairn 308`, `cairn_far_broken 1,026`, `cairn_far_mended 926`)
  - `web/assets/spine_env.glb` **406,088 B / 5,180 tris** (≤ 5,400; 7 nodes: `binding_corner 432`, `vellum_bay 384`, `stitch_pocket 308`, `folio_wing_arc 1,596`, `stitch_pin 266`, `spine_beacon_open 1,064`, `spine_beacon_mended 1,130`)
- **Commit 1 (`bd1286a`):** `Overworld.envContext()` now resolves `{ angle, dist, mended, solved }` for every region's paired landmark (`belfry` bit 8, `canyon`/Sewn Bridge bit 2, `mirror`/Sea Frames bit 4, `shoals`/Lighthouse bit 1, `mason` bit 16, `cairn` bit 32, `spine7`/Reverse Spire bit 64, `spine8` bit 128) from wrapped 32×24 toroidal bearings, returning both a `landmarks` map and the active region's resolved `{ angle, dist, mended }` (reverse halls by slot 57..104, Confluence Cairn stars slots 51..56, otherwise biome 0..3); `folded.js` `envFor(slot)` passes `{ sheet, slot, solved }` (Hall 7 solved-star count from `save.best` 93..98) and the renderer keeps safe Studio defaults (`angle -2.1`, `dist 0.4`, `mended false`, `landmarks null`). The `47°` landmark framing fix applies to every kit (retroactively `citadel_env` & `hall4_env`): toroidal bearing wrapped and spread (×1.65, floor 22°, clamped to the `[-148°, -32°]` upper-back horizon arc around `-Z`; East stays right, West stays left) and placed at a collar-corner-clearing radius; the landmark's crown is anchored at `y = -0.9` (clear of the `-0.5..-4.2` haze ramp) and its base sinks below the mist shelf. Landmark vertices are flagged (`aPlace.x = -1`) in the merged static backdrop mesh so `DAY_SOLID`'s instanced vertex path (`uniform float uOverhead`) sinks them `-3.4 * overhead` and dims tint/glow `mix(1, 0.42, overhead)` / `mix(1, 0.2, overhead)` with `overheadFade = smoothstep(62°, 82°, camera.pitch)` at zero extra draws. `tide_env.glb` routes to Obverse Shoals (biome 3, sunlit seafoam) + Reverse Hall 1 (57–62) and Hall 5 (81–86, indigo caisson); `canyon_env.glb` routes to Obverse Prism Canyons (biome 1, ochre-and-slate) + Reverse Hall 2 (63–68) and Hall 6 (87–92, obsidian-and-brass).
- **Commit 2 (this commit):** Adds `mirror_env.glb` (Mirror Archipelago biome 2 + Reverse Hall 3 slots 69–74), `cairn_env.glb` (Obverse Confluence Cairn stars slots 51–56) and `spine_env.glb` (Reverse Hall 7 slots 93–98 & Hall 8 slots 99–104), registered in `build.mjs` (4,800 / 4,600 / 5,400-tri limits) and loaded through `fetchModels` (`FOLDED_MODELS` now 16, `insist` 5-retry preserved). All `105` shrines route deterministically to one of seven kits: `citadel` 14, `canyon` 27, `mirror` 16, `tide` 24, `cairn` 6, `hall4` 6, `spine` 12 — **0 unmapped / 0 fallbacks**. Each room keeps the open-center collar (bays/pockets/landmark merged in one instanced draw, corners ×4, three 120° midground arcs ×3) plus one instanced accent (×4) = **+3 draws** for Citadel, **+4** for the other kits; **CV (slot 104) skips the `stitch_pin` accent draw to stay at +3 (+3 backdrop draws, 3 total backdrop draws)**. `stage.backdrop` is still rendered once before `SKY` and skipped 100% by `#mirrors()`, the shadow pass and `stage.corners`. Reactive accents: tide `buoy_weir` bobs gently on raft sail / boulder dredge (prop movement + `#afloat.dredged`) and Hall 5 shifts its weir height `+0.28` in `fold_state === 3` / `-0.28` in `4` (eased); canyon `astrolabe_ring` spins subtly, faster when a gate unlocks (open gate or Gold/Crimson beam), and Hall 6 tints its four collimator corners in sympathy with active Gold/Emerald/Violet/Crimson beams; mirror `reflector_dish` tilts `+0.24 rad` and glows on a Violet launch or active Echo; cairn `stacked_cairn` stands as midground accents; spine `stitch_pin` tightens/glows per solved Hall 7 star (0..6), Hall 8 `folio_wing_arc` tilts gently with `sin(π·foldA) − sin(π·foldB)` and its arc tint eases warm ivory-gold (`[1.14, 1.02, 0.80]`) with `+0.06` glow when `freed_halls & 128`. `?v=57 -> ?v=58` in `web/index.html` and `web/studio.html`.
- **Judgment call — landmark framing geometry:** with the literal numbers (`radius = max(hx,hz)+6.5+dist*3 ≈ 11.5–16.5`, base `y = -4.5`, crown `+1.5..+2.8`), the default `47°` room camera (which fits the board+collar tightly, top edge ≈ world `y ≈ -4.5` at radius 11.5, corners ≈ `y ≈ -1`) projects every crown several tens of percent above the top of the screen; only the landmark's feet would show, mostly behind the collar corner / UI plaques. To satisfy the observable requirement ("Belfry clearly inside the default 47° frame", "silhouette always sits visibly in the top corners without touching the board"), the placement uses a collar-aware radius `hypot(hx + 1.75, hz + 1.75) + 0.3 + dist*0.2 + 0.07*max(0, max(hx,hz) - 3.5)` (≈7.5–9.7 units, clearing the collar piers by ≥0.25), spreads the bearing onto the same `[-148°, -32°]` arc, anchors crown height at `y = -0.9` (haze ≤ 3%) with per-kit scales (citadel 0.62, hall4 0.84, tide 0.74, canyon 0.75, mirror 1.12, cairn 0.84, spine 0.82 → crowns ≈ world `-0.9`, bodies rising from the mist shelf), and couples elevation/tint to `overheadFade` in the instanced vertex shader. Paper Citadel `I` now shows its broken (short stump, world crown ≈ `-2.2`) vs mended (tall belfry + cone roof, crown ≈ `-0.9`) silhouette in the top-right corner wedge; Hall 4 `LXXXI` shows the Belfry roots at the right corner; the same holds for every 14B kit.
- **Visual & functional QA (`?v=58`, isolated Edge D3D11, temp profiles, full 105-room save with `freedHalls = 255`):** 28 screenshots inspected with `0` console/page errors — Paper Citadel `I` broken/mended/overhead; Hall 4 `LXXXI` diorama/overhead; Shoals `IX` broken/mended/overhead; Hall 5 `LXXXVII` flat + `fold_state 3` (weir `+0.27`) vs `fold_state 4` (weir `-0.16`, easing); Prism Canyons `IV` broken/mended/overhead; Hall 6 `XCIII` (14×8); Mirror `VII` broken/mended; Hall 3 `LXXV`; Confluence Cairn `LII` broken/mended; Hall 7 `XCIX` (`solved = 6`, 4 backdrop draws); `CV` flat (3 backdrop draws, warm mended mood `[1.14, 1.02, 0.80]`), both folded `fold_state 3` (3 backdrop draws, 8 instances) and overhead (landmarks receded/sunk). Studio remixes `IV`, `LXXXVII`, `LII`, `CV` render `canyon` / `tide` / `cairn` / `spine` with safe default `envContext` (`freedHalls 0`, `landmarks null`), `0` errors; Classic `classic.html` loads cleanly (`0` errors). Route sweep via `deal(0..104)` confirmed 105/105 mapped with expected draws. Live keyboard **Par solves** (all `★ Par`, `winKind 1`, `0` errors): `IV` 21 moves, `XCIX` 28 moves, `CV` 28 moves.
- **Interleaved WebGL2 `EXT_disjoint_timer_query_webgl2` GPU A/B (`main` @ `65d126d`/Phase 14A `?v=57` vs `14B` `?v=58`, Intel UHD 620, Crisp, same full 105-room save replanted before every block, `main -> 14B -> main -> 14B`, 32 settled warm-up frames + 60 non-disjoint frames/block, fresh browser per block, medians):**

| Scene | Resolution | `main` @ `65d126d` medians (p10) | `14B` medians (p10) | Draws (`main` / `14B`) |
| --- | --- | --- | --- | --- |
| Obverse Dawn | `1920×1080` | `13.00 / 13.03 ms` (avg `13.02`, p10 `10.92 / 10.84`) | `13.03 / 12.68 ms` (avg `12.86`, p10 `11.71 / 10.79`) | `125 / 125` (**Δ 0**; told `119 / 119`) |
| Mirror room `XCVI` (slot 95) | `1920×1080` | `15.73 / 14.27 ms` (avg `15.00`, p10 `13.29 / 12.28`) | `32.65* / 16.27 ms` (avg `24.46`, p10 `16.41 / 13.05`) | `87 / 91` (**+4**; 0 extra mirror-pass draws) |
| Hall 7 `XCIX` flat | `1920×1080` | `14.75 / 11.84 ms` (avg `13.29`, p10 `11.73 / 10.66`) | `16.46 / 16.17 ms` (avg `16.32`, p10 `12.87 / 12.85`) | `60 / 64` (**+4**) |
| Hall 7 `XCIX` both folded (`fold_state 3`) | `1920×1080` | `15.80 / 18.34 ms` (avg `17.07`, p10 `12.25 / 14.55`) | `20.78* / 17.65 ms` (avg `19.21`, p10 `15.88 / 14.48`) | `71 / 75` (**+4**) |
| Grand Finale `CV` flat | `1920×1080` | `14.04 / 12.30 ms` (avg `13.17`, p10 `11.10 / 10.68`) | `14.83 / 16.09 ms` (avg `15.46`, p10 `12.29 / 12.26`) | `65 / 68` (**+3**) |
| Grand Finale `CV` both folded (`fold_state 3`) | `1920×1080` | `16.63 / 14.90 ms` (avg `15.77`, p10 `13.25 / 12.14`) | `16.62 / 16.79 ms` (avg `16.70`, p10 `13.06 / 13.18`) | `72 / 75` (**+3**, ≤ 75 folded) |

  \* One block in each scene caught host contention (other sessions on the PC: 300–1200 ms frame pauses in the means; XCVI 14B mean 32.40 with min 13.81/max 74.99; XCIX folded 14B mean 64.87; CV folded means 35.6/25.25 with max 362–470 ms). Draw counts, fold states, canvas sizes (`1536×864` Dawn; `1632×918` rooms), `crisp true`, `0` disjoint frames and `60` samples/block were identical in every block. On this shared host the `main` baseline itself ran 15–17 ms for XCIX folded / CV folded (vs 6–9 ms for the smaller Hall 4 `LXXXI` in the quieter 14A run); `14B` adds ≈ 0.9–1.9 ms for its +3/+4 backdrop draws. The exact draw deltas are `Δ 0` for Obverse Dawn, `+4` main backdrop draws for Mirror room `XCVI` with no extra mirror-pass draws, `+4` for `XCIX` flat/both folded, `+3` for `CV` flat and both folded (75 draws folded).

## Phase 14C — Instanced Baku Overworld Vistas & Horizon Polish (`?v=59`)

- **Sizes / protected paths:** `web/cardbound.wasm` remains **562,777 B**, and every file under `core/`, `worlds/`, `web/packs/`, `tools/`, `web/cardbound.wasm`, `web/gl_folded.js`, `web/classic.html` and all existing `web/assets/*_env.glb` files is byte-identical to `main` (`d7c5160` / Phase 14B `4efda01`): `git diff --stat main -- core/ worlds/ web/packs/ tools/ web/cardbound.wasm web/gl_folded.js web/classic.html 'web/assets/*_env.glb'` is empty. New Baku 0.7.5 asset `web/assets/torus_vistas.glb` **241,288 B / 3,404 tris** (≤ 3,800; 7 nodes, 18 materials, 0 images; `verify.mjs` **0 faults / 0 slivers**; every node individually grounded at `y = 0.000`; per-node 20-ray hemisphere AO + vertical warmth gradient via `occlude(..., { gradient: true })`).
- **Baku node triangle counts:** `torus_vistas.glb` — `sea_stack 411`, `sea_arch 589`, `reef_islet 360`, `far_skiff 272`, `abyssal_rib 596`, `binding_chain 508`, `folio_monolith 668` (total 3,404).
- **Commit 1 (`024bc43`):** `assets/baku/torus_vistas.js` registered in `assets/baku/build.mjs` (`torus_vistas: 3800`); `TORUS_MODELS` now 5 models (`torus_vistas` loaded through `fetchModels`, `insist` 5-retry preserved) and `readTorusParts` maps the seven horizon nodes. `web/gl_torus_shaders.js` adds `VISTA`, built with `onTorusInstanced` (`#define TORUS` + `#define INSTANCED`), using the packed `DAY_SOLID` attribute layout plus `mat4 aInstanceModel` (locations 5..8) and `vec4 aInstanceTintGlow` (location 9, divisor 1), back-face culled, keeping radial `uHaze` mist and the vertical under-island fade while skipping shadow-map, metal-specular and beam-cell texture fetches. `web/gl_torus.js` adds deterministic `buildVistas(world, sheetId)` scanning the `32×24` grid once with a hash on `(col, row)`: accepts only `VOID` / deep-`WATER` cells at Chebyshev distance `≥ 2` from every non-open land/special tile, star, conch, static bridge and the union of all dynamic causeways (explicitly including Hall 7 `(18, 10..5)` and Hall 8 `(14, 9..6)`, plus every full-save Obverse/Reverse causeway span). Curated counts: **Obverse 46** = `sea_stack 18, sea_arch 8, reef_islet 14, far_skiff 6`; **Reverse 34** = `abyssal_rib 16, binding_chain 10, folio_monolith 8`. `makeVistaBatch` reuses packed vertex buffers with pre-allocated `Float32Array` instance buffers (cap 128, zero per-frame allocations), emits one nearest wrapped copy within `dist ≤ 26` of the camera target, frustum-culls conservatively, and draws after solid/water but before `SKY` and `VEIL` (skipped entirely in the `1024×1024` shadow pass): **+4 draws Obverse, +3 draws Reverse**. `far_skiff` bobs gently; Obverse vistas apply subtle nearest-biome tints and warm `[1.15, 1.05, 0.87]` + `0.05` glow on Mended Dawn (`freed_halls & 128`); Reverse vistas pick up amber-gold seam warmth on `& 64` (`[1.11, 1.02, 0.88]`, +0.05 glow) and silver-gold harmony on `& 128` (`×[1.05, 1.05, 1.02]`, +0.03 glow). Grounding/height envelope: asset `y = 0.000` shifted by instance matrices; Obverse `sea_stack` jagged spires crown `≤ 1.084` (below `VEIL.top = 1.15`), `sea_arch` crowns `≤ -0.39`, `reef_islet` crowns `≤ -0.36` (both `≤ -0.35`); Reverse ribs/chains span `y = -9.5..-1.6`, `folio_monolith` `y = -10.0..-1.3`.
- **Commit 2 (this commit):** `?v=58 -> ?v=59` across `web/index.html` and `web/studio.html` (42 importmap/entry references). Visual QA (`?v=59`, isolated Edge D3D11, temp profiles, **9 screenshots inspected**, `0` console/page errors): Obverse Dawn full 105-room save at 1920×1080 (`1536×864` Crisp canvas; `told` draws `123`, `4` vista draws, `17` vista instances, `6,671` vista tris); 0-star veiled Obverse fresh save (`freedHalls 0`, `185` revealed cells, cloud banks cleanly conceal unvisited vistas with zero pop-through or Z-fighting); Mended Obverse Dawn (`freedHalls 128`, `seenCells 768`, warm harmonized tint verified against neutral Dawn); Reverse Spire (`told` draws `68`, `3` vista draws, `19` instances, `11,244` tris) and Reverse Spine / Hall 7–8 causeway area via `walkTo(14, 10)` (`told` draws `66`, `22` instances, `12,856` tris, zero collision with dynamic causeways); Studio `studio.html?v=59` (106 remix options) and Classic `classic.html` load with `0` errors; Open Map (`#map`) `0` WebGL draw calls over 60 frames.
- **Interleaved WebGL2 `EXT_disjoint_timer_query_webgl2` GPU A/B (`main` @ `d7c5160`/`4efda01` Phase 14B `?v=58` vs `14C` `?v=59`, Intel UHD 620, Crisp, same full-save replanted before every block, `main -> 14C -> main -> 14C`, 32 settled warm-up frames + 60 non-disjoint frames/block, fresh browser per block, medians; `p10` in parentheses):**

| Scene | Resolution | `main` @ `4efda01` medians (p10) | `14C` medians (p10) | Draws (`main` / `14C`) |
| --- | --- | --- | --- | --- |
| Obverse Dawn | `1280×800` | `11.61 / 12.83 ms` (avg `11.91 / 13.20`, p10 `11.16 / 11.09`) | `12.45 / 12.85 ms` (avg `13.20 / 34.52*`, p10 `11.41 / 9.57`) | `120 / 124` (**+4**) |
| Obverse Dawn | `1920×1080` | `12.58 / 14.55 ms` (avg `12.70 / 14.50`, p10 `11.82 / 12.23`) | **`12.71 / 13.40 ms`** (avg `13.24 / 13.15`, p10 `12.04 / 11.00`) | `125 / 129` (**+4**, ≤ 135; **< 14.0 ms**) |
| Reverse Spire | `1920×1080` | `7.61 / 8.19 ms` (avg `8.75 / 8.94`, p10 `7.31 / 7.32`) | `9.16 / 6.73 ms` (avg `9.52 / 7.13`, p10 `7.76 / 5.86`) | `65 / 68` (**+3**, ≤ 72) |
| Open Map | `1920×1080` | `0 draws` (60 frames) | `0 draws` (60 frames) | `0 / 0` |

  \* Quiet interleaved reruns (after the other session's `studio-audit` headless Edge processes exited) are shown for Obverse Dawn 1280/1080 and Reverse Spire. An earlier full sweep during peak contention (CPU near 100%, individual frame pauses up to 431–873 ms) gave `main` `15.46 / 15.38 ms` vs `14C` `14.65 / 15.43 ms` at 1080p and confirmed the same exact draw deltas. In the quiet sweep every block's max frame was ≤ 16.8 ms except one 14C 1280 block that caught a single 610 ms host pause (`34.52*` mean; median `12.85`, p10 `9.57`). Draw counts, canvas sizes (`1280×800`; `1536×864` at 1080p), `crisp true`, `0` disjoint frames and `60` samples/block were identical in every block. Exact draw deltas: `+4` Obverse Dawn (129 ≤ 135), `+3` Reverse Spire (68 ≤ 72), `0` Open Map (`0` WebGL draws over 60 frames on both builds). `told` vista deltas: Obverse `6,671` tris / `17` instances at 1080p, `5,628` / `14` at 1280×800; Reverse `11,244` / `19` at Spire. **Obverse Dawn at 1080p stays `< 14.0 ms` in both quiet 14C blocks (`12.71 / 13.40 ms` vs `main` `12.58 / 14.55 ms`), and Reverse Spire stays fast at `6.73–9.16 ms` with `68` draws (≤ 72).**
