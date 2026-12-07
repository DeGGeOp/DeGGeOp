import { Clip, defineClip } from './Clip';
import type { WeaponStance } from './locomotion';

/** 대기 중 가끔 재생되는 잔동작들 (모두 가산 모드 → 어떤 자세 위에도 얹힘) */

const regrip = defineClip({
  name: 'regrip',
  mode: 'additive',
  keys: [
    { t: 0, pose: { shoulderR: 0, elbowR: 0, shoulderL: 0, elbowL: 0, headPitch: 0 } },
    { t: 0.25, pose: { shoulderR: -0.25, elbowR: 0.35, headPitch: 0.25 } },
    { t: 0.45, ease: 'out', pose: { shoulderR: 0.1, elbowR: -0.2 } },
    { t: 0.8, pose: { shoulderR: 0, elbowR: 0, headPitch: 0 } },
  ],
});

const lookAround = defineClip({
  name: 'look-around',
  mode: 'additive',
  blendIn: 0.2,
  blendOut: 0.25,
  keys: [
    { t: 0, pose: { headYaw: 0, torsoYaw: 0 } },
    { t: 0.5, pose: { headYaw: 0.7, torsoYaw: 0.15 } },
    { t: 1.1, pose: { headYaw: 0.7, torsoYaw: 0.15 } },
    { t: 1.7, pose: { headYaw: -0.6, torsoYaw: -0.12 } },
    { t: 2.2, pose: { headYaw: 0, torsoYaw: 0 } },
  ],
});

const shrug = defineClip({
  name: 'shrug',
  mode: 'additive',
  keys: [
    { t: 0, pose: { shoulderAbdL: 0, shoulderAbdR: 0, squash: 0, pelvisY: 0 } },
    { t: 0.3, ease: 'out', pose: { shoulderAbdL: 0.25, shoulderAbdR: 0.25, squash: 0.06, pelvisY: 0.02 } },
    { t: 0.75, ease: 'inOut', pose: { shoulderAbdL: 0, shoulderAbdR: 0, squash: 0, pelvisY: 0 } },
  ],
});

const bounce = defineClip({
  name: 'bounce',
  mode: 'additive',
  keys: [
    { t: 0, pose: { kneeL: 0, kneeR: 0, pelvisY: 0, squash: 0 } },
    { t: 0.18, pose: { kneeL: 0.25, kneeR: 0.25, pelvisY: -0.04, squash: -0.05 } },
    { t: 0.34, ease: 'out', pose: { kneeL: 0, kneeR: 0, pelvisY: 0.01, squash: 0.05 } },
    { t: 0.52, pose: { kneeL: 0.25, kneeR: 0.25, pelvisY: -0.04, squash: -0.05 } },
    { t: 0.72, pose: { kneeL: 0, kneeR: 0, pelvisY: 0, squash: 0 } },
  ],
});

/** 무기를 휙 돌려 보는 동작 (검) */
const swordTwirl = defineClip({
  name: 'sword-twirl',
  mode: 'additive',
  keys: [
    { t: 0, pose: { shoulderTwistR: 0, elbowR: 0, shoulderAbdR: 0 } },
    { t: 0.3, pose: { shoulderTwistR: -0.8, elbowR: -0.4, shoulderAbdR: 0.4 } },
    { t: 0.6, ease: 'out', pose: { shoulderTwistR: 0.5, elbowR: 0.2, shoulderAbdR: 0.1 } },
    { t: 0.95, pose: { shoulderTwistR: 0, elbowR: 0, shoulderAbdR: 0 } },
  ],
});

const COMMON = [regrip, lookAround, shrug];
export const FIDGETS: Record<WeaponStance, Clip[]> = {
  sword: [...COMMON, swordTwirl],
  spear: [...COMMON],
  lance: [...COMMON],
  bow: [...COMMON],
  dagger: [...COMMON],
  none: [...COMMON],
};
/** 전투 대기 중 잔동작 */
export const COMBAT_FIDGETS: Record<WeaponStance, Clip[]> = {
  sword: [bounce, regrip, swordTwirl],
  spear: [bounce, regrip],
  lance: [bounce, regrip],
  bow: [bounce],
  dagger: [bounce],
  none: [bounce],
};

export function pickFrom(list: Clip[]): Clip {
  return list[Math.floor(Math.random() * list.length)];
}
