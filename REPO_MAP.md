# Cardbound Repository & Symbol Map

## 1. Repo Snapshot
- **Branch / HEAD:** `folded-atlas-phase-14c` (branched from merged `main` @ `d7c5160` / Phase 14B `4efda01`, `v1.2-phase14b-105-dioramas`; Commit 1 Baku `torus_vistas.glb` (7 nodes, 3,404 tris) + lightweight `#define TORUS` / `#define INSTANCED` overworld vista pass @ `024bc43`, Commit 2 `?v=59` visual QA + interleaved WebGL2 GPU A/B + docs)
- **Top-Level Layout:** `core/` (Blood WASM engine & proof tests), `web/` (WebGL2 frontend, audio, UI, Studio, Classic, `cardbound.wasm`, `assets/*.glb`, `packs/*.foldpack`), `tools/` (pack builder & enforcer), `assets/baku/` (headless Blender 5.3 / Baku 0.7.5 procedural `.glb` sources), `worlds/` (81 room JSONs across 7 constellations; 93 total Shrines with `I`–`XII`), plus `REPO_MAP.md`, `DESIGN.md`, `EPIPHANY_LEDGER.md`, `cardbound.html`, `BAKU_NOTES.md`, `TOOLCHAIN_NOTES.md`.

## 2. `core/` (Blood Engine & Tests)

