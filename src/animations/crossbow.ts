import { defineClip } from './Clip';
import { CONFIG } from '../core/config';

/**
 * 쇠뇌병 몸 동작 (다리·몸통·머리만 — 두 손은 렌더 때 쇠뇌 손잡이에 IK 로 붙임, units/CrossbowRig).
 * 시간은 CONFIG.crossbow 의 장전·조준·반동 시간에 맞춰 만듦.
 *
 * 장전 (u = 진행 0~1):
 *   0.00~0.12 쇠뇌 앞을 땅에 대고 오른발을 등자에 넣음
 *   0.12~0.42 허리를 숙여 허리띠 갈고리를 시위에 걺
 *   0.42~0.68 일어서며 시위를 걸쇠까지 당김 (0.72 '딸깍')
 *   0.78~1.00 쇠뇌를 들어 볼트를 홈에 올림
 */
const XB = CONFIG.crossbow;
const R = XB.reloadTime;

/** 장전 중 '딸깍'(걸쇠에 걸림) 시점 비율 */
export const XB_LATCH_U = 0.72;
/** 볼트를 홈에 올리는 시점 비율 (이후 볼트 보임) */
export const XB_BOLT_U = 0.9;

const STAND = { torsoPitch: 0.04, torsoYaw: 0, pelvisY: 0, hipL: 0.04, kneeL: 0.08, hipR: -0.02, kneeR: 0.05, headPitch: 0, headYaw: 0 };

export const xbowReload = defineClip({
  name: 'xbow-reload',
  hitTime: R * XB_LATCH_U,
  blendIn: 0.15,
  blendOut: 0.2,
  keys: [
    { t: 0, pose: STAND },
    // 앞을 땅에 내리고 오른발을 등자에
    { t: R * 0.12, ease: 'inOut', pose: { torsoPitch: 0.3, pelvisY: -0.05, hipR: 0.62, kneeR: 0.72, hipL: 0.12, kneeL: 0.2, headPitch: 0.35 } },
    // 허리를 숙임
    { t: R * 0.24, ease: 'inOut', pose: { torsoPitch: 0.85, pelvisY: -0.14, hipR: 0.7, kneeR: 0.85, hipL: 0.45, kneeL: 0.6, headPitch: -0.35 } },
    // 갈고리를 시위에 걺 (가장 깊이)
    { t: R * 0.42, ease: 'inOut', pose: { torsoPitch: 1.0, pelvisY: -0.2, hipR: 0.72, kneeR: 0.95, hipL: 0.62, kneeL: 0.85, headPitch: -0.45 } },
    // 일어서며 당김
    { t: R * 0.68, ease: 'inOut', pose: { torsoPitch: 0.16, pelvisY: -0.03, hipR: 0.55, kneeR: 0.5, hipL: 0.08, kneeL: 0.12, headPitch: 0.25 } },
    { t: R * 0.74, ease: 'out', pose: { torsoPitch: 0.12 } },
    // 발을 빼고 쇠뇌를 들어 올림
    { t: R * 0.84, ease: 'inOut', pose: { hipR: 0.02, kneeR: 0.08, torsoPitch: 0.12, headPitch: 0.35, torsoYaw: -0.15 } },
    // 볼트를 홈에 올림 (내려다봄)
    { t: R * 0.93, ease: 'inOut', pose: { torsoPitch: 0.18, headPitch: 0.45, torsoYaw: 0 } },
    { t: R, ease: 'inOut', pose: STAND },
  ],
});

/** 조준 → 발사(hitTime) → 반동 → 내림 */
export const xbowAim = defineClip({
  name: 'xbow-aim',
  hitTime: XB.aimTime,
  blendIn: 0.15,
  blendOut: 0.2,
  keys: [
    { t: 0, pose: STAND },
    { t: XB.aimTime * 0.5, ease: 'inOut', pose: { torsoPitch: -0.02, hipL: 0.22, kneeL: 0.16, hipR: -0.12, kneeR: 0.06, headPitch: 0.12, headYaw: 0.08, torsoYaw: 0.06 } },
    { t: XB.aimTime, ease: 'inOut', pose: { torsoPitch: -0.03, headPitch: 0.14 } },
    // 반동: 어깨가 뒤로 밀림
    { t: XB.aimTime + 0.06, ease: 'snap', pose: { torsoPitch: -0.14, headPitch: 0.0 } },
    { t: XB.aimTime + XB.recoilTime * 0.5, ease: 'out', pose: { torsoPitch: -0.04, headPitch: 0.1 } },
    { t: XB.aimTime + XB.recoilTime, ease: 'inOut', pose: STAND },
  ],
});
