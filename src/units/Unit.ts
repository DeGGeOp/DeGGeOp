import * as THREE from 'three';
import { CONFIG, staminaStage, StaminaStage, UNIT_TYPES, UnitTypeConfig, UnitTypeId } from '../core/config';
import { getHeight } from '../core/Terrain';
import {
  assignSlots,
  computeSlots,
  Formation,
  formationCenter,
  formationDepth,
  formationFromCenter,
} from './Formation';
import { Team } from './Materials';
import { Soldier } from './Soldier';

export type OrderKind = 'hold' | 'move' | 'attack';

/** 부대가 적을 찾을 때 쓰는 질의 인터페이스 (Battle이 구현) */
export interface UnitWorld {
  nearestEnemy(x: number, z: number, r: number, team: Team): Soldier | null;
  /**
   * (x,z) 반경 r에서 s가 노릴 적: 거리 + 이미 붙은 공격자 수 페널티가 가장 작은 적.
   * 공격자 상한이 찬 적은 제외 (s의 현재 목표는 예외).
   */
  findTarget(s: Soldier, x: number, z: number, r: number, only?: Unit): Soldier | null;
  /**
   * 공격 명령 중 진행 경로 검사: 앞쪽 좁은 통로(폭 1.5m, 길이 2m)를 막은 다른 적 → s.blocker,
   * 막지는 않았지만 가까운 다른 적 → s.avoidX/Z (우회 방향)
   */
  scanPath(s: Soldier, lockUnit: Unit): void;
  /** findTarget과 같은 기준의 점수 (낮을수록 좋음) */
  targetScore(s: Soldier, t: Soldier): number;
  /** team 의 적 부대 목록 (살아있는 것만) */
  enemyUnits(team: Team): Unit[];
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
  /** 0~100. 기병은 기수 스태미나 */
  stamina = 100;
  /** 기병의 말 스태미나 (이동 속도·돌격력에 반영) */
  horseStamina = 100;
  /** 현재 행동 (스태미나 계산/UI 용) */
  activity: 'idle' | 'moving' | 'running' | 'combat' = 'idle';
  private stageKey = '';

  // --- 기병 돌격 ---
  /** 돌격 속도를 유지하는 남은 시간 */
  private chargeTimer = 0;

  /** 돌격 중 (공격 명령으로 목표에 가까워짐 → 자동 달리기) */
  get charging() {
    return this.chargeTimer > 0;
  }

  // --- 원거리 ---
  /** 현재 사격 대상 부대 */
  fireUnit: Unit | null = null;
  private fireCheckT = 0;
  /** 공격 명령 중 사거리 안에 들어와 사격 위치를 잡았는지 */
  private firePositioned = false;

  readonly center = new THREE.Vector3();
  /** 이번 프레임에 목표를 잡고 싸우는 병사 수 */
  fightingCount = 0;
  private fighters: Soldier[] = [];
  aliveCount = 0;
  /** 사망자 발생 이후 UI 갱신용 버전 번호 */
  version = 0;
  /** 이 부대가 쓰러뜨린 적 수 (결과 화면) */
  kills = 0;
  /** 사기 0~100 (5단계에서 패주 판정에 사용, 지금은 돌파 피격 등으로 감소만) */
  morale = 100;

  // --- 기병 돌파 ---
  /** 적 진형을 뚫고 지나가는 중 */
  breaking = false;
  private breakEnemy: Unit | null = null;
  private breakDir = { x: 0, z: 1 };
  private breakDepth = 0;
  private breakT = 0;
  /** 창벽에 막힌 뒤 재돌파 금지 시간 */
  private breakBlockedT = 0;
  /** 돌파 횟수 (통계/테스트) */
  breakthroughs = 0;

  constructor(
    readonly team: Team,
    typeId: UnitTypeId,
    cx: number,
    cz: number,
    facing: number,
  ) {
    this.type = UNIT_TYPES[typeId];
    const n = this.type.size;
    this.formation = formationFromCenter(cx, cz, facing, this.type.cols, n, this.type.spacingX, this.type.spacingZ);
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

  /** 공격 고정(길막/우회) 상태 초기화 */
  private clearLock() {
    for (const s of this.soldiers) {
      s.blocker = null;
      s.avoidX = s.avoidZ = 0;
    }
  }

  /** 대기: 지정 진형으로 이동해 자리를 잡는다 (적 무시) */
  orderHold(f: Formation) {
    this.breaking = false;
    this.clearLock();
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
    this.breaking = false;
    this.clearLock();
    this.order = 'move';
    this.attackTarget = null;
    this.engaged = false;
    this.setFormation(this.fromCenter(cx, cz, facing));
  }

  /** 공격: 대상 부대를 향해 진격 */
  orderAttack(target: Unit) {
    if (target.team === this.team || !target.alive) return;
    this.breaking = false;
    this.clearLock();
    this.order = 'attack';
    this.attackTarget = target;
    this.engaged = false;
    this.attackRetarget = 0;
    this.firePositioned = false;
    this.fireCheckT = 0;
  }

  /** 배치 단계: 지정 진형 슬롯으로 병사들을 즉시 옮김 */
  teleportTo(f: Formation) {
    this.orderHold(f);
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = this.slots[s.slotIndex];
      s.position.set(p.x, getHeight(p.x, p.z), p.z);
      s.heading = f.facing;
      s.speed = 0;
    }
    this.formed = true;
    this.updateCenter();
  }

