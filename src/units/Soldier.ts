import * as THREE from 'three';
import { CONFIG, UnitTypeConfig } from '../core/config';
import { getHeight } from '../core/Terrain';
import { pickAttack } from '../animations/attacks';
import { Clip, ClipPlayer, EASE } from '../animations/Clip';
import { chooseDeath, DeathCause, DeathMotion } from '../animations/death';
import { COMBAT_FIDGETS, FIDGETS, pickFrom } from '../animations/idle';
import { guardPose, idlePose, runPose, supportPose, walkPose, WeaponStance } from '../animations/locomotion';
import { applyHitReaction, defenseClip } from '../animations/reactions';
import { Team } from './Materials';
import { createPose, lerpPose, Pose } from './Pose';
import type { Unit } from './Unit';

export const WALK_SPEED = 1.5; // 애니메이션 기준 걷기 속도 (m/s)
export const RUN_SPEED = 4.0; // 애니메이션 기준 달리기 속도

const WALK_STRIDE = 1.1; // 보행 1주기(2걸음)당 이동 거리
const RUN_STRIDE = 2.0;
const BODY_RADIUS = 0.35;

/** 타격 판정 콜백 (combat 모듈이 주입) */
export type HitResolver = (attacker: Soldier, defender: Soldier, clip: Clip) => void;

/** 병사가 주변을 확인할 때 쓰는 질의 (Battle이 구현) */
export interface SoldierWorld {
  /** s와 그 목표 사이에 아군이 끼어 있는지 (창병 2열 찌르기 판정) */
  allyBetween(s: Soldier, t: Soldier): boolean;
}

type ActionKind = 'attack' | 'defend' | 'fidget';

/** 머리 분리 사망 시 호출 (Battle이 떨어진 머리 오브젝트를 만든다) */
export type DecapHandler = (s: Soldier, pushX: number, pushZ: number) => void;

/**
 * 병사 1명의 상태. 렌더링은 render/SoldierRenderer가 pose를 읽어 처리한다.
 * 무엇을 할지(goal/target)는 소속 Unit이 매 프레임 정해주고,
 * 병사는 그걸 수행(이동, 회전, 공격·방어·잔동작 애니메이션)만 한다.
 *
 * 포즈 합성 순서: 이동(대기/걷기/달리기) → 가드 자세 → 클립(공격/방어/잔동작) → 피격 반응(가산)
 */
export class Soldier {
  /** 머리 분리 이벤트 훅 (Battle이 설정) */
  static onDecapitate: DecapHandler | null = null;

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
  /** 지원 위치 (Unit이 재사용하는 버퍼) */
  readonly supportPoint = { x: 0, z: 0 };
  private _target: Soldier | null = null;
  /** 나를 목표로 삼은 적 수 (교전 슬롯 제한용, Battle이 매 프레임 재집계) */
  attackerCount = 0;
  /** 창병 2열 찌르기 중이면 추가 사거리 */
  pokeBonus = 0;
  private blockCheckT = 0;
  private blocked = false;
  /** 할 일 없는 병사의 지원 자세 가중치 */
  private supportW = 0;
  /** 공격 가능 여부 (예: 진형 미완성 대기 상태에선 false) */
  canAttack = true;
  slotIndex = 0;
  retargetTimer = Math.random() * 0.3;

  /** 애니메이션 속도 배율 (스태미나 단계에서 사용) */
  animRate = 1;

  // --- 개체 차이 (똑같이 움직이지 않게) ---
  readonly seed = Math.random();
  /** 애니메이션 속도 ±15% */
  readonly animSpeed = 0.85 + Math.random() * 0.3;
  get phaseSeed() {
    return this.seed;
  }
  /** 키 ±5%, 덩치(가로) ±6% */
  readonly scaleH = 0.95 + Math.random() * 0.1;
  readonly scaleW = 0.94 + Math.random() * 0.12;

  // --- 애니메이션 상태 ---
  readonly action = new ClipPlayer();
  actionKind: ActionKind | null = null;
  private attackTarget: Soldier | null = null;
  cooldown = Math.random() * 1.2;
  private hitT = -1;
  private hitLX = 0;
  private hitLZ = 0;
  private knockVX = 0;
  private knockVZ = 0;
  private guardW = 0;
  private fidgetTimer = 2 + Math.random() * 8;
  private strafeT = 0;
  private strafeDir = 1;
  private phase = Math.random() * Math.PI * 2;
  private time = Math.random() * 10;
  readonly stance: WeaponStance;

