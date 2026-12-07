import { Pose } from '../units/Pose';

/**
 * 이동 포즈 (절차적, 주기 함수). 공격/반응 같은 일회성 모션은 키프레임 클립(Clip.ts)으로.
 * phase: 보행 주기 위상(라디안). 이동 거리 / 보폭 으로 진행시켜
 *        발이 미끄러지지 않게 한다.
 */

export type WeaponStance = 'none' | 'sword' | 'spear' | 'bow' | 'lance' | 'dagger';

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
      // 카우치드 랜스: 위팔을 몸에 붙이고 팔뚝을 앞으로 → 창이 겨드랑이 아래로 앞을 겨눔
      p.shoulderR = -0.05;
      p.elbowR = 1.62;
      p.shoulderAbdR = 0.12;
      p.shoulderL = 0.55 - armSwing * 0.15; // 왼손은 고삐
      p.elbowL = 1.3;
      break;
    case 'dagger':
      p.shoulderR = 0.35 + armSwing * 0.3;
      p.elbowR = 1.2;
      p.shoulderAbdR = 0.15;
      p.shoulderL = 0.3 - armSwing * 0.3;
      p.elbowL = 0.6;
      break;
    case 'none':
      break;
  }
}

/**
 * 기승 자세: 다리를 벌려 말 옆구리를 감싸고 무릎을 굽힘. 상체 포즈 위에 덮어쓴다.
 * gallop 0→1 일수록 상체를 앞으로 숙임.
 */
export function seatPose(out: Pose, gallop: number, time: number, seed: number) {
  out.pelvisY = 0;
  out.bodyPitch = 0;
  out.bodyRoll = 0;
  out.bodyLift = 0;
  out.hipL = 1.35;
  out.hipR = 1.35;
  out.hipAbdL = 0.62;
  out.hipAbdR = 0.62;
  out.kneeL = 1.5;
  out.kneeR = 1.5;
  out.torsoPitch += gallop * 0.22;
  out.torsoRoll += Math.sin(time * 0.7 + seed * 5) * 0.02;
  out.headPitch -= gallop * 0.15;
}

export function idlePose(out: Pose, time: number, stance: WeaponStance): Pose {
  out.headYaw = 0;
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
  out.headYaw = 0;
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
  out.headYaw = 0;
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


/**
 * 전투 대기(가드) 자세: 무릎을 굽히고 무기를 앞으로.
 * seed/time으로 체중 이동·들썩임을 만들어 병사마다 다르게 흔들린다.
 */
export function guardPose(out: Pose, time: number, seed: number, stance: WeaponStance): Pose {
  const sway = Math.sin(time * 1.7 + seed * 6.28); // 좌우 체중 이동
  const bob = Math.sin(time * 3.4 + seed * 3.1); // 들썩임
  out.bodyLift = 0;
  out.bodyPitch = 0;
  out.bodyRoll = 0;
  out.pelvisY = -0.05 + bob * 0.012;
  out.squash = bob * 0.025;
  out.torsoPitch = 0.16 + bob * 0.02;
  out.torsoRoll = -sway * 0.05;
  out.torsoYaw = Math.sin(time * 0.9 + seed * 2) * 0.08;
  out.headPitch = -0.12;
  out.headYaw = Math.sin(time * 0.6 + seed * 5) * 0.15;
  // 다리: 앞뒤로 벌리고 체중이 실리는 쪽 무릎이 더 굽음
  out.hipL = 0.32;
  out.hipR = -0.12;
  out.kneeL = 0.38 + sway * 0.08;
  out.kneeR = 0.32 - sway * 0.08;
  out.hipAbdL = 0.12 + sway * 0.03;
  out.hipAbdR = 0.12 - sway * 0.03;
  switch (stance) {
    case 'sword':
      out.shoulderR = 0.7 + bob * 0.04;
      out.elbowR = 1.15;
      out.shoulderAbdR = 0.25;
      out.shoulderTwistR = 0;
      out.shoulderL = 0.85;
      out.elbowL = 1.25;
      out.shoulderAbdL = 0.2;
      out.shoulderTwistL = 0.55;
      break;
    case 'lance':
      out.shoulderR = -0.05 + bob * 0.03;
      out.elbowR = 1.62;
      out.shoulderAbdR = 0.12;
      out.shoulderTwistR = 0;
      out.shoulderL = 0.6;
      out.elbowL = 1.3;
      out.shoulderAbdL = 0.1;
      out.shoulderTwistL = 0;
      break;
    case 'dagger':
      out.shoulderR = 0.55 + bob * 0.04;
      out.elbowR = 1.4;
      out.shoulderAbdR = 0.15;
      out.shoulderTwistR = 0;
      out.shoulderL = 0.7;
      out.elbowL = 1.6;
      out.shoulderAbdL = 0.2;
      out.shoulderTwistL = 0;
      break;
    case 'spear':
      out.shoulderR = 0.3 + bob * 0.03;
      out.elbowR = 1.45;
      out.shoulderAbdR = 0.3;
      out.shoulderTwistR = 0;
      out.shoulderL = 0.8;
      out.elbowL = 0.6;
      out.shoulderAbdL = 0.05;
      out.shoulderTwistL = 0;
      break;
    default:
      out.shoulderR = 0.9;
      out.elbowR = 1.6;
      out.shoulderAbdR = 0.2;
      out.shoulderTwistR = 0;
      out.shoulderL = 0.9;
      out.elbowL = 1.6;
      out.shoulderAbdL = 0.2;
      out.shoulderTwistL = 0;
  }
  return out;
}

/**
 * 지원 자세: 아군이 싸우는 동안 상대가 없는 병사.
 * 몸을 앞으로 기울여 앞사람을 밀어주는 자세 + 무기별 팔 (방패 치켜들기 / 창 높이 겨누기).
 */
export function supportPose(out: Pose, time: number, seed: number, stance: WeaponStance): Pose {
  guardPose(out, time, seed, stance);
  const push = Math.sin(time * 2.2 + seed * 9) * 0.5 + 0.5; // 밀었다 당겼다
  out.torsoPitch = 0.32 + push * 0.08;
  out.pelvisY = -0.07;
  out.hipL = 0.45;
  out.kneeL = 0.5;
  out.hipR = -0.3;
  out.kneeR = 0.25 + push * 0.1;
  out.headPitch = -0.3;
  switch (stance) {
    case 'sword':
      // 방패를 높이 들고 앞사람 등 뒤를 막아줌
      out.shoulderL = 1.4;
      out.elbowL = 0.9;
      out.shoulderTwistL = 1.0;
      out.shoulderAbdL = 0.1;
      out.shoulderR = 1.0 + push * 0.15;
      out.elbowR = 1.3;
      break;
    case 'lance':
      break;
    case 'spear':
      // 창을 어깨 높이로 들어 앞줄 너머를 겨눔
      out.shoulderR = 0.75 + push * 0.1;
      out.elbowR = 1.55;
      out.shoulderAbdR = 0.35;
      break;
    default:
      // 두 손으로 앞사람 등을 미는 자세
      out.shoulderL = out.shoulderR = 1.35 + push * 0.1;
      out.elbowL = out.elbowR = 0.5 - push * 0.2;
      out.shoulderAbdL = out.shoulderAbdR = 0.05;
  }
  return out;
}
