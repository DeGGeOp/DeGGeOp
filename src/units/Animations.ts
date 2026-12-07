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
  const breath = Math.sin(time * 1.6);
  out.pelvisY = breath * 0.006;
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
  out.pelvisY = -0.035 + Math.cos(phase * 2) * 0.03;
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
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  out.hipL = s * 0.75 + 0.15;
  out.hipR = -s * 0.75 + 0.15;
  out.kneeL = Math.max(0, c) * 1.5 + 0.25;
  out.kneeR = Math.max(0, -c) * 1.5 + 0.25;
  out.hipAbdL = 0.02;
  out.hipAbdR = 0.02;
  out.pelvisY = -0.08 + Math.abs(Math.cos(phase)) * 0.07;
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