  setRunning(on: boolean) {
    this.running = on;
    this.updateTravelSpeeds();
  }

  get isCavalry() {
    return this.type.id === 'cavalry';
  }

  get staminaStage(): StaminaStage {
    return staminaStage(this.stamina);
  }

  get horseStage(): StaminaStage {
    return staminaStage(this.horseStamina);
  }

  /** 전투 효율 배율: 스태미나 단계에 따라 1 → 0.33 (공격·방어·피해·명중) */
  /** 말 효율 (기병 아니면 병사 효율) */
  get horseEfficiency() {
    return this.isCavalry ? this.horseStage.efficiency : this.efficiency;
  }

  get efficiency() {
    return this.staminaStage.efficiency;
  }

  /** 기본 이동 속도 (달리기 포함, 지치면 느려짐. 기병은 말 스태미나 기준) */
  get moveSpeed() {
    const eff = this.isCavalry ? this.horseStage.efficiency : this.efficiency;
    const k = 1 - (1 - eff) * CONFIG.stamina.speedInfluence;
    return this.type.walkSpeed * (this.running || this.charging ? this.runMultiplier : 1) * k;
  }

  get runMultiplier() {
    return this.type.runMultiplier ?? CONFIG.movement.runMultiplier;
  }

  /** 스태미나 소모/회복. 전투 중엔 회복 없음, 이동 중 50%, 대기 100% */
  private updateStamina(dt: number) {
    const c = CONFIG.stamina;
    let moving = 0;
    for (const s of this.soldiers) if (s.alive && s.speed > c.movingSpeed) moving++;
    const isMoving = moving > this.aliveCount * c.movingRatio;
    const combat = this.fightingCount > 0;
    const running = isMoving && (this.running || this.charging);
    this.activity = combat ? 'combat' : running ? 'running' : isMoving ? 'moving' : 'idle';

    const w = this.type.weight;
    let d = 0;
    if (combat) d -= c.combatDrain * w;
    if (isMoving) d -= (running ? c.runDrain : c.walkDrain) * w;
    const recov = running ? c.recoverRunningRatio : isMoving ? c.recoverMovingRatio : 1;
    if (!combat) d += c.recoverIdle * recov;
    this.stamina = THREE.MathUtils.clamp(this.stamina + d * dt, 0, 100);

    if (this.isCavalry) {
      const h = c.horse;
      let hd = 0;
      if (combat) hd -= h.combatDrain;
      if (isMoving) hd -= running ? h.runDrain : h.walkDrain;
      if (!combat) hd += h.recoverIdle * recov;
      this.horseStamina = THREE.MathUtils.clamp(this.horseStamina + hd * dt, 0, 100);
    }

    // 단계가 바뀌면 병사 애니메이션 속도·이동 속도 갱신
    const st = this.staminaStage;
    const key = st.name + (this.isCavalry ? this.horseStage.name : '');
    if (key !== this.stageKey) {
      this.stageKey = key;
      const fatigue = (1 - st.efficiency) / (1 - 0.33);
      for (const s of this.soldiers) {
        s.animRate = st.animRate;
        s.fatigue = fatigue * CONFIG.stamina.fatigueLook;
      }
      this.updateTravelSpeeds();
    }
  }

  /** 돌격 충돌 등으로 말이 추가로 지침 */
  drainHorse(amount: number) {
    this.horseStamina = Math.max(0, this.horseStamina - amount);
  }

  /** 이 부대의 간격으로 중심 기준 대형 생성 */
  private fromCenter(cx: number, cz: number, facing: number, cols = this.formation.cols) {
    return formationFromCenter(cx, cz, facing, cols, this.aliveCount, this.type.spacingX, this.type.spacingZ);
  }

