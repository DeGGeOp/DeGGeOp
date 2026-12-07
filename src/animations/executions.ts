import { Pose } from '../units/Pose';
import { Clip, defineClip, EASE } from './Clip';
import type { DeathKind } from './death';
import type { WeaponStance } from './locomotion';

/**
 * 킬 모션 (처형 연출).
 *
 * 마무리 일격이 들어갈 때 일정 확률로, 공격자와 희생자가 짝을 이뤄 함께 재생하는 연출.
 *  - 시작 시 두 병사를 정해진 거리(dist)로 마주 보게 정렬
 *  - 공격자/희생자 각각 키프레임 클립 재생 (override, 전신)
 *  - root(t): 클립 진행에 따른 위치 이동 (밀려남, 들어올림, 한 걸음 다가섬)
 *  - killTime 에 희생자가 지정된 사망 모션으로 넘어가고, 공격자는 클립 끝에서 일반 전투로 복귀
 *
 * 새 처형 추가 = ExecutionDef 하나 + EXECUTIONS 목록에 등록.
 */

export interface ExecutionDef {
  name: string;
  stances: WeaponStance[];
  /** 정렬 시 두 병사 중심 사이 거리 */
  dist: number;
  attacker: Clip;
  victim: Clip;
  /** 희생자가 사망 모션으로 넘어가는 시각 (초) */
  killTime: number;
  /** 사망 모션 (여러 개면 랜덤) */
  death: DeathKind[];
  /** 사망 순간 희생자를 미는 속도 (공격자→희생자 방향, m/s) */
  push: number;
  /** 사망 모션의 사전 동작 생략 (처형 클립이 이미 그 역할을 함) */
  skipPre: boolean;
  /** 머리가 날아가는 방향: 공격자 기준 왼쪽 비율 (가로베기) */
  headSide?: number;
  /** 공격자가 앞으로 나아가는 거리 (t → m) */
  attackerRoot?: (t: number) => number;
  /** 희생자 이동: back = 뒤로 밀려남, up = 들어올림 (t → m) */
  victimRoot?: (t: number) => { back: number; up: number };
}

/** 구간 [t0,t1]에서 0→1 (easing) */
function ramp(t: number, t0: number, t1: number, ease = EASE.inOut) {
  if (t <= t0) return 0;
  if (t >= t1) return 1;
  return ease((t - t0) / (t1 - t0));
}

// 기본 가드 자세 (클립 시작/끝 키에 사용 → 앞뒤 블렌딩이 자연스러움)
const SWORD_GUARD: Partial<Pose> = {
  pelvisY: -0.05, squash: 0, torsoPitch: 0.16, torsoYaw: 0, torsoRoll: 0, headPitch: -0.12, headYaw: 0,
  hipL: 0.32, hipR: -0.12, kneeL: 0.38, kneeR: 0.32,
  shoulderR: 0.7, elbowR: 1.15, shoulderAbdR: 0.25, shoulderTwistR: 0,
  shoulderL: 0.85, elbowL: 1.25, shoulderAbdL: 0.2, shoulderTwistL: 0.55,
};
const SPEAR_GUARD: Partial<Pose> = {
  pelvisY: -0.05, squash: 0, torsoPitch: 0.16, torsoYaw: 0, torsoRoll: 0, headPitch: -0.12, headYaw: 0,
  hipL: 0.32, hipR: -0.12, kneeL: 0.38, kneeR: 0.32,
  shoulderR: 0.3, elbowR: 1.45, shoulderAbdR: 0.3, shoulderTwistR: 0,
  shoulderL: 0.8, elbowL: 0.6, shoulderAbdL: 0.05, shoulderTwistL: 0,
};
/** 희생자 시작 자세 (무기 종류와 상관없이 다리/몸통만) */
const VICTIM_START: Partial<Pose> = {
  pelvisY: -0.05, squash: 0, torsoPitch: 0.16, torsoYaw: 0, torsoRoll: 0, headPitch: -0.12, headYaw: 0,
  hipL: 0.32, hipR: -0.12, kneeL: 0.38, kneeR: 0.32,
};

