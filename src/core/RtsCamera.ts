import * as THREE from 'three';
import { Input } from './Input';
import { getHeight, MAP_HALF } from './Terrain';

/**
 * 토탈워 스타일 RTS 카메라.
 * - 지면 위 "주시점(target)"을 중심으로 yaw 회전 + 거리(zoom)
 * - 줌이 가까울수록 시점이 낮아져(pitch 감소) 병사 눈높이에 가까워짐
 * - WASD/방향키 이동, Q/E 회전, 휠 줌, 화면 가장자리 스크롤
 */
export class RtsCamera {
  readonly camera: THREE.PerspectiveCamera;
  readonly target = new THREE.Vector3(0, 0, 0);

  yaw = Math.PI; // 카메라가 target을 바라보는 방위각
  distance = 40;
  private targetDistance = 40;

  minDistance = 6;
  /** 기본 최소 거리 (테스트 시점 버튼이 잠시 낮춤) */
  static readonly MIN_DISTANCE = 6;
  /** 주시점을 지면보다 띄움 (테스트 시점 버튼: 가까이 옆에서 볼 때) */
  lift = 0;
  maxDistance = 220;
  moveSpeed = 1.1; // distance 비례 계수
  rotateSpeed = 1.8; // rad/s
  edgeSize = 14; // px
  edgeScroll = true;

  private tmp = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.3, 2000);
    this.apply();
  }

  /** 줌 거리 → 내려다보는 각도 (가까우면 낮게, 멀면 높게) */
  private pitchFor(dist: number): number {
    const t = (dist - this.minDistance) / (this.maxDistance - this.minDistance);
    return THREE.MathUtils.lerp(0.32, 1.15, Math.sqrt(THREE.MathUtils.clamp(t, 0, 1)));
  }

  update(dt: number, input: Input) {
    // --- 줌 ---
    if (input.wheel !== 0) {
      this.targetDistance *= Math.pow(1.0015, input.wheel);
      this.targetDistance = THREE.MathUtils.clamp(this.targetDistance, this.minDistance, this.maxDistance);
    }
    this.distance += (this.targetDistance - this.distance) * Math.min(1, dt * 10);

    // --- 회전 ---
    if (input.isDown('KeyQ')) this.yaw -= this.rotateSpeed * dt;
    if (input.isDown('KeyE')) this.yaw += this.rotateSpeed * dt;

    // --- 이동 ---
    let mx = 0;
    let mz = 0;
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) mz += 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) mz -= 1;
    if (input.isDown('KeyD') || input.isDown('ArrowRight')) mx += 1;
    if (input.isDown('KeyA') || input.isDown('ArrowLeft')) mx -= 1;

    if (this.edgeScroll && input.mouseInside) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (input.mouseX <= this.edgeSize) mx -= 1;
      if (input.mouseX >= w - this.edgeSize) mx += 1;
      if (input.mouseY <= this.edgeSize) mz += 1;
      if (input.mouseY >= h - this.edgeSize) mz -= 1;
    }

    if (mx !== 0 || mz !== 0) {
      const len = Math.hypot(mx, mz);
      mx /= len;
      mz /= len;
      const speed = this.moveSpeed * Math.max(this.distance, 15) * (input.isDown('ShiftLeft') ? 2 : 1);
      // 화면 기준 전방 = 카메라 → target 방향의 수평 성분
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      // 오른쪽 = 전방을 시계방향 90°
      const rx = -fz;
      const rz = fx;
      this.target.x += (fx * mz + rx * mx) * speed * dt;
      this.target.z += (fz * mz + rz * mx) * speed * dt;
    }

    this.clampTarget();
    // 주시점은 지면 높이를 부드럽게 따라감
    const gy = getHeight(this.target.x, this.target.z);
    this.target.y += (gy + this.lift - this.target.y) * Math.min(1, dt * 6);

    this.shake *= Math.exp(-9 * dt);
    this.apply();
  }

  /** 화면 픽셀 드래그만큼 지면을 끌어당김 (터치 패닝) */
  pan(dxPx: number, dyPx: number) {
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const k = (2 * Math.tan(fov / 2) * this.distance) / window.innerHeight;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = -fz;
    const rz = fx;
    // 위에서 내려다볼수록 화면 세로 이동이 지면에서 덜 늘어남
    const vy = 1 / Math.max(0.35, Math.sin(this.pitchFor(this.distance)));
    this.target.x += (-rx * dxPx + fx * dyPx * vy) * k;
    this.target.z += (-rz * dxPx + fz * dyPx * vy) * k;
    this.clampTarget();
  }

  /** scale > 1 이면 멀어짐 (핀치) */
  zoomBy(scale: number) {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance * scale, this.minDistance, this.maxDistance);
    this.distance = this.targetDistance;
  }

  rotateBy(rad: number) {
    this.yaw += rad;
  }

  private clampTarget() {
    const lim = MAP_HALF - 10;
    this.target.x = THREE.MathUtils.clamp(this.target.x, -lim, lim);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -lim, lim);
  }

  /** 줌 거리 즉시 설정 */
  setDistance(d: number) {
    this.distance = this.targetDistance = THREE.MathUtils.clamp(d, this.minDistance, this.maxDistance);
  }

  /** 특정 지점으로 주시점을 부드럽게 끌고 감 (추적 모드) */
  follow(p: THREE.Vector3, dt: number) {
    const k = Math.min(1, dt * 5);
    this.target.x += (p.x - this.target.x) * k;
    this.target.z += (p.z - this.target.z) * k;
  }

  private apply() {
    const pitch = this.pitchFor(this.distance);
    const horiz = Math.cos(pitch) * this.distance;
    this.tmp.set(
      this.target.x + Math.sin(this.yaw) * horiz,
      this.target.y + Math.sin(pitch) * this.distance + 1.2,
      this.target.z + Math.cos(this.yaw) * horiz,
    );
    // 카메라가 지형 아래로 파고들지 않게
    const ground = getHeight(this.tmp.x, this.tmp.z) + 1.5;
    if (this.tmp.y < ground) this.tmp.y = ground;
    this.camera.position.copy(this.tmp);
    this.camera.lookAt(this.target.x, this.target.y + 1.2, this.target.z);
    // 충돌 흔들림 (짧게 감쇠)
    if (this.shake > 0.002) {
      const a = this.shake * Math.min(1, this.distance / 30);
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a * 0.6;
      this.camera.position.z += (Math.random() - 0.5) * a;
    }
  }

  /** 카메라 흔들림 세기 (m). 매 프레임 감쇠 */
  shake = 0;

  addShake(amount: number) {
    this.shake = Math.min(0.6, Math.max(this.shake, amount));
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
