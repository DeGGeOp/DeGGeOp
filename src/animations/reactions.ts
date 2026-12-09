import { Pose } from '../units/Pose';
import { Clip, defineClip } from './Clip';
import type { WeaponStance } from './locomotion';

/** 방패로 막기 (검방패병) */
export const shieldBlock = defineClip({
  name: 'shield-block',
  blendIn: 0.06,
  blendOut: 0.2,
  keys: [
    { t: 0, pose: { shoulderL: 0.85, elbowL: 1.25, shoulderTwistL: 0.55, torsoPitch: 0.15 } },
    { t: 0.09, ease: 'snap', pose: { shoulderL: 1.35, elbowL: 1.05, shoulderTwistL: 1.0, shoulderAbdL: 0.1, torsoPitch: -0.08, headPitch: 0.15, kneeL: 0.5, kneeR: 0.45 } },
    { t: 0.22, ease: 'out', pose: { torsoPitch: -0.12 } },
    { t: 0.48, ease: 'inOut', pose: { shoulderL: 0.85, elbowL: 1.25, shoulderTwistL: 0.55, shoulderAbdL: 0.2, torsoPitch: 0.15, headPitch: -0.12, kneeL: 0.38, kneeR: 0.32 } },
  ],
});

/** 창대로 쳐내기 (창병) */
export const shaftParry = defineClip({
  name: 'shaft-parry',
  blendIn: 0.06,
  blendOut: 0.2,
  keys: [
    { t: 0, pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0 } },
    { t: 0.1, ease: 'snap', pose: { shoulderR: 0.9, elbowR: 1.7, torsoYaw: 0.35, torsoPitch: -0.05 } },
    { t: 0.45, ease: 'inOut', pose: { shoulderR: 0.3, elbowR: 1.45, torsoYaw: 0, torsoPitch: 0.16 } },
  ],
});

/** 몸을 비틀어 피하기 (기타) */
export const dodge = defineClip({
  name: 'dodge',
  mode: 'additive',
  blendIn: 0.05,
  blendOut: 0.2,
  keys: [
    { t: 0, pose: { torsoRoll: 0, torsoPitch: 0, kneeL: 0, kneeR: 0 } },
    { t: 0.1, ease: 'snap', pose: { torsoRoll: 0.25, torsoPitch: -0.2, kneeL: 0.2, kneeR: 0.2 } },
    { t: 0.4, ease: 'inOut', pose: { torsoRoll: 0, torsoPitch: 0, kneeL: 0, kneeR: 0 } },
  ],
});

export function defenseClip(stance: WeaponStance): Clip {
  if (stance === 'sword') return shieldBlock;
  if (stance === 'spear' || stance === 'lance') return shaftParry;
  return dodge;
}

/**
 * 피격 반응 (가산). lx/lz: 맞은 방향(공격자 → 나)을 내 로컬 좌표로 표현한 단위벡터
 * (lz>0 = 앞에서 맞아 뒤로 밀림 방향과 반대... 아래 부호 참고).
 * k: 0→1→0 엔벨로프.
 */
export function applyHitReaction(p: Pose, k: number, lx: number, lz: number) {
  if (k <= 0) return;
  // 힘이 가해지는 방향으로 몸이 꺾임: 앞에서 맞으면(밀리는 방향 -z) 상체가 뒤로
  p.torsoPitch += lz * 0.55 * k;
  p.torsoRoll += -lx * 0.45 * k;
  p.headPitch += lz * 0.45 * k;
  p.bodyPitch += lz * 0.08 * k;
  p.bodyRoll += -lx * 0.08 * k;
  p.squash -= 0.06 * k;
  p.shoulderAbdL += 0.35 * k;
  p.shoulderAbdR += 0.35 * k;
  p.kneeL += 0.25 * k;
  p.kneeR += 0.25 * k;
  p.pelvisY -= 0.04 * k;
}