### Production Engine (`45` files)
| Relative Path | Lines | Role | Key Structs / Functions / `@export` WASM Symbols |
|---|---:|---|---|
| `core/package.blood` | 31 | Package manifest | Blood module wiring & exports |
| `core/folded_format.blood` | 658 | Folded Atlas room/FOLD binary schema | `Prop`, `Room`, `Laws`, `Reading`, `cell_of`, `col_of`, `row_of`, `cell_byte`, `checksum` |
| `core/folded_rules.blood` | 387 | Pure in-room puzzle physics & rules | `State`, `Flight`, `Stride`, `Room.start/admits/strength/push_on/stride/turn_flap/finish/settle/win_kind/after`, `is_way_out` |
| `core/folded_beams.blood` | 254 | Pure optical raycast (lamps, prisms, mirrors) | `Ray`, `Light`, `Light.shows`, `reflect`, `Room.is_awake/census/kind_of/lets_by/shine`, `is_standing_mirror`, `is_raft_mirror` |
| `core/folded_mirrors.blood` | 132 | Standing Mirrors & Echoes | `Glimpse`, `State.drop_echo/mirrored`, `Room.admits_echo/has_mirrors/glimpse/let_go/consult/echo_steps` |
| `core/folded_tides.blood` | 156 | Water, skipping boulders, rafts, currents | `Room.is_open_water/skip_from/is_raft/has_rafts/adrift/sail/nudge/shove` |
| `core/folded_motion.blood` | 259 | Staged in-room animation timeline | `StageKind`, `Stage`, `Motion`, `Seen`, `Motion.at/push/hurry/apparent/is_turning/tick/companion/prop/echo/flash/lean/fold` |
| `core/folded_game.blood` | 248 | Single-room play session, undo, events | `Game` (wraps `Room` + `State` + undo history + `Motion`) |
| `core/folded_pathfind.blood` | 78 | Tap-to-walk BFS using `Room.stride` | `Route`, `Room` pathfinder |
| `core/folded_rooms.blood` | 202 | Phase 1 showcase rooms & ASCII parser | `Lamp`, `draw`, `drawn`, `room_file` |
| `core/folded_shores.blood` | 129 | Phase 2 shore showcase rooms | `drawn_shore` |
| `core/folded_solver.blood` | 294 | Exhaustive BFS room referee/solver | `Key`, `Report`, `Played` |
| `core/folded_referee.blood` | 176 | Studio/CLI referee + law-mask ablations | `Verdict`, `apply_laws_mask`, `verify`, `verify_with_laws`; `@export`: `folded_referee_verify`, `folded_referee_deepen`, `folded_referee_verify_laws`, `folded_referee_way` |
| `core/folded_pack.blood` | 364 | `.foldpack` / link-code codec & library | `Entry`, `Binding`, `Pack`, `Library`, `read_pack`, `write_pack`, `to_code`, `from_code`; `@export`: `folded_room_fault`, `folded_pack_fault`, `folded_read_pack`, `folded_register_room_slot`, `folded_register_pack`, `folded_slot_file`, `folded_write_code`, `folded_read_code`, `folded_code_fault`, `folded_load_draft` |
| `core/folded_api.blood` | 320 | Folded Atlas WASM surface | `Session`; `@export`: `folded_init`, `folded_room_count`, `folded_atlas_count`, `folded_load_room`, `folded_open_room`, `folded_load_binary`, `folded_room_file`, `folded_read_title`, `folded_input`, `folded_tick`, `folded_win_kind`, `folded_take_events`, `folded_find_walk_path`, `folded_read_room`, `folded_read_state`, `folded_read_shores` |
| `core/torus_world.blood` | 406 | Toroidal overworld grid & binary codec | `Star`, `Conch`, `Thing`, `Bridge`, `World`, `Hop`, `World.cell/next/round/apart/antipode/can_bind/raise/is_behind_gate/bind/mark/encode`, `decode_world` |
| `core/torus_rules.blood` | 360 | Overworld step, beams, bridges, gates | `Place`, `Shaft`, `Shine`, `Deed`, `Vista`, `World.start/ground_at/glow/allows/step/vista/cross/hinge_at/turn_bridge/flood/way` |
| `core/torus_game.blood` | 649 | Overworld play, undo, progression, motion | `Scene`, `Before`, `Journey`, `Journey.begin/walk/consult/turn_bridge/hurry/undo/reset/travel/awaken/refresh_gate_passed/has_passed_gate/bind/lands_awake/total_obelisks/room_twelve_awake/zero_seam_awake/zero_seam_unlocked/tick/walker/thing/bridge` |
| `core/torus_atlas.blood` | 592 | Multi-sheet 32x24 Obverse/Reverse Atlas | `ThroughState`, `Atlas`, `chart`, `folded_world`, `world_file`, `obverse_world`, `reverse_world`, `Atlas.begin/active/sync_through/reverse_unlocked/mirror_coord/can_flip/flip` |
| `core/torus_sanctum.blood` | 52 | Phase 5+ shipped overworld wrapper | `atlas_world`, `atlas_file` |
| `core/torus_survey.blood` | 120 | Overworld reachability referee | `Survey`, `World` BFS survey |
| `core/torus_api.blood` | 780 | Overworld WASM surface (33 exports) | `Globe`; `@export`: `torus_init`, `torus_load_binary`, `torus_read_world`, `torus_input`, `torus_tick`, `torus_take_events`, `torus_find_way`, `torus_awaken`, `torus_travel`, `torus_hear`, `torus_can_reset`, `torus_read_state`, `torus_read_things`, `torus_read_shafts`, `torus_read_cells`, `torus_read_marks`, `torus_bind_star`, `torus_bind_sheet_star`, `torus_bind_pack`, `torus_bind_sanctuary`, `torus_claim`, `torus_set_room_obelisks`, `torus_read_finale`, `torus_sheet_info`, `torus_flip_sheet`, `torus_select_sheet`, `torus_read_sheet_overlay`, `torus_read_access`, `torus_read_locks`, `torus_save`, `torus_restore`, `torus_save_sheet`, `torus_restore_sheet` |
| `core/orientation.blood` | 23 | Classic D4 card orientation | `Orientation` |
| `core/level.blood` | 169 | Classic 5x5 two-sided card layout | `Level`, `room_index`, `on_card`, `step_col`, `step_row` |
| `core/rules.blood` | 96 | Classic maze rules | `Place`, `local_dir`, `points_up` |
| `core/beads.blood` | 115 | Classic gravity, beads & pressure plates | `falling_dir`, `room_face`, `room_col`, `room_row` |
| `core/folding.blood` | 103 | Classic card crease & flap visibility | `visible_cell`, `stays_put`, `on_folded_flap` |
| `core/glass.blood` | 40 | Classic amber glass ink filter | `Cover`, `read_ink` |
| `core/lantern.blood` | 255 | Classic lantern optics & umbral doors | `Optics`, `Beam`, `Light`, `Doorways`, `lantern_side`, `reflect` |
| `core/tidal.blood` | 141 | Classic canals, sunken beads & skiff | `Currents`, `tide_dir`, `skiff_goes_first` |
| `core/looking_glass.blood` | 174 | Classic portals & Glass Wraith | `Glasswork`, `Stride`, `is_portal` |
| `core/motion.blood` | 546 | Classic single-card animation timeline | `Pose`, `Act`, `Motion`, `ShownBead`, `Shown`, `shortest_turn` |
| `core/game.blood` | 234 | Classic single-card session & undo | `Leap`, `Game`, `approach` |
| `core/pathfind.blood` | 165 | Classic card & spread tap-to-walk | `Route` |
| `core/solver.blood` | 383 | Classic card BFS solver | `Report`, `TideNeeds`, `GlassNeeds`, `Needs`, `Allowed` |
| `core/cards.blood` | 1140 | Classic authored card deck | `Card`, `Extras` |
| `core/atlas.blood` | 244 | Classic Sunken Atlas shrines | `Shrine` |
| `core/spread.blood` | 429 | Classic multi-card spread rules | `Dealt`, `Spread`, `Laws`, `Table`, `Spot`, `to_screen`, `from_screen` |
| `core/spread_light.blood` | 265 | Classic multi-card lantern shafts | `Shaft`, `SpreadLight` |
| `core/spread_realms.blood` | 226 | Classic multi-card water/portal realms | `Perch`, `Leg`, `Passage` |
| `core/spread_motion.blood` | 577 | Classic multi-card animation | `Show`, `Scene`, `SpreadMotion`, `SpreadLeap`, `ShownCard`, `ShownPiece`, `ShownTable`, `slot_x`, `slot_y` |
| `core/spread_game.blood` | 183 | Classic spread session & undo | `SpreadGame`, `dimmest` |
| `core/spread_solver.blood` | 176 | Classic spread BFS solver | `Hands` |
| `core/spreads.blood` | 795 | Classic Suit V & IX spreads | `Sky` |
| `core/api.blood` | 637 | Classic WASM surface (30 exports) | `Session`; `@export`: `init`, `card_count`, `card_par`, `card_suit`, `card_crease`, `card_has_glass`, `card_has_lantern`, `read_card_title`, `load_card`, `atlas_count`, `load_atlas_shrine`, `atlas_shrine_par`, `atlas_secret_par`, `atlas_crease`, `atlas_win_kind`, `read_atlas_title`, `take_events`, `input`, `find_walk_path`, `tick`, `flip_progress`, `read_card_layout`, `read_render_state`, `read_lantern_state`, `read_tidal_state`, `read_looking_glass_state`, `spread_info`, `read_spread_layout`, `read_spread_state`, `read_spread_elements` |

