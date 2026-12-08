import { Clip, defineClip } from './Clip';
import { PIKE } from '../core/config';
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

/** 낮게 찌르기: 몸을 숙여 다리·배를 노림 */
const spearLowThrust = defineClip({
  name: 'spear-low',
  hitTime: 0.38,
  keys: [
    { t: 0, pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38, hipR: -0.12, kneeR: 0.32 } },
    { t: 0.28, ease: 'inOut', pose: { shoulderR: -0.3, elbowR: 1.6, torsoYaw: -0.25, torsoPitch: 0.3, kneeL: 0.7, kneeR: 0.6, pelvisY: -0.08 } },
    { t: 0.38, ease: 'snap', pose: { shoulderR: 0.55, elbowR: 0.45, torsoYaw: 0.15, torsoPitch: 0.62, hipL: 0.75, kneeL: 0.8, hipR: -0.4, kneeR: 0.5, pelvisY: -0.14, headPitch: -0.3 } },
    { t: 0.52, ease: 'out', pose: { shoulderR: 0.6, elbowR: 0.4 } },
    { t: 0.84, ease: 'back', pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38, hipR: -0.12, kneeR: 0.32, pelvisY: 0, headPitch: -0.12 } },
  ],
});

/** 두 손으로 강하게 찌르기: 크게 뒤로 당겼다가 체중을 실어 내지름 (느리지만 강하고 깊음) */
const spearPowerThrust = defineClip({
  name: 'spear-power',
  hitTime: 0.55,
  meta: { damageMul: 1.35, reachMul: 1.15, knockback: 1.6 },
  keys: [
    { t: 0, pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38, hipR: -0.12 } },
    { t: 0.42, ease: 'inOut', pose: { shoulderR: -0.45, elbowR: 2.1, torsoYaw: -0.5, torsoPitch: -0.02, hipL: 0.15, kneeL: 0.5, hipR: 0.05, kneeR: 0.5 } },
    { t: 0.55, ease: 'snap', pose: { shoulderR: 1.2, elbowR: 0.15, torsoYaw: 0.3, torsoPitch: 0.45, hipL: 0.8, kneeL: 0.65, hipR: -0.5, kneeR: 0.2 } },
    { t: 0.72, ease: 'out', pose: { shoulderR: 1.25, elbowR: 0.12, torsoPitch: 0.48 } },
    { t: 1.05, ease: 'back', pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0, torsoPitch: 0.16, hipL: 0.32, kneeL: 0.38, hipR: -0.12, kneeR: 0.32 } },
  ],
});

// ------------------------------- 기병창 ---------------------------------
// 기본 자세 = 카우치드 랜스 (위팔을 몸통에 붙이고 팔뚝을 앞으로 → 창이 겨드랑이 아래로 앞을 겨눔)
const COUCH = { shoulderR: -0.05, elbowR: 1.62, shoulderAbdR: 0.12, shoulderTwistR: 0, torsoPitch: 0.12, torsoYaw: 0 };

/** 지나가면서 찌르기: 몸을 앞으로 던지며 창을 내지름 */
const lancePassThrust = defineClip({
  name: 'lance-pass',
  hitTime: 0.3,
  meta: { reachMul: 1.1 },
  keys: [
    { t: 0, pose: { ...COUCH } },
    { t: 0.2, ease: 'inOut', pose: { shoulderR: -0.25, elbowR: 1.7, torsoPitch: 0.02, torsoYaw: -0.25 } },
    { t: 0.3, ease: 'snap', pose: { shoulderR: 0.55, elbowR: 1.15, torsoPitch: 0.42, torsoYaw: 0.15, headPitch: -0.2 } },
    { t: 0.46, ease: 'out', pose: { shoulderR: 0.6, elbowR: 1.1, torsoPitch: 0.45 } },
    { t: 0.8, ease: 'back', pose: { ...COUCH, headPitch: 0 } },
  ],
});

