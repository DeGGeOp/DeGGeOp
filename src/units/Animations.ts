import { Pose } from './Pose';

/**
 * 상태별 포즈 생성 함수들 (절차적).
 * phase: 보행 주기 위상(라디안). 이동 거리 / 보폭 으로 진행시켜
 *        발이 미끄러지지 않게 한다.
 */

export type WeaponStance = 'none' | 'sword' | 'spear' | 'bow' | 'lance';

/** 무기를 쥔 상태에서 팔 기본 자세 덮어쓰기 */
function applyStance(p: Pose, stance: WeaponStance, armSwing: number) {
  switch (stance) {
    case 'sword':
      // 오른손 검을 앞으로 비스듬히, 왼손 방패를 가슴 앞에
      p.shoulderR = 0.35 + armSwing * 0.3;
      p.elbowR = 0.9;
      p.shoulderAbdR = 0.15;
      p.shoulderL = 0.55;
      p.elbowL = 1.35;
      p.shoulderAbdL = 0.25;
      p.shoulderTwistL = 0.4;
      break;
    case 'spear':
      // 양손으로 창을 허리 높이에 수평으로
      p.shoulderR = 0.25 + armSwing * 0.1;
      p.elbowR = 1.25;
      p.shoulderAbdR = 0.2;
      p.shoulderL = 0.75;
      p.elbowL = 0.75;
      p.shoulderAbdL = 0.05;
      p.shoulderTwistL = -0.2;
      break;
    case 'bow':
      // 왼손에 활을 아래로 들고 걷기
      p.shoulderL = 0.25 + armSwing * 0.2;
      p.elbowL = 0.35;
      p.shoulderR = -armSwing * 0.5;
      break;
    case 'lance':
      p.shoulderR = 0.3;
      p.elbowR = 1.3;
      p.shoulderAbdR = 0.15;
      p.shoulderL = 0.35 - armSwing * 0.3;
      break;
    case 'none':
      break;
  }
}

export function idlePose(out: Pose, time: number, stance: WeaponStance): Pose {
  out.bodyLift = 0;
  const breath = Math.sin(time * 1.6);
  out.pelvisY = breath * 0.004;
  out.squash = breath * 0.012;
  out.bodyPitch = 0;
  out.bodyRoll = 0;
  out.torsoPitch = 0.03 + breath * 0.015;
  out.torsoYaw = Math.sin(time * 0.37) * 0.05;
  out.torsoRoll = 0;
  out.headPitch = -0.02 + Math.sin(time * 0.5) * 0.04;
  out.hipL = 0.04;
  out.hipR = -0.02;
  out.hipAbdL = 0.06;
  out.hipAbdR = 0.06;
  out.kneeL = 0.08;
  out.kneeR = 0.05;
  out.shoulderL = 0.02 + breath * 0.02;
  out.shoulderR = 0.02 + breath * 0.02;
  out.shoulderAbdL = 0.1;
  out.shoulderAbdR = 0.1;
  out.shoulderTwistL = 0;
  out.shoulderTwistR = 0;
  out.elbowL = 0.15;
  out.elbowR = 0.15;
  applyStance(out, stance, 0);
  return out;
}

export function walkPose(out: Pose, phase: number, stance: WeaponStance): Pose {
  out.bodyLift = 0;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  // 다리: 사인파로 앞뒤, 앞으로 나가는 구간에서 무릎 굽힘
  out.hipL = s * 0.42;
  out.hipR = -s * 0.42;
  out.kneeL = Math.max(0, c) * 0.85 + 0.08;
  out.kneeR = Math.max(0, -c) * 0.85 + 0.08;
  out.hipAbdL = 0.03;
  out.hipAbdR = 0.03;
  // 몸통: 한 걸음에 두 번 위아래
  out.pelvisY = -0.02 + Math.cos(phase * 2) * 0.02;
  out.squash = Math.cos(phase * 2) * 0.035;
  out.bodyPitch = 0;
  out.bodyRoll = 0;
  out.torsoPitch = 0.07;
  out.torsoYaw = -s * 0.12;
  out.torsoRoll = Math.sin(phase) * 0.03;
  out.headPitch = -0.05;
  // 팔: 다리와 반대로
  out.shoulderL = -s * 0.38;
  out.shoulderR = s * 0.38;
  out.shoulderAbdL = 0.1;
  out.shoulderAbdR = 0.1;
  out.shoulderTwistL = 0;
  out.shoulderTwistR = 0;
  out.elbowL = 0.25 + Math.max(0, -s) * 0.3;
  out.elbowR = 0.25 + Math.max(0, s) * 0.3;
  applyStance(out, stance, s);
  return out;
}

