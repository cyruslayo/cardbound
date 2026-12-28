# Baku notes

Verified on 2026-12-26 on this PC (Windows 11 Pro 10.0.26100, x64, Intel UHD 620). Everything here was run on this machine unless it
is marked **documented, not tested**. Baku is young and changes quickly: check this file again after any upgrade.

## What it is

[Baku](https://github.com/anomalyco/baku) is Blender 5.3 without a window, driven by commands and scripts. It is written in Rust and
licensed GPL-3.0-or-later. Scripts are **Psychoscript**: JavaScript with Blender's `bpy` module. There is no Python.

| | |
| --- | --- |
| Version | `ba 0.7.5 (9664773 2026-12-18)`, with Blender 5.3.0 |
| Download | Prebuilt Windows x64 zip, 316,909,299 bytes (302.2 MiB), sha256 `5ba52a8a...b6b0` |
| Unpacked | 672 MB in 1,518 files |
| Location | `%USERPROFILE%\.local\baku\current\bin\ba.exe` (**not** on PATH) |
| State | `%USERPROFILE%\.baku` (the installer also names `%APPDATA%\baku`, which does not exist here) |

The development branch was at `63f0278` that day. Building from source is documented, not tested.

## Installing

The official `install.ps1` from the release was read before it was run. It checks a signature and the zip's SHA-256. It was run with `-NoPath` and the
`BAKU_PREFIX` folder set to `%USERPROFILE%\.local\baku`; without that it uses `%LOCALAPPDATA%\baku`. `BAKU_INSTALL_VERSION` picks a version.

To remove Baku, delete `%USERPROFILE%\.local\baku` and `%USERPROFILE%\.baku`, and `%APPDATA%\baku` if there is one. The game does not need it: only rebuilding the models does.

## Building the miniatures

From `cardbound/`:

```powershell
node assets/baku/build.mjs
```

About 17 seconds for the four of Milestone 1A; the four of 1B come on top. `node assets/baku/build.mjs skiff` builds one, and `--sheet` also renders contact sheets (slow, on the CPU).
`node assets/baku/verify.mjs` checks the finished files byte by byte, without Baku.

- `assets/baku/<name>.js` is the source of each model, and `assets/baku/lib/kit.js` holds the shared tools.
- The script insists on Baku 0.7.5. It looks in `%BAKU_BA%`, then the two folders above.
- Each model gets a session of its own, which is always shut down. Files reach `web/assets/` only if every one passes.
- A model over 4,000 triangles is refused.
- **Rebuilding gives the same model but not always the same bytes.** Two builds were compared: every triangle, corner and colour matched, but the order they
  are stored in can change, so a file's hash may differ. Git will then show a change that means nothing.
- After a rebuild, raise `?v=` in `web/index.html`. The `.glb` addresses take the same number.

| File in `web/assets/` | Bytes | Triangles | Corners stored | Nodes | Materials | x | y | z |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `cartographer.glb` | 174,132 | 3,976 | 3,902 | cartographer | 10 | -0.250 to 0.250 | 0 to 0.730 | -0.276 to 0.250 |
| `skiff.glb` | 145,992 | 2,844 | 3,438 | skiff | 5 | -0.451 to 0.480 | 0 to 0.479 | -0.308 to 0.308 |
| `lantern_prop.glb` | 167,080 | 3,996 | 3,829 | lantern, flame | 5 | -0.322 to 0.323 | 0 to 1.150 | -0.322 to 0.322 |
| `moon_prop.glb` | 186,264 | 3,848 | 4,363 | astrolabe, crescent | 6 | -0.407 to 0.541 | 0 to 0.666 | -0.398 to 0.312 |

| `wraith.glb` | 198,616 | 2,168 | 4,976 | core, wraith | 6 | -0.222 to 0.222 | 0 to 0.878 | -0.238 to 0.354 |
| `key_prop.glb` | 35,688 | 440 | 860 | key | 2 | -0.319 to 0.290 | 0 to 0.086 | -0.142 to 0.134 |
| `arch_kit.glb` | 226,068 | 2,740 | 5,227 | 13 pieces, below | 12 | -0.515 to 0.515 | 0 to 0.530 | -0.449 to 0.449 |
| `observatory_props.glb` | 92,184 | 1,968 | 2,068 | chart, dividers | 6 | -0.762 to 0.762 | 0 to 0.275 | -0.615 to 0.363 |

**`arch_kit.glb`** holds the repeated pieces, each at most 320 triangles (`MOST_IN_A_PIECE` in `build.mjs`): wall 140, pillar 104, gate_posts 252, gate_arch 228,
gate_chevron 40, door_posts 200, door_leaf 232, umbra_posts 180, umbra_leaf 180, bridge_piers 260, bridge_deck 300, portal_frame 320, portal_gems 304. A gate, door
or bridge is made of two or three of them, so that what stands still can be stamped into the card and what moves can not. Pieces are shaded apart
(`occludeApart`), or they would darken each other where they lie in the file.

None of them has images or UVs: colour, metalness and roughness are material factors, and creases are darkened by `COLOR_0`.

The figure faces -z, the skiff's bow and the astrolabe's hand point to +x. One unit is one room. All stand on y = 0, centred on the
place they are put. The flame and the crescent are nodes of their own.

## Commands used

| Command | What it does |
| --- | --- |
| `ba --version` | Version and commit |
| `ba --session NAME script FILE.js --root DIR --params JSON` | Runs a script; it may only write inside `DIR`. The reply is JSON |
| `ba --session NAME session.info` | What a session holds |
| `ba --session NAME session.shutdown` | Closes it. Sessions stay in memory until then |

Inside a script, `ba.session.reset({})` empties the scene, `ba.asset.export({ path, objects, export_animations, budget })` writes a `.glb`, and
`ba.render.contact_sheet({ ... })` renders several views.

## What it can do

| Capability | Result |
| --- | --- |
| Mesh from points, primitives, curves with bevel | Works |
| Screw, Solidify, Bevel, Armature modifiers; convert, join, sharp edges by angle | Works |
| `scene.ray_cast` | Works, about 94 microseconds a ray |
| `.glb` export | Works: valid glTF 2.0, y up, 16-bit indices |
| PBR base colour, metalness, roughness | Exported as factors. Factors at glTF's own default are left out |
| Emission | Exported, with `KHR_materials_emissive_strength` |
| Vertex colours | Exported as `COLOR_0`. Multiplying one by a colour in the material exports both |
| UVs, tangents | UVs exported; tangents only by `export.glb` |
| Textures | A base colour and a normal image were embedded as PNG |
| Skin and bones | Joints and weights exported |
| Animation | `bpy.ops.export_scene.gltf` wrote an action with 6 channels. `export.glb` writes the current frame only. Through `ba.asset.export`: documented, not tested |
| Triangle budget | `budget: { triangles }` refuses a model that is over |
| Cycles render on the CPU | Works, about 3 s for a small contact sheet |
| Workbench preview, EEVEE | **Preview fails here**: `No GPU backend could be initialised`. EEVEE needs the GPU too and was not tested |
| Baking occlusion to vertex colours | **Fails**, see below |
| Baking to images: `bake.maps` (GPU), Cycles on the CPU | Documented, not tested |
| `.gltf`, USD, Alembic, OBJ, STL, FBX export | Documented, not tested |
| Meshopt and Draco compression, MCP server | Documented, not tested |
| `mesh.sculpt_strokes`, `mesh.remesh`, `mesh.boolean`, `mesh.decimate`, `texture.*`, cloth, fluid | Documented, not tested |

Baking to vertex colours:

```text
bpy.ops.object.bake: Render image transfer: target "VERTEX_COLORS" cannot return an in-memory image
```

The development README describes it, but 0.7.5 does not have it. `occlude` in `kit.js` casts its own rays instead and stores the result as `COLOR_0`.

**The miniatures are static on purpose.** Rigs and animation do export, but the renderer already drives breathing, leaning, hopping and wall
bumps from Blood's state.

## The landmarks of the Atlas

`assets/baku/atlas_props.js` makes `web/assets/atlas_props.glb`: 6 nodes, 2,721 triangles, 157 KB, 11 materials, base at y = 0, corners shaded by
cast rays. `lighthouse` has 678 triangles, `foundry_anvil` 438, `confluence_cairn` 403 (one mesh, drawn in all four seas), `belfry_tower` 420, `tidal_gate` 410 and `spire_monument` 372.

- **The part that lights up has a material of its own**, `Lamp glass`. The game splits a landmark by that name (`share` in `gl_renderer.js`) and
  paints the lamp apart from the rest, so that a Beacon can be lit without a second model. Renaming the material stops the game with an error.
- The first draft had 3,186 triangles, and the budget of the build refused it. Most of the saving came from fewer sides on small round parts.
- The islands, the frame and the obelisk are not from Baku. They are built in `gl_atlas.js` and `gl_meshes.js` from the same `Builder` as the cards.

## The sunlit islands (Grand Phase 1)

| File | Triangles | Bytes | Pieces |
| --- | --- | --- | --- |
| `mason.glb` | 2,996 | 197,300 | the Iron Mason |
| `citadel_kit.glb` | 1,512 | 129,936 | tile, wall, skirt, pillar, push_block, ivy, plate, shrine |
| `canyon_kit.glb` | 1,466 | 122,348 | tile, wall, skirt, emitter, lens, mirror, crimson_posts, crimson_bars, seal |

- `build.mjs` refuses a piece of either kit over 280 triangles. A bevel in two segments is what most often breaks that.
- The two kits stay under the 1,800 triangles that the brief guessed at, because every piece is repeated up to 100 times.
- `skirt` is 1 high and hollow, open at the top. The game stretches it to a depth that grows inland. `lib/rock.js` takes its roughness from the place of each corner, so a rebuild gives the same rock.
- `lens` is white and apart from its `emitter`, so that one model serves all four colours.
- To build only some: `node assets/baku/build.mjs mason citadel_kit canyon_kit`. The older models were not rebuilt.

## The islands of glass and water (Grand Phase 2)

| File | Triangles | Bytes | Pieces |
| --- | --- | --- | --- |
| `archipelago_kit.glb` | 1,653 | 132,180 | tile, wall, skirt, cypress, pine, mirror_frame, echo_frame, pane |
| `shoals_kit.glb` | 1,507 | 117,504 | tile, wall, skirt, bollard, boulder, rock, raft |

- No piece is over 280 triangles, and `build.mjs` refuses one that is.
- **`deliver` moves a whole kit so that its lowest corner is at 0.** One piece that reaches below its floor lifts all the others. So `cypress` and `pine` stand 0.62 up, on a ledge of their own, and `bollard`
  0.3: the game puts them back down (`Island` in `web/gl_folded.js`).
- **The mirrors are tents of two leaning panes.** An upright pane can not be seen from straight above. `pane` is the one on the +x side; the game turns it for the other. Its middle and slope are
  written in `gl_folded.js` as `PANE` and `PANE_FACES`, so change them together.
- The boulder's moss is a small cap. The first one covered the whole crown, and in the game it looked like a bush.
- To build only these: `node assets/baku/build.mjs archipelago_kit shoals_kit`. The older models were not rebuilt.

## The landmarks of the overworld (Grand Phase 3)

`assets/baku/torus_props.js` builds one file, `web/assets/torus_props.glb`: 2,002 triangles, 156,412 bytes. `build.mjs` refuses more than 2,200.

| Piece | Triangles | What it is |
| --- | --- | --- |
| spire | 644 | The Compass Spire, with its lantern of brass |
| needle | 76 | Its needle, which the game turns |
| pedestal | 216 | The compass under a star |
| bloom | 64 | The star itself: rose while it sleeps, gold once it is awake |
| conch | 324 | A Resonant Conch, on its plaque of brass |
| arch | 582 | The Antipode Arch, a leg for each of the four lands |
| keystone | 96 | Its keystone, which the game lights |

- Shade in the corners is cast by rays, and kept in the colours. Every base stands at 0.
- To build only this: `node assets/baku/build.mjs torus_props`. The other models were not rebuilt, and are the same to the byte.

## The Sanctuary and the Obelisk (Grand Phase 5)

| File | Triangles | Bytes | What it is |
| --- | --- | --- | --- |
| `sanctuary_pavilion.glb` | 632 | 40,540 | A round pavilion on four posts, under the brass arches of an astrolabe |
| `secret_obelisk.glb` | 260 | 23,480 | A needle of amethyst bound in gold, at the back of an octagonal compass |

- `build.mjs` refuses more than 650 and 380.
- **The ring of the pavilion is 1.52 high** so that the Cartographer is seen beneath it from the game's camera. A lower one hid them.
- The needle stands 0.2 behind the middle of its cell, so that a figure fits before it.
- To build only these: `node assets/baku/build.mjs sanctuary_pavilion secret_obelisk`. The older models were not rebuilt.

## Phase 6 art-direction pass (`assets/refs/`)

Guided by three Nano Banana reference sheets saved in `assets/refs/` (`biome_style_sheet.png`, `hero_turnaround.png`, `landmarks_sheet.png`):

| File in `web/assets/` | Bytes | Triangles | Change |
| --- | --- | --- | --- |
| `cartographer.glb` | 132,908 | 2,692 | Rebuilt from 3,976 tris (new `LIMITS.cartographer = 3000`); terracotta-sienna cloak (`#b56740`), surveyor felt (`#8c613e`), ochre trim (`#dca048`), grounded at `y = 0.000..0.730`, 0 faults |
| `citadel_kit.glb` | 129,936 | 1,512 | Harmonized pillar bedrock (`#a89f96`) and bronze-slate trim (`#4f4a52`), warmer limestone (`#f3e7cf`) and pale cliff (`#dbcaa8`); every piece `<= 280` tris, grounded at `y = 0.000..1.031`, 0 faults |

## Phase 6B — Plinth-Free Articulated Heroes & Kit Readability (`folded-atlas-phase-6b`)

All three companions were converted into plinth-free, joint-pivoted multi-node rigs with tucked rounded hip/shoulder socket balls (no hollow gaps during limb swings), grounded directly on `y = 0`. `occlude()` in `assets/baku/lib/kit.js` now bakes a top-to-bottom value and warmth gradient into `COLOR_0` alongside hemisphere AO (feet ~27% darker/cooler, crown/shoulders ~11% warmer, strictly clamped to `[0, 1]`); `occludeApart()` keeps `gradient: false` so terrain stays consistent with Phase 6.

| File in `web/assets/` | Bytes | Triangles | Nodes | Bounds (y) | Key Changes |
| --- | --- | --- | --- | --- | --- |
| `cartographer.glb` | 159,372 | 2,902 | 8 (`torso` 840, `cloak` 472, `head` 590, `arm_l` 148, `arm_r` 148, `lamp` 212, `leg_l` 246, `leg_r` 246) | `0.000..0.717` | Plinth removed; separate boots on `y = 0`; deep cobalt-indigo cloak (`#243d73`), cream-parchment hat (`#efe1c2`) tilted back `+14°`, bright ochre trim/collar/hatband (`#e8b048`); added articulated `arm_l` |
| `mason.glb` | 212,824 | 2,968 | 7 (`pelvis` 184, `torso` 812, `head` 460, `arm_l` 538, `arm_r` 538, `leg_l` 218, `leg_r` 218) | `0.000..0.715` | Plinth removed; heavy armored boots on `y = 0`; weathered steel upper plates (`#707b8a`), brighter burnished-brass pauldron caps (`#dfa744` / `#f5cb6c`), stronger furnace glow (`#ff9c38`, 2.6) |
| `wraith.glb` | 202,432 | 2,168 | 4 (`body` 1,100, `arms` 112, `ribbons` 828, `core` 128) | `0.000..0.878` | Split shell into `body`, `arms`, `ribbons` plus `core` for floating glide lean and orbiting ribbon animation |
| `citadel_kit.glb` | 134,092 | 1,560 | 8 pieces (`<= 280` tris each) | `0.000..1.031` | `push_block` (`280` tris) upgraded to dressed slate (`#525864` / `#6a7280`) with inlaid brass corner brackets & grips for immediate contrast beside pale Citadel walls |
| `canyon_kit.glb` | 126,064 | 1,530 | 9 pieces (`<= 280` tris each) | `0.000..1.034` | `lens` (`112` tris) enriched with stepped brass bezel & faceted crystal crown |

Limits in `assets/baku/build.mjs` tightened to `cartographer: 3000`, `mason: 3000`, `wraith: 3000`. All 5 rebuilt assets passed `verify.mjs` with `0` slivers and `0` faults.

## Phase 8 — Cartographer Hem Clearance & Boot Readability (`folded-atlas-phase-8`)

| File in `web/assets/` | Bytes | Triangles | Nodes | Bounds (y) | Key Changes |
| --- | --- | --- | --- | --- | --- |
| `cartographer.glb` | 158,940 | 2,902 | 8 (`torso` 840, `cloak` 472, `head` 590, `arm_l` 148, `arm_r` 148, `lamp` 212, `leg_l` 246, `leg_r` 246) | `0.000..0.717` | Cropped cobalt cloak to mid-thigh (`FOOT = 0.135`, wider front split `mix(0.96, 0.22, ...)`, reduced back flare `+16%`), widened stance (`x = ±0.068`), sturdier/brighter saddle-leather boots (`#8f4f26` / `#c47e42`) so alternating strides clear the hem unmistakably at 47° |

Passed `node assets/baku/verify.mjs` with `0` slivers and `0` faults (bounds `x: -0.190..0.187`, `y: 0.000..0.717`, `z: -0.257..0.203`, `sha256: 61f2b97c4a1c`).

## Phase 10 — Mending Overworld Landmarks (`folded-atlas-phase-10`)

`assets/baku/mending_props.js` builds `web/assets/mending_props.glb`: **342 triangles** (`≤ 450`), **35,924 bytes**, **5 pieces**, `0` slivers, `0` faults, grounded at `y = 0.000..0.810`:

| Piece | Triangles | What it is |
| --- | --- | --- |
| `mason_doorway` | 96 | Lone limestone doorway with worn bootprints for the Mason's Post |
| `doorway_lamp` | 36 | Amber lamp housing (lit in State 1) |
| `sewn_bridge` | 64 | Broken sandstone canyon arch span |
| `bridge_thread` | 84 | Taut golden stitch threads holding the span (glows warm in State 1) |
| `shore_skiff` | 62 | Lean pulled-up skiff beside the Shoals Lighthouse pier |

- **Why a lean `shore_skiff` instead of `skiff.glb`?** `skiff.glb` (used by Classic) carries `2,844` total / `2,332` visible triangles; combining it with the four reused `atlas_props.glb` meshes (`foundry_anvil` 438, `belfry_tower` 420, `lighthouse` 678, `confluence_cairn` 403 = `1,939` tris) plus `archipelago_kit.glb` `mirror_frame`/`pane` ×2 (`512` tris) would exceed the `3,000`-triangle landmark budget (`~5,039` tris). Keeping `skiff.glb` untouched and adding a `62`-tri `shore_skiff` brings all **6 mending landmarks in State 1** to **`2,793` triangles (`≤ 3,000`; `2,281` newly loaded)**.
- To rebuild only this file: `node assets/baku/build.mjs mending_props`.

## Quirks

- `budget.textures: 0` is refused: `budget.textures must be a positive integer`. Leave it out.
- There is no `globalThis`. Pass settings with `--params`, which arrive as `params`.
- Vectors and matrices have no operators: use `v.mul(...)` and `m.matmul(...)`.
- An n-gon shaped like a crescent is filled in as a "D". Build it from quads, or triangulate it before the export.
- A script that fails is rolled back. Warnings about missing tangents are harmless.
- `ba describe --list` is not a flag.
- The installed skill has `animation.md`, `js.md` and `scene.md` only. The pages on geometry, materials and characters were not found at tag `v0.7.5`.

## Sources

- https://github.com/anomalyco/baku (README, docs, release v0.7.5)
- `ba --help` and the skill installed with it