  /** 거리 LOD: 몇 프레임마다 포즈를 다시 계산할지 (Battle이 설정) */
  lodStride = 1;
  private frame = Math.floor(Math.random() * 8);

  readonly pose = createPose();
  private poseIdle = createPose();
  private poseWalk = createPose();
  private poseRun = createPose();
  private poseGuard = createPose();
  /** 사망 모션 (죽은 뒤에만 존재) */
  death: DeathMotion | null = null;
  /** 시체가 가라앉기 시작한 시각 (-1 = 아직) */
  sinkT = -1;

  constructor(
    readonly unit: Unit,
    readonly team: Team,
    readonly type: UnitTypeConfig,
  ) {
    this.hp = type.hp;
    this.stance = type.weapon;
  }

  get target(): Soldier | null {
    return this._target;
  }

  /** 목표 변경 시 상대의 공격자 수를 함께 갱신 */
  set target(t: Soldier | null) {
    if (t === this._target) return;
    if (this._target) this._target.attackerCount--;
    this._target = t;
    if (t) t.attackerCount++;
  }

  /** 근접 공격이 닿는 중심 간 거리 */
  get reachDist() {
    return this.type.reach + BODY_RADIUS * 2;
  }

  get attacking() {
    return this.actionKind === 'attack' && this.action.playing;
  }

  /** 공격자 → 나 방향을 내 로컬 좌표(lx: 왼쪽+, lz: 앞+)로 */
  private localDir(from: Soldier): [number, number] {
    let dx = this.position.x - from.position.x;
    let dz = this.position.z - from.position.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    // 로컬 z = 정면(s,c), 로컬 x = 왼쪽(c,-s)
    return [dx * c - dz * s, dx * s + dz * c];
  }

  takeHit(damage: number, from: Soldier, knockback = 0, cause: DeathCause = 'melee') {
    if (!this.alive) return;
    this.hp -= damage;
    // 피격 반응: 맞은 방향으로 휘청 + 뒤로 밀림
    [this.hitLX, this.hitLZ] = this.localDir(from);
    this.hitT = 0;
    const dx = this.position.x - from.position.x;
    const dz = this.position.z - from.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const push = 1.1 + knockback;
    this.knockVX += (dx / d) * push;
    this.knockVZ += (dz / d) * push;
    if (knockback > 1) this.cooldown = Math.max(this.cooldown, 0.6); // 밀치기: 잠깐 경직
    // 방어/잔동작 중이었다면 끊김
    if (this.actionKind !== 'attack') this.action.stop();
    if (this.hp <= 0) this.die(from, cause, knockback);
  }

  /** 공격을 막거나 피했을 때 */
  onDefended(from: Soldier) {
    if (!this.alive || this.attacking) return;
    const [, lz] = this.localDir(from);
    // 앞쪽에서 온 공격이면 무기별 방어 모션, 아니면 피하기
    const clip = lz < -0.2 ? defenseClip(this.stance) : defenseClip('none');
    this.action.play(clip, this.animSpeed);
    this.actionKind = 'defend';
    const dx = this.position.x - from.position.x;
    const dz = this.position.z - from.position.z;
    const d = Math.hypot(dx, dz) || 1;
    this.knockVX += (dx / d) * 0.5;
    this.knockVZ += (dz / d) * 0.5;
  }

  die(from: Soldier | null, cause: DeathCause = 'melee', knockback = 0) {
    if (!this.alive) return;
    this.alive = false;
    this.hp = 0;
    this.deathT = 0;
    this.action.stop();
    this.actionKind = null;
    this.target = null;
    this.goal = null;
    this.hitT = -1;
    // 맞은 방향 → 상황별 사망 모션 선택
    let lx = 0;
    let lz = -1;
    let px = -Math.sin(this.heading);
    let pz = -Math.cos(this.heading);
    if (from) {
      [lx, lz] = this.localDir(from);
      const dx = this.position.x - from.position.x;
      const dz = this.position.z - from.position.z;
      const d = Math.hypot(dx, dz) || 1;
      px = dx / d;
      pz = dz / d;
    }
    const fx = CONFIG.effects;
    const kind = chooseDeath(cause, lz, knockback, fx.decapitation);
    this.death = new DeathMotion(kind, this.pose, lx, lz, px, pz, fx.ragdoll);
    if (kind === 'decapitated') Soldier.onDecapitate?.(this, px, pz);
    this.knockVX *= 0.5;
    this.knockVZ *= 0.5;
    this.unit.onSoldierDied(this);
  }