### Proof & Regression Tests (`26` files)
| File | Lines | What It Guards |
|---|---:|---|
| `core/folded_tests.blood` | 645 | Phase 1 Folded Atlas rooms, solver proofs, companion/mechanic necessity |
| `core/folded_shores_tests.blood` | 574 | Phase 2 mirrors, Echoes, skipping boulders, rafts, currents |
| `core/folded_gates_tests.blood` | 153 | Hidden/unexplained laws (Wraith backstop, violet light, crease interactions) |
| `core/folded_obelisk_tests.blood` | 184 | Ancient Obelisk secret exit format & win-kind proofs |
| `core/pack_tests.blood` | 695 | `.foldpack` binary format, link codes, live referee, slots, Wave 1 proofs |
| `core/constellation_01_tests.blood` | 31 | Auto-generated embedded byte proof of `constellation_01.foldpack` |
| `core/constellation_02_tests.blood` | 32 | Auto-generated embedded byte proof of `constellation_02.foldpack` |
| `core/constellation_02_proof_tests.blood` | 103 | Wave 2 secret-exit & gate-teaching proofs |
| `core/constellation_03_tests.blood` | 35 | Auto-generated embedded byte proof of `constellation_03.foldpack` |
| `core/constellation_04_tests.blood` | 36 | Auto-generated embedded byte proof of `constellation_04.foldpack` |
| `core/constellation_05_tests.blood` | 37 | Auto-generated embedded byte proof of `constellation_05.foldpack` |
| `core/constellation_06_tests.blood` | 38 | Auto-generated embedded byte proof of `constellation_06.foldpack` |
| `core/phase7_tests.blood` | 280 | Raft-carried 90-degree mirror optics, Wave 3 (XXXI–XXXIX), 39-star sanctuaries |
| `core/phase10_tests.blood` | 104 | Wave 4 (XL–LI), 51-star Torus Sanctuaries (5 rooms each), law-switch ablations |
| `core/phase11a_tests.blood` | 274 | Multi-sheet `Atlas` (Obverse + Reverse), Reverse unlock, Book-Turn, Wave 5 & Hall 1 ablations |
| `core/phase11b_tests.blood` | 350 | 128-slot capacity, Boulder Pin Eyelet (`pin_flags |= 2`), Conch #11, Hall 2 Option 2 & ablations |
| `core/phase12b_tests.blood` | 214 | Hall 5 causeway (`GRANT_HALL5_CAUSEWAY = 256`), Conch #12, `freed_halls & 16`, TP migration, and Par / dead ends / ablations of `LXXXII`–`LXXXVII` |
| `core/phase12c_tests.blood` | 182 | Hall 6 causeway (`GRANT_HALL6_CAUSEWAY = 512`), `freed_halls & 32`, TP migration, and Par / dead ends / ablations of `LXXXVIII`–`XCIII` |
| `core/constellation_08_tests.blood` | 46 | Auto-generated embedded byte proof of `constellation_08.foldpack` |
| `core/phase13a_tests.blood` | 250 | Hall 7 causeway (`GRANT_HALL7_CAUSEWAY = 1024`), Hall 8 Spine anchor, `freed_halls & 64`, TP migration, and Par / dead ends / ablations of `XCIV`–`XCIX` |
| `core/phase13b_tests.blood` | 251 | Hall 8 Spine (`GRANT_HALL8_SPINE = 2048`), the Full Atlas Mending (`freed_halls & 128`), TP migration of the 99-room Reverse, and Par / dead ends / ablations of `C`–`CV` |
| `core/recovery1_tests.blood` | 271 | Recovery Pass 1 overworld access rules, locks & map proofs |
| `core/torus_tests.blood` | 618 | Torus overworld geometry, mechanics, gates, undo, save/restore |
| `core/torus_sanctum_tests.blood` | 390 | Shipped Phase 5+ overworld sanctum & constellation bindings |
| `core/card_tests.blood` | 2433 | Classic deck rules, motion, orientation, folding, beads, glass |
| `core/lantern_tests.blood` | 625 | Classic Suit VI lantern, mist, mirrors, shadows, umbral doors |
| `core/tidal_tests.blood` | 562 | Classic Suit VII canals, sunken beads, skiff, moon pull |
| `core/looking_glass_tests.blood` | 728 | Classic Suit VIII portals, Glass Wraith, cross-mechanic interactions |
| `core/confluence_tests.blood` | 901 | Classic Suit IX multi-card spreads across Lantern/Tidal/Glass realms |
| `core/atlas_tests.blood` | 569 | Classic Sunken Atlas shrines & Ancient Obelisk proofs |
| `core/pathfind_tests.blood` | 348 | Classic card & spread tap-to-walk validity across all puzzles |

