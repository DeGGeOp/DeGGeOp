import { Clip, defineClip } from './Clip';
import type { WeaponStance } from './locomotion';

/**
 * 공격 클립: 준비(wind-up, inOut) → 빠른 휘두름(snap) → 후딜(back/inOut) 3단계.
 * hitTime = 휘두름이 끝나는 순간.
 * 각도 부호: shoulder +앞, abd +바깥, twist +안쪽, torsoYaw +왼쪽(캐릭터 기준)
 */

// ------------------------------- 검 -------------------------------------
const swordChop = defineClip({
  name: 'sword-chop',
  hitTime: 0.47,
  keys: [
    { t: 0, pose: { shoulderR: 0.7, elbowR: 1.15, shoulderAbdR: 0.25, torsoYaw: 0, torsoPitch: 0.15, hipL: 0.32, kneeL: 0.38 } },
    { t: 0.34, ease: 'inOut', pose: { shoulderR: 2.7, elbowR: 1.75, shoulderAbdR: 0.45, torsoYaw: 0.25, torsoPitch: -0.12, headPitch: -0.25 } },
    { t: 0.47, ease: 'snap', pose: { shoulderR: 0.4, elbowR: 0.08, shoulderAbdR: -0.05, torsoYaw: -0.3, torsoPitch: 0.42, headPitch: 0.05, hipL: 0.55, kneeL: 0.55 } },
    { t: 0.62, ease: 'out', pose: { shoulderR: 0.3, elbowR: 0.15, torsoPitch: 0.4 } },
    { t: 0.9, ease: 'back', pose: { shoulderR: 0.7, elbowR: 1.15, shoulderAbdR: 0.25, torsoYaw: 0, torsoPitch: 0.15, headPitch: -0.12, hipL: 0.32, kneeL: 0.38 } },
  ],
});

const swordSlash = defineClip({
  name: 'sword-slash',
  hitTime: 0.45,
  keys: [
    { t: 0, pose: { shoulderR: 0.7, elbowR: 1.15, shoulderAbdR: 0.25, shoulderTwistR: 0, torsoYaw: 0 } },
    { t: 0.33, ease: 'inOut', pose: { shoulderR: 0.35, elbowR: 0.9, shoulderAbdR: 1.45, shoulderTwistR: -0.3, torsoYaw: -0.75, torsoRoll: 0.08 } },
    { t: 0.45, ease: 'snap', pose: { shoulderR: 1.45, elbowR: 0.15, shoulderAbdR: -0.35, shoulderTwistR: 0.7, torsoYaw: 0.65, torsoRoll: -0.08 } },
    { t: 0.6, ease: 'out', pose: { shoulderR: 1.3, shoulderAbdR: -0.45, torsoYaw: 0.75 } },
    { t: 0.92, ease: 'back', pose: { shoulderR: 0.7, elbowR: 1.15, shoulderAbdR: 0.25, shoulderTwistR: 0, torsoYaw: 0, torsoRoll: 0 } },
  ],
});

const swordThrust = defineClip({
  name: 'sword-thrust',
  hitTime: 0.42,
  meta: { reachMul: 1.15 },
  keys: [
    { t: 0, pose: { shoulderR: 0.7, elbowR: 1.15, torsoYaw: 0, torsoPitch: 0.15, hipL: 0.32, kneeL: 0.38, hipR: -0.12 } },
    { t: 0.32, ease: 'inOut', pose: { shoulderR: 0.15, elbowR: 2.0, torsoYaw: -0.35, torsoPitch: 0.05, hipL: 0.2, kneeL: 0.45 } },
    { t: 0.42, ease: 'snap', pose: { shoulderR: 1.5, elbowR: 0.05, torsoYaw: 0.25, torsoPitch: 0.35, hipL: 0.65, kneeL: 0.6, hipR: -0.35 } },
    { t: 0.58, ease: 'out', pose: { shoulderR: 1.45, elbowR: 0.1 } },
    { t: 0.88, ease: 'back', pose: { shoulderR: 0.7, elbowR: 1.15, torsoYaw: 0, torsoPitch: 0.15, hipL: 0.32, kneeL: 0.38, hipR: -0.12 } },
  ],
});

