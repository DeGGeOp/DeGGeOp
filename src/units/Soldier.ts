import * as THREE from 'three';
import { getHeight } from '../core/Terrain';
import { idlePose, runPose, walkPose, WeaponStance } from './Animations';
import { Team } from './Materials';
import { createPose, lerpPose, Pose } from './Pose';
import { Stickman } from './Stickman';
import { WeaponType } from './Weapons';

export const WALK_SPEED = 1.6; // m/s
export const RUN_SPEED = 4.2; // m/s

const WALK_STRIDE = 1.45; // 보행 1주기(2걸음)당 이동 거리
const RUN_STRIDE = 2.6;

/**
 * 병사 1명: 위치/방향/속도 상태 + 리그 + 애니메이션.
 * 1단계에서는 목표 지점(moveTarget)을 향해 걷거나 달리는 것만 한다.
 */
export class Soldier {
  readonly rig: Stickman;
  readonly position = new THREE.Vector3();
  heading = 0; // 라디안, 0 = +Z 를 바라봄
  speed = 0; // 현재 속도 (m/s)

  moveTarget: THREE.Vector3 | null = null;
  running = false;

  private phase = 0;
  private time = Math.random() * 10;
  private stance: WeaponStance = 'none';

  private poseIdle = createPose();
  private poseWalk = createPose();
  private poseRun = createPose();
  private poseOut = createPose();

  constructor(team: Team, weapon: WeaponType | null = null) {
    this.rig = new Stickman(team);
    this.setWeapon(weapon);
  }

  get object3d() {
    return this.rig.root;
  }

  setWeapon(w: WeaponType | null) {
    this.rig.setWeapon(w);
    this.stance = w ?? 'none';
  }

  update(dt: number) {
    this.time += dt;

    // --- 이동 ---
    let desiredSpeed = 0;
    if (this.moveTarget) {
      const dx = this.moveTarget.x - this.position.x;
      const dz = this.moveTarget.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.15) {
        this.moveTarget = null;
      } else {
        const maxSpeed = this.running ? RUN_SPEED : WALK_SPEED;
        // 도착 직전 감속
        desiredSpeed = Math.min(maxSpeed, dist * 2.0);
        const targetHeading = Math.atan2(dx, dz);
        this.heading = turnTowards(this.heading, targetHeading, 6 * dt);
      }
    }
    const accel = desiredSpeed > this.speed ? 6 : 9;
    this.speed += THREE.MathUtils.clamp(desiredSpeed - this.speed, -accel * dt, accel * dt);

    const step = this.speed * dt;
    this.position.x += Math.sin(this.heading) * step;
    this.position.z += Math.cos(this.heading) * step;
    this.position.y = getHeight(this.position.x, this.position.z);

    // --- 애니메이션 ---
    // 속도 구간에 따라 idle↔walk↔run 블렌드, 보폭도 같이 보간
    const wRun = THREE.MathUtils.smoothstep(this.speed, WALK_SPEED, RUN_SPEED * 0.85);
    const stride = THREE.MathUtils.lerp(WALK_STRIDE, RUN_STRIDE, wRun);
    this.phase += (step / stride) * Math.PI * 2;

    idlePose(this.poseIdle, this.time, this.stance);
    walkPose(this.poseWalk, this.phase, this.stance);
    const wMove = THREE.MathUtils.smoothstep(this.speed, 0.05, WALK_SPEED * 0.6);
    let pose: Pose = lerpPose(this.poseIdle, this.poseWalk, wMove, this.poseOut);
    if (wRun > 0) {
      runPose(this.poseRun, this.phase, this.stance);
      pose = lerpPose(pose, this.poseRun, wRun, this.poseOut);
    }
    this.rig.applyPose(pose);

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.heading;
  }
}

/** 각도를 최단 방향으로 maxStep 만큼 회전 */
export function turnTowards(cur: number, target: number, maxStep: number): number {
  let d = target - cur;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}