// ---------------------------------------------------------------------------
// 1) 배 찌르고 발로 차서 빼기 (검)
// ---------------------------------------------------------------------------
const stabKick: ExecutionDef = {
  name: 'stab-kick',
  stances: ['sword'],
  dist: 0.85,
  killTime: 1.32,
  death: ['fallBack'],
  push: 3.2,
  skipPre: true,
  attackerRoot: (t) => 0.12 * ramp(t, 0.25, 0.42) - 0.15 * ramp(t, 1.25, 1.5),
  attacker: defineClip({
    name: 'x-stab-kick-a',
    blendIn: 0.12,
    blendOut: 0.3,
    keys: [
      { t: 0, pose: SWORD_GUARD },
      // 칼을 허리 뒤로 당김
      { t: 0.26, ease: 'inOut', pose: { shoulderR: 0.05, elbowR: 1.95, torsoYaw: -0.45, torsoPitch: 0.1, hipL: 0.22 } },
      // 배를 깊게 찌름 + 왼손으로 상대 어깨를 잡음
      { t: 0.4, ease: 'snap', pose: { shoulderR: 1.3, elbowR: 0.15, torsoYaw: 0.3, torsoPitch: 0.38, hipL: 0.62, kneeL: 0.62, hipR: -0.35, shoulderL: 1.35, elbowL: 0.55, shoulderAbdL: 0.05, shoulderTwistL: 0 } },
      { t: 0.6, ease: 'out', pose: { torsoPitch: 0.34 } },
      // 칼을 비틀며 버팀
      { t: 0.98, ease: 'inOut', pose: { shoulderTwistR: 0.6, torsoYaw: 0.15, torsoPitch: 0.3, headPitch: 0.05 } },
      // 발차기 준비: 몸을 젖히고 오른 무릎을 당김
      { t: 1.16, ease: 'inOut', pose: { torsoPitch: -0.12, hipR: 0.35, kneeR: 1.5, hipL: 0.12, kneeL: 0.28, pelvisY: -0.02, shoulderL: 0.6, elbowL: 1.2 } },
      // 차면서 칼을 뽑음
      { t: 1.32, ease: 'snap', pose: { hipR: 1.45, kneeR: 0.08, torsoPitch: -0.3, shoulderR: 0.45, elbowR: 0.7, shoulderTwistR: 0, torsoYaw: -0.1, headPitch: 0.1 } },
      { t: 1.52, ease: 'out', pose: { hipR: 1.2, kneeR: 0.3 } },
      { t: 2.0, ease: 'back', pose: SWORD_GUARD },
    ],
  }),
  victim: defineClip({
    name: 'x-stab-kick-v',
    blendIn: 0.1,
    blendOut: 0,
    keys: [
      { t: 0, pose: VICTIM_START },
      { t: 0.3, ease: 'inOut', pose: { torsoPitch: 0.1, headPitch: -0.2 } },
      // 찔림: 몸이 접히고 두 손이 배로
      { t: 0.42, ease: 'snap', pose: { torsoPitch: 0.6, headPitch: 0.45, squash: -0.1, pelvisY: -0.1, shoulderL: 0.85, elbowL: 1.7, shoulderAbdL: 0.1, shoulderR: 0.8, elbowR: 1.6, shoulderAbdR: 0.1, kneeL: 0.55, kneeR: 0.6, hipL: 0.35, hipR: 0.3 } },
      { t: 0.62, ease: 'out', pose: { squash: 0 } },
      // 축 늘어짐
      { t: 1.0, ease: 'inOut', pose: { torsoPitch: 0.7, headPitch: 0.65, kneeL: 0.75, kneeR: 0.65, pelvisY: -0.16, shoulderL: 0.6, shoulderR: 0.55, elbowL: 1.2, elbowR: 1.1 } },
      { t: 1.2, pose: { torsoPitch: 0.72 } },
      // 발에 차여 뒤로 젖혀짐
      { t: 1.32, ease: 'snap', pose: { torsoPitch: -0.55, headPitch: -0.5, shoulderL: 0.6, shoulderR: 0.7, shoulderAbdL: 0.9, shoulderAbdR: 0.9, elbowL: 0.3, elbowR: 0.4, hipL: 0.55, hipR: 0.2, kneeL: 0.2, kneeR: 0.35, pelvisY: -0.05 } },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 2) 방패로 치고 목 베기 → 머리가 날아감 (검)
// ---------------------------------------------------------------------------
const neckSlash: ExecutionDef = {
  name: 'neck-slash',
  stances: ['sword'],
  dist: 1.05,
  killTime: 0.9,
  death: ['decapitated'],
  push: 0.4,
  skipPre: false,
  headSide: 1,
  victimRoot: (t) => ({ back: 0.3 * ramp(t, 0.3, 0.55, EASE.out), up: 0 }),
  attacker: defineClip({
    name: 'x-neck-slash-a',
    blendIn: 0.12,
    blendOut: 0.3,
    keys: [
      { t: 0, pose: SWORD_GUARD },
      // 방패 밀치기 준비
      { t: 0.2, ease: 'inOut', pose: { torsoYaw: 0.3, shoulderL: 0.6, elbowL: 1.5, hipL: 0.25 } },
      { t: 0.32, ease: 'snap', pose: { torsoYaw: -0.45, shoulderL: 1.45, elbowL: 0.35, shoulderAbdL: 0.1, shoulderTwistL: 0.3, hipL: 0.6, kneeL: 0.55, hipR: -0.3, torsoPitch: 0.28 } },
      { t: 0.45, ease: 'out', pose: { shoulderL: 1.35 } },
      // 크게 뒤로 감아 올림
      { t: 0.74, ease: 'inOut', pose: { shoulderR: 0.55, elbowR: 0.55, shoulderAbdR: 1.5, shoulderTwistR: -0.4, torsoYaw: -0.95, torsoRoll: 0.12, torsoPitch: 0.1, shoulderL: 0.6, elbowL: 1.2, hipL: 0.4, headYaw: 0.3 } },
      // 수평 베기
      { t: 0.9, ease: 'snap', pose: { shoulderR: 1.5, elbowR: 0.05, shoulderAbdR: -0.45, shoulderTwistR: 0.8, torsoYaw: 0.9, torsoRoll: -0.1, torsoPitch: 0.22, headYaw: -0.2 } },
      { t: 1.1, ease: 'out', pose: { shoulderAbdR: -0.6, torsoYaw: 1.0 } },
      // 칼을 털고 복귀
      { t: 1.4, ease: 'inOut', pose: { shoulderR: 0.4, elbowR: 0.6, shoulderAbdR: 0.6, shoulderTwistR: 0, torsoYaw: 0.2, torsoRoll: 0, headYaw: 0 } },
      { t: 1.75, ease: 'back', pose: SWORD_GUARD },
    ],
  }),
  victim: defineClip({
    name: 'x-neck-slash-v',
    blendIn: 0.1,
    blendOut: 0,
    keys: [
      { t: 0, pose: VICTIM_START },
      { t: 0.22, pose: { torsoPitch: 0.12 } },
      // 방패에 맞아 휘청, 팔이 벌어짐
      { t: 0.34, ease: 'snap', pose: { torsoPitch: -0.35, headPitch: -0.45, headYaw: 0.35, shoulderAbdL: 0.85, shoulderAbdR: 0.95, shoulderL: 0.3, shoulderR: 0.45, elbowL: 0.6, elbowR: 0.5, kneeL: 0.5, kneeR: 0.4, hipL: 0.1, hipR: 0.3, pelvisY: -0.08 } },
      // 비틀대며 고개를 듦 (멍한 상태)
      { t: 0.7, ease: 'inOut', pose: { torsoPitch: -0.1, headPitch: -0.15, headYaw: -0.15, shoulderAbdL: 0.5, shoulderAbdR: 0.55, kneeL: 0.35, kneeR: 0.45, torsoRoll: 0.1 } },
      { t: 0.9, pose: { torsoPitch: -0.12, headYaw: -0.2 } },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 3) 방패 강타 → 무릎 꿇림 → 내려찍기 (검)
// ---------------------------------------------------------------------------
const shieldBash: ExecutionDef = {
  name: 'shield-bash',
  stances: ['sword'],
  dist: 0.95,
  killTime: 1.12,
  death: ['fallForward', 'fallSide'],
  push: 0.6,
  skipPre: true,
  attackerRoot: (t) => 0.45 * ramp(t, 0.4, 0.95),
  victimRoot: (t) => ({ back: 0.55 * ramp(t, 0.36, 0.7, EASE.out), up: 0 }),
  attacker: defineClip({
    name: 'x-shield-bash-a',
    blendIn: 0.12,
    blendOut: 0.3,
    keys: [
      { t: 0, pose: SWORD_GUARD },
      { t: 0.24, ease: 'inOut', pose: { torsoYaw: 0.35, shoulderL: 0.6, elbowL: 1.5, hipL: 0.25, torsoPitch: 0.1 } },
      // 방패로 몸통 박치기
      { t: 0.38, ease: 'snap', pose: { torsoYaw: -0.55, shoulderL: 1.5, elbowL: 0.3, shoulderAbdL: 0.05, shoulderTwistL: 0.35, hipL: 0.68, kneeL: 0.6, hipR: -0.38, torsoPitch: 0.32 } },
      { t: 0.56, ease: 'out', pose: { shoulderL: 1.4 } },
      // 칼을 머리 위로
      { t: 0.96, ease: 'inOut', pose: { shoulderR: 2.85, elbowR: 1.6, shoulderAbdR: 0.4, torsoYaw: 0.15, torsoPitch: -0.12, headPitch: -0.05, shoulderL: 0.7, elbowL: 1.2, shoulderTwistL: 0.5, hipL: 0.4, kneeL: 0.4 } },
      // 내려찍기
      { t: 1.12, ease: 'snap', pose: { shoulderR: 0.25, elbowR: 0.1, shoulderAbdR: -0.05, torsoYaw: -0.1, torsoPitch: 0.62, headPitch: 0.3, hipL: 0.7, kneeL: 0.8, kneeR: 0.6, pelvisY: -0.18 } },
      { t: 1.32, ease: 'out', pose: { torsoPitch: 0.6 } },
      { t: 1.85, ease: 'back', pose: SWORD_GUARD },
    ],
  }),
  victim: defineClip({
    name: 'x-shield-bash-v',
    blendIn: 0.1,
    blendOut: 0,
    keys: [
      { t: 0, pose: VICTIM_START },
      { t: 0.26, pose: { torsoPitch: 0.12 } },
      // 방패에 맞고 뒤로 휘청
      { t: 0.38, ease: 'snap', pose: { torsoPitch: -0.5, headPitch: -0.5, headYaw: -0.3, shoulderAbdL: 0.9, shoulderAbdR: 1.0, shoulderL: 0.5, shoulderR: 0.6, elbowL: 0.5, elbowR: 0.4, kneeL: 0.3, kneeR: 0.5, hipL: 0.05, hipR: 0.4 } },
      // 무릎이 꺾임
      { t: 0.74, ease: 'in', pose: { pelvisY: -0.32, kneeL: 1.6, kneeR: 1.55, hipL: 0.1, hipR: 0.05, torsoPitch: -0.05, headPitch: -0.2, headYaw: 0, shoulderAbdL: 0.5, shoulderAbdR: 0.5 } },
      { t: 0.8, ease: 'out', pose: { pelvisY: -0.29, squash: -0.09 } },
      // 손을 들어 막아보려 함
      { t: 1.02, ease: 'inOut', pose: { squash: 0, torsoPitch: 0.05, headPitch: -0.3, shoulderR: 1.5, elbowR: 1.3, shoulderAbdR: 0.3, shoulderL: 0.4, elbowL: 0.6 } },
      { t: 1.12, ease: 'snap', pose: { torsoPitch: 0.55, headPitch: 0.6, squash: -0.12, shoulderR: 0.5, elbowR: 0.4 } },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 4) 창으로 꿰어 들어 올렸다가 내려놓기 (창)
// ---------------------------------------------------------------------------
// 측정값: 들어 올린 자세(어깨 1.4, 몸 젖힘)에서 창이 약 35° → 창끝 0.5m 안쪽이 (앞 1.6m, 높이 1.9m)
const LIFT_UP = 0.95;
const spearLift: ExecutionDef = {
  name: 'spear-lift',
  stances: ['spear'],
  dist: 2.1,
  killTime: 2.2,
  death: ['fallBack', 'fallSide'],
  push: 0.8,
  skipPre: true,
  victimRoot: (t) => {
    const up = LIFT_UP * (ramp(t, 0.7, 1.35) - ramp(t, 1.75, 2.2));
    // 창끝이 위로 원을 그리므로 들릴수록 조금 가까워짐
    return { back: -0.48 * (up / LIFT_UP), up };
  },
  attacker: defineClip({
    name: 'x-spear-lift-a',
    blendIn: 0.12,
    blendOut: 0.3,
    keys: [
      { t: 0, pose: SPEAR_GUARD },
      { t: 0.3, ease: 'inOut', pose: { shoulderR: -0.15, elbowR: 1.95, torsoYaw: -0.3, torsoPitch: 0.06 } },
      // 찌르기 (창이 수평으로 배를 관통)
      { t: 0.42, ease: 'snap', pose: { shoulderR: 1.5, elbowR: 0.3, torsoYaw: 0.15, torsoPitch: 0.3, hipL: 0.6, kneeL: 0.6, hipR: -0.35 } },
      { t: 0.7, ease: 'out', pose: { torsoPitch: 0.28 } },
      // 허리를 젖히며 들어 올림 (창 약 35°)
      { t: 1.35, ease: 'inOut', pose: { shoulderR: 1.4, elbowR: 0.4, torsoYaw: 0, torsoPitch: -0.25, pelvisY: -0.13, hipL: 0.45, kneeL: 0.65, hipR: -0.1, kneeR: 0.6, headPitch: -0.45 } },
      // 버팀 (부들부들)
      { t: 1.55, ease: 'inOut', pose: { shoulderR: 1.44, torsoPitch: -0.28, squash: -0.04 } },
      { t: 1.75, ease: 'inOut', pose: { shoulderR: 1.38, torsoPitch: -0.23, squash: 0 } },
      // 내려놓음
      { t: 2.2, ease: 'inOut', pose: { shoulderR: 1.25, elbowR: 0.35, torsoPitch: 0.35, pelvisY: -0.1, headPitch: 0.05, kneeL: 0.6, kneeR: 0.45 } },
      // 창을 뽑음
      { t: 2.42, ease: 'out', pose: { shoulderR: 0.15, elbowR: 1.7, torsoYaw: -0.25, torsoPitch: 0.1, hipL: 0.3, kneeL: 0.4, hipR: -0.1 } },
      { t: 2.85, ease: 'back', pose: SPEAR_GUARD },
    ],
  }),
  victim: defineClip({
    name: 'x-spear-lift-v',
    blendIn: 0.1,
    blendOut: 0,
    keys: [
      { t: 0, pose: VICTIM_START },
      { t: 0.32, pose: { torsoPitch: 0.12 } },
      // 꿰뚫림: 창대를 붙잡음
      { t: 0.44, ease: 'snap', pose: { torsoPitch: 0.5, headPitch: 0.4, squash: -0.08, shoulderL: 0.95, elbowL: 1.4, shoulderAbdL: 0.05, shoulderR: 0.9, elbowR: 1.5, shoulderAbdR: 0.05, kneeL: 0.45, kneeR: 0.5, hipL: 0.3, hipR: 0.25, pelvisY: -0.08 } },
      { t: 0.7, ease: 'out', pose: { squash: 0 } },
      // 공중에 매달려 축 처짐 (팔다리 늘어짐)
      { t: 1.35, ease: 'inOut', pose: { torsoPitch: 0.65, headPitch: 0.75, shoulderL: 0.7, shoulderR: 0.8, elbowL: 0.25, elbowR: 0.3, shoulderAbdL: 0.3, shoulderAbdR: 0.25, hipL: 0.45, hipR: 0.3, kneeL: 0.95, kneeR: 0.7, pelvisY: 0 } },
      // 다리를 버둥
      { t: 1.5, ease: 'inOut', pose: { kneeL: 0.45, kneeR: 1.1, hipL: 0.6, hipR: 0.2 } },
      { t: 1.65, ease: 'inOut', pose: { kneeL: 1.0, kneeR: 0.5, hipL: 0.3, hipR: 0.5 } },
      { t: 1.8, ease: 'inOut', pose: { kneeL: 0.7, kneeR: 0.8, hipL: 0.4, hipR: 0.35 } },
      // 내려지며 다리가 땅에 닿음
      { t: 2.2, ease: 'inOut', pose: { kneeL: 0.9, kneeR: 1.0, hipL: 0.5, hipR: 0.45, pelvisY: -0.2, torsoPitch: 0.55 } },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 5) 찔러 넘어뜨린 뒤 한 걸음 다가가 내려찍기 (창)
//    희생자는 첫 찌르기에 쓰러지고(사망 모션), 공격자는 쓰러진 몸에 마무리 일격
// ---------------------------------------------------------------------------
const spearPin: ExecutionDef = {
  name: 'spear-pin',
  stances: ['spear'],
  dist: 1.9,
  killTime: 0.5,
  death: ['fallBack'],
  push: 2.4,
  skipPre: true,
  attackerRoot: (t) => 0.9 * ramp(t, 0.75, 1.2),
  attacker: defineClip({
    name: 'x-spear-pin-a',
    blendIn: 0.12,
    blendOut: 0.3,
    keys: [
      { t: 0, pose: SPEAR_GUARD },
      { t: 0.3, ease: 'inOut', pose: { shoulderR: 0.55, elbowR: 1.9, torsoPitch: -0.05, kneeL: 0.5, kneeR: 0.45 } },
      // 밀어 찌르기
      { t: 0.42, ease: 'snap', pose: { shoulderR: 1.25, elbowR: 0.5, torsoPitch: 0.34, hipL: 0.7, kneeL: 0.55, hipR: -0.4 } },
      { t: 0.65, ease: 'out', pose: { shoulderR: 1.15 } },
      // 다가서며 창을 높이 듦 (창끝이 아래로)
      { t: 1.2, ease: 'inOut', pose: { shoulderR: 2.6, elbowR: 1.25, shoulderAbdR: 0.35, torsoPitch: -0.15, headPitch: 0.25, hipL: 0.35, kneeL: 0.4, hipR: -0.1, kneeR: 0.35 } },
      // 내려찍기
      { t: 1.36, ease: 'snap', pose: { shoulderR: 0.75, elbowR: 0.85, shoulderAbdR: 0.2, torsoPitch: 0.62, headPitch: 0.45, kneeL: 0.75, kneeR: 0.6, pelvisY: -0.16 } },
      { t: 1.6, ease: 'out', pose: { torsoPitch: 0.6 } },
      // 뽑고 복귀
      { t: 1.85, ease: 'inOut', pose: { shoulderR: 1.6, elbowR: 1.0, torsoPitch: 0.2, pelvisY: -0.08 } },
      { t: 2.2, ease: 'back', pose: SPEAR_GUARD },
    ],
  }),
  victim: defineClip({
    name: 'x-spear-pin-v',
    blendIn: 0.1,
    blendOut: 0,
    keys: [
      { t: 0, pose: VICTIM_START },
      { t: 0.32, pose: { torsoPitch: 0.1 } },
      { t: 0.44, ease: 'snap', pose: { torsoPitch: 0.45, headPitch: 0.35, shoulderL: 0.9, elbowL: 1.5, shoulderR: 0.85, elbowR: 1.5, kneeL: 0.5, kneeR: 0.45, pelvisY: -0.08, squash: -0.08 } },
      { t: 0.5, pose: { torsoPitch: -0.2, headPitch: -0.3, squash: 0 } },
    ],
  }),
};

export const EXECUTIONS: ExecutionDef[] = [stabKick, neckSlash, shieldBash, spearLift, spearPin];

export function pickExecution(stance: WeaponStance, allowDecap: boolean): ExecutionDef | null {
  const list = EXECUTIONS.filter((e) => e.stances.includes(stance) && (allowDecap || !e.death.includes('decapitated')));
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

/** 진행 중인 처형 (공격자/희생자가 같은 객체를 공유) */
export interface ExecutionState {
  def: ExecutionDef;
  t: number;
  killed: boolean;
  /** 정렬 기준: 중점과 공격자→희생자 단위 벡터 */
  mx: number;
  mz: number;
  ux: number;
  uz: number;
  /** 시작 위치 (정렬 블렌딩용) */
  ax0: number;
  az0: number;
  vx0: number;
  vz0: number;
}

/** 동시에 재생 중인 처형 수 */
export const executionStats = { active: 0, total: 0 };
