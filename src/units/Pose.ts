/**
 * 절차적 애니메이션의 중간 표현.
 * 애니메이션 함수는 "관절 각도 묶음(Pose)"만 계산하고, 그걸 실제
 * 메시(Group 리그 / 나중엔 InstancedMesh 행렬)에 적용하는 건 별도 단계.
 * → 7단계 인스턴싱 전환 시 애니메이션 코드를 재사용할 수 있다.
 *
 * 각도 단위: 라디안. 부호는 "직관적" 방향 기준:
 *  - hip/shoulder Flex  : + 가 앞으로 들기
 *  - knee/elbow         : + 가 굽히기
 *  - shoulderAbd        : + 가 몸 바깥쪽으로 벌리기
 *  - torsoPitch         : + 가 앞으로 숙이기
 */
export interface Pose {
  pelvisY: number; // 기본 골반 높이 대비 오프셋
  bodyLift: number; // 전신을 위로 띄움 (쓰러졌을 때 지면 관통 방지)
  squash: number; // 몸통 squash & stretch (+ 늘어남, - 눌림)
  headScale: number; // 머리 표시 (0 = 머리가 떨어져 나감)
  bodyPitch: number; // 전신 기울기 (사망 시 쓰러짐)
  bodyRoll: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  headPitch: number;
  headYaw: number;
  hipL: number;
  hipR: number;
  hipAbdL: number;
  hipAbdR: number;
  kneeL: number;
  kneeR: number;
  shoulderL: number;
  shoulderR: number;
  shoulderAbdL: number;
  shoulderAbdR: number;
  shoulderTwistL: number;
  shoulderTwistR: number;
  elbowL: number;
  elbowR: number;
}

export function createPose(): Pose {
  return {
    pelvisY: 0,
    bodyLift: 0,
    squash: 0,
    headScale: 1,
    bodyPitch: 0,
    bodyRoll: 0,
    torsoPitch: 0,
    torsoYaw: 0,
    torsoRoll: 0,
    headPitch: 0,
    headYaw: 0,
    hipL: 0,
    hipR: 0,
    hipAbdL: 0,
    hipAbdR: 0,
    kneeL: 0,
    kneeR: 0,
    shoulderL: 0,
    shoulderR: 0,
    shoulderAbdL: 0.08,
    shoulderAbdR: 0.08,
    shoulderTwistL: 0,
    shoulderTwistR: 0,
    elbowL: 0.1,
    elbowR: 0.1,
  };
}

export const POSE_KEYS = Object.keys(createPose()) as (keyof Pose)[];
const KEYS = POSE_KEYS;

/** out = a + (b - a) * t */
export function lerpPose(a: Pose, b: Pose, t: number, out: Pose): Pose {
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

export function copyPose(src: Pose, out: Pose): Pose {
  for (const k of KEYS) out[k] = src[k];
  return out;
}
