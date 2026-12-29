# Cardbound: The Folded Atlas — Design Bible

> Living constitution for design, puzzle craft, narrative voice, and platform guardrails.
> Not a changelog and not a raw physics reference (`core/folded_*.blood` is the source of truth).

---

## 1. Core Identity & Theme

- **Essential Experience:** *Mending a world with no edges.* Every room is a living vellum folio resting on a sunlit toroidal sea; solving it re-stitches a torn sky and wakes the landmarks around it.
- **Resonant Theme:** *What is joined need not be bound.* Paper connects distant places without forcing them to remain locked together; separating, folding back, and seeing from the reverse side are acts of care, not destruction.
- **Signature Pillar — 3D Terrain Folding:** *Cardbound* is separated from *Order of the Sinking Star* by a single unmistakable physical verb: **folding the room itself**. A hinged flap rotates over the board in 3D, overwriting terrain (`papering`), hiding or exposing back-face ink (currents, lamps, floor, exits), releasing held pieces on unfold, and turning one board into two coupled spaces. Every new wave must earn its keep through folding and cross-law synthesis — never through filler grids or bolted-on gimmicks.

---

## 2. Overworld & Map Philosophy (Option 2 Locked)

The overworld is a calm, legible lobby that rewards puzzle mastery without trapping players in un-signposted street puzzles:

- **Star-Driven Progression (Main Path):**
  - Outer **Sanctuaries** open upon awakening **1 star** in that realm (never merely by visiting).
  - The **Crimson Gate** opens at **4 Obverse stars**.
  - **Bridgehead & Golden Causeways** raise at **6 Obverse stars** (walkable for Vesper alone, so pushed world props cannot be stranded).
  - **Antipode (`XII`)** opens after completing **4 realms + gate star**.
  - The **Reverse Sheet** unlocks upon solving **Room `XII` + 24 Obverse stars** (zero secret Obelisks required).
- **Optional Overworld Puzzles:** Overworld push, beam, prism, boulder, and Light Eyelet puzzles stay strictly optional shortcuts and secret triggers (Conches, the Vertical Wrap Obelisk, and Reverse Eyelets). No main Sanctuary or main sheet flip is ever soft-locked behind an obscure overworld detour.
- **Fixed Tapestry Map (`M`):** A single non-looping 2D canvas dialog displaying one whole sheet at a time — no panning, zooming, or toroidal wrapping. Real buttons select every star and Sanctuary in one click, with **Vellum Peek** previewing the opposing sheet cleanly through the crease. WebGL pauses while the map or Sanctuary drawer is open.

---

## 3. Mechanical Roster & Rejected-Forever List

### Active Laws (Locked)
- **3 Companions:**
  - **Vesper (Cartographer):** Light walker, 1-piece push, the only companion who claims Exits (`X`) and Ancient Obelisks (`Z`).
  - **Iron Mason:** Heavy chain-pusher, dredges movable sunken boulders (`q`) across water, pins/clears heavy seams.
  - **Glass Wraith:** Hovers over open water and unlit mist, casts no shadow, presses no plates, brakes moving rafts and skipping boulders.