/** 말 위에서 내려 찌르기: 창을 높이 들었다가 아래 앞쪽으로 꽂음 */
const lanceDownThrust = defineClip({
  name: 'lance-down',
  hitTime: 0.48,
  meta: { damageMul: 1.2 },
  keys: [
    { t: 0, pose: { ...COUCH } },
    { t: 0.36, ease: 'inOut', pose: { shoulderR: 1.5, elbowR: 0.35, shoulderAbdR: 0.25, torsoPitch: -0.1, torsoYaw: -0.2, headPitch: -0.2 } },
    { t: 0.48, ease: 'snap', pose: { shoulderR: 0.55, elbowR: 0.25, shoulderAbdR: 0.2, torsoPitch: 0.55, torsoYaw: 0.15, headPitch: 0.15 } },
    { t: 0.62, ease: 'out', pose: { torsoPitch: 0.58 } },
    { t: 0.95, ease: 'back', pose: { ...COUCH, shoulderAbdR: 0.12, headPitch: 0 } },
  ],
});

/** 돌파 중 고정 자세: 창을 앞으로 강하게 내지른 채 유지 (Soldier 가 직접 덮어씀) */
export const LANCE_CHARGE_POSE = { shoulderR: 0.45, elbowR: 1.2, shoulderAbdR: 0.1, torsoPitch: 0.38, headPitch: -0.25 };
export const LANCE_COUCH_POSE = COUCH;

// ------------------------------- 단검 (궁병 근접) -------------------------
const DAGGER_GUARD = { shoulderR: 0.55, elbowR: 1.4, shoulderAbdR: 0.15, shoulderL: 0.7, elbowL: 1.6, shoulderAbdL: 0.2, torsoPitch: 0.2, torsoYaw: 0 };

const daggerStab = defineClip({
  name: 'dagger-stab',
  hitTime: 0.24,
  keys: [
    { t: 0, pose: { ...DAGGER_GUARD } },
    { t: 0.16, ease: 'inOut', pose: { shoulderR: 0.25, elbowR: 2.0, torsoYaw: -0.3 } },
    { t: 0.24, ease: 'snap', pose: { shoulderR: 1.45, elbowR: 0.15, torsoYaw: 0.3, torsoPitch: 0.35, hipL: 0.5, kneeL: 0.5 } },
    { t: 0.36, ease: 'out', pose: { shoulderR: 1.4 } },
    { t: 0.56, ease: 'back', pose: { ...DAGGER_GUARD, hipL: 0.32, kneeL: 0.38 } },
  ],
});

const daggerSlash = defineClip({
  name: 'dagger-slash',
  hitTime: 0.26,
  meta: { damageMul: 0.9 },
  keys: [
    { t: 0, pose: { ...DAGGER_GUARD } },
    { t: 0.17, ease: 'inOut', pose: { shoulderR: 0.6, elbowR: 1.2, shoulderAbdR: 1.2, torsoYaw: -0.55 } },
    { t: 0.26, ease: 'snap', pose: { shoulderR: 1.2, elbowR: 0.3, shoulderAbdR: -0.35, shoulderTwistR: 0.5, torsoYaw: 0.5 } },
    { t: 0.38, ease: 'out', pose: { shoulderAbdR: -0.4, torsoYaw: 0.55 } },
    { t: 0.6, ease: 'back', pose: { ...DAGGER_GUARD, shoulderTwistR: 0 } },
  ],
});