// ------------------------------- 창 -------------------------------------
const spearThrust = defineClip({
  name: 'spear-thrust',
  hitTime: 0.4,
  keys: [
    { t: 0, pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38, hipR: -0.12 } },
    { t: 0.3, ease: 'inOut', pose: { shoulderR: -0.15, elbowR: 1.95, torsoYaw: -0.3, torsoPitch: 0.06 } },
    { t: 0.4, ease: 'snap', pose: { shoulderR: 1.0, elbowR: 0.35, torsoYaw: 0.2, torsoPitch: 0.38, hipL: 0.6, kneeL: 0.6, hipR: -0.35 } },
    { t: 0.55, ease: 'out', pose: { shoulderR: 1.05, elbowR: 0.3 } },
    { t: 0.85, ease: 'back', pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38, hipR: -0.12 } },
  ],
});

const spearDownStrike = defineClip({
  name: 'spear-overhead',
  hitTime: 0.5,
  meta: { damageMul: 1.15 },
  keys: [
    { t: 0, pose: { shoulderR: 0.3, elbowR: 1.45, shoulderAbdR: 0.3, torsoPitch: 0.16 } },
    { t: 0.38, ease: 'inOut', pose: { shoulderR: 2.5, elbowR: 1.2, shoulderAbdR: 0.35, torsoPitch: -0.15, headPitch: -0.3 } },
    { t: 0.5, ease: 'snap', pose: { shoulderR: 0.9, elbowR: 0.9, shoulderAbdR: 0.2, torsoPitch: 0.5, headPitch: 0.1, kneeL: 0.6, kneeR: 0.45 } },
    { t: 0.66, ease: 'out', pose: { torsoPitch: 0.48 } },
    { t: 0.95, ease: 'back', pose: { shoulderR: 0.3, elbowR: 1.45, shoulderAbdR: 0.3, torsoPitch: 0.16, headPitch: -0.12, kneeL: 0.38, kneeR: 0.32 } },
  ],
});

const spearShove = defineClip({
  name: 'spear-shove',
  hitTime: 0.36,
  meta: { damageMul: 0.45, knockback: 2.6 },
  keys: [
    { t: 0, pose: { shoulderR: 0.3, elbowR: 1.45, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38 } },
    { t: 0.26, ease: 'inOut', pose: { shoulderR: 0.55, elbowR: 1.9, torsoPitch: -0.05, kneeL: 0.5, kneeR: 0.45 } },
    { t: 0.36, ease: 'snap', pose: { shoulderR: 1.25, elbowR: 0.55, torsoPitch: 0.32, hipL: 0.7, kneeL: 0.55, hipR: -0.4 } },
    { t: 0.5, ease: 'out', pose: { shoulderR: 1.2 } },
    { t: 0.78, ease: 'back', pose: { shoulderR: 0.3, elbowR: 1.45, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38, hipR: -0.12, kneeR: 0.32 } },
  ],
});

// ------------------------------- 맨손/활 ---------------------------------
const punch = defineClip({
  name: 'punch',
  hitTime: 0.34,
  meta: { damageMul: 0.6 },
  keys: [
    { t: 0, pose: { shoulderL: 0.9, elbowL: 1.6, torsoYaw: 0 } },
    { t: 0.24, ease: 'inOut', pose: { shoulderL: 0.4, elbowL: 2.0, torsoYaw: -0.4 } },
    { t: 0.34, ease: 'snap', pose: { shoulderL: 1.5, elbowL: 0.1, torsoYaw: 0.4, torsoPitch: 0.3 } },
    { t: 0.7, ease: 'back', pose: { shoulderL: 0.9, elbowL: 1.6, torsoYaw: 0, torsoPitch: 0.16 } },
  ],
});

