// Procedural articulation rig for Cardbound's plinth-free Baku heroes.
// Drives grounded alternating bipedal strides, two-handed pushing, recoil, celebrations,
// raft-balancing idle, lantern pendulums, cloak billows, and orbiting wraith ribbons.

import { clamp, mix, multiply, nod, roll, scale, translate, turn } from "./gl_math.js";

const DEG = Math.PI / 180;
const CARTOGRAPHER = 0, MASON = 1, WRAITH = 2;

/** Node order inside each hero's single shared VBO/VAO. */
export const HERO_NODES = {
  [CARTOGRAPHER]: ["torso", "cloak", "head", "arm_l", "arm_r", "lamp", "leg_l", "leg_r"],
  [MASON]: ["pelvis", "torso", "head", "arm_l", "arm_r", "leg_l", "leg_r"],
  [WRAITH]: ["body", "arms", "ribbons", "core"],
};

/** Exact joint pivots in glTF space (Blender [x, y, z] -> glTF [x, z, -y]). */
const PIVOTS = {
  [CARTOGRAPHER]: {
    torso: [0, 0.24, 0],
    cloak: [0, 0.44, 0.02],
    head: [0, 0.47, -0.008],
    arm_l: [-0.088, 0.41, -0.015],
    arm_r: [0.088, 0.41, -0.015],
    lamp: [0.132, 0.39, -0.22],
    leg_l: [-0.068, 0.19, 0],
    leg_r: [0.068, 0.19, 0],
  },
  [MASON]: {
    pelvis: [0, 0.22, 0],
    torso: [0, 0.25, 0],
    head: [0, 0.51, -0.015],
    arm_l: [-0.23, 0.48, 0],
    arm_r: [0.23, 0.48, 0],
    leg_l: [-0.125, 0.22, 0],
    leg_r: [0.125, 0.22, 0],
  },
  [WRAITH]: {
    body: [0, 0.36, 0],
    arms: [0, 0.42, -0.02],
    ribbons: [0, 0.45, 0.04],
    core: [0, 0.36, -0.01],
  },
};

/** Rotates around a specific joint pivot point. */
const around = ([px, py, pz], rot) => multiply(translate(px, py, pz), rot, translate(-px, -py, -pz));

/** Fresh per-companion procedural animation state. */
export function createFigure(facing = Math.PI) {
  return {
    at: null,
    facing,
    wanted: facing,
    stride: 0,
    lastStep: 0,
    speed: 0,
    pushBlend: 0,
    bumpAmt: 0,
    celebrateAmt: 0,
    glance: 0,
    glanceTarget: 0,
    glanceTimer: 2.2,
    lampSwing: 0,
    lampVel: 0,
    aboard: false,
    footstep: false,
    stepFoot: 1,
    still: false,
  };
}

/** Advances kinematics from the companion's world delta and state flags. `pace` is how many cells a second are a brisk walk, and `gait` how many paces go to a cell:
 *  out in the world she covers the ground in longer strides, and not in quicker ones. */
