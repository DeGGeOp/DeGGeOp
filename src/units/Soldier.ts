import * as THREE from 'three';
import { CONFIG, UnitTypeConfig } from '../core/config';
import { getHeight } from '../core/Terrain';
import { applyAttack, applyHit, deadPose, idlePose, runPose, walkPose, WeaponStance } from './Animations';
import { Team } from './Materials';
import { copyPose, createPose, lerpPose, Pose } from './Pose';
import type { Unit } from './Unit';

export const WALK_SPEED = 1.5; // 애니메이션 기준 걷기 속도 (m/s)
export const RUN_SPEED = 4.0; // 애니메이션 기준 달리기 속도

const WALK_STRIDE = 1.45; // 보행 1주기(2걸음)당 이동 거리
const RUN_STRIDE = 2.6;
const BODY_RADIUS = 0.35;

/** 타격 판정 콜백 (combat 모듈이 주입) */
export type HitResolver = (attacker: Soldier, defender: Soldier) => void;

/**
 * 병사 1명의 상태. 렌더링은 render/SoldierRenderer가 pose를 읽어 처리한다.
 * 무엇을 할지(goal/target)는 소속 Unit이 매 프레임 정해주고,
 * 병사는 그걸 수행(이동, 회전, 공격 애니메이션)만 한다.
 */
export class Soldier {
  readonly position = new THREE.Vector3();
  heading = 0; // 0 = +Z
  speed = 0;

  hp: number;
  alive = true;
  /** 사망 후 경과 시간 (-1 = 살아있음) */
  deathT = -1;
  visible = true;

  // --- Unit이 지정하는 목표 ---
  goal: { x: number; z: number } | null = null;
  goalSpeed = 1.5;
  goalFacing: number | null = null;
  target: Soldier | null = null;
  /** 공격 가능 여부 (예: 진형 미완성 대기 상태에선 false) */
  canAttack = true;
  slotIndex = 0;
  retargetTimer = Math.random() * 0.3;

  /** 애니메이션 속도 배율 (스태미나 단계에서 사용) */
  animRate = 1;

  // --- 애니메이션 상태 ---
  attackT = -1;
  cooldown = Math.random() * 0.8;
  private hitK = 0;
  private hitApplied = false;
  private deathDir = 1;
  private phase = Math.random() * Math.PI * 2;
  private time = Math.random() * 10;
  readonly stance: WeaponStance;

  readonly pose = createPose();
  private poseIdle = createPose();
  private poseWalk = createPose();
  private poseRun = createPose();
  private poseDeathStart = createPose();
  private poseDead = createPose();

  constructor(
    readonly unit: Unit,
    readonly team: Team,
    readonly type: UnitTypeConfig,
  ) {
    this.hp = type.hp;
    this.stance = type.weapon;
  }

  /** 근접 공격이 닿는 중심 간 거리 */
  get reachDist() {
    return this.type.reach + BODY_RADIUS * 2;
  }

  takeHit(damage: number, from: Soldier) {
    if (!this.alive) return;
    this.hp -= damage;
    this.hitK = 1;
    if (this.hp <= 0) this.die(from);
  }

  die(from: Soldier | null) {
    if (!this.alive) return;
    this.alive = false;
    this.hp = 0;
    this.deathT = 0;
    this.attackT = -1;
    this.target = null;
    this.goal = null;
    // 맞은 방향 반대로 쓰러짐
    if (from) {
      const dx = this.position.x - from.position.x;
      const dz = this.position.z - from.position.z;
      const fwd = Math.sin(this.heading) * dx + Math.cos(this.heading) * dz;
      this.deathDir = fwd >= 0 ? -1 : 1; // 공격자가 앞에 있으면 뒤로
    } else this.deathDir = Math.random() < 0.5 ? 1 : -1;
    copyPose(this.pose, this.poseDeathStart);
    deadPose(this.poseDead, this.deathDir);
    this.unit.onSoldierDied(this);
  }