## 3. `web/` (Frontend, WebGL2 Shaders, Audio, UI, Studio, Classic)

| Relative Path | Lines | Role | Key Classes / Exports / Global Hooks / Major DOM IDs |
|---|---:|---|---|
| `web/index.html` | 588 | Main Folded Atlas entry & inline CSS | Importmap `?v=59`, `./folded.js?v=59`; IDs: `epilogue`, `credits`, `mended`, `map-mended`, `replay`, `island`, `peek-overlay`, `page-turn`, `pins`, `badges`, `crest`, `mist`, `plaque`, `settings`, `menu`, `act`, `act-finale`, `hint`, `notice`, `notice-count` |
| `web/atlas_map.js` | 397 | Fixed non-looping 2D Tapestry Map dialog | `AtlasMap`, star/Sanctuary buttons, label `spread` & thread lines |
| `web/folded.js` | 1488 | Main Folded Atlas app shell, map, `envContext` & overlays | `glimpse` (`play`, `world`, `story`, `save`, `openMap`, `openVault`, `turnPage`, `setPeek`, `notify`, `notices`); FIFO unlock toast queue, blocked-fold cue, `VAULTS`, `isVaultUnlocked` |
| `web/room_play.js` | 520 | Shared in-room Blood/WebGL/input controller | `RoomPlay`, `Pace`, `wakeBlood`, `insist`, `fetchPack`, `fetchModels`, `codes`, `nameLands`, `foldBlockReason`, `UNDO`, `KEYS`, `CAST` |
| `web/feel.js` | 409 | Game feel shared by rooms, Open Map & Studio | `Feel` (`pass` hit-stop, `blow`, `kick`, `lean`, `through`), `Motes` (96, one instanced draw), `BLOWS`, `TINTS`, `spring`, `PARS`, `isCalm`, `chooseCalm`, `forceCalm` |
| `web/overworld.js` | 436 | Torus overworld Blood/WebGL/input controller | `Overworld`, `WAYS`, `LANDS`, `envContext` (wrapped bearing/dist + `mended` for all 8 paired landmarks: `belfry`, `canyon`, `mirror`, `shoals`, `mason`, `cairn`, `spine7`, `spine8`) |
| `web/save.js` | 294 | Keyed Save `v2` (`folded_atlas_v2`) & migration | `SAVE_KEY_V1`, `SAVE_KEY_V2`, `SOUND_MODES`, `stablePropId`, `stableBridgeId`, `blankSaveV2`, `decodeTPToSheet`, `encodeSheetToTP`, `migrateV1ToV2`, `attachSaveCompat`, `readSaveV2`, `writeSaveV2` |
| `web/story.js` | 415 | Living Story Machine (14 micro-moments) | `SPEAKERS`, `StoryMachine` |
| `web/journal_folded.js` | 104 | Folded Atlas Journal & Conch web | `LETTERS`, `SIGHTS`, `onCompass`, `fillJournal` |
| `web/sanctuary.js` | 53 | Sanctuary constellation sky overlay | `PAGE`, `layOut`, `drawConstellation` |
| `web/fold_file.js` | 399 | Binary FOLD / `.foldpack` & law-mask codec | `writeRoom`, `readRoom`, `writePack`, `readPack`, `fromDrawing`, `toDrawing`, `ALL_LAWS_MASK`, `LAW_BITS`, `LAW_LABELS`, `detectMechanics` |
| `web/packs/manifest.js` | 49 | Shared pack list, obelisk allowlist & Romanizer | `PACK_MANIFEST`, `PACKS`, `PACK_TITLES`, `OBELISK_ROOM_IDS`, `roman` |
| `web/packs/pars.js` | 4 | Par of every room by slot. **Generated** by `tools/build_pack.mjs --all`, checked by `--strict` | `ROOM_PARS` (as `PARS` in `web/feel.js`) |
| `web/audio.js` | 1023 | Procedural Web Audio synth, soundscape & foley | `Soundscape`, `Foley`, `Meadow`, `playEvents`, `playFolded`, `playPageTurn`, `playPageSnap`, `playBeamStrike`, `playSpeakerChime`, `playDistantBell`, `playThud`, `playChain`, `playMastered`, `ceilingOf`, `STEP`, `DEEDS` |
| `web/gl_folded.js` | 2054 | WebGL2 Folded Atlas 3D island diorama renderer | `FoldedRenderer`, `Island`, `Stage` (`pulseCrease`, `backdrop`, `backdropPlan`), `Pile`, `FOLDED_MODELS` (16), `DIORAMA_KITS` / `dioramaPalette` (7 Baku kits, 105/105 shrines), `BIOME_WATER`, `BIOME_SKY`, `readFoldedParts`, `packArticulated`, `mergePart` (landmark flag), instanced `.glb` backdrop |
| `web/gl_folded_shaders.js` | 532 | Folded Atlas sunlit stone, sky, beam & seam GLSL | `defined`, `onTorus`, `onTorusInstanced`, `HAZE`, `SEAM`, `DEVELOP_DAY`, `TO_DISPLAY`, `DAY_SOLID` (`uOverhead` landmark sink/dim), `DAY_SOLID_INSTANCED`, `SKY`, `RIBBON`, `PATCH` |
| `web/gl_folded_water.js` | 266 | Folded Atlas sea & Standing Mirror glass GLSL | `LEVEL`, `ROCKS`, `SEA`, `GLASS` |
| `web/gl_torus.js` | 1868 | WebGL2 Torus overworld 3D globe renderer | `TorusRenderer`, `TorusStage`, `WorldCamera`, `InstancedQuads`, merged `solid`+`cliff`, `TORUS_MODELS` (5, incl. `torus_vistas`), `VISTA_NAMES`/`VISTA_QUOTA`/`VISTA_CAUSEWAYS`, `buildVistas` (deterministic safe-zone, `dist <= 26`, frustum + `makeVistaBatch`), `SANCTUARY`, `MENDING_LANDMARKS`, `readTorusParts`, `readWorld` |
| `web/gl_torus_shaders.js` | 231 | Overworld cloud veil, star glint, vista & composite GLSL | `VEIL`, instanced `GLINT`, `VISTA` (`#define TORUS`+`#define INSTANCED`, `uHaze` + under-island fade, no shadow/metal/beam fetches), `COMPOSITE` |
| `web/gl_animator.js` | 274 | Procedural articulated hero locomotion rig | `HERO_NODES`, `createFigure`, `stepFigure`, `poseHeroNodes` |
| `web/gl_gltf.js` | 170 | Binary glTF 2.0 (`.glb`) parser/loader | `parseGlb`, `toCorners`, `loadGlb` |
| `web/gl_camera.js` | 110 | Orbit/diorama camera framing & tilt | `DIORAMA`, `Camera` |
| `web/gl_math.js` | 115 | Column-major 4x4 WebGL math utilities | `identity`, `multiply`, `translate`, `scale`, `turn`, `roll`, `nod`, `spin`, `perspective`, `orthographic`, `lookAt`, `invert`, `clamp`, `mix`, `smooth` |
| `web/studio.html` | 299 | Room Studio editor page & inline CSS | Importmap `?v=59`, `./studio.js?v=59`; IDs: `desk`, `begin`, `remixes`, `tab-terrain`, `tab-lands`, `tab-things`, `tab-room`, `folds`, `flap`, `hint` |
| `web/studio.js` | 844 | Interactive room editor, ablation check, export, remix `envContext` | `glimpse` (`play`, `exportRepoJson`, `importRepoJson`, `checkAblations`, `draft`, `verdict`); spawns `./referee.js?v=57` |
| `web/draft.js` | 113 | Pure room draft mutators for Studio | `canStand`, `lay`, `tint`, `canBolt`, `put`, `lift`, `spin`, `reshape`, `turnedOver`, `trimTitle` |
| `web/studio_icons.js` | 28 | Studio tool palette definitions & SVG icons | `FLOORS`, `LANDS`, `THINGS` |
| `web/referee.js` | 54 | Web Worker running Blood WASM referee | Loads `./cardbound.wasm` (`no-store`), calls `folded_referee_verify` / `folded_referee_deepen` / `folded_referee_verify_laws` |
| `web/classic.html` | 660 | Classic Cardbound tabletop entry & inline CSS | Importmap `?v=29`, `./main.js?v=29`; IDs: `table`, `hands`, `to-folded`, `open-journal`, `open-archive`, `mix`, `camera` |
| `web/main.js` | 1234 | Classic Cardbound shell (cards, spreads, atlas) | `start`, `readSave`, `writeSave`, `dealSpread`, `readAtlas`, `freshPace` |
| `web/journal.js` | 222 | Classic Cartographer's Journal overlay | `PLACES`, `BADGES`, `readJournal`, `notesIn`, `Journal` |
| `web/gl_renderer.js` | 609 | Classic tabletop multi-pass WebGL2 renderer | `CONTEXT`, `MODELS`, `readParts`, `Renderer` |
| `web/gl_scene.js` | 1099 | Classic Blood-to-3D tabletop scene builder | `Scene` |
| `web/gl_meshes.js` | 995 | Procedural card/slab/wall geometry builder | `Builder`, `buildCard`, `buildParts`, `buildPane`, `buildCrossViews`, `layoutBelow`, `useKit` |
| `web/gl_shaders.js` | 918 | Classic tabletop WebGL2 shaders & `link()` | `HEAD`, `SHADOW`, `SOLID`, `OPENING`, `BELOW`, `WATER`, `FOG`, `SHAFT`, `BEAM`, `VEIL`, `SEA`, `COVER`, `BRIGHT`, `BLUR`, `DEVELOP`, `link` |
| `web/gl_atlas.js` | 491 | Classic Sunken Atlas 3D sea chart | `Atlas`, `ISLES`, `CONFLUENCES`, `CALMED_BY`, `LIGHTHOUSE`, `NODES`, `openPlaces` |