  private setFormation(f: Formation) {
    if (f.sx === undefined) f.sx = this.type.spacingX;
    if (f.sz === undefined) f.sz = this.type.spacingZ;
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
    // 앞줄이 죽으면 뒷줄이 앞으로 나와 빈자리를 채우도록 슬롯 재배정
    this.reformTimer -= dt;
    if (this.reformDirty && this.reformTimer <= 0) {
      this.reformTimer = 0.8;
      this.reassign();
    }

    this.fighters.length = 0;
    for (const s of this.soldiers) if (s.alive && s.target && s.target.alive) this.fighters.push(s);
    this.fightingCount = this.fighters.length;
    this.updateStamina(dt);
    this.breakBlockedT = Math.max(0, this.breakBlockedT - dt);

    if (this.breaking) {
      this.updateBreakthrough(dt);
      return;
    }
    if (this.order === 'attack') this.updateAttackOrder(dt);
    if (this.isCavalry) this.updateCharge(dt);

    if (this.order === 'hold') this.updateHold(dt, world);
    else this.updateEngageable(dt, world);
    if (this.type.ranged) this.updateRanged(dt, world);
  }

  /** 기병: 공격 명령 목표가 돌격 거리 안이면 자동으로 달려 돌격. 접촉 후 잠시 속도 유지 */
  private updateCharge(dt: number) {
    const c = CONFIG.cavalry;
    const tgt = this.attackTarget;
    const wasCharging = this.charging;
    if (this.order === 'attack' && tgt && tgt.alive && !this.engaged && distXZ(tgt.center, this.center) < c.chargeDistance) {
      this.chargeTimer = c.chargeSustain;
    } else this.chargeTimer = Math.max(0, this.chargeTimer - dt);
    if (wasCharging !== this.charging) this.updateTravelSpeeds();
  }

  /** 남은 화살 수 (살아있는 병사 합) */
  get ammoLeft() {
    let n = 0;
    for (const s of this.soldiers) if (s.alive) n += s.ammo;
    return n;
  }

