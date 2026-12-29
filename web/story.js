// Living Story Machine: all 14 gameplay micro-moments for Cardbound: The Folded Atlas.
// Strict pacing rules: max 14 words per line, never two micro-moments in the same room,
// each fires once per save only after the player causes the trigger, disabled in Studio,
// and suppressed on Undo, Reset, Map fast-travel, and reload.

import { DEEDS } from "./audio.js";
import { biomeIn, floorIn } from "./fold_file.js";

const PLATE = 5, SEAL = 9, WATER = 11, CURRENT_W = 15, BOULDER = 11;
const SPIRE = { col: 16, row: 11 };

export const SPEAKERS = {
  orin: "Master Orin, to Vesper",
  vesper: "Vesper",
  mason: "Iron Mason",
  wraith: "Glass Wraith",
  echo: "Mirror-Echo",
};

const wrap = (n, size) => ((n % size) + size) % size;
const shortest = (a, b, size) => {
  const d = wrap(b - a, size);
  return d * 2 <= size ? d : d - size;
};

function visibleCell(room, col, row, folded) {
  if (!room) return { floor: 0, biome: 0 };
  const c = Math.max(0, Math.min(room.width - 1, Math.round(col)));
  const r = Math.max(0, Math.min(room.height - 1, Math.round(row)));
  const idx = r * room.width + c;
  const back = folded ? room.backs[idx] : 0;
  const byte = back && floorIn(back) ? back : room.floors[idx];
  return { floor: floorIn(byte), biome: biomeIn(byte) };
}

export class StoryMachine {
  #save;
  #keep;
  #showSpeech;
  #showWhisper;
  #foley;
  #roomSpoke = false;
  #entryTimer = 0;
  #echoTimer = 0;
  #startBiome = { 1: null, 2: null };
  #wrapOrigin = null;
  #prevBoulders = new Map();
  /** Active floating in-room speech badge: { speaker, text, target, until }. */
  speech = null;

