import * as THREE from 'three';
import type { Pose } from '../units/Pose';

export type ShieldRole = 'hold' | 'front' | 'left' | 'right' | 'roof';

/**
 * 탑방패 자리 (몸 기준 좌표, 정면 +Z · 왼쪽 +X).
 *  hold  = 평소: 왼팔에 걸고 앞-왼쪽에 똑바로 세움 (위치는 팔을 따라감)
 *  front = 방패 대형 앞줄: 몸 앞을 가림 / left·right = 양 끝 열: 바깥 옆 / roof = 안쪽·뒷줄: 머리 위 지붕
 */
export const SHIELD_ROLES: Record<ShieldRole, { pos: THREE.Vector3; quat: THREE.Quaternion; normal: THREE.Vector3 }> = (() => {
  const mk = (x: number, y: number, z: number, e: THREE.Euler) => {
    const quat = new THREE.Quaternion().setFromEuler(e);
    return { pos: new THREE.Vector3(x, y, z), quat, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(quat) };
  };
  return {
    hold: mk(0.16, 0.92, 0.42, new THREE.Euler(0, 0.18, 0)),
    front: mk(0.04, 0.9, 0.47, new THREE.Euler(0, 0, 0)),
    left: mk(0.37, 0.95, 0.04, new THREE.Euler(0, Math.PI / 2, 0)),
    right: mk(-0.37, 0.95, 0.04, new THREE.Euler(0, -Math.PI / 2, 0)),
    roof: mk(0.0, 1.86, 0.08, new THREE.Euler(-Math.PI / 2, 0, 0)),
  };
})();

/** 방패 대형 역할별 왼팔 자세 (방패를 받치는 팔) */
const ARM: Record<Exclude<ShieldRole, 'hold'>, [number, number, number]> = {
  // [어깨 앞으로 들기, 어깨 벌리기, 팔꿈치 굽히기]
  front: [0.95, 0.12, 1.05],
  left: [0.25, 1.0, 0.55],
  right: [1.25, -0.45, 1.45],
  roof: [2.75, 0.15, 0.35],
};

/** 방패 대형 진행도 k 만큼 왼팔을 역할 자세로 (out 은 복사본) */
export function shieldArmPose(out: Pose, role: Exclude<ShieldRole, 'hold'>, k: number) {
  const [f, a, e] = ARM[role];
  out.shoulderL += (f - out.shoulderL) * k;
  out.shoulderAbdL += (a - out.shoulderAbdL) * k;
  out.elbowL += (e - out.elbowL) * k;
  out.shoulderTwistL *= 1 - k;
}