const bowSwing = defineClip({
  name: 'bow-swing',
  hitTime: 0.42,
  meta: { damageMul: 0.7 },
  keys: [
    { t: 0, pose: { shoulderL: 0.9, elbowL: 1.0, torsoYaw: 0 } },
    { t: 0.3, ease: 'inOut', pose: { shoulderL: 2.4, elbowL: 0.8, torsoYaw: -0.3, torsoPitch: -0.1 } },
    { t: 0.42, ease: 'snap', pose: { shoulderL: 0.7, elbowL: 0.3, torsoYaw: 0.3, torsoPitch: 0.4 } },
    { t: 0.8, ease: 'back', pose: { shoulderL: 0.9, elbowL: 1.0, torsoYaw: 0, torsoPitch: 0.16 } },
  ],
});

/**
 * 활 쏘기: 활을 들어 화살을 걸고(nock) → 시위를 끝까지 당겨 잠깐 조준 → 놓음(hitTime = 발사) → 내림.
 * 조준 각도(위로 들기)는 Soldier가 발사 거리에 맞춰 가산한다.
 */
export const bowShoot = defineClip({
  name: 'bow-shoot',
  hitTime: 1.12,
  blendIn: 0.15,
  blendOut: 0.3,
  keys: [
    { t: 0, pose: { shoulderL: 0.25, elbowL: 0.35, shoulderAbdL: 0.1, shoulderR: 0, elbowR: 0.15, shoulderAbdR: 0.1, torsoYaw: 0, torsoPitch: 0.03, headPitch: 0, hipL: 0.04, kneeL: 0.08, hipR: -0.02 } },
    // 활을 앞으로 들고 화살을 걸기
    { t: 0.4, ease: 'inOut', pose: { shoulderL: 1.5, elbowL: 0.08, shoulderAbdL: 0.02, shoulderR: 1.25, elbowR: 1.5, shoulderAbdR: 0.15, torsoYaw: -0.15, torsoPitch: 0.04, hipL: 0.25, kneeL: 0.22, hipR: -0.15 } },
    // 끝까지 당김 (오른손이 뺨 옆으로)
    { t: 0.9, ease: 'inOut', pose: { shoulderR: 1.5, elbowR: 2.55, shoulderAbdR: 0.6, torsoYaw: -0.3, headYaw: 0.15, headPitch: -0.05, torsoPitch: -0.03 } },
    { t: 1.08, ease: 'inOut', pose: { shoulderR: 1.52, elbowR: 2.6, shoulderAbdR: 0.62 } },
    // 놓음: 오른손이 뒤로 튐
    { t: 1.14, ease: 'snap', pose: { shoulderR: 1.35, elbowR: 2.7, shoulderAbdR: 1.0, torsoYaw: -0.34 } },
    { t: 1.45, ease: 'out', pose: { shoulderR: 1.2, elbowR: 2.2, shoulderAbdR: 0.8, shoulderL: 1.4 } },
    { t: 1.9, ease: 'inOut', pose: { shoulderL: 0.25, elbowL: 0.35, shoulderAbdL: 0.1, shoulderR: 0, elbowR: 0.15, shoulderAbdR: 0.1, torsoYaw: 0, headYaw: 0, torsoPitch: 0.03, hipL: 0.04, kneeL: 0.08, hipR: -0.02 } },
  ],
});

export const ATTACKS: Record<WeaponStance, Clip[]> = {
  sword: [swordChop, swordSlash, swordThrust],
  spear: [spearThrust, spearThrust, spearDownStrike, spearShove], // 찌르기가 가장 흔함
  lance: [spearThrust, spearDownStrike],
  bow: [bowSwing, punch],
  none: [punch],
};

export function pickAttack(stance: WeaponStance): Clip {
  const list = ATTACKS[stance];
  return list[Math.floor(Math.random() * list.length)];
}