  constructor({ save, keep, showSpeech, showWhisper, foley }) {
    this.#save = save;
    this.#keep = keep;
    this.#showSpeech = showSpeech;
    this.#showWhisper = showWhisper;
    this.#foley = foley;
    if (!Array.isArray(this.#save.said)) this.#save.said = [];
  }

  get enabled() { return this.#save.lines !== false; }

  hasSaid(id) { return this.#save.said.includes(id); }

  clearTimers() {
    clearTimeout(this.#entryTimer);
    clearTimeout(this.#echoTimer);
    this.#entryTimer = 0;
    this.#echoTimer = 0;
    this.speech = null;
  }

  resetWrapOrigin(col, row) {
    this.#wrapOrigin = { col, row };
  }

  snapshotBoulders(things, count) {
    this.#prevBoulders.clear();
    for (let i = 0; i < count; i++) {
      const [kind, col, row, , fixed] = things.subarray(i * 6, i * 6 + 6);
      if (kind === BOULDER && !fixed) this.#prevBoulders.set(i, { col, row });
    }
  }

  #commit(id, speaker, text, { inRoom = false, who = null, isEcho = false, followUp = null, duration = 4200 } = {}) {
    if (!this.enabled || this.hasSaid(id)) return false;
    if (inRoom && this.#roomSpoke) return false;
    this.#save.said.push(id);
    if (inRoom) this.#roomSpoke = true;
    this.#keep();
    this.#foley?.speak(speaker);
    if (inRoom) {
      this.speech = { speaker, text, who, isEcho, until: performance.now() + duration };
      this.#showSpeech(this.speech, text, speaker);
      if (followUp) {
        clearTimeout(this.#echoTimer);
        this.#echoTimer = setTimeout(() => {
          if (!this.enabled) return;
          this.#foley?.speak(followUp.speaker);
          this.speech = { speaker: followUp.speaker, text: followUp.text, who: followUp.who ?? null, isEcho: Boolean(followUp.isEcho), until: performance.now() + 3400 };
          this.#showSpeech(this.speech, followUp.text, followUp.speaker);
        }, followUp.delay ?? 650);
      }
    } else {
      this.#showWhisper(speaker, text, duration + 1400);
    }
    return true;
  }

  /** Called when entering a room cleanly (not Studio, not replay spam). */
  enterRoom({ state, room, roomId = -1 }) {
    this.clearTimers();
    this.#roomSpoke = false;
    this.#startBiome = { 1: null, 2: null };
    if (!room || !state) return;
    const folded = state[1] === 1;
    if (state[22] === 1) this.#startBiome[1] = visibleCell(room, state[23], state[24], folded).biome;
    if (state[28] === 1) this.#startBiome[2] = visibleCell(room, state[29], state[30], folded).biome;
    if (!this.enabled) return;

    // Reverse Hall 3 (LXX-LXXV, slots 69..74): rev7 can also trigger right when Wraith starts beside a mirror.
    if (roomId >= 69 && roomId <= 74 && !this.hasSaid("rev7") && this.#wraithByMirror(state)) {
      this.#entryTimer = setTimeout(() => {
        if (this.#roomSpoke || !this.enabled) return;
        this.#commit("rev7", "wraith", "She waits inside the glass. For once, she does not look away.", { inRoom: true, who: 2 });
      }, 900);
      return;
    }

    // #13 After Letter 2 is heard, in a room with Mason (quiet beat on entry).
    // #14 After Letter 4 is heard, in a room with Wraith (quiet beat on entry).
    const lore = Array.isArray(this.#save.lore) ? this.#save.lore : [];
    const wantM13 = lore.includes(1) && state[22] === 1 && !this.hasSaid("m13");
    const wantM14 = lore.includes(3) && state[28] === 1 && !this.hasSaid("m14");
    if (wantM13 || wantM14) {
      this.#entryTimer = setTimeout(() => {
        if (this.#roomSpoke || !this.enabled) return;
        if (wantM13) this.#commit("m13", "mason", "I did thank him. Nobody asked me twice.", { inRoom: true, who: 1 });
        else if (wantM14) this.#commit("m14", "wraith", "I'm not lost. I'm only not finished crossing.", { inRoom: true, who: 2 });
      }, 900);
    }
  }

  #wraithByMirror(after) {
    if (!after || after[28] !== 1) return false;
    const wx = after[29], wy = after[30];
    const propCount = after[11] | 0;
    for (let i = 0; i < propCount; i++) {
      const at = 34 + i * 6;
      const kind = after[at] | 0;
      const flags = after[at + 4] | 0;
      if (kind >= 7 && kind <= 10 && (flags & 3) !== 2) {
        if (Math.abs(wx - after[at + 1]) + Math.abs(wy - after[at + 2]) <= 1.05) return true;
      }
    }
    return false;
  }

  leaveRoom() {
    this.clearTimers();
    this.#roomSpoke = false;
  }

  /** Processes one room turn from RoomPlay.onTurn. */
  onRoomTurn({ events, before, after, shores, room, roomId = -1 }) {
    if (!this.enabled || !events || !after || !room) return;
    if (events & (DEEDS.UNDO | DEEDS.RESET)) return;
    if (this.#roomSpoke) return;

    const folded = after[1] === 1;
    const active = after[2] | 0;

    // Reverse Hall 4 micro-moment (rev12, strictly <= 1 per room visit via #roomSpoke latch).
    if (roomId >= 75 && roomId <= 80) {
      if ((events & DEEDS.FOLD) && (after[1] === 3 || after[1] === 4)) {
        if (this.#commit("rev12", "orin", "Two creases cross; whichever sheet falls last decides the ground.", { inRoom: true, who: 0 })) return;
      }
    }

    // Reverse Hall 5 micro-moment (rev14): the Wraith's to say, or the tide's own where it is not on the island.
    if (roomId >= 81 && roomId <= 86) {
      if ((events & DEEDS.FOLD) && (after[1] === 3 || after[1] === 4)) {
        if (this.#commit("rev14", "wraith", "Fold dry paper over dark water; the tide remembers which crease fell last.", { inRoom: true, who: after[28] === 1 ? 2 : 0 })) return;
      }
    }

    // Reverse Hall 6 micro-moment (rev16): Orin speaks from beside Vesper, who is in every room.
    if (roomId >= 87 && roomId <= 92) {
      if ((events & DEEDS.FOLD) && (after[1] === 3 || after[1] === 4)) {
        if (this.#commit("rev16", "orin", "Two lamps cross one crease; choose which light owns the paper first.", { inRoom: true, who: 0 })) return;
      }
    }

    // Reverse Hall 7 micro-moment (rev18): Orin again, the first time that both sheets lie on each other there.
    if (roomId >= 93 && roomId <= 98) {
      if ((events & DEEDS.FOLD) && (after[1] === 3 || after[1] === 4)) {
        if (this.#commit("rev18", "orin", "Tide, light, and twin crease—here the atlas tests everything you know.", { inRoom: true, who: 0 })) return;
      }
    }

    // Reverse Hall 8 micro-moment (rev20): his last word on two sheets.
    if (roomId >= 99 && roomId <= 104) {
      if ((events & DEEDS.FOLD) && (after[1] === 3 || after[1] === 4)) {
        if (this.#commit("rev20", "orin", "One last crossing—fold both sheets true, and the atlas heals itself.", { inRoom: true, who: 0 })) return;
      }
    }

    // Reverse Hall 3 micro-moments (rev6-rev10, strictly <= 1 per room visit via #roomSpoke latch).
    if (roomId >= 69 && roomId <= 74) {
      if ((events & DEEDS.LAUNCH) && before?.state) {
        const propCount = Math.min(after[11] | 0, before.state[11] | 0);
        for (let i = 0; i < propCount; i++) {
          const at = 34 + i * 6;
          const kind = after[at] | 0;
          if ((kind === 7 || kind === 8) && Math.hypot(after[at + 1] - before.state[at + 1], after[at + 2] - before.state[at + 2]) > 1.5) {
            if (this.#commit("rev6", "vesper", "Light throws what hands cannot carry. Trust the far shore to catch.", { inRoom: true, who: 0 })) return;
          }
        }
      }
      if ((events & DEEDS.FOLD) && after[1] === 1) {
        if (this.#commit("rev8", "orin", "A crease is not a cut. Turn the sheet before you leap.", { inRoom: true, who: 0 })) return;
      }
      if ((events & DEEDS.HEAVE) || ((events & DEEDS.PUSH) && active === 1)) {
        if (this.#commit("rev9", "mason", "Even upside down, stone knows where it belongs. Hold the line.", { inRoom: true, who: 1 })) return;
      }
      if (before?.shores && shores && before.shores[0] > 0.5 && shores[0] > 0.5) {
        const pAt = 16 + active * 6;
        const pMoved = Math.hypot(after[pAt + 1] - before.state[pAt + 1], after[pAt + 2] - before.state[pAt + 2]);
        const eMoved = Math.hypot(shores[1] - before.shores[1], shores[2] - before.shores[2]);
        const eDesynced = (events & DEEDS.STEP) && !(events & DEEDS.ECHO) && pMoved > 0.5 && eMoved < 0.1;
        const eLaunched = (events & DEEDS.LAUNCH) && eMoved > 1.5;
        const eGilded = (events & DEEDS.GILDED) && after[7] === 1 && visibleCell(room, shores[1], shores[2], folded).floor === PLATE;
        if (eDesynced || eLaunched || eGilded) {
          if (this.#commit("rev10", "echo", "You step left; your shadow keeps its promise on the right.", { inRoom: true, isEcho: true })) return;
        }
      }
      if (this.#wraithByMirror(after)) {
        if (this.#commit("rev7", "wraith", "She waits inside the glass. For once, she does not look away.", { inRoom: true, who: 2 })) return;
      }
    }

    // #12 First Obelisk claimed inside a room.
    if (events & DEEDS.SECRET_WIN) {
      if (this.#commit("m12", "vesper", "He hid this. Orin never hid anything he was proud of.", { inRoom: true, who: 0 })) return;
    }

    // #2 First heavy push (HEAVE).
    if (events & DEEDS.HEAVE) {
      if (this.#commit("m2", "mason", "Good. Weight, I understand.", { inRoom: true, who: 1 })) return;
    }

    // #3 Mason holds door (GILDED open with Mason standing on a plate).
    if ((events & DEEDS.GILDED) && after[7] === 1 && after[22] === 1) {
      const mCell = visibleCell(room, after[23], after[24], folded);
      if (mCell.floor === PLATE) {
        if (this.#commit("m3", "mason", "Go on. I'll hold it. I'm good at that.", { inRoom: true, who: 1 })) return;
      }
    }

    // #4 Wraith moves onto open water.
    if ((events & DEEDS.STEP) && active === 2 && after[28] === 1) {
      const wCell = visibleCell(room, after[29], after[30], folded);
      if (wCell.floor >= WATER && wCell.floor <= CURRENT_W) {
        if (this.#commit("m4", "wraith", "Don't look for my reflection. It went ahead.", { inRoom: true, who: 2 })) return;
      }
    }

    // #5 First Echo summoned (Vesper -> Echo brief beat).
    if (events & DEEDS.ECHO) {
      if (this.#commit("m5", "vesper", "Hello?", { inRoom: true, who: 0, followUp: { speaker: "echo", text: "…lo?", isEcho: true, delay: 650 } })) return;
    }

    // #6 Echo falls out of step (player moved, active Echo blocked/stationary).
    if ((events & DEEDS.STEP) && !(events & DEEDS.ECHO) && before?.shores && shores && before.shores[0] > 0.5 && shores[0] > 0.5) {
      const pAt = 16 + active * 6;
      const pMoved = Math.hypot(after[pAt + 1] - before.state[pAt + 1], after[pAt + 2] - before.state[pAt + 2]);
      const eMoved = Math.hypot(shores[1] - before.shores[1], shores[2] - before.shores[2]);
      if (pMoved > 0.5 && eMoved < 0.1) {
        if (this.#commit("m6", "echo", "Wait.", { inRoom: true, isEcho: true })) return;
      }
    }

    // #7 First Violet launch of Vesper.
    if ((events & DEEDS.LAUNCH) && before?.state && after[16] === 1 && before.state[16] === 1) {
      const jump = Math.hypot(after[17] - before.state[17], after[18] - before.state[18]);
      if (jump > 1.5) {
        if (this.#commit("m7", "vesper", "I would like a warning next time.", { inRoom: true, who: 0 })) return;
      }
    }

    // #8 First skipped boulder.
    if (events & DEEDS.SPLASH) {
      if (this.#commit("m8", "vesper", "Orin only ever got two skips. He'd be furious.", { inRoom: true, who: 0 })) return;
    }

    // #10 Shadow Seal buried under folded paper.
    if ((events & DEEDS.UMBRAL) && after[8] === 1 && folded && room.foldMode) {
      const landStart = room.foldMode === 1 ? room.flap : room.width - room.flap * 2;
      let buried = false;
      for (let r = 0; r < room.height && !buried; r++) {
        for (let c = landStart; c < landStart + room.flap; c++) {
          const i = r * room.width + c;
          if (floorIn(room.floors[i]) === SEAL && floorIn(room.backs[i]) !== SEAL) {
            buried = true;
            break;
          }
        }
      }
      if (buried) {
        if (this.#commit("m10", "vesper", "Quiet under there. I hope that's kind.", { inRoom: true, who: 0 })) return;
      }
    }

    // #11 Companion steps into a foreign biome (once per companion).
    if (events & (DEEDS.STEP | DEEDS.LAUNCH | DEEDS.SAIL | DEEDS.REFLECT)) {
      if (this.#startBiome[1] !== null && after[22] === 1 && !this.hasSaid("m11_mason")) {
        const cur = visibleCell(room, after[23], after[24], folded).biome;
        if (cur !== this.#startBiome[1]) {
          if (this.#commit("m11_mason", "mason", "The stone here is warm. Stone shouldn't be.", { inRoom: true, who: 1 })) return;
        }
      }
      if (this.#startBiome[2] !== null && after[28] === 1 && !this.hasSaid("m11_wraith")) {
        const cur = visibleCell(room, after[29], after[30], folded).biome;
        if (cur !== this.#startBiome[2]) {
          if (this.#commit("m11_wraith", "wraith", "This shore has no glass in it. I like it.", { inRoom: true, who: 2 })) return;
        }
      }
    }
  }

  /** Processes overworld ticks/events for #1, #8, #9, and #12. */
  onWorldTick({ events, state, things, world }) {
    if (!state || !world) return;
    if (!this.#wrapOrigin) this.#wrapOrigin = { col: state[0], row: state[1] };

    const count = state[22] | 0;
    const suppressed = Boolean(events & (DEEDS.UNDO | DEEDS.RESET));
    if (suppressed) {
      this.resetWrapOrigin(state[0], state[1]);
      this.snapshotBoulders(things, count);
      return;
    }

    // Check #9: overworld boulder wraps south -> north (y crosses 23 -> 0).
    let wrappedSouthNorth = false;
    for (let i = 0; i < count; i++) {
      const [kind, col, row, , fixed] = things.subarray(i * 6, i * 6 + 6);
      if (kind !== BOULDER || fixed) continue;
      const prev = this.#prevBoulders.get(i);
      if (prev && prev.row >= world.height - 5 && (row <= 4 || row >= world.height - 0.5)) {
        wrappedSouthNorth = true;
      }
      this.#prevBoulders.set(i, { col, row });
    }

    if (!this.enabled || !events) return;

    if (events & DEEDS.CLAIM) {
      if (this.#commit("m12", "vesper", "He hid this. Orin never hid anything he was proud of.")) return;
    }
    if (wrappedSouthNorth) {
      if (this.#commit("m9", "vesper", "Out by the south door. In by the north.")) return;
    }
    if (events & DEEDS.SPLASH) {
      if (this.#commit("m8", "vesper", "Orin only ever got two skips. He'd be furious.")) return;
    }
    if (events & DEEDS.STEP) {
      const distX = Math.abs(state[0] - this.#wrapOrigin.col);
      const distZ = Math.abs(state[1] - this.#wrapOrigin.row);
      const toSpire = Math.hypot(shortest(state[0], SPIRE.col, world.width), shortest(state[1], SPIRE.row, world.height));
      if ((distX >= world.width || distZ >= world.height) && toSpire <= 6) {
        this.#commit("m1", "vesper", "That's the Spire. I walked away from the Spire.");
      }
    }
  }

  /** Fires Reverse unlock whisper and the 4 Reverse micro-moments (<= 14 words each, once per save). */
  onReverseUnlock() {
    this.#commit("rev_unlock", "orin", "Turn the page over, Vesper. I should have shown you. You ought to see what the back looks like.", { duration: 6400 });
  }
  onFirstFlipReverse() {
    this.#commit("rev1", "vesper", "All the neat golden hems on top—and underneath, nothing but knots.");
  }
  onFirstBlockedFlip() {
    this.#commit("rev2", "vesper", "Nothing solid on the far side of this page. I'll have to step elsewhere.");
  }
  onFirstEyeletPierced() {
    this.#commit("rev3", "vesper", "Through the vellum itself. Sunlight doesn't care which side is front.");
  }
  onHall1Freed() {
    this.#commit("rev4", "vesper", "One knot loose—and the whole river breathed.");
  }
  onHall2Freed() {
    this.#commit("rev5", "vesper", "The green lock gave way—light runs clear through the canyon again.");
  }
  onHall3Freed() {
    this.#commit("rev11", "vesper", "The thrown glass settles whole. Every island sees its twin again.");
  }
  onHall4Freed() {
    this.#commit("rev13", "orin", "The belfry stands true again—its twin seams held the sky.");
  }
  onHall5Freed() {
    this.#commit("rev15", "orin", "The sunken seam holds fast; even the low tide keeps its footing.");
  }
  onHall6Freed() {
    this.#commit("rev17", "orin", "The confluence cairn burns clear—twin beams meet where the waters divide.");
  }
  /** Said at the Spire of the Reverse, and not on the Obverse as those before it. */
  onSpineAwake() {
    this.#commit("rev19", "orin", "The unstitched vault yields; the spine lies open to the final hall.");
  }
  /** Said on the Reverse Spine, on coming up from the last room of Hall 8. */
  onAtlasMended() {
    this.#commit("rev21", "orin", "Both sheets hold as one—the folded atlas is whole at last.");
  }
}