  /** 시체 정리: 가라앉기 시작 */
  startSinking() {
    if (this.sinkT < 0) this.sinkT = 0;
  }

  /** 디버그/연출용: 특정 사망 모션으로 즉시 사망 */
  debugDie(kind: DeathMotion['kind'], from: Soldier | null = null) {
    this.die(from);
    if (this.death) {
      let lx = 0, lz = -1, px = -Math.sin(this.heading), pz = -Math.cos(this.heading);
      if (from) {
        [lx, lz] = this.localDir(from);
        const d = Math.hypot(this.position.x - from.position.x, this.position.z - from.position.z) || 1;
        px = (this.position.x - from.position.x) / d;
        pz = (this.position.z - from.position.z) / d;
      }
      this.death = new DeathMotion(kind, this.pose, lx, lz, px, pz, CONFIG.effects.ragdoll);
      if (kind === 'decapitated') Soldier.onDecapitate?.(this, px, pz);
    }
  }

  update(dt: number, resolveHit: HitResolver, world: SoldierWorld) {
    this.time += dt;
    this.frame++;
    const poseNow = this.frame % this.lodStride === 0;

    if (!this.alive) {
      this.deathT += dt;
      const dm = this.death!;
      if (!dm.settled) {
        this.applyKnock(dt);
        dm.update(dt, this.pose, this);
        if (dm.kind !== 'launched' && dm.kind !== 'stagger') this.position.y = getHeight(this.position.x, this.position.z);
      }
      // 시체 정리: 일정 시간 후(또는 시체 수 초과 시) 땅으로 가라앉음
      if (this.sinkT < 0 && this.deathT > CONFIG.corpseTime) this.sinkT = 0;
      if (this.sinkT >= 0) {
        this.sinkT += dt;
        this.position.y = getHeight(this.position.x, this.position.z) - (this.sinkT / CONFIG.corpseSinkTime) * 0.6;
        if (this.sinkT >= CONFIG.corpseSinkTime) this.visible = false;
      }
      return;
    }

    const rate = this.animSpeed * this.animRate;
    this.cooldown -= dt * rate;

    // --- 이동 목표 결정 ---
    let desiredSpeed = 0;
    let moveX = 0;
    let moveZ = 0;
    let face: number | null = null;
    const t = this.target;
    let inCombat = this.unit.engaged;

    if (t && t.alive) {
      inCombat = true;
      const dx = t.position.x - this.position.x;
      const dz = t.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      face = Math.atan2(dx, dz);
      // 창병 2열: 앞에 아군이 막고 있으면 그 어깨 너머로 찌른다
      this.pokeBonus = 0;
      if (this.stance === 'spear' && d > this.reachDist * 0.9 && d <= this.reachDist + CONFIG.combat.spearSecondRankReach) {
        this.blockCheckT -= dt;
        if (this.blockCheckT <= 0) {
          this.blockCheckT = 0.3;
          this.blocked = world.allyBetween(this, t);
        }
        if (this.blocked) this.pokeBonus = CONFIG.combat.spearSecondRankReach;
      }
      if (d > this.reachDist * 0.9 + this.pokeBonus) {
        desiredSpeed = this.goalSpeed;
        moveX = dx / d;
        moveZ = dz / d;
        this.strafeT = 0;
      } else if (this.canAttack && !this.attacking && this.cooldown <= 0 && this.actionKind !== 'defend') {
        // 공격 시작: 무기별 3종 중 랜덤
        this.action.play(pickAttack(this.stance), rate);
        this.actionKind = 'attack';
        this.attackTarget = t;
        this.cooldown = this.type.attackInterval * (0.75 + Math.random() * 0.5);
      } else if (!this.action.playing) {
        // 쿨다운 대기 중: 가끔 옆걸음
        if (this.strafeT <= 0 && Math.random() < dt * 0.35) {
          this.strafeT = 0.35 + Math.random() * 0.35;
          this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        }
        if (this.strafeT > 0) {
          this.strafeT -= dt;
          desiredSpeed = 0.7;
          // 상대를 바라본 채 옆으로
          moveX = (dz / d) * this.strafeDir;
          moveZ = (-dx / d) * this.strafeDir;
        }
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

    // --- 클립 진행 (공격 타격 판정 포함) ---
    if (this.action.playing) {
      const clip = this.action.clip!;
      if (this.action.advance(dt) && this.actionKind === 'attack' && this.attackTarget) {
        resolveHit(this, this.attackTarget, clip);
      }
      if (!this.action.playing) this.actionKind = null;
      if (this.actionKind === 'attack') desiredSpeed = 0; // 휘두르는 동안 멈춤
      else if (this.actionKind === 'defend') desiredSpeed = Math.min(desiredSpeed, 0.3);
    }

    // --- 잔동작 ---
    if (!this.action.playing && this.speed < 0.2) {
      this.fidgetTimer -= dt;
      if (this.fidgetTimer <= 0) {
        this.fidgetTimer = (inCombat ? 1.5 : 4) + Math.random() * (inCombat ? 3 : 8);
        this.action.play(pickFrom((inCombat ? COMBAT_FIDGETS : FIDGETS)[this.stance]), rate);
        this.actionKind = 'fidget';
      }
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
    this.applyKnock(dt);
    this.position.y = getHeight(this.position.x, this.position.z);

    // --- 가드 자세 가중치 (0.2초 정도로 부드럽게 전환) ---
    this.guardW += ((inCombat ? 1 : 0) - this.guardW) * Math.min(1, dt * 7);
    // 아군은 싸우는데 나는 상대가 없음 → 앞줄을 밀어주거나 방패를 든 지원 자세
    const supporting = !this.target && this.unit.fightingCount > 0 && this.speed < 0.6;
    this.supportW += ((supporting ? 1 : 0) - this.supportW) * Math.min(1, dt * 5);
    if (this.hitT >= 0) {
      this.hitT += dt;
      if (this.hitT > 0.6) this.hitT = -1;
    }

    // --- 애니메이션 ---
    const wRun = THREE.MathUtils.smoothstep(this.speed, WALK_SPEED, RUN_SPEED * 0.85);
    const stride = THREE.MathUtils.lerp(WALK_STRIDE, RUN_STRIDE, wRun);
    this.phase += (step / stride) * Math.PI * 2;
    if (poseNow) this.composePose(wRun);
  }

  private applyKnock(dt: number) {
    if (this.knockVX === 0 && this.knockVZ === 0) return;
    this.position.x += this.knockVX * dt;
    this.position.z += this.knockVZ * dt;
    const damp = Math.exp(-7 * dt);
    this.knockVX *= damp;
    this.knockVZ *= damp;
    if (Math.abs(this.knockVX) + Math.abs(this.knockVZ) < 0.02) this.knockVX = this.knockVZ = 0;
  }

  private composePose(wRun: number) {
    const stance = this.stance;
    const tm = this.time * this.animSpeed;
    idlePose(this.poseIdle, tm, stance);
    walkPose(this.poseWalk, this.phase, stance);
    const wMove = THREE.MathUtils.smoothstep(this.speed, 0.05, WALK_SPEED * 0.6);
    let pose: Pose = lerpPose(this.poseIdle, this.poseWalk, wMove, this.pose);
    if (wRun > 0) {
      runPose(this.poseRun, this.phase, stance);
      pose = lerpPose(pose, this.poseRun, wRun, this.pose);
    }
    // 가드: 움직일수록 다리는 보행 쪽으로
    if (this.guardW > 0.01) {
      guardPose(this.poseGuard, tm, this.seed, stance);
      lerpPose(pose, this.poseGuard, this.guardW * (1 - wMove * 0.8), pose);
    }
    if (this.supportW > 0.01) {
      supportPose(this.poseGuard, tm, this.seed, stance);
      lerpPose(pose, this.poseGuard, this.supportW * (1 - wMove * 0.8), pose);
    }
    this.action.apply(pose);
    if (this.hitT >= 0) {
      const h = this.hitT;
      const k = h < 0.07 ? EASE.out(h / 0.07) : Math.max(0, 1 - (h - 0.07) / 0.5) ** 2;
      applyHitReaction(pose, k, this.hitLX, this.hitLZ);
    }
  }
}

/** 각도를 최단 방향으로 maxStep 만큼 회전 */
export function turnTowards(cur: number, target: number, maxStep: number): number {
  let d = target - cur;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}