/**
 * 넘어짐 → 일어남 (강한 돌격/모멘텀 공격에 맞았을 때).
 * 뒤로 넘어져(0.32초) 누운 채 무방비(~1.3초) → 상체 일으킴 → 무릎 → 섬.
 * 무방비 구간 = 0 ~ KNOCKDOWN_HELPLESS.
 */
export const KNOCKDOWN_HELPLESS = 1.6;
export const knockdownClip = defineClip({
  name: 'knockdown',
  blendIn: 0.04,
  blendOut: 0.3,
  keys: [
    { t: 0, pose: { bodyPitch: 0, bodyLift: 0, pelvisY: 0, torsoPitch: 0.1, headPitch: 0, hipL: 0.1, kneeL: 0.2, hipR: 0, kneeR: 0.2, shoulderL: 0.3, shoulderR: 0.3, shoulderAbdL: 0.2, shoulderAbdR: 0.2, elbowL: 0.4, elbowR: 0.4 } },
    // 뒤로 넘어짐 (팔이 허공을 휘저음)
    { t: 0.16, ease: 'in', pose: { bodyPitch: -0.7, bodyLift: 0.05, torsoPitch: -0.25, headPitch: 0.35, hipL: 0.7, kneeL: 0.5, hipR: 0.3, kneeR: 0.4, shoulderL: 1.6, shoulderR: 1.4, shoulderAbdL: 0.7, shoulderAbdR: 0.8, elbowL: 0.3, elbowR: 0.5 } },
    { t: 0.32, ease: 'in', pose: { bodyPitch: -1.52, bodyLift: 0.2, torsoPitch: 0.05, headPitch: 0.3, hipL: 0.5, kneeL: 0.7, hipR: 0.2, kneeR: 0.35, shoulderL: 0.4, shoulderR: 0.5, shoulderAbdL: 1.1, shoulderAbdR: 1.0, elbowL: 0.3, elbowR: 0.4 } },
    // 쿵 (살짝 튐)
    { t: 0.42, ease: 'out', pose: { bodyPitch: -1.45, bodyLift: 0.24, headPitch: 0.1 } },
    { t: 0.52, ease: 'in', pose: { bodyPitch: -1.55, bodyLift: 0.2, headPitch: 0.25 } },
    // 누운 채 꿈틀
    { t: 1.15, ease: 'inOut', pose: { bodyPitch: -1.55, bodyLift: 0.2, headPitch: -0.3, kneeL: 1.1, hipL: 0.9, shoulderAbdL: 0.7, elbowL: 1.2 } },
    // 상체 일으킴 (앉은 자세)
    { t: 1.55, ease: 'inOut', pose: { bodyPitch: -0.55, bodyLift: 0.02, pelvisY: -0.5, torsoPitch: 0.75, headPitch: -0.2, hipL: 1.5, kneeL: 2.0, hipR: 1.3, kneeR: 2.2, shoulderL: 0.4, shoulderR: 0.5, shoulderAbdL: 0.4, shoulderAbdR: 0.4, elbowL: 0.6, elbowR: 0.6 } },
    // 한쪽 무릎
    { t: 1.9, ease: 'inOut', pose: { bodyPitch: 0, bodyLift: 0, pelvisY: -0.36, torsoPitch: 0.45, headPitch: -0.1, hipL: 1.35, kneeL: 1.9, hipR: -0.1, kneeR: 1.7, shoulderL: 0.7, elbowL: 0.9 } },
    // 일어섬
    { t: 2.25, ease: 'inOut', pose: { bodyPitch: 0, bodyLift: 0, pelvisY: -0.04, torsoPitch: 0.16, headPitch: -0.1, hipL: 0.32, kneeL: 0.38, hipR: -0.12, kneeR: 0.32, shoulderL: 0.6, shoulderR: 0.4, shoulderAbdL: 0.2, shoulderAbdR: 0.2, elbowL: 1.0, elbowR: 1.2 } },
  ],
});