- **`web/assets/*.glb` (26 files):** `arch_kit.glb` (226,068 B), `archipelago_kit.glb` (132,180 B), `atlas_props.glb` (156,532 B), `cairn_env.glb` (365,484 B), `canyon_env.glb` (409,924 B), `canyon_kit.glb` (126,064 B), `cartographer.glb` (158,940 B), `citadel_env.glb` (390,148 B), `citadel_kit.glb` (134,092 B), `hall4_env.glb` (364,032 B), `key_prop.glb` (35,688 B), `lantern_prop.glb` (167,080 B), `mason.glb` (212,824 B), `mending_props.glb` (35,924 B), `mirror_env.glb` (364,008 B), `moon_prop.glb` (186,264 B), `observatory_props.glb` (92,184 B), `sanctuary_pavilion.glb` (40,540 B), `secret_obelisk.glb` (23,480 B), `shoals_kit.glb` (117,504 B), `skiff.glb` (145,992 B), `spine_env.glb` (406,088 B), `tide_env.glb` (408,308 B), `torus_props.glb` (156,412 B), `torus_vistas.glb` (241,288 B), `wraith.glb` (202,432 B).
- **`web/packs/*.foldpack` & WASM:** `constellation_01.foldpack` (898 B), `constellation_02.foldpack` (937 B), `constellation_03.foldpack` (1,188 B), `constellation_04.foldpack` (1,335 B), `constellation_05.foldpack` (1,418 B), `constellation_06.foldpack` (1,515 B), `constellation_07.foldpack` (2,985 B, PACK v4), `constellation_08.foldpack` (2,190 B, PACK v4); `web/cardbound.wasm` (562,777 B).

