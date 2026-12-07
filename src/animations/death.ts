import { Pose } from '../units/Pose';

/** 쓰러진 최종 포즈 (dir: 1 = 뒤로, -1 = 앞으로). 사망 모션 단계에서 확장 예정 */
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
  out.headYaw = 0.3;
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
