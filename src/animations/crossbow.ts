import { defineClip } from './Clip';
import { CONFIG } from '../core/config';

/**
 * 쇠뇌병 몸 동작 (다리·몸통·머리만 — 두 손은 렌더 때 쇠뇌 손잡이에 IK 로 붙임, units/CrossbowRig).
 * 시간은 CONFIG.crossbow 의 장전·조준·반동 시간에 맞춰 만듦. 중쇠뇌(아바레스트) 기준.
 *
 * 장전 (u = 진행 0~1) — 시선: 머리 숙임(headPitch)은 몸 숙임과 함께 보간되어 끊기지 않음
 *   0.00~0.10 쇠뇌 앞을 땅에 대고 오른발을 등자에 넣음        (발끝·등자를 내려다봄)
 *   0.10~0.32 무릎·허리를 굽혀 허리띠 갈고리를 시위에 걺      (시위·갈고리를 봄)
 *   0.32~0.72 힘주어 일어서며 시위를 걸쇠까지 당김 (가장 김)  (고개는 숙인 채 천천히 따라 올라옴)
 *   0.74      '딸깍' 걸쇠에 걸림
 *   0.76~1.00 쇠뇌를 들어 볼트를 홈에 올림                    (홈을 내려다봄)
 * 조준 클립에서 처음으로 고개를 들어 목표를 봄.
 */
const XB = CONFIG.crossbow;
const R = XB.reloadTime;

/** 장전 중 '딸깍'(걸쇠에 걸림) 시점 비율 */
export const XB_LATCH_U = 0.74;
/** 볼트를 홈에 올리는 시점 비율 (이후 볼트 보임) */
export const XB_BOLT_U = 0.9;

const STAND = { torsoPitch: 0.04, torsoYaw: 0, torsoRoll: 0, pelvisY: 0, hipL: 0.04, kneeL: 0.08, hipR: -0.02, kneeR: 0.05, headPitch: 0, headYaw: 0 };

export const xbowReload = defineClip({
  name: 'xbow-reload',
  hitTime: R * XB_LATCH_U,
  blendIn: 0.15,
  blendOut: 0.3,
  keys: [
    { t: 0, pose: STAND },
    // 앞을 땅에 내리고 오른발을 등자에 (오른발은 0.10~0.72 내내 등자 안, 발목 앞 0.3m) — 발끝과 등자를 내려다봄
    { t: R * 0.1, ease: 'inOut', pose: { torsoPitch: 0.3, pelvisY: -0.1, hipR: 0.77, kneeR: 0.44, hipL: 0.53, kneeL: 1.19, headPitch: 0.72, torsoRoll: -0.04 } },
    // 무릎·허리를 굽힘 — 시선은 시위 쪽으로
    { t: R * 0.2, ease: 'inOut', pose: { torsoPitch: 0.55, pelvisY: -0.18, hipR: 1.16, kneeR: 1.06, hipL: 0.77, kneeL: 1.62, headPitch: 0.62, torsoRoll: -0.08 } },
    // 갈고리를 시위에 걺 (가장 깊이) — 시위·갈고리를 봄
    { t: R * 0.32, ease: 'inOut', pose: { torsoPitch: 0.7, pelvisY: -0.25, hipR: 1.4, kneeR: 1.39, hipL: 1.0, kneeL: 1.93, headPitch: 0.55, torsoRoll: -0.1 } },
    // 힘주어 당기기 시작: 처음엔 거의 안 올라옴 (버팀)
    { t: R * 0.46, ease: 'in', pose: { torsoPitch: 0.64, pelvisY: -0.22, hipR: 1.3, kneeR: 1.26, hipL: 0.91, kneeL: 1.8, headPitch: 0.6, torsoRoll: -0.09 } },
    // 천천히 일어서며 걸쇠까지 — 고개는 숙인 채 따라 올라옴
    { t: R * 0.72, ease: 'inOut', pose: { torsoPitch: 0.2, pelvisY: -0.09, hipR: 0.68, kneeR: 0.27, hipL: 0.5, kneeL: 1.13, headPitch: 0.72, torsoRoll: -0.03 } },
    { t: R * 0.76, ease: 'out', pose: { torsoPitch: 0.15, headPitch: 0.68 } },
    // 발을 빼고 쇠뇌를 들어 올림 (몸을 조금 틀어 왼손이 앞을 받침)
    { t: R * 0.85, ease: 'inOut', pose: { pelvisY: 0, hipR: -0.02, kneeR: 0.05, hipL: 0.04, kneeL: 0.08, torsoRoll: 0, torsoPitch: 0.14, headPitch: 0.62, torsoYaw: -0.55, headYaw: 0.25 } },
    // 볼트를 홈에 올림 — 홈을 내려다봄
    { t: R * 0.93, ease: 'inOut', pose: { torsoPitch: 0.2, headPitch: 0.72, torsoYaw: -0.55, headYaw: 0.2 } },
    // 어깨에 메고, 고개는 아직 숙임 (조준에서 듦)
    { t: R, ease: 'inOut', pose: { ...STAND, headPitch: 0.35 } },
  ],
});

/** 조준 → 발사(hitTime) → 반동 → 내림. 몸을 옆으로 틀고(왼어깨 앞) 고개를 들어 목표를 봄 */
const AIM = { torsoPitch: 0.02, torsoYaw: -0.5, headYaw: 0.42, headPitch: 0.14, hipL: 0.28, kneeL: 0.18, hipR: -0.16, kneeR: 0.06 };
export const xbowAim = defineClip({
  name: 'xbow-aim',
  hitTime: XB.aimTime,
  blendIn: 0.15,
  blendOut: 0.25,
  keys: [
    { t: 0, pose: { ...STAND, headPitch: 0.35 } },
    { t: XB.aimTime * 0.5, ease: 'inOut', pose: AIM },
    { t: XB.aimTime, ease: 'inOut', pose: { torsoPitch: 0.0, headPitch: 0.16 } },
    // 반동: 어깨가 뒤로 밀림
    { t: XB.aimTime + 0.06, ease: 'snap', pose: { torsoPitch: -0.14, headPitch: 0.02 } },
    { t: XB.aimTime + XB.recoilTime * 0.5, ease: 'out', pose: { torsoPitch: -0.03, headPitch: 0.1 } },
    { t: XB.aimTime + XB.recoilTime, ease: 'inOut', pose: STAND },
  ],
});