/** 활을 등에 메고 허리에서 단검을 뽑음 (hitTime = 무기 교체 순간). 반대로 재생하면 단검→활 */
export const drawDagger = defineClip({
  name: 'draw-dagger',
  hitTime: 0.62,
  blendIn: 0.12,
  blendOut: 0.25,
  keys: [
    { t: 0, pose: { shoulderL: 0.25, elbowL: 0.35, shoulderR: 0, elbowR: 0.15, torsoPitch: 0.05 } },
    // 왼손 활을 머리 위로 넘겨 등에 멤
    { t: 0.38, ease: 'inOut', pose: { shoulderL: 2.7, elbowL: 1.3, shoulderAbdL: 0.3, torsoPitch: -0.05, headPitch: 0.15 } },
    // 오른손은 허리 뒤 단검 손잡이로
    { t: 0.6, ease: 'inOut', pose: { shoulderL: 0.6, elbowL: 1.5, shoulderAbdL: 0.2, shoulderR: -0.45, elbowR: 0.9, shoulderAbdR: 0.35, torsoYaw: -0.2, headPitch: 0 } },
    // 뽑아서 앞으로 겨눔
    { t: 0.82, ease: 'out', pose: { ...DAGGER_GUARD, torsoYaw: 0.1 } },
    { t: 1.05, ease: 'inOut', pose: { ...DAGGER_GUARD } },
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

/** 무기별 공격 [클립, 가중치]. 창/기병창은 찌르기 위주 */
// ----------------------- 넘어진 적 내려찍기 (무기별) -----------------------
/** 검: 칼끝을 아래로 들어 올렸다가 몸을 숙이며 바닥의 적을 내려찌름 */
const swordDownStab = defineClip({
  name: 'sword-downstab',
  hitTime: 0.46,
  keys: [
    { t: 0, pose: { shoulderR: 0.7, elbowR: 1.15, shoulderAbdR: 0.25, torsoPitch: 0.15, hipL: 0.32, kneeL: 0.38 } },
    { t: 0.32, ease: 'inOut', pose: { shoulderR: 2.3, elbowR: 2.1, shoulderAbdR: 0.15, torsoPitch: -0.1, headPitch: 0.3, hipL: 0.4, kneeL: 0.4 } },
    { t: 0.46, ease: 'snap', pose: { shoulderR: 0.35, elbowR: 0.45, shoulderAbdR: 0.05, torsoPitch: 0.8, headPitch: 0.45, hipL: 0.9, kneeL: 1.0, kneeR: 0.8, pelvisY: -0.2 } },
    { t: 0.66, ease: 'out', pose: { torsoPitch: 0.78, pelvisY: -0.2 } },
    { t: 0.98, ease: 'back', pose: { shoulderR: 0.7, elbowR: 1.15, shoulderAbdR: 0.25, torsoPitch: 0.15, headPitch: -0.1, hipL: 0.32, kneeL: 0.38, kneeR: 0.32, pelvisY: -0.04 } },
  ],
});

/** 창: 높이 들어 바닥으로 꽂음 */
const spearDownStab = defineClip({
  name: 'spear-downstab',
  hitTime: 0.48,
  keys: [
    { t: 0, pose: { shoulderR: 0.3, elbowR: 1.45, shoulderAbdR: 0.3, torsoPitch: 0.16 } },
    { t: 0.34, ease: 'inOut', pose: { shoulderR: 2.0, elbowR: 0.9, shoulderAbdR: 0.25, torsoPitch: -0.1, headPitch: 0.3 } },
    { t: 0.48, ease: 'snap', pose: { shoulderR: 0.55, elbowR: 0.3, shoulderAbdR: 0.15, torsoPitch: 0.75, headPitch: 0.45, hipL: 0.8, kneeL: 0.9, kneeR: 0.7, pelvisY: -0.17 } },
    { t: 0.68, ease: 'out', pose: { torsoPitch: 0.72, pelvisY: -0.17 } },
    { t: 1.0, ease: 'back', pose: { shoulderR: 0.3, elbowR: 1.45, shoulderAbdR: 0.3, torsoPitch: 0.16, headPitch: -0.1, hipL: 0.32, kneeL: 0.38, kneeR: 0.32, pelvisY: -0.04 } },
  ],
});

/** 단검: 무릎을 꿇으며 내리꽂음 */
const daggerDownStab = defineClip({
  name: 'dagger-downstab',
  hitTime: 0.3,
  keys: [
    { t: 0, pose: { ...DAGGER_GUARD } },
    { t: 0.18, ease: 'inOut', pose: { shoulderR: 2.2, elbowR: 1.9, torsoPitch: 0.2, headPitch: 0.3 } },
    { t: 0.3, ease: 'snap', pose: { shoulderR: 0.3, elbowR: 0.4, torsoPitch: 0.85, headPitch: 0.45, hipL: 1.2, kneeL: 1.6, hipR: 0.3, kneeR: 1.3, pelvisY: -0.3 } },
    { t: 0.46, ease: 'out', pose: { torsoPitch: 0.82, pelvisY: -0.3 } },
    { t: 0.72, ease: 'back', pose: { ...DAGGER_GUARD, hipL: 0.32, kneeL: 0.38, hipR: -0.12, kneeR: 0.32, pelvisY: -0.04 } },
  ],
});

/** 넘어진 적을 칠 때 쓰는 무기별 내려찍기 */
const DOWN_ATTACKS: Partial<Record<WeaponStance, Clip>> = {
  sword: swordDownStab,
  spear: spearDownStab,
  dagger: daggerDownStab,
  lance: lanceDownThrust,
};

export function pickDownAttack(stance: WeaponStance): Clip | null {
  return DOWN_ATTACKS[stance] ?? null;
}

/**
 * 파이크 밀어내기: 너무 가까이 파고든 적을 두 손과 창대로 밀쳐 냄 (피해는 원래의 1/5, 크게 밀어냄).
 * 피해·넉백은 config PIKE.pushDamage · pushKnock
 */
export const pikePush = defineClip({
  name: 'pike-push',
  hitTime: 0.34,
  meta: { damageMul: PIKE.pushDamage, knockback: PIKE.pushKnock },
  keys: [
    { t: 0, pose: { shoulderR: 0.5, elbowR: 1.5, shoulderL: 0.6, elbowL: 1.4, torsoPitch: 0.1, hipL: 0.3, kneeL: 0.35 } },
    { t: 0.22, ease: 'inOut', pose: { shoulderR: 0.4, elbowR: 2.0, shoulderL: 0.45, elbowL: 1.95, torsoPitch: -0.08, kneeL: 0.5, kneeR: 0.45 } },
    { t: 0.34, ease: 'snap', pose: { shoulderR: 1.35, elbowR: 0.3, shoulderL: 1.35, elbowL: 0.3, torsoPitch: 0.3, hipL: 0.7, kneeL: 0.55, hipR: -0.4 } },
    { t: 0.48, ease: 'out', pose: { shoulderR: 1.3, shoulderL: 1.3 } },
    { t: 0.8, ease: 'back', pose: { shoulderR: 0.5, elbowR: 1.5, shoulderL: 0.6, elbowL: 1.4, torsoPitch: 0.1, hipL: 0.3, kneeL: 0.35, hipR: -0.12, kneeR: 0.32 } },
  ],
});

/** 파이크 찌르기: 내려치기·밀치기 없이 찌르기 3종만 (긴 창대를 휘두를 수 없음) */
const PIKE_ATTACKS: [Clip, number][] = [
  [spearThrust, 0.45],
  [spearLowThrust, 0.3],
  [spearPowerThrust, 0.25],
];
export function pickPikeAttack(): Clip {
  let r = Math.random();
  for (const [c, w] of PIKE_ATTACKS) {
    r -= w;
    if (r <= 0) return c;
  }
  return spearThrust;
}

export const ATTACKS: Record<WeaponStance, [Clip, number][]> = {
  sword: [[swordChop, 1], [swordSlash, 1], [swordThrust, 1]],
  // 찌르기 3종 ≈ 80%, 밀치기 14%, 내려치기 6%
  spear: [[spearThrust, 0.38], [spearLowThrust, 0.24], [spearPowerThrust, 0.18], [spearShove, 0.14], [spearDownStrike, 0.06]],
  lance: [[lancePassThrust, 0.6], [lanceDownThrust, 0.4]],
  dagger: [[daggerStab, 0.6], [daggerSlash, 0.4]],
  bow: [[bowSwing, 1], [punch, 1]],
  none: [[punch, 1]],
};

export function pickAttack(stance: WeaponStance): Clip {
  const list = ATTACKS[stance];
  let total = 0;
  for (const [, w] of list) total += w;
  let r = Math.random() * total;
  for (const [c, w] of list) {
    r -= w;
    if (r <= 0) return c;
  }
  return list[0][0];
}