export function stepFigure(fig, { col, row, leanX = 0, leanZ = 0, ms = 16, pushing = false, celebrating = false, aboard = false, still = false, easeFn = null, pace = 4.2, gait = 1 }) {
  const dt = Math.max(ms, 1) / 1000;
  const ease = easeFn ?? ((speed) => (still ? 1 : 1 - Math.exp(-ms / speed)));
  fig.still = still;
  fig.aboard = aboard;
  fig.footstep = false;

  const [dx, dz] = fig.at ? [col + leanX - fig.at[0], row + leanZ - fig.at[1]] : [0, 0];
  const moved = Math.hypot(dx, dz);
  const leaning = Math.hypot(leanX, leanZ) > 0.001;
  if (moved > 0.003 && moved < 0.9) {
    fig.wanted = leaning ? Math.atan2(leanX, -leanZ) : Math.atan2(dx, -dz);
  } else if (!fig.at) {
    fig.facing = fig.wanted;
  }
  if (!leaning && moved > 0.0002 && moved < 0.9) {
    fig.stride += moved * gait;
  } else if (moved >= 0.9) {
    // Teleport/reset: snap to nearest integer phase to preserve clean L/R parity.
    fig.stride = Math.round(fig.stride);
    fig.lastStep = Math.floor(fig.stride);
  }
  fig.at = [col + leanX, row + leanZ];

  const turnErr = Math.atan2(Math.sin(fig.wanted - fig.facing), Math.cos(fig.wanted - fig.facing));
  fig.facing += turnErr * ease(55);

  const rawSpeed = !leaning && moved > 0.0005 && moved < 0.9 ? clamp((moved / dt) / pace, 0, 1.2) : 0;
  fig.speed += (rawSpeed - fig.speed) * ease(rawSpeed > fig.speed ? 45 : 95);
  if (fig.speed < 0.04 && rawSpeed === 0) {
    fig.speed = 0;
    // Snap cleanly to integer step boundary when coming to rest so discrete taps alternate L -> R.
    fig.stride = Math.round(fig.stride);
    fig.lastStep = Math.floor(fig.stride);
  }

  // Detect each foot plant (half-cycle = 1 tile).
  const stepIdx = Math.floor(fig.stride);
  if (stepIdx > fig.lastStep && !still && fig.speed > 0.15) {
    fig.footstep = true;
    fig.stepFoot = stepIdx % 2 === 0 ? 1 : -1;
  }
  fig.lastStep = stepIdx;

  // Blend state weights smoothly.
  fig.pushBlend += ((pushing ? 1 : 0) - fig.pushBlend) * ease(pushing ? 40 : 105);
  if (fig.pushBlend < 0.005 && !pushing) fig.pushBlend = 0;

  const bumpTarget = leaning ? clamp(Math.hypot(leanX, leanZ) / 0.14, 0, 1) : 0;
  fig.bumpAmt += (bumpTarget - fig.bumpAmt) * ease(bumpTarget > fig.bumpAmt ? 28 : 90);
  if (fig.bumpAmt < 0.005 && bumpTarget === 0) fig.bumpAmt = 0;

  fig.celebrateAmt += ((celebrating ? 1 : 0) - fig.celebrateAmt) * ease(celebrating ? 65 : 160);
  if (fig.celebrateAmt < 0.005 && !celebrating) fig.celebrateAmt = 0;

  // Spring-damped lantern pendulum driven by forward speed and turn velocity.
  if (still) {
    fig.lampSwing = 0;
    fig.lampVel = 0;
  } else {
    const targetSwing = clamp(fig.speed * 0.24 - fig.pushBlend * 0.28 + Math.abs(turnErr) * 0.12, -0.45, 0.55);
    const force = (targetSwing - fig.lampSwing) * 28.0 - fig.lampVel * 5.2;
    fig.lampVel += force * Math.min(dt, 0.05);
    fig.lampSwing += fig.lampVel * Math.min(dt, 0.05);
  }

  // Occasional subtle idle head glance.
  if (still || fig.speed > 0.12 || fig.pushBlend > 0.12 || fig.bumpAmt > 0.12) {
    fig.glanceTarget = 0;
  } else {
    fig.glanceTimer -= dt;
    if (fig.glanceTimer <= 0) {
      fig.glanceTimer = 2.6 + (Math.sin(fig.lastStep * 1.7 + col * 3.1 + row * 1.9) * 0.5 + 0.5) * 3.0;
      fig.glanceTarget = Math.sin(fig.glanceTimer * 4.3 + col * 2.1) * 0.16;
    }
  }
  fig.glance += (fig.glanceTarget - fig.glance) * ease(260);
}

/**
 * Returns hierarchical world matrices for every articulated node of hero `who`,
 * ready to draw from the hero's single shared VBO/VAO.
 */