  update(dt: number, resolveHit: HitResolver) {
    this.time += dt;

    if (!this.alive) {
      this.deathT += dt;
      const k = Math.min(1, this.deathT / 0.75);
      lerpPose(this.poseDeathStart, this.poseDead, k * k, this.pose);
      if (this.deathT > CONFIG.corpseTime) this.visible = false;
      return;
    }

    this.cooldown -= dt * this.animRate;
    this.hitK = Math.max(0, this.hitK - dt * 4);

    // --- 이동 목표 결정 ---
    let desiredSpeed = 0;
    let moveX = 0;
    let moveZ = 0;
    let face: number | null = null;
    const t = this.target;

    if (t && t.alive) {
      const dx = t.position.x - this.position.x;
      const dz = t.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      face = Math.atan2(dx, dz);
      if (d > this.reachDist * 0.9) {
        desiredSpeed = this.goalSpeed;
        moveX = dx / d;
        moveZ = dz / d;
      } else if (this.canAttack && this.attackT < 0 && this.cooldown <= 0) {
        this.attackT = 0;
        this.hitApplied = false;
        this.cooldown = this.type.attackInterval * (0.85 + Math.random() * 0.3);
      }
    } else if (this.goal) {
      const dx = this.goal.x - this.position.x;
      const dz = this.goal.z - this.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.12) {
        desiredSpeed = Math.min(this.goalSpeed, d * 2.2);
        moveX = dx / d;
        moveZ = dz / d;
        if (d > 0.6) face = Math.atan2(dx, dz);
        else face = this.goalFacing;
      } else face = this.goalFacing;
    }

    // --- 공격 진행 ---
    if (this.attackT >= 0) {
      this.attackT += (dt / CONFIG.combat.attackAnimTime) * this.animRate;
      if (!this.hitApplied && this.attackT >= 0.5) {
        this.hitApplied = true;
        if (t) resolveHit(this, t);
      }
      if (this.attackT >= 1) this.attackT = -1;
      desiredSpeed = 0; // 휘두르는 동안 멈춤
    }

    // --- 이동/회전 적용 ---
    const accel = desiredSpeed > this.speed ? 5 : 9;
    this.speed += THREE.MathUtils.clamp(desiredSpeed - this.speed, -accel * dt, accel * dt);
    if (face !== null) this.heading = turnTowards(this.heading, face, CONFIG.movement.turnRate * dt);
    const step = this.speed * dt;
    if (desiredSpeed > 0) {
      this.position.x += moveX * step;
      this.position.z += moveZ * step;
    } else if (this.speed > 0) {
      this.position.x += Math.sin(this.heading) * step;
      this.position.z += Math.cos(this.heading) * step;
    }
    this.position.y = getHeight(this.position.x, this.position.z);

    // --- 애니메이션 ---
    const wRun = THREE.MathUtils.smoothstep(this.speed, WALK_SPEED, RUN_SPEED * 0.85);
    const stride = THREE.MathUtils.lerp(WALK_STRIDE, RUN_STRIDE, wRun);
    this.phase += (step / stride) * Math.PI * 2;

    idlePose(this.poseIdle, this.time, this.stance);
    walkPose(this.poseWalk, this.phase, this.stance);
    const wMove = THREE.MathUtils.smoothstep(this.speed, 0.05, WALK_SPEED * 0.6);
    let pose: Pose = lerpPose(this.poseIdle, this.poseWalk, wMove, this.pose);
    if (wRun > 0) {
      runPose(this.poseRun, this.phase, this.stance);
      pose = lerpPose(pose, this.poseRun, wRun, this.pose);
    }
    if (this.attackT >= 0) applyAttack(pose, this.stance, this.attackT);
    if (this.hitK > 0) applyHit(pose, this.hitK);
  }
}

/** 각도를 최단 방향으로 maxStep 만큼 회전 */
export function turnTowards(cur: number, target: number, maxStep: number): number {
  let d = target - cur;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}