export function runPose(out: Pose, phase: number, stance: WeaponStance): Pose {
  out.bodyLift = 0;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  out.hipL = s * 0.75 + 0.15;
  out.hipR = -s * 0.75 + 0.15;
  out.kneeL = Math.max(0, c) * 1.5 + 0.25;
  out.kneeR = Math.max(0, -c) * 1.5 + 0.25;
  out.hipAbdL = 0.02;
  out.hipAbdR = 0.02;
  out.pelvisY = -0.05 + Math.abs(Math.cos(phase)) * 0.05;
  out.squash = (Math.abs(Math.cos(phase)) - 0.55) * 0.14;
  out.bodyPitch = 0;
  out.bodyRoll = 0;
  out.torsoPitch = 0.25;
  out.torsoYaw = -s * 0.18;
  out.torsoRoll = 0;
  out.headPitch = -0.2;
  out.shoulderL = -s * 0.8;
  out.shoulderR = s * 0.8;
  out.shoulderAbdL = 0.12;
  out.shoulderAbdR = 0.12;
  out.shoulderTwistL = 0;
  out.shoulderTwistR = 0;
  out.elbowL = 1.2;
  out.elbowR = 1.2;
  applyStance(out, stance, s);
  return out;
}

// ---------------------------------------------------------------------------
// 전투 애니메이션 (기존 포즈 위에 덧씌움)
// ---------------------------------------------------------------------------

function ss(a: number, b: number, t: number) {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

/** 준비(wind) → 타격(strike) → 복귀 3단 보간 */
function key3(base: number, wind: number, strike: number, t: number) {
  const w = ss(0, 0.45, t);
  const s = ss(0.45, 0.58, t);
  const r = ss(0.62, 1, t);
  let v = base + (wind - base) * w;
  v = v + (strike - v) * s;
  v = v + (base - v) * r;
  return v;
}

/** t: 0..1 공격 진행도 (0.5 부근이 타격 순간) */
export function applyAttack(p: Pose, stance: WeaponStance, t: number) {
  switch (stance) {
    case 'sword':
      // 머리 위로 들어 올렸다가 대각선으로 내려치기
      p.shoulderR = key3(p.shoulderR, 2.5, 0.45, t);
      p.elbowR = key3(p.elbowR, 1.5, 0.15, t);
      p.shoulderAbdR = key3(p.shoulderAbdR, 0.5, -0.1, t);
      p.torsoYaw = key3(p.torsoYaw, 0.35, -0.4, t);
      p.torsoPitch = key3(p.torsoPitch, -0.05, 0.3, t);
      p.shoulderL = key3(p.shoulderL, 0.8, 0.5, t);
      break;
    case 'spear':
    case 'lance':
      // 뒤로 당겼다가 앞으로 찌르기
      p.shoulderR = key3(p.shoulderR, 0.0, 1.25, t);
      p.elbowR = key3(p.elbowR, 1.8, 0.2, t);
      p.shoulderL = key3(p.shoulderL, 0.55, 1.2, t);
      p.elbowL = key3(p.elbowL, 0.9, 0.2, t);
      p.torsoYaw = key3(p.torsoYaw, 0.25, -0.15, t);
      p.torsoPitch = key3(p.torsoPitch, 0.0, 0.32, t);
      p.hipL = key3(p.hipL, 0.1, 0.45, t);
      p.kneeL = key3(p.kneeL, 0.15, 0.5, t);
      break;
    case 'bow':
    case 'none':
      // 주먹/활대로 휘두르기
      p.shoulderL = key3(p.shoulderL, 1.6, 0.4, t);
      p.elbowL = key3(p.elbowL, 1.2, 0.3, t);
      p.torsoYaw = key3(p.torsoYaw, -0.3, 0.3, t);
      break;
  }
}

/** 피격 움찔 (k: 1 → 0 으로 감쇠) */
export function applyHit(p: Pose, k: number) {
  p.torsoPitch -= 0.35 * k;
  p.headPitch -= 0.35 * k;
  p.shoulderAbdL += 0.3 * k;
  p.shoulderAbdR += 0.3 * k;
  p.kneeL += 0.2 * k;
  p.kneeR += 0.2 * k;
}

/** 쓰러진 최종 포즈 (dir: 1 = 뒤로, -1 = 앞으로) */
export function deadPose(out: Pose, dir: number): Pose {
  out.pelvisY = -0.02;
  out.squash = -0.04;
  out.bodyPitch = -1.5 * dir;
  out.bodyRoll = 0.08 * dir;
  out.bodyLift = 0.22;
  out.torsoPitch = 0;
  out.torsoYaw = 0.15;
  out.torsoRoll = 0;
  out.headPitch = 0.2 * dir;
  out.hipL = 0.35;
  out.hipR = 0.1;
  out.hipAbdL = 0.15;
  out.hipAbdR = 0.25;
  out.kneeL = 0.6;
  out.kneeR = 0.15;
  out.shoulderL = 0.9 * dir;
  out.shoulderR = 1.6 * dir;
  out.shoulderAbdL = 0.9;
  out.shoulderAbdR = 0.6;
  out.shoulderTwistL = 0;
  out.shoulderTwistR = 0;
  out.elbowL = 0.4;
  out.elbowR = 0.2;
  return out;
}