## 4. `tools/` & `assets/baku/`

| Relative Path | Lines | CLI Usage / Output Artifact | Role |
|---|---:|---|---|
| `tools/build_pack.mjs` | 212 | `node tools/build_pack.mjs [name\|--all] [--check] [--audit] [--strict] [--ledger] [--no-tests]` -> `web/packs/<name>.foldpack`, `core/<name>_tests.blood`, `EPIPHANY_LEDGER.md` | Compiles `worlds/<name>/*.json`, runs enforcer & emits `EPIPHANY_LEDGER.md` |
| `tools/enforcer.mjs` | 267 | Imported by `build_pack.mjs` (`judgeAll`, `settle`, `builtIn`, `retell`) | Uncheatable 63-room enforcer: auto-detected ablations, exit-erasure, dead-end cap, clone traces |
| `tools/enforcer_test.mjs` | 166 | `node tools/enforcer_test.mjs` | 17 mutation self-tests (incl. `--all --strict` exit 0, synthetic quarantine & 3 Second Hinge / Fold Order proofs) proving every enforcer code bites |
| `tools/quarantine.json` | 6 | Read by `build_pack.mjs` | Empty SHA-256 quarantine ledger (`0` rooms quarantined; `63/63` clean) |
| `assets/baku/build.mjs` | 66 | `node assets/baku/build.mjs [names...] [--sheet]` -> `web/assets/*.glb` | Orchestrates Baku 0.7.5 headless builds, triangle budgets & `verify.mjs` checks |
| `assets/baku/verify.mjs` | 65 | Imported by `build.mjs` (`inspect(path)`) | Standalone binary `.glb` validator (triangles, bounds, faults) |
| `assets/baku/lib/kit.js` | 357 | Imported by Baku asset scripts (`lathe`, `loft`, `tube`, `finish`, `deliver`, etc.) | Shared Psychoscript/Blender 5.3 procedural modelling primitives |
| `assets/baku/lib/rock.js` | 14 | Imported by island kits (`chance`, `squareRing`, `crag`) | Deterministic procedural stone generators |
| `assets/baku/cartographer.js` | 148 | -> `web/assets/cartographer.glb` | Articulated 8-node plinth-free Cartographer hero rig |
| `assets/baku/mason.js` | 99 | -> `web/assets/mason.glb` | Articulated 7-node plinth-free Iron Mason hero rig |
| `assets/baku/wraith.js` | 90 | -> `web/assets/wraith.glb` | Cut-crystal Glass Wraith figure |
| `assets/baku/arch_kit.js` | 145 | -> `web/assets/arch_kit.glb` | Classic card masonry kit pieces |
| `assets/baku/citadel_kit.js` | 81 | -> `web/assets/citadel_kit.glb` | Paper Citadel biome tile/prop kit |
| `assets/baku/citadel_env.js` | 179 | -> `web/assets/citadel_env.glb` | Paper Citadel backdrop kit: corner pier, wall bay, hinge pocket, viaduct arc, broken/mended Belfry |
| `assets/baku/hall4_env.js` | 161 | -> `web/assets/hall4_env.glb` | Reverse Hall 4 backdrop kit: loom corner/bay, seam pocket, vault rib arc, counterweight, Belfry roots |
| `assets/baku/tide_env.js` | 208 | -> `web/assets/tide_env.glb` | Shoals / Hall 1 & 5 backdrop kit: breakwater corner, seawall bay, sluice pocket, aqueduct arc, buoy weir, broken/mended Lighthouse |
| `assets/baku/canyon_env.js` | 204 | -> `web/assets/canyon_env.glb` | Prism Canyons / Hall 2 & 6 backdrop kit: mesa corner, truss bay, collimator pocket, canyon ring arc, astrolabe ring, broken/mended Prism Spire |
| `assets/baku/mirror_env.js` | 201 | -> `web/assets/mirror_env.glb` | Mirror Archipelago / Hall 3 backdrop kit: atoll corner, basalt bay, silver pocket, colonnade arc, reflector dish, broken/mended Mirror Crown |
| `assets/baku/cairn_env.js` | 199 | -> `web/assets/cairn_env.glb` | Confluence Cairn backdrop kit: cairn corner, runnel bay, stone pocket, valley terrace arc, stacked cairn, broken/mended far Cairn |
| `assets/baku/spine_env.js` | 213 | -> `web/assets/spine_env.glb` | Reverse Hall 7 & 8 backdrop kit: binding corner, vellum bay, stitch pocket, folio wing arc, stitch pin, open/mended Spine Beacon |
| `assets/baku/canyon_kit.js` | 83 | -> `web/assets/canyon_kit.glb` | Prism Canyons biome tile/prop kit |
| `assets/baku/archipelago_kit.js` | 109 | -> `web/assets/archipelago_kit.glb` | Mirror Archipelago biome tile/prop kit |
| `assets/baku/shoals_kit.js` | 87 | -> `web/assets/shoals_kit.glb` | Tiderunner Shoals biome tile/prop kit |
| `assets/baku/torus_props.js` | 98 | -> `web/assets/torus_props.glb` | Overworld Compass Spire, star pedestals, conches, arches |
| `assets/baku/torus_vistas.js` | 314 | -> `web/assets/torus_vistas.glb` | Overworld horizon vistas: `sea_stack`, `sea_arch`, `reef_islet`, `far_skiff` (Obverse); `abyssal_rib`, `binding_chain`, `folio_monolith` (Reverse) |
| `assets/baku/mending_props.js` | 88 | -> `web/assets/mending_props.glb` | Phase 10 mending landmarks (`mason_doorway`, etc.) |
| `assets/baku/sanctuary_pavilion.js` | 30 | -> `web/assets/sanctuary_pavilion.glb` | Round stone/astrolabe Sanctuary pavilion |
| `assets/baku/secret_obelisk.js` | 26 | -> `web/assets/secret_obelisk.glb` | Amethyst/gold Ancient Obelisk secret exit |
| `assets/baku/atlas_props.js` | 108 | -> `web/assets/atlas_props.glb` | Classic Sunken Atlas island landmarks & cairns |
| `assets/baku/observatory_props.js` | 48 | -> `web/assets/observatory_props.glb` | Classic tabletop rolled sea chart & brass dividers |
| `assets/baku/lantern_prop.js` | 51 | -> `web/assets/lantern_prop.glb` | Classic Observatory Brass Lantern |
| `assets/baku/moon_prop.js` | 65 | -> `web/assets/moon_prop.glb` | Classic Silver Lunar Astrolabe |
| `assets/baku/skiff.js` | 91 | -> `web/assets/skiff.glb` | Classic Weathered Oak Skiff |
| `assets/baku/key_prop.js` | 22 | -> `web/assets/key_prop.glb` | Classic Brass Observatory Key |