export function poseHeroNodes(who, fig, baseModel, time) {
  const still = fig.still;
  // Continuous mod-2 stride phase so left & right boots alternate cleanly across consecutive tiles.
  const phase = (fig.stride % 2) * Math.PI;
  const gait = Math.sin(phase);
  const absGait = Math.abs(gait);
  const doubleGait = Math.sin(phase * 2);
  const spd = clamp(fig.speed, 0, 1.15);
  const push = fig.pushBlend;
  const bump = fig.bumpAmt;
  const cel = fig.celebrateAmt;
  const breath = still ? 0 : Math.sin(time * 2.1 + who * 1.3);
  const idleSway = still ? 0 : Math.sin(time * 1.35 + who * 2.1);
  const balance = !still && fig.aboard ? Math.sin(time * 1.9) * 3.5 * DEG : 0;
  const p = PIVOTS[who];

  if (who === CARTOGRAPHER) {
    // Weighted grounded cadence: zero upward hop (<= 0.003), downward settle (~-0.012) on plant.
    const pelvisBob = Math.min(0.003, -0.012 * spd * (1 - absGait * 0.85) + 0.002 * breath * (1 - spd) - 0.014 * push);
    const torsoLean = -(spd * 6.5 + push * 18 + bump * 9) * DEG + cel * 5 * DEG + 1.0 * DEG * breath;
    const torsoTwist = gait * 10 * DEG * spd;
    const torsoRoll = gait * 3.0 * DEG * spd + balance;
    const torsoM = multiply(
      baseModel,
      translate(0, pelvisBob, 0),
      around(p.torso, multiply(turn(torsoTwist), roll(torsoRoll), nod(torsoLean))),
    );

    const legSwing = gait * 43 * DEG * spd;
    const legL = multiply(baseModel, translate(0, pelvisBob * 0.35, 0), around(p.leg_l, nod(legSwing - bump * 10 * DEG)));
    const legR = multiply(baseModel, translate(0, pelvisBob * 0.35, 0), around(p.leg_r, nod(-legSwing + bump * 8 * DEG)));

    // Velocity-trailing cloak billow behind hips, clearing swinging boots.
    const cloakFlare = (spd * 18 + push * 12 + cel * 8) * DEG + (still ? 0 : Math.sin(time * 2.8) * 1.6 * DEG * (0.4 + spd));
    const cloakM = multiply(torsoM, around(p.cloak, multiply(nod(cloakFlare), roll(-gait * 5.0 * DEG * spd))));

    // Head stabilizes against torso yaw twist, recoils subtly on bump, glances softly at idle.
    const headPitch = bump * 11 * DEG + push * 8 * DEG - cel * 9 * DEG + 1.2 * DEG * breath;
    const headM = multiply(torsoM, around(p.head, multiply(turn(fig.glance - torsoTwist * 0.65), nod(headPitch))));

    // Opposite arm counter-swing while walking; both arms brace forward +55 deg while pushing.
    const armLWalk = -gait * 34 * DEG * spd;
    const armRWalk = gait * 30 * DEG * spd;
    const armLPitch = mix(armLWalk, 56 * DEG, push) + cel * 18 * DEG;
    const armRPitch = mix(armRWalk, 54 * DEG, push) + cel * 48 * DEG;
    const armL = multiply(torsoM, around(p.arm_l, multiply(nod(armLPitch), roll(-push * 6 * DEG - Math.abs(balance) * 2.0))));
    // Swing lantern arm slightly outward during push so the brass lamp clears the pushed block.
    const armR = multiply(torsoM, around(p.arm_r, multiply(nod(armRPitch), roll(push * 15 * DEG + Math.abs(balance) * 2.0))));

    // Wrist-pivoted lantern pendulum counter-rotating against arm pitch so it always hangs vertically.
    const lampSway = -armRPitch * 0.78 - torsoLean * 0.6 + fig.lampSwing + (still ? 0 : Math.sin(time * 2.35) * 3.5 * DEG);
    const lampM = multiply(armR, around(p.lamp, multiply(nod(lampSway), roll(idleSway * 3.5 * DEG + gait * 5 * DEG * spd))));

    return [
      { node: "torso", model: torsoM },
      { node: "cloak", model: cloakM },
      { node: "head", model: headM },
      { node: "arm_l", model: armL },
      { node: "arm_r", model: armR },
      { node: "lamp", model: lampM },
      { node: "leg_l", model: legL },
      { node: "leg_r", model: legR },
    ];
  }

  if (who === MASON) {
    // Heavier armored stomp: ±32 deg legs, ±6 deg shoulder roll, ±8.5 deg torso yaw, zero upward hop.
    const stompDip = Math.min(0.003, -0.014 * spd * (1 - absGait * 0.9) + 0.002 * breath * (1 - spd) - 0.016 * push);
    const pelvisRoll = gait * 4.0 * DEG * spd + balance * 0.8;
    const pelvisM = multiply(baseModel, translate(0, stompDip, 0), around(p.pelvis, roll(pelvisRoll)));

    const legSwing = gait * 32 * DEG * spd;
    const legL = multiply(pelvisM, around(p.leg_l, nod(legSwing - bump * 8 * DEG)));
    const legR = multiply(pelvisM, around(p.leg_r, nod(-legSwing + bump * 6 * DEG)));

    const torsoLean = -(spd * 5.5 + push * 19 + bump * 11) * DEG + 0.8 * DEG * breath;
    const torsoRoll = gait * 6.0 * DEG * spd + doubleGait * 0.8 * DEG * spd;
    const torsoTwist = gait * 8.5 * DEG * spd;
    const torsoM = multiply(pelvisM, around(p.torso, multiply(turn(torsoTwist), roll(torsoRoll), nod(torsoLean))));

    const headM = multiply(torsoM, around(p.head, multiply(turn(fig.glance * 0.7 - torsoTwist * 0.45), nod(bump * 10 * DEG + push * 10 * DEG - cel * 8 * DEG))));

    const armLWalk = -gait * 26 * DEG * spd;
    const armRWalk = gait * 26 * DEG * spd;
    const armLPitch = mix(armLWalk, 58 * DEG, push) + cel * 26 * DEG;
    const armRPitch = mix(armRWalk, 58 * DEG, push) + cel * 26 * DEG;
    const armL = multiply(torsoM, around(p.arm_l, multiply(nod(armLPitch), roll(-push * 4 * DEG - (cel * 8 * DEG)))));
    const armR = multiply(torsoM, around(p.arm_r, multiply(nod(armRPitch), roll(push * 4 * DEG + (cel * 8 * DEG)))));

    return [
      { node: "pelvis", model: pelvisM },
      { node: "torso", model: torsoM },
      { node: "head", model: headM },
      { node: "arm_l", model: armL },
      { node: "arm_r", model: armR },
      { node: "leg_l", model: legL },
      { node: "leg_r", model: legR },
    ];
  }

  // WRAITH: smooth weightless forward-leaning glide with zero vertical bob and trailing crystal ribbons.
  const lean = -(spd * 14 + push * 16 + bump * 8) * DEG;
  const floatSway = still ? 0 : Math.sin(time * 1.7) * 2.6 * DEG;
  const bodyM = multiply(baseModel, around(p.body, multiply(nod(lean), roll(floatSway + balance * 0.5))));
  const armsM = multiply(bodyM, around(p.arms, multiply(nod(mix(spd * 10 * DEG, 46 * DEG, push) + cel * 24 * DEG), scale(1 + cel * 0.06))));
  const ribSpin = still ? 0 : Math.sin(time * 1.45) * 9 * DEG + time * 0.22 * (0.2 + spd + cel * 1.6);
  const ribFlare = 1 + spd * 0.08 + cel * 0.16 + push * 0.08;
  const ribbonsM = multiply(bodyM, around(p.ribbons, multiply(turn(ribSpin), nod((spd * 18 + push * 10) * DEG), scale(ribFlare, 1, ribFlare))));
  const coreM = multiply(bodyM, around(p.core, scale(1 + 0.08 * breath + cel * 0.22)));

  return [
    { node: "body", model: bodyM },
    { node: "arms", model: armsM },
    { node: "ribbons", model: ribbonsM },
    { node: "core", model: coreM },
  ];
}
