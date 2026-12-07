import * as THREE from 'three';
import { CONFIG, UNIT_TYPES, UnitTypeConfig, UnitTypeId } from '../core/config';
import { getHeight } from '../core/Terrain';
import {
  assignSlots,
  computeSlots,
  Formation,
  formationCenter,
  formationFromCenter,
} from './Formation';
import { Team } from './Materials';
import { Soldier } from './Soldier';

export type OrderKind = 'hold' | 'move' | 'attack';

/** 부대가 적을 찾을 때 쓰는 질의 인터페이스 (Battle이 구현) */
export interface UnitWorld {
  nearestEnemy(x: number, z: number, r: number, team: Team): Soldier | null;
}

let nextId = 1;

/**
 * 부대 (기본 30명).
 * 명령(대기/이동/공격)과 대형을 관리하고, 매 프레임 각 병사에게
 * "어디로 갈지(goal)" / "누구를 칠지(target)"를 정해준다.
 */
export class Unit {
  readonly id = nextId++;
  readonly type: UnitTypeConfig;
  readonly soldiers: Soldier[] = [];

  order: OrderKind = 'hold';
  attackTarget: Unit | null = null;
  /** 현재 목표 대형 (대기: 진형 위치 / 이동: 목적지) */
  formation: Formation;
  private slots: { x: number; y: number; z: number }[] = [];

  /** 대기 명령: 진형 완성 여부 (한 번 완성되면 새 명령 전까지 유지) */
  formed = true;
  /** 이동/공격 명령: 적과 접촉해 교전 중 */
  engaged = false;
  private noEnemyTimer = 0;
  private attackRetarget = 0;
  private reformTimer = 0;
  private reformDirty = false;

  running = false;
  selected = false;
  /** 0~100 (3단계에서 소모/회복 구현) */
  stamina = 100;

  readonly center = new THREE.Vector3();
  aliveCount = 0;
  /** 사망자 발생 이후 UI 갱신용 버전 번호 */
  version = 0;

  constructor(
    readonly team: Team,
    typeId: UnitTypeId,
    cx: number,
    cz: number,
    facing: number,
  ) {
    this.type = UNIT_TYPES[typeId];
    const n = this.type.size;
    this.formation = formationFromCenter(cx, cz, facing, this.type.cols, n);
    computeSlots(this.formation, n, this.slots);
    for (let i = 0; i < n; i++) {
      const s = new Soldier(this, team, this.type);
      const p = this.slots[i];
      s.position.set(p.x + (Math.random() - 0.5) * 0.3, 0, p.z + (Math.random() - 0.5) * 0.3);
      s.position.y = getHeight(s.position.x, s.position.z);
      s.heading = facing;
      s.slotIndex = i;
      this.soldiers.push(s);
    }
    this.aliveCount = n;
    this.updateCenter();
  }

  get alive() {
    return this.aliveCount > 0;
  }

  get facing() {
    return this.formation.facing;
  }

  aliveSoldiers(): Soldier[] {
    return this.soldiers.filter((s) => s.alive);
  }

  /** 현재 병력 기준 HP 합 비율 (0~1) */
  hpRatio(): number {
    let hp = 0;
    for (const s of this.soldiers) if (s.alive) hp += s.hp;
    return hp / (this.type.hp * this.type.size);
  }

  onSoldierDied(_s: Soldier) {
    this.aliveCount--;
    this.version++;
    this.reformDirty = true;
  }

  // -------------------------------------------------------------------------
  // 명령
  // -------------------------------------------------------------------------

  /** 대기: 지정 진형으로 이동해 자리를 잡는다 (적 무시) */
  orderHold(f: Formation) {
    this.order = 'hold';
    this.attackTarget = null;
    this.engaged = false;
    this.formed = false;
    this.setFormation(f);
  }

  /** 이동: 현재 진형 모양(열 수)을 유지한 채 (cx,cz)로. 적과 접촉 시 교전 */
  orderMove(cx: number, cz: number) {
    const dx = cx - this.center.x;
    const dz = cz - this.center.z;
    const facing = Math.hypot(dx, dz) > 3 ? Math.atan2(dx, dz) : this.facing;
    this.order = 'move';
    this.attackTarget = null;
    this.engaged = false;
    this.setFormation(formationFromCenter(cx, cz, facing, this.formation.cols, this.aliveCount));
  }