## 5. `worlds/` (Pack Sources)

| Folder | Room Count | Numeral Range | Schema Notes |
|---|---:|---|---|
| `worlds/constellation_01` | 8 | XIII–XX (slots `12–19`) | Base FOLD schema: `front`, `lands`, `numeral`, `slot`, `star`, `title`, `idea`, optional `lamps`/`fold`/`bolted` |
| `worlds/constellation_02` | 10 | XXI–XXX (slots `20–29`) | Adds `gate` & `sanctuary`; slots `20–24` are the 5 Wave 2 Obelisk rooms (`OBELISK_ROOM_IDS`) |
| `worlds/constellation_03` | 9 | XXXI–XXXIX (slots `30–38`) | Adds `ablations` (law-switch proofs on all 9) + `sanctuary`; introduces raft-mirror rooms |
| `worlds/constellation_04` | 12 | XL–LI (slots `39–50`) | Adds `epiphany` (all 12) + `allowed_dead_ends`/`dead_end_note` (5 rooms) + `ablations` + `sanctuary` |
| `worlds/constellation_05` | 12 | LII–LXIII (slots `51–62`) | Adds `sheet` (`0` Obverse / `1` Reverse, pack v3) + `epiphany`, `ablations`, `allowed_dead_ends`/`dead_end_note`, `sanctuary` |
| `worlds/constellation_06` | 12 | LXIV–LXXV (slots `63–74`) | Reverse Halls 2–3 (*The Green Lock* & *The Thrown Glass*, `sheet: 1`, PACK v3) — `Emerald × Raft × Wraith` + `Violet × Silver/Echo/Raft` + `fold` |
| `worlds/constellation_07` | 18 | LXXVI–XCIII (slots `75–92`) | Reverse Hall 4 (*The Crossed Crease*, `75–80`): Second Hinge × Stone/Gold/Crimson + Mason (`chain`) + 90° Prisms. Reverse Hall 5 (*The Sunken Seam*, `81–86`): Second Hinge × Current/Raft/Dredge/Brake. Reverse Hall 6 (*The Twin Lamps*, `87–92`): Second Hinge × five lights, Prism, Silver, Echo, Mason, Wraith. `sheet: 1`, PACK v4 |
| `worlds/constellation_08` | 12 | XCIV–CV (slots `93–104`) | Reverse Halls 7–8 (*The Unstitched Vault* & *The Folded Atlas*, `sheet: 1`, PACK v4): Second Hinge × every older mechanic; `CV` is the last room of the game. Plain sheet backs only |