  /**
   * 궁병 사격 대상 결정 (0.5초마다).
   * 공격 명령의 목표가 사거리 안이면 그 부대, 아니면 사거리 안 가장 가까운 적 부대 (자유 사격).
   * 근접전에 휘말렸거나 화살이 없거나, 대기 진형을 아직 못 갖췄으면 쏘지 않음.
   */
  private updateRanged(dt: number, world: UnitWorld) {
    this.fireCheckT -= dt;
    if (this.fireCheckT <= 0) {
      this.fireCheckT = 0.5;
      const range = this.type.ranged!.range;
      const busy = this.fightingCount > this.aliveCount * 0.25;
      let best: Unit | null = null;
      if (!busy && this.ammoLeft > 0 && (this.order !== 'hold' || this.formed)) {
        const tgt = this.attackTarget;
        if (this.order === 'attack' && tgt && tgt.alive && distXZ(tgt.center, this.center) <= range) best = tgt;
        else {
          let bestD = range;
          for (const e of world.enemyUnits(this.team)) {
            const d = distXZ(e.center, this.center);
            if (d <= bestD) {
              bestD = d;
              best = e;
            }
          }
        }
      }
      this.fireUnit = best;
    }
    for (const s of this.soldiers) if (s.alive) s.shootUnit = this.fireUnit;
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
        this.fromCenter(this.center.x, this.center.z, this.facing),
      );
      return;
    }
    if (this.engaged) return;
    this.attackRetarget -= dt;
    if (this.attackRetarget > 0) return;
    this.attackRetarget = 0.5; // 움직이는 목표를 0.5초마다 다시 추적
    // 목표 부대 중심을 향해 앞줄이 닿도록 대형을 배치
    const dx = tgt.center.x - this.center.x;
    const dz = tgt.center.z - this.center.z;
    const d = Math.hypot(dx, dz) || 1;
    const facing = Math.atan2(dx, dz);
    // 궁병: 사거리 안에 들어오면 멈춰서 사격, 밖이면 사거리 80% 지점까지 접근 (화살이 없으면 근접 돌격)
    if (this.type.ranged && this.ammoLeft > 0) {
      const range = this.type.ranged.range;
      if (d <= range * (this.firePositioned ? 1.05 : 0.9)) {
        if (!this.firePositioned) {
          this.firePositioned = true;
          this.setFormation(this.fromCenter(this.center.x, this.center.z, facing));
        }
        return;
      }
      this.firePositioned = false;
      const stand = range * 0.8;
      this.setFormation(
        this.fromCenter(tgt.center.x - (dx / d) * stand, tgt.center.z - (dz / d) * stand, facing),
      );
      return;
    }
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
    // 창병은 2열 찌르기가 가능하므로 뒷줄도 교전 반경에 들어오게
    const extra = this.type.weapon === 'spear' ? CONFIG.combat.spearSecondRankReach : 0;
    const holdEngageRadius = CONFIG.combat.holdEngageRadius + extra;
    const holdLeash = CONFIG.combat.holdLeash + extra;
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
      // 목표가 사슬(leash) 밖이면 놓아줌. 주기적으로 더 한가한 적이 있는지 재평가
      if (s.target && (!s.target.alive || distXZ(s.target.position, p) > holdLeash)) s.target = null;
      s.retargetTimer -= dt;
      if (s.retargetTimer <= 0) {
        s.retargetTimer = s.target ? 0.6 + Math.random() * 0.3 : 0.25;
        const e = world.findTarget(s, p.x, p.z, holdEngageRadius);
        if (e && e !== s.target && distXZ(e.position, p) <= holdLeash) {
          if (!s.target || world.targetScore(s, e) < world.targetScore(s, s.target) - 0.8) s.target = e;
        }
      }
    }
  }

  /**
   * 공격 명령 (목표 고정): 병사들은 지정 부대 병사만 노린다.
   * 예외: 진행 방향 앞 좁은 통로를 다른 적이 막으면 그 적만 처리하고, 길이 뚫리면 즉시 복귀.
   * 옆/뒤에서 맞아도 반격하지 않고, 막지 않은 적은 우회한다.
   */
  private updateLocked(dt: number, world: UnitWorld) {
    const tgt = this.attackTarget!;
    const { engageSearchRadius } = CONFIG.combat;
    // engaged = '목표 부대'와 붙었을 때만. 차단자와 싸우는 병사가 있어도 나머지는 계속 전진
    let fighting = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      s.canAttack = true;
      const t = s.target;
      const atTarget = !!t && t.alive && t.unit === tgt && distXZ(t.position, s.position) < s.reachTo(t) + 0.8;
      s.blockScanT -= dt;
      if (s.blockScanT <= 0) {
        s.blockScanT = 0.25;
        if (atTarget) {
          s.blocker = null;
          s.avoidX = s.avoidZ = 0;
        } else world.scanPath(s, tgt);
      }
      if (s.blocker && !s.blocker.alive) s.blocker = null;
      if (s.blocker) {
        s.target = s.blocker;
        s.goal = null;
        s.goalSpeed = this.moveSpeed;
        continue;
      }
      if (s.target && (!s.target.alive || s.target.unit !== tgt)) s.target = null;
      s.retargetTimer -= dt;
      if (s.retargetTimer <= 0) {
        s.retargetTimer = (s.target ? 0.6 : 0.3) + Math.random() * 0.25;
        const e = world.findTarget(s, s.position.x, s.position.z, engageSearchRadius, tgt);
        if (e && e !== s.target && (!s.target || world.targetScore(s, e) < world.targetScore(s, s.target) - 0.8)) s.target = e;
      }
      if (s.target) {
        fighting++;
        s.goal = null;
        s.goalSpeed = this.moveSpeed;
      } else if (this.engaged) this.supportGoal(s);
      else {
        s.goal = this.slots[s.slotIndex];
        s.goalFacing = this.formation.facing;
      }
    }
    this.engaged = fighting > 0;
  }

  // -------------------------------------------------------------------------
  // 기병 돌파
  // -------------------------------------------------------------------------

  /** 빠르게 부딪힌 기병: 멈추지 않고 enemy 진형을 뚫고 반대편으로 */
  beginBreakthrough(enemy: Unit) {
    if (this.breaking || !this.isCavalry || !enemy.alive || this.breakBlockedT > 0) return;
    let dx = enemy.center.x - this.center.x;
    let dz = enemy.center.z - this.center.z;
    let d = Math.hypot(dx, dz);
    if (d < 1) {
      dx = Math.sin(this.facing);
      dz = Math.cos(this.facing);
      d = 1;
    }
    dx /= d;
    dz /= d;
    const ef = enemy.formation;
    const depth = Math.max(formationDepth(enemy.aliveCount, Math.min(ef.cols, enemy.aliveCount), ef.sz), (ef.cols - 1) * (ef.sx ?? 1.2) * 0.3);
    const ex = enemy.center.x + dx * (depth / 2 + CONFIG.breakthrough.exitDistance);
    const ez = enemy.center.z + dz * (depth / 2 + CONFIG.breakthrough.exitDistance);
    this.clearLock();
    this.breaking = true;
    this.breakEnemy = enemy;
    this.breakDir = { x: dx, z: dz };
    this.breakDepth = depth;
    this.breakT = 0;
    this.breakthroughs++;
    this.order = 'move';
    this.attackTarget = null;
    this.engaged = false;
    this.chargeTimer = CONFIG.cavalry.chargeSustain;
    this.setFormation(this.fromCenter(ex, ez, Math.atan2(dx, dz)));
    for (const s of this.soldiers) s.target = null;
  }

  private updateBreakthrough(dt: number) {
    const b = CONFIG.breakthrough;
    this.breakT += dt;
    this.chargeTimer = CONFIG.cavalry.chargeSustain;
    let stalled = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      s.target = null;
      s.canAttack = false;
      s.goal = this.slots[s.slotIndex];
      s.goalFacing = this.formation.facing;
      s.goalSpeed = this.moveSpeed;
      if (s.speed < s.maxSpeed * b.stallRatio) stalled++;
    }
    const e = this.breakEnemy;
    const dir = this.breakDir;
    const rel = e && e.alive ? (this.center.x - e.center.x) * dir.x + (this.center.z - e.center.z) * dir.z : Infinity;
    if (this.breakT > 0.5 && rel > this.breakDepth / 2 + 3) this.finishBreakthrough(true);
    else if ((this.breakT > 1.2 && stalled > this.aliveCount * 0.5) || this.breakT > b.maxTime) this.finishBreakthrough(false);
  }

  /** 창벽 등에 막혀 돌파 실패 (Charge 에서 호출) */
  stopBreakthrough() {
    this.breakBlockedT = 4;
    if (this.breaking) this.finishBreakthrough(false);
  }

  private finishBreakthrough(passed: boolean) {
    const e = this.breakEnemy;
    const dir = this.breakDir;
    this.breaking = false;
    this.breakEnemy = null;
    this.chargeTimer = 0;
    if (passed) {
      // 진형 반대편에서 다시 모여 적을 바라보고 대기 (재돌격 준비)
      const g = formationCenter(this.formation, this.aliveCount);
      this.orderHold(this.fromCenter(g.x, g.z, Math.atan2(-dir.x, -dir.z)));
    } else if (e && e.alive) this.orderAttack(e);
    else this.orderHold(this.fromCenter(this.center.x, this.center.z, this.facing));
  }

  /** 이동/공격: 이동 중 적과 접촉하면 즉시 교전 */
  private updateEngageable(dt: number, world: UnitWorld) {
    const { contactRadius, engageSearchRadius, disengageDelay } = CONFIG.combat;
    // 공격 명령: 지정 부대 고정 (화살이 남은 궁병은 사격 위치 로직)
    if (this.order === 'attack' && this.attackTarget?.alive && !(this.type.ranged && this.ammoLeft > 0)) {
      this.updateLocked(dt, world);
      return;
    }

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
          s.retargetTimer = (s.target ? 0.6 : 0.3) + Math.random() * 0.25;
          // 공격자 상한이 남은 적 중 가까운 쪽 → 정면이 꽉 차면 자연히 측면으로 돌아감
          const e = world.findTarget(s, s.position.x, s.position.z, engageSearchRadius);
          if (e && e !== s.target && (!s.target || world.targetScore(s, e) < world.targetScore(s, s.target) - 0.8))
            s.target = e;
        }
        if (s.target) {
          anyTarget = true;
          s.goal = null;
        } else this.supportGoal(s);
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

  /**
   * 노릴 적이 없는 병사: 가장 가까운 "싸우는 아군" 바로 뒤로 가서 밀어주는 자세.
   * 싸우는 아군이 없거나 멀면 자기 슬롯으로.
   */
  private supportGoal(s: Soldier) {
    let best: Soldier | null = null;
    let bestD = 15 * 15;
    for (const f of this.fighters) {
      const dx = f.position.x - s.position.x;
      const dz = f.position.z - s.position.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
    if (!best || !best.target) {
      s.goal = this.slots[s.slotIndex];
      s.goalFacing = this.formation.facing;
      return;
    }
    const t = best.target;
    let dx = t.position.x - best.position.x;
    let dz = t.position.z - best.position.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const g = s.supportPoint;
    g.x = best.position.x - dx * 0.95;
    g.z = best.position.z - dz * 0.95;
    s.goal = g;
    s.goalFacing = Math.atan2(dx, dz);
  }

  /** 대형 앞줄 중심 등 UI용 */
  get formationCenter() {
    return formationCenter(this.formation, this.aliveCount);
  }
}

function distXZ(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
