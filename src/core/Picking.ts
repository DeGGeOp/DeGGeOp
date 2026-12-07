import * as THREE from 'three';
import { getHeight, MAP_HALF } from './Terrain';

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

/** 화면 좌표 → 카메라 광선 */
export function screenRay(camera: THREE.Camera, x: number, y: number): THREE.Ray {
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray;
}

/**
 * 광선과 높이맵 지형의 교점. 일정 간격으로 전진하다가 지면 아래로 들어가면
 * 이분법으로 정밀화한다. 실패 시 null.
 */
export function pickGround(camera: THREE.Camera, x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 | null {
  const ray = screenRay(camera, x, y);
  const o = ray.origin;
  const d = ray.direction;
  const step = 1.0;
  let prevT = 0;
  for (let t = step; t < 1500; t += step * (1 + t * 0.004)) {
    const px = o.x + d.x * t;
    const pz = o.z + d.z * t;
    const py = o.y + d.y * t;
    if (Math.abs(px) > MAP_HALF * 1.5 || Math.abs(pz) > MAP_HALF * 1.5) return null;
    if (py <= getHeight(px, pz)) {
      let lo = prevT;
      let hi = t;
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2;
        const mx = o.x + d.x * mid;
        const mz = o.z + d.z * mid;
        if (o.y + d.y * mid <= getHeight(mx, mz)) hi = mid;
        else lo = mid;
      }
      out.set(o.x + d.x * hi, 0, o.z + d.z * hi);
      out.y = getHeight(out.x, out.z);
      return out;
    }
    prevT = t;
  }
  return null;
}