## 6. Quick "Where To Touch X" Routing Table

| Concern | Primary File(s) & Key Symbol(s) |
|---|---|
| Room puzzle physics / rules | `core/folded_rules.blood` (`Room.stride/push_on/turn_flap/settle/after`), `core/folded_beams.blood` (`Room.shine`), `core/folded_mirrors.blood` (`Room.consult/echo_steps`), `core/folded_tides.blood` (`Room.skip_from/sail/shove`) |
| Referee, enforcer & quarantine | `core/folded_referee.blood` (`apply_laws_mask`, `folded_referee_verify_laws`, `folded_referee_deepen`, `folded_referee_way`), `tools/enforcer.mjs`, `tools/quarantine.json`, `tools/build_pack.mjs`, `web/referee.js` |
| In-room motion vs. Overworld motion | In-room: `core/folded_motion.blood` (`Motion.tick/apparent/fold`) + `web/room_play.js` (`RoomPlay`, `Pace`); Overworld: `core/torus_game.blood` (`Journey.tick/walker/thing/bridge`) + `web/overworld.js` (`Overworld`) |
| Multi-sheet Torus/Reverse world & gates | `core/torus_atlas.blood` (`Atlas.flip/can_flip/reverse_unlocked/sync_through`, `obverse_world`, `reverse_world`), `core/torus_game.blood` (`Journey.refresh_gate_passed/total_obelisks/zero_seam_unlocked`), `core/torus_api.blood` (`torus_flip_sheet`, `torus_sheet_info`, `torus_bind_sheet_star`, `torus_read_access`, `torus_read_locks`) |
| Save `v2` & migration | `web/save.js` (`readSaveV2`, `writeSaveV2`, `migrateV1ToV2`, `encodeSheetToTP`, `decodeTPToSheet`, `attachSaveCompat`), `core/torus_api.blood` (`torus_save_sheet`, `torus_restore_sheet`) |
| Tapestry Map (`M`) & Sanctuary overlays | `web/atlas_map.js` (`AtlasMap`), `web/folded.js` (`openMap`, `openVault`, `isVaultUnlocked`, `VAULTS`, `drawPeekOverlay`), `web/sanctuary.js` (`drawConstellation`, `layOut`), `web/index.html` (`#peek-overlay`, `#page-turn`, `#pins`) |
| WebGL2 Diorama/Torus shaders & water | Diorama: `web/gl_folded.js` (`FoldedRenderer`), `web/gl_folded_shaders.js` (`DAY_SOLID`, `SKY`, `SEAM`), `web/gl_folded_water.js` (`SEA`, `GLASS`); Torus: `web/gl_torus.js` (`TorusRenderer`, `buildVistas`), `web/gl_torus_shaders.js` (`VEIL`, `GLINT`, `VISTA`, `COMPOSITE`) |
| Articulated Baku heroes & procedural animator | `assets/baku/cartographer.js`, `assets/baku/mason.js`, `web/gl_animator.js` (`HERO_NODES`, `createFigure`, `stepFigure`, `poseHeroNodes`), `web/gl_folded.js` (`packArticulated`), `web/gl_torus.js` |
| Story Machine micro-moments, Journal & Conches | `web/story.js` (`StoryMachine`, `SPEAKERS`), `web/journal_folded.js` (`LETTERS`, `SIGHTS`, `fillJournal`), `web/folded.js` (`story` wiring), `core/torus_api.blood` (`torus_hear`) |
| Web Audio mix & foley | `web/audio.js` (`Foley`, `Soundscape`, `Meadow`, `playFolded`, `playEvents`, `playPageTurn`, `playBeamStrike`, `playSpeakerChime`) |
| Studio (`studio.html`) & Classic (`classic.html`) | Studio: `web/studio.html`, `web/studio.js`, `web/draft.js`, `web/studio_icons.js`, `web/referee.js`; Classic: `web/classic.html`, `web/main.js`, `web/gl_renderer.js`, `web/gl_scene.js`, `web/gl_atlas.js`, `core/api.blood` |
| Cache-bust query versions (`?v=...`) | `web/index.html` & `web/studio.html` (importmap + entry script `?v=59`, propagated via `new URL(import.meta.url).search` to `.glb`, `.foldpack`, `referee.js`); `web/classic.html` (`?v=29`, propagated to `.glb`); `cardbound.wasm` uses `{ cache: "no-store" }` |