  /** 공격: 대상 부대를 향해 진격 */
  orderAttack(target: Unit) {
    if (target.team === this.team || !target.alive) return;
    this.order = 'attack';
    this.attackTarget = target;
    this.engaged = false;
    this.attackRetarget = 0;
  }

  setRunning(on: boolean) {
    this.running = on;
    this.updateTravelSpeeds();
  }

  /** 전투 효율 배율 (스태미나 단계에서 1 → 0.33 범위로 변화) */
  get efficiency() {
    return 1;
  }

  /** 기본 이동 속도 (달리기 포함) */
  get moveSpeed() {
    return this.type.walkSpeed * (this.running ? CONFIG.movement.runMultiplier : 1);
  }

  private setFormation(f: Formation) {
    this.formation = f;
    this.reassign();
  }

  /** 살아있는 병사들을 현재 formation 슬롯에 재배정 */
  private reassign() {
    const alive = this.aliveSoldiers();
    if (alive.length === 0) return;
    computeSlots(this.formation, alive.length, this.slots);
    const order = assignSlots(
      this.formation,
      alive.map((s) => s.position),
    );
    for (let k = 0; k < order.length; k++) alive[order[k]].slotIndex = k;
    this.reformDirty = false;
    this.updateTravelSpeeds();
  }