- **3D Fold & Papering (incl. Second Hinge):** Hinged flaps (`left | right | top | bottom`) that overwrite front terrain when folded, expose back-face ink/things, and settle currents/violet beams immediately on turn. Dual-hinge rooms add a second overlapping flap (`A` amber-gold `F` vs. `B` indigo-silver `G`) using a **5-state ordered machine** (`0` flat, `1` `A`, `2` `B`, `3` `A -> B`, `4` `B -> A`) with **top-first unfolding** so fold order matters.
- **4 Optical Beams:** **Gold** (parts mist, illuminates Shadow Seals), **Emerald** (makes walls phasable), **Violet** (launches companions, Echoes, and loose things along the ray), **Crimson** (opens Crimson Gates).
- **Optics & Mirrors:** **90° Prisms** (`/` and `\`), **Silver Mirrors** (reflect rays), **Standing Echo Mirrors** (summon a synced/desynced Mirror-Echo).
- **Tides & Stone:** **Skipping Boulders** (skip across open water to sink into stepping stones; real movable `O`/`q` only when dredging is intended), **Currents** (`^ > v <`, stop rafts at first still water `~` and turn/reverse mid-river), **Cedar Drift-Rafts** (carry Vesper, Mason, or raft-borne mirrors).
- **Dual Exits & Knowledge Gates:** Primary Exit (`X`) + secret Ancient Obelisk (`Z`); **6 hidden-law Knowledge Gates** taught silently through stark classrooms.
- **Book-Turn & Eyelets:** Reverse sheet mirrors horizontally around the vertical crease via `x' = (32 - col) % 32`. **Light Eyelets** carry beams cleanly across sheets.

### Approved Future Addition
- **Phase 12A — Reverse Hall 4:** First authored campaign hall built on the shipped Phase 12-Engine Second Hinge (`PACK v4`).
- **Phase 12B — Reverse Hall 5 (*The Sunken Seam*):** Second Hinge × tide. The order of two creases decides whether one crossing tile is current, still water, floor or wall. Emerald, Violet, Silver and Echo stay out; whatever moves starts on the front face.

### Rejected Forever
1. No 5th beam color.
2. No swap hero / teleport-swap companion.
3. No 4th stat-remix companion.
4. No beam mixing or beam splitting.
5. No teleport pads.
6. No ice / frictionless sliding floors.
7. No extra keys, locks, or color-coded switches.
8. No crumbling floors or explosives.
9. No land conveyor belts.
10. No timers or real-time hazards.
11. No lethal enemies.
12. No per-cell step memory / single-use tiles.

---

## 4. Cast Voices & 3-Act Narrative Spine

### Cast Wants & Arcs
- **Vesper (Cartographer):** Wants every broken chart mended and named; learns that leaving a seam unforced is how the world stays whole.
- **Iron Mason:** Wants solid footing and honest weight; learns to set his shoulder down and let paper carry what stone cannot.
- **Glass Wraith:** Wants quiet stillness across the tide; becomes the steady mark that teaches the others when to stop.
- **Mirror-Echo:** Wants to match the living step; reveals that two sides of the crease never owe each other exact symmetry.
- **Master Orin:** Wants his atlas preserved beyond loss; watches his pupil draw the page he feared to turn.

### Micro-Moment Rules (Strict)
- **`<= 14` words** per moment.
- **Once per save** (never repeated on revisit or undo).
- **Never 2 micro-moments in one room.**
- **Gameplay-triggered** (first fold, first brake, hall freed, landmark woken) — never random timers.
- **Zero Studio chatter** or fourth-wall tooling copy.

### 3-Act Spine (105-Room Target)
- **Act I — The Sunlit Sheet (Obverse Core, `I`–`XXXIX`):** Learn Vesper, folding, the 4 beams, Mason, Wraith, mirrors, and rafts across the four realms.
- **Act II — The Sewn Horizon (Obverse Mastery, `XL`–`LVII` + Antipode `XII`):** Synthesize multi-companion laws, raise the mending landmarks, and earn the right to turn the folio over.
- **Act III — The Unbound Reverse (Reverse `LVIII`–`CV`, 8 Halls of 6):** Untie each knot on the twilight vellum sheet — beginning with **Hall 1 (*The Loosed River*, `LVIII`–`LXIII`)** — advancing Obverse landmarks to State 2 and mending the world with no edges.

---

## 5. Puzzle Craft Constitution & 105-Room Blueprint

### The 7 Puzzle Beats
1. **Introduction:** Safe single-law discovery.
2. **Twist:** Familiar law produces an unexpected consequence.
3. **Reversal:** The hazard becomes the tool (or the solver must undo an assumed move).
4. **Dual-World Collision:** Front and back ink, or Obverse and Reverse, collide in one mental step.
5. **Knowledge-Gate Tease:** An unexplained interaction glints silently before the player knows the rule.
6. **Stark Classroom:** Minimal geometry isolating one non-obvious law with zero clutter.
7. **Synthesis Vault:** Hall or wave climax uniting multiple laws and companions.

### Non-Negotiable Craft Rules
- **Unique Epiphany Rule:** Every room must own one distinct core idea (`EPIPHANY_LEDGER.md`), verified by distinct solution event-traces (zero clones across all rooms, including `XXXIV`).
- **Multi-Companion Quota:** `>= 40%` of rooms per wave must strictly require 2 or more companions.
- **Fold Quota:** `>= 22` fold rooms across Waves 4–8 (Reverse Hall 1 requires `fold` + `rafts` in all 6 rooms).
- **Uncheatable Enforcer Bar (`tools/enforcer.mjs`):**
  - Every mechanic auto-detected on the decoded board must be **`REQUIRED`** or an active **`HAZARD`** (never `UNUSED_MECHANIC` / `SAME`).
  - Zero **`EXIT_ERASED_BY_FOLD`** (never overwrite `X` unless folding and unfolding is strictly proven necessary).
  - **`Par >= 6` and `States >= 21`** for all rooms `XIII` and later (non-intros).
  - **`dead_ends == 0`** default target; hard cap strictly **`< 35%`** of states even when explicitly signed off with `allowed_dead_ends` + `dead_end_note`.
  - Zero **`CLONE_GROUP`** (matching required laws + solution event-trace).
  - Zero **`UNPROVEN`** (no restless loops, cap hits, or engine/referee disagreement).

### 105-Room Sheet Map
- **Obverse Sheet (`57` rooms):** Built-in `I`–`XII` (`12`) + Wave 1 `XIII`–`XX` (`8`) + Wave 2 `XXI`–`XXX` (`10`) + Wave 3 `XXXI`–`XXXIX` (`9`) + Wave 4 `XL`–`LI` (`12`) + Wave 5 Obverse `LII`–`LVII` (`6`).
- **Reverse Sheet (`48` rooms — 8 Halls of 6):**
  - **Hall 1 — *The Loosed River* (`LVIII`–`LXIII`):** `Fold × Current × Raft` (frees Tiderunner Shoals Lighthouse State 2).
  - **Halls 2–8 (`LXIV`–`CV`, 42 rooms):** All raised; `105/105` strict-clean. Hall 8 (*The Folded Atlas*, `C`–`CV`) stands at the end of the Spine.
- **Finale:** Freeing Hall 8 mends the Atlas (`freed_halls & 128`): Mended Dawn on both sheets, one burst and chord, then the epilogue once. It is shown to anyone who frees Hall 8, and its tally names what is still unlit without blame.
- **Free roam:** Nothing closes after the finale. Every room, letter and page stays open, and the epilogue can be read again from the drawer.

---

## 6. Feel, Audio & Platform Guardrails

- **Locomotion Pace:** Grounded **`220 ms`** in-room walking (`WALK_MS`) for deliberate puzzle feel; brisk **`~145 ms`** overworld commuting (`STROLL_MS`, accelerating to `~115 ms` in stride).
- **Visual Readability:** Plinth-free articulated figures with strong top-down contrast against stone, water, and parchment. Both Diorama and Overhead (`V`) views must keep creases, back-flap previews, currents, and exits immediately legible.
- **Audio Mix:** Warm procedural Web Audio ceiling at **`2200 Hz`** low-pass, with **`14–18 dB`** separation between calm ambience and crisp tactile foley (paper fold/snap, raft drift, stone dredge, glass brake, chimes).
- **Performance Target:** **`<= 12 ms`** median frame time in `Crisp` mode on **Intel UHD 620**; zero draw calls while the Tapestry Map or Sanctuary drawer is open.
- **Zero Web Dependencies:** `web/` ships pure HTML, CSS, ES modules, WebGL2 GLSL, `.glb`, `.foldpack`, and `cardbound.wasm` — no npm runtime dependencies or build step.
- **Responsive Parity:** Full desktop keyboard + mouse AND touch parity down to **`390×844`** and **`360×740`** mobile viewports.

## Feel

- The picture may wait, never the hand: hit-stop, springs and camera give are drawn only, and Blood hears every key at once. Steps carry no hit-stop or shake.
- Answer what is *seen* to land, open or strike, not the key press; loudness, dust and stillness follow mass. Undo is silent.
- Gentle Motion (or the system's reduced motion) drops shake, lens kicks, breathing and hit-stop, and keeps everything that tells what happened.