  /**
   * 대형 유지 이동: 모두가 비슷한 시간에 도착하도록 병사별 속도를 맞춘다
   * (멀리 있는 병사는 최대 속도, 가까운 병사는 느리게) → 블록 형태 유지.
   */
  private updateTravelSpeeds() {
    const base = this.moveSpeed;
    let maxD = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = this.slots[s.slotIndex];
      if (!p) continue;
      maxD = Math.max(maxD, Math.hypot(p.x - s.position.x, p.z - s.position.z));
    }
    const eta = Math.max(maxD / base, 0.001);
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = this.slots[s.slotIndex];
      if (!p) continue;
      const d = Math.hypot(p.x - s.position.x, p.z - s.position.z);
      s.goalSpeed = THREE.MathUtils.clamp(d / eta, base * 0.4, base);
    }
  }

  /** 슬롯 목록 (미리보기/디버그용) */
  getSlots() {
    return this.slots;
  }

  // -------------------------------------------------------------------------
  // 매 프레임
  // -------------------------------------------------------------------------

  private updateCenter() {
    let x = 0;
    let z = 0;
    let n = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      x += s.position.x;
      z += s.position.z;
      n++;
    }
    if (n > 0) {
      this.center.set(x / n, 0, z / n);
      this.center.y = getHeight(this.center.x, this.center.z);
    }
  }

  update(dt: number, world: UnitWorld) {
    this.updateCenter();
    if (!this.alive) return;

    // 사상자 발생 시 빈자리 메우기 (교전 중이 아닐 때, 너무 자주 하지 않게)
    this.reformTimer -= dt;
    if (this.reformDirty && this.reformTimer <= 0 && !this.engaged) {
      this.reformTimer = 2;
      this.reassign();
    }

    if (this.order === 'attack') this.updateAttackOrder(dt);

    if (this.order === 'hold') this.updateHold(dt, world);
    else this.updateEngageable(dt, world);
  }

  private updateAttackOrder(dt: number) {
    const tgt = this.attackTarget;
    if (!tgt || !tgt.alive) {
      // 목표 전멸 → 현재 자리에서 대기
      this.order = 'hold';
      this.attackTarget = null;
      this.engaged = false;
      this.formed = false;
      this.setFormation(
        formationFromCenter(this.center.x, this.center.z, this.facing, this.formation.cols, this.aliveCount),
      );
      return;
    }
    if (this.engaged) return;
    this.attackRetarget -= dt;
    if (this.attackRetarget > 0) return;
    this.attackRetarget = 1;
    // 목표 부대 중심을 향해 앞줄이 닿도록 대형을 배치
    const dx = tgt.center.x - this.center.x;
    const dz = tgt.center.z - this.center.z;
    const d = Math.hypot(dx, dz) || 1;
    const facing = Math.atan2(dx, dz);
    const reach = Math.min(d, 1.0);
    this.setFormation({
      frontX: tgt.center.x - (dx / d) * reach,
      frontZ: tgt.center.z - (dz / d) * reach,
      facing,
      cols: this.formation.cols,
    });
  }

  /** 대기: 진형 완성 전엔 자리 잡기만, 완성 후엔 슬롯 근처에서만 교전 */
  private updateHold(dt: number, world: UnitWorld) {
    const { slotTolerance, formedRatio } = CONFIG.formation;
    const { holdEngageRadius, holdLeash } = CONFIG.combat;
    const slots = this.slots;

    if (!this.formed) {
      let inPlace = 0;
      for (const s of this.soldiers) {
        if (!s.alive) continue;
        const p = slots[s.slotIndex];
        if (p && Math.hypot(p.x - s.position.x, p.z - s.position.z) <= slotTolerance) inPlace++;
      }
      if (inPlace >= this.aliveCount * formedRatio) this.formed = true;
    }

    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = slots[s.slotIndex];
      s.goal = p;
      s.goalFacing = this.formation.facing;
      if (!this.formed) {
        s.target = null;
        s.canAttack = false;
        continue;
      }
      s.canAttack = true;
      s.goalSpeed = Math.max(s.goalSpeed, this.type.walkSpeed * 0.8);
      // 기존 목표가 여전히 사슬(leash) 안이면 유지, 아니면 주기적으로 재탐색
      if (s.target && (!s.target.alive || distXZ(s.target.position, p) > holdLeash)) s.target = null;
      s.retargetTimer -= dt;
      if (!s.target && s.retargetTimer <= 0) {
        s.retargetTimer = 0.25;
        const e = world.nearestEnemy(p.x, p.z, holdEngageRadius, this.team);
        if (e && distXZ(e.position, p) <= holdLeash) s.target = e;
      }
    }
  }

  /** 이동/공격: 이동 중 적과 접촉하면 즉시 교전 */
  private updateEngageable(dt: number, world: UnitWorld) {
    const { contactRadius, engageSearchRadius, disengageDelay } = CONFIG.combat;

    if (!this.engaged) {
      for (const s of this.soldiers) {
        if (!s.alive) continue;
        s.retargetTimer -= dt;
        if (s.retargetTimer > 0) continue;
        s.retargetTimer = 0.2;
        if (world.nearestEnemy(s.position.x, s.position.z, contactRadius, this.team)) {
          this.engaged = true;
          this.noEnemyTimer = 0;
          break;
        }
      }
    }

    if (this.engaged) {
      let anyTarget = false;
      for (const s of this.soldiers) {
        if (!s.alive) continue;
        s.canAttack = true;
        s.goalSpeed = this.moveSpeed;
        if (s.target && !s.target.alive) s.target = null;
        s.retargetTimer -= dt;
        if (s.retargetTimer <= 0) {
          s.retargetTimer = 0.3 + Math.random() * 0.2;
          // 가까운 적으로 갈아탐 (현재 목표보다 확실히 가까울 때만)
          const e = world.nearestEnemy(s.position.x, s.position.z, engageSearchRadius, this.team);
          if (e && (!s.target || distXZ(e.position, s.position) < distXZ(s.target.position, s.position) - 0.8))
            s.target = e;
        }
        if (s.target) anyTarget = true;
        s.goal = s.target ? null : this.slots[s.slotIndex];
        s.goalFacing = this.formation.facing;
      }
      if (anyTarget) this.noEnemyTimer = 0;
      else {
        this.noEnemyTimer += dt;
        if (this.noEnemyTimer > disengageDelay) {
          this.engaged = false;
          // 이동 명령이었다면 원래 목적지로 다시 출발
          if (this.order === 'move') this.reassign();
          else this.attackRetarget = 0;
        }
      }
      return;
    }

    for (const s of this.soldiers) {
      if (!s.alive) continue;
      s.target = null;
      s.canAttack = true;
      s.goal = this.slots[s.slotIndex];
      s.goalFacing = this.formation.facing;
    }
  }

  /** 대형 앞줄 중심 등 UI용 */
  get formationCenter() {
    return formationCenter(this.formation, this.aliveCount);
  }
}

function distXZ(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
