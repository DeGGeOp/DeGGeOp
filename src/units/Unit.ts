import * as THREE from 'three';
import { CONFIG, cavTurnRadius, clampSize, staminaStage, StaminaStage, UNIT_TYPES, UnitTypeConfig, UnitTypeId } from '../core/config';
import { getHeight, MAP_HALF, TERRAIN_COUNT, terrainInfo, terrainMix } from '../core/Terrain';
import { findPath, needsPath } from '../core/Pathfind';
import {
  assignSlots,
  autoCols,
  computeSlots,
  Formation,
  formationCenter,
  formationDepth,
  formationFromCenter,
} from './Formation';
import { Team } from './Materials';
import { StatBonus, UnitStats } from '../tech/StatModifier';
import { Soldier } from './Soldier';
import { tutorialMods } from '../tutorial/mods';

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
  /** (x,z) 반경 r 안의 team 병사 수 / 적 병사 수 */
  countNear(x: number, z: number, r: number, team: Team): { ally: number; enemy: number };
  /** 쇠뇌: 부대 중심 → 부대 중심 사선 (0 = 열림, 1 언덕, 2 바위·나무, 3 아군) */
  unitLineOfFire(from: Unit, to: Unit): number;
}

export type UnitEvent = 'rout' | 'rally' | 'shatter' | 'destroyed';

export type NavMode = 'approach' | 'break' | 'reform';

/** 기병 이동(이동·대기 명령) 앵커 상태 */
interface TravelState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  omega: number;
  wheel: boolean;
  wheelT: number;
  /** 최종 목적지 진형 */
  dest: Formation;
  done: boolean;
}

/** 기병 앵커 기동 상태 */
interface NavState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  omega: number;
  mode: NavMode;
  /** reform 단계: exit(통과 후 직진) → hold(개별 회전 후 정렬·대기) */
  phase: 'exit' | 'hold';
  /** 개별 회전 중 (앵커 대기) / 경과 시간 */
  wheel: boolean;
  wheelT: number;
  /** 재정비 exit 경과 시간 */
  exitT: number;
  /** 지형 우회 웨이포인트 */
  wpOn: boolean;
  wpx: number;
  wpz: number;
  /** 적과 붙은 채 큰 방향 전환이 필요 → 근접전 전환 요청 */
  wantStand: boolean;
  /** 현재 대형 중심 (개별 회전 시작 위치) */
  cx: number;
  cz: number;
  /** 돌파 쿨다운 (초) */
  cd: number;
  breakT: number;
  /** 돌파 시작 시 적 진형 중심·통과 방향·적 진형 깊이 */
  ex: number;
  ez: number;
  dx: number;
  dz: number;
  edepth: number;
  /** 우리 대형 깊이 */
  depth: number;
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
  /** 최종 기본 능력치 (config × 테크 보정, src/tech/StatModifier.ts) */
  stats: UnitStats;

  order: OrderKind = 'hold';
  attackTarget: Unit | null = null;
  /** 현재 목표 대형 (대기: 진형 위치 / 이동: 목적지) */
  formation: Formation;
  private slots: { x: number; y: number; z: number }[] = [];

  /** 대기 명령: 진형 완성 여부 (한 번 완성되면 새 명령 전까지 유지) */
  formed = true;
  /** 이동/공격 명령: 적과 접촉해 교전 중 */
  engaged = false;
  // --- 특수능력 (창병: 창벽진, 기병: 쐐기대형) ---
  /** 토글 상태 */
  abilityOn = false;
  /** 진행도 0~1 (켜면 올라가고 끄면 내려감, 효과는 이 값에 비례) */
  abilityP = 0;
  /** 잠긴 부대에 명령을 내렸을 때 (UI 안내) */
  static onLocked?: (u: Unit) => void;
  /** 근접전이 이어진 시간 (초) */
  meleeT = 0;
  /** 공격 명령: 병사 중 누군가 목표 부대와 실제로 맞붙음 */
  private meleeContact = false;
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
  /** 사기 0~100. 0이 되면 패주 */
  morale = 100;
  /** 패주 중 (명령 불가, 도망) */
  routing = false;
  /** 붕괴: 재집결 불가, 전장 이탈 */
  shattered = false;
  /** 재집결 횟수 */
  rallies = 0;
  /** 근접·돌격으로 받는 피해 배율 (기본 1, 전술 교본 장이 자기 부대에만 바꿈) */
  hitTakenMul = 1;
  /** 사기 하락 배율 (기본 1, 전술 교본 장이 바꿈) */
  moraleLossMul = 1;
  /** 전장을 이탈한 병사 수 */
  fled = 0;
  /** 최근 손실 (반감기 감쇠) */
  private recentLoss = 0;
  private routT = 0;
  private safeT = 0;
  private moraleScanT = 0;
  /** 마지막 검사의 측면/후방 공격자 수와 초당 하락량 (디버그/UI) */
  flankAttackers = 0;
  rearAttackers = 0;
  private positionDrain = 0;
  private outnumberDrain = 0;
  /** 공격 명령 시 목표가 이미 패주 중이었음 (→ 추격 허용) */
  private chaseRouted = false;
  /** 패주/재집결/붕괴/전멸 알림 (Battle 이 연결) */
  static onEvent?: (u: Unit, e: UnitEvent) => void;

  // --- 기병 돌파 ---
  /** 적 진형을 뚫고 지나가는 중 */
  breaking = false;
  /** 돌파 후 내부 쿨다운 (남은 초) — 이 동안 돌파가 다시 발동하지 않음 */
  breakCooldown = 0;
  /** 돌파 횟수 (통계/테스트) */
  breakthroughs = 0;

  // --- 기병 기동 (공격 명령): 대형 전체가 하나의 '앵커'를 따라 곡선으로 달림 ---
  /** 앵커(대형 앞줄 중앙)의 기동 상태. 실제 갱신과 디버그 경로 예측이 같은 navStep 을 씀 */
  private nav: NavState | null = null;
  // --- 지형 (0.5초마다 병사들 칸 정보를 모아 갱신) ---
  private terrainT = 0;
  /** 병사가 가장 많이 서 있는 지형 타입 */
  terrainType = 0;
  /** 스태미나 소모 배율 (지형 × 오르막) / 회복 배율 / 초당 사기 하락 / 방어 배율 */
  tStamina = 1;
  tRecover = 1;
  tMoraleDrain = 0;
  tDefense = 1;
  /** 돌진력 평균 (기병 돌파 조건) */
  tCharge = 1;
  /** 평균 오르막 경사 (UI) */
  tUp = 0;
  /** 근처 적보다 높은 곳(+1) / 낮은 곳(-1) / 비슷(0) */
  highGround = 0;
  /** 병사 절반 이상이 숲 칸 (은폐 가능) */
  inForest = false;
  /** 숲에 은폐 중: 상대 진영에게 안 보임 (Battle.updateConcealment 가 판정) */
  hidden = false;
  /** 공격·사격으로 노출된 남은 시간 (초) */
  exposeT = 0;
  /** 마지막으로 은폐 상태였던 전투 시각 (매복 판정, -1 = 없음) */
  hiddenAt = -1;
  /** 은폐가 시작된 시각 (발견 알림 판정) */
  hiddenSince = -1;
  /** 매복 공격 남은 시간 (초, 공격 배율) */
  ambushT = 0;
  /** 이번 은폐로 매복을 이미 썼음 */
  ambushUsed = false;
  /** 은폐 → 발견된 순간 (깃발 '!' 표시용, 전투 시각) */
  spottedAt = -1;
  /** 지형 경로 (웨이포인트). tx,tz = 이 경로를 계산한 목표 지점 */
  private route: { pts: number[]; i: number; tx: number; tz: number } | null = null;
  private routeT = 0;
  /** 보병 이동·대기: 최종 목적지 진형 / 지금 향하는 웨이포인트 */
  private moveDest: Formation | null = null;
  private curWp: { x: number; z: number } | null = null;
  /** 기병 이동(이동·대기 명령): 움직이는 앵커 + 최종 목적지 진형 */
  private travel: TravelState | null = null;
  private stallT = 0;
  /** 스탠딩 파이트(제자리 근접전) 전환됨: 돌파 중 적 진형 안에서 멈췄거나 숨이참 이하 */
  standFight = false;
  /** 부대 이동 속도 (중심 변화, 스무딩) — 목표 예측용 */
  readonly vel = { x: 0, z: 0 };
  private prevCX = NaN;
  private prevCZ = 0;

  /** 튜토리얼 스크립트용: 대기 중 다가온 적과 싸우지 않음 */
  passive = false;

  /** 처음 병력 (모병 때 정한 인원) */
  readonly size: number;
  /** 처음 병력에 맞춘 기본 가로 열 수 */
  readonly baseCols: number;

  constructor(
    readonly team: Team,
    typeId: UnitTypeId,
    cx: number,
    cz: number,
    facing: number,
    size?: number,
  ) {
    this.type = UNIT_TYPES[typeId];
    this.stats = new UnitStats(this.type);
    this.stamina = this.horseStamina = this.stats.staminaMax;
    const n = clampSize(this.type, size ?? this.type.unitSize);
    this.size = n;
    this.baseCols = autoCols(n, this.type.formAspect);
    this.formation = formationFromCenter(cx, cz, facing, this.baseCols, n, this.type.spacingX, this.type.spacingZ);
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

  /** 능력치 보정 적용 (전투 시작 전, 배치 직후). 체력·기력은 새 최대치로 채움 */
  applyBonus(b: StatBonus) {
    const old = this.stats;
    this.stats = new UnitStats(this.type, b);
    for (const s of this.soldiers) if (s.alive && s.hp >= old.hp) s.hp = this.stats.hp;
    if (this.stamina >= old.staminaMax) this.stamina = this.stats.staminaMax;
    if (this.horseStamina >= old.staminaMax) this.horseStamina = this.stats.staminaMax;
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
    return hp / (this.stats.hp * this.size);
  }

  onSoldierDied(_s: Soldier) {
    this.aliveCount--;
    this.version++;
    this.reformDirty = true;
    const m = CONFIG.morale;
    // 손실률 기준: 기본 인원보다 작은 부대는 1명 손실이 사기에 더 크게 (큰 부대는 작게)
    const k = this.type.unitSize / this.size;
    this.recentLoss += k;
    this.loseMorale(m.perDeath * k * (1 + this.recentLoss * m.recentMul));
    if (this.aliveCount <= 0) Unit.onEvent?.(this, 'destroyed');
  }

  /** 패주 병사가 맵 밖으로 빠져나감 (사망 아님) */
  onSoldierLeft(_s: Soldier) {
    this.aliveCount--;
    this.fled++;
    this.version++;
    this.reformDirty = true;
  }

  // -------------------------------------------------------------------------
  // 사기
  // -------------------------------------------------------------------------

  /** 병과 저항·피로가 반영된 사기 하락 */
  loseMorale(amount: number) {
    if (this.routing || amount <= 0 || !this.alive) return;
    const m = CONFIG.morale;
    const k = (m.resist[this.type.id] ?? 1) * (1 + (1 - this.efficiency) * m.fatigueMul) * (this.highGround > 0 ? 1 - CONFIG.terrain.slope.highGroundMorale : 1);
    this.morale = Math.max(0, this.morale - amount * k * this.moraleLossMul);
  }

  gainMorale(amount: number) {
    if (this.routing || !this.alive) return;
    this.morale = Math.min(this.moraleCap, this.morale + amount);
  }

  // -------------------------------------------------------------------------
  // 은폐 · 매복
  // -------------------------------------------------------------------------

  /** 전투 시각 (Battle.step 이 갱신, 은폐·매복 판정용) */
  static now = 0;

  /**
   * 이 부대가 공격함 (근접 타격·돌격 충돌·화살 발사): 노출 시간 시작.
   * 은폐 중이었거나 은폐가 끝난 지 얼마 안 됐으면(매복 창) 첫 공격에 매복 발동 → 공격 +20% · 상대 사기 급락.
   */
  markAttack(target: Unit | null, melee: boolean) {
    const c = CONFIG.conceal;
    this.exposeT = c.exposeTime;
    if (this.hidden) this.hiddenAt = Unit.now;
    this.hidden = false;
    if (!melee || !target || this.ambushUsed || this.hiddenAt < 0) return;
    if (Unit.now - this.hiddenAt > c.ambush.window) return;
    this.ambushUsed = true;
    this.ambushT = c.ambush.duration;
    target.loseMorale(c.ambush.moraleShock);
    Unit.onAmbush?.(this, target);
  }

  /** 매복 공격 배율 (매복 발동 후 duration 초) */
  get ambushMul() {
    return this.ambushT > 0 ? CONFIG.conceal.ambush.attackMul : 1;
  }

  /** 은폐 판정 결과 반영 (Battle 이 interval 마다 호출) */
  setHidden(h: boolean) {
    if (tutorialMods.noConceal) h = false;
    if (h) {
      if (!this.hidden) {
        this.hiddenSince = Unit.now;
        this.ambushUsed = false;
      }
      this.hiddenAt = Unit.now;
    } else if (this.hidden && Unit.now - this.hiddenSince >= CONFIG.conceal.spotMinHidden) {
      this.spottedAt = Unit.now;
      Unit.onSpotted?.(this);
    }
    this.hidden = h;
  }

  /** 궁병 자동 조준 규칙 (사거리 안 후보 중 고름, null 이면 가장 가까운 적). 전술 교본 장이 잠깐 설정 */
  static rangedPick: ((archer: Unit, inRange: Unit[]) => Unit | null) | null = null;

  /** 매복 발동 알림 (효과음 등) */
  static onAmbush: ((u: Unit, target: Unit) => void) | null = null;
  /** 은폐 부대가 발견됨 */
  static onSpotted: ((u: Unit) => void) | null = null;

  /** 손실 비율만큼 낮아지는 사기 상한 */
  get moraleCap() {
    const lost = (this.size - this.aliveCount - this.fled) / this.size;
    return Math.max(0, 100 - lost * CONFIG.morale.capLoss);
  }

  /** 동요(사기 낮음) 시 공격·방어 배율 */
  get moraleMul() {
    const m = CONFIG.morale;
    return this.morale < m.waverAt ? m.waverEfficiency : 1;
  }

  /** 명령을 받을 수 있는지 (패주 중엔 불가) */
  get commandable() {
    return this.alive && !this.routing;
  }

  private updateMorale(dt: number, world: UnitWorld) {
    const m = CONFIG.morale;
    this.recentLoss *= Math.pow(0.5, dt / m.recentHalfLife);
    if (this.routing) return;
    this.moraleScanT -= dt;
    if (this.moraleScanT <= 0) {
      this.moraleScanT = 0.5;
      this.scanThreats(world);
    }
    const drain = this.positionDrain + this.outnumberDrain + this.tMoraleDrain;
    if (drain > 0) this.loseMorale(drain * dt);
    else if (this.fightingCount === 0 && !world.nearestEnemy(this.center.x, this.center.z, m.calmRadius, this.team))
      this.gainMorale(m.recover * dt);
    // 손실이 쌓이면 사기 상한이 내려가고, 현재 사기도 그쪽으로 끌려 내려감
    if (this.morale > this.moraleCap) this.morale = Math.max(this.moraleCap, this.morale - 6 * dt);
    // 고지 우위: 사기가 조금씩 오름
    if (this.highGround > 0 && drain === 0) this.gainMorale(CONFIG.terrain.slope.highGroundMoraleGain * dt);
    if (this.morale <= 0) this.beginRout();
  }

  /** 지형 효과 집계 (0.5초마다): 병사들이 선 칸 기준 평균 */
  private updateTerrainStats(dt: number, world: UnitWorld) {
    this.terrainT -= dt;
    if (this.terrainT > 0) return;
    this.terrainT = 0.5;
    const sc = CONFIG.terrain.slope;
    const cnt = TERRAIN_COUNT_BUF;
    cnt.fill(0);
    let n = 0, st = 0, rec = 0, mor = 0, def = 0, chg = 0, up = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      s.updateTerrainCell();
      const info = terrainInfo(s.terrain);
      cnt[s.terrain]++;
      st += s.tStamina * (1 + Math.min(sc.upStaminaMax, s.upSlope * sc.upStaminaGain));
      rec += info.recover ?? 1;
      mor += info.moraleDrain ?? 0;
      def += s.tDefense;
      chg += s.chargeMul;
      up += s.upSlope;
      n++;
    }
    if (!n) return;
    let best = 0;
    for (let t = 1; t < cnt.length; t++) if (cnt[t] > cnt[best]) best = t;
    this.terrainType = best;
    this.tStamina = st / n;
    this.tRecover = rec / n;
    this.tMoraleDrain = mor / n;
    this.tDefense = def / n;
    this.tCharge = chg / n;
    this.tUp = up / n;
    // 고지: 가까운 적 부대와 높이 비교
    let near: Unit | null = null;
    let nd = 45;
    for (const e of world.enemyUnits(this.team)) {
      const d = distXZ(e.center, this.center);
      if (d < nd) {
        nd = d;
        near = e;
      }
    }
    const dh = near ? this.center.y - near.center.y : 0;
    this.highGround = dh >= sc.highGroundDiff ? 1 : dh <= -sc.highGroundDiff ? -1 : 0;
    // 은폐 가능: 절반 이상이 숲 칸 (실제 은폐/발견은 Battle.updateConcealment)
    let forest = 0;
    for (let t = 0; t < cnt.length; t++) if (terrainInfo(t).conceal) forest += cnt[t];
    this.inForest = forest >= n * 0.5;
  }

  /** 궁병 사거리: 높은 곳에서 쏘면 +20%, 낮은 곳에서 위로 쏘면 -15% */
  rangeTo(target: Unit | null): number {
    return target ? this.rangeAt(target.center.y) : this.baseRange;
  }

  /** 테크 보정까지 넣은 기본 활 사거리 (높이 차 없음) */
  get baseRange() {
    return (this.type.ranged?.range ?? 0) * this.stats.rangeMul;
  }

  /** 높이 y 에 있는 목표까지의 활 사거리 (고지 +20% / 저지 -15% 포함) — 사거리 표시도 같은 식 */
  rangeAt(y: number): number {
    const sc = CONFIG.terrain.slope;
    const dh = this.center.y - y;
    return this.baseRange * (dh >= sc.highGroundDiff ? 1 + sc.archerHighRange : dh <= -sc.highGroundDiff ? 1 + sc.archerLowRange : 1);
  }

  /** 대형 간격 배율: 목적지 주변 지형(숲·바위지대는 조금 벌어짐) */
  private spacingMulAt(f: Formation): number {
    const cols = Math.min(f.cols, Math.max(1, this.aliveCount));
    const w = (cols - 1) * (this.type.spacingX ?? CONFIG.formation.spacingX);
    const d = formationDepth(this.aliveCount, cols, this.type.spacingZ);
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    terrainMix(f.frontX - fx * d * 0.5, f.frontZ - fz * d * 0.5, Math.max(4, Math.max(w, d) * 0.5), MIX_BUF);
    let m = 0;
    for (let t = 0; t < MIX_BUF.length; t++) m += MIX_BUF[t] * (terrainInfo(t).spacing ?? 1);
    return m || 1;
  }

  /**
   * 우리 병사를 노리는 적의 위치를 대형 기준(정면/측면/후방)으로 분류해 초당 하락량 계산,
   * 근처 수적 열세도 계산.
   */
  private scanThreats(world: UnitWorld) {
    const m = CONFIG.morale;
    const f = this.formation;
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const cols = Math.min(f.cols, this.aliveCount);
    const hw = ((cols - 1) * (f.sx ?? CONFIG.formation.spacingX)) / 2;
    const hd = formationDepth(this.aliveCount, cols, f.sz) / 2;
    let flank = 0;
    let rear = 0;
    for (const e of world.enemyUnits(this.team)) {
      if (e.routing) continue;
      for (const o of e.soldiers) {
        if (!o.alive || !o.target || o.target.unit !== this) continue;
        const rx = o.position.x - this.center.x;
        const rz = o.position.z - this.center.z;
        const lz = rx * fx + rz * fz; // 앞 +
        const lx = rx * fz - rz * fx; // 옆
        const ex = Math.abs(lx) - hw; // 대형 옆으로 벗어난 정도
        if (ex <= 1.5) {
          if (lz < -hd * 0.4) rear++;
        } else if (lz > ex) {
          // 앞쪽 모서리 → 정면
        } else if (-lz - hd > ex) rear++;
        else flank++;
      }
    }
    this.flankAttackers = flank;
    this.rearAttackers = rear;
    this.positionDrain = Math.min(m.positionDrainMax, flank * m.flankDrain + rear * m.rearDrain);
    // 수적 열세 (교전 중이거나 적이 가까울 때만)
    const c = world.countNear(this.center.x, this.center.z, m.localRadius, this.team);
    const ratio = c.enemy / Math.max(1, c.ally);
    this.outnumberDrain = c.enemy > 0 && ratio > m.outnumberedAt ? (ratio - m.outnumberedAt) * m.outnumberedDrain : 0;
  }

  // -------------------------------------------------------------------------
  // 패주
  // -------------------------------------------------------------------------

  private beginRout() {
    if (this.routing || !this.alive) return;
    this.routing = true;
    this.shattered = this.rallies >= CONFIG.rout.maxRallies || this.aliveCount < this.size * CONFIG.rout.minRallyRatio;
    this.morale = 0;
    this.routT = 0;
    this.safeT = 0;
    this.breaking = false;
    this.clearLock();
    this.order = 'move';
    this.attackTarget = null;
    this.engaged = false;
    this.chargeTimer = 0;
    this.running = true;
    this.flankAttackers = this.rearAttackers = 0;
    this.positionDrain = this.outnumberDrain = 0;
    for (const s of this.soldiers) {
      s.target = null;
      s.canAttack = false;
    }
    this.updateTravelSpeeds();
    Unit.onEvent?.(this, this.shattered ? 'shatter' : 'rout');
  }

  private updateRout(dt: number, world: UnitWorld) {
    const r = CONFIG.rout;
    this.routT += dt;
    // 도망 방향: 가까운 적 부대들에게서 멀어지는 쪽 + 자기 진영 쪽
    let dx = 0;
    let dz = this.team === 'blue' ? -0.6 : 0.6;
    for (const e of world.enemyUnits(this.team)) {
      if (e.routing) continue;
      const ox = this.center.x - e.center.x;
      const oz = this.center.z - e.center.z;
      const d2 = ox * ox + oz * oz;
      if (d2 > 80 * 80) continue;
      const w = 30 / Math.max(25, d2);
      dx += ox * w;
      dz += oz * w;
    }
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const edge = MAP_HALF - (this.shattered ? 0 : 4);
    const speed = this.type.walkSpeed * this.runMultiplier * Math.max(0.6, this.efficiency);
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      s.target = null;
      s.canAttack = false;
      const g = s.fleePoint;
      // 병사마다 조금씩 흩어져 도망
      const side = (s.phaseSeed - 0.5) * 0.9;
      g.x = THREE.MathUtils.clamp(s.position.x + (dx - dz * side) * 10, -edge, edge);
      g.z = THREE.MathUtils.clamp(s.position.z + (dz + dx * side) * 10, -edge, edge);
      s.goal = g;
      s.goalFacing = Math.atan2(dx, dz);
      s.goalSpeed = speed * (0.9 + s.phaseSeed * 0.15);
      if (this.shattered && (Math.abs(s.position.x) > MAP_HALF - r.edgeMargin || Math.abs(s.position.z) > MAP_HALF - r.edgeMargin)) s.leave();
    }
    if (this.shattered) return;
    // 재집결: 충분히 도망쳐서 근처에 적이 없으면
    const near = world.nearestEnemy(this.center.x, this.center.z, r.safeRadius, this.team);
    this.safeT = near ? 0 : this.safeT + dt;
    if (this.routT > r.minTime && this.safeT > r.safeTime) this.rally(world);
  }

  private rally(world: UnitWorld) {
    this.routing = false;
    this.rallies++;
    this.morale = Math.min(this.moraleCap, CONFIG.rout.rallyMorale);
    this.running = false;
    // 가장 가까운 적을 바라보며 그 자리에서 진형
    let facing = this.facing;
    let bestD = Infinity;
    for (const e of world.enemyUnits(this.team)) {
      const d = distXZ(e.center, this.center);
      if (d < bestD) {
        bestD = d;
        facing = Math.atan2(e.center.x - this.center.x, e.center.z - this.center.z);
      }
    }
    for (const s of this.soldiers) s.canAttack = true;
    this.orderHold(this.fromCenter(this.center.x, this.center.z, facing));
    Unit.onEvent?.(this, 'rally');
  }


  // -------------------------------------------------------------------------
  // 명령
  // -------------------------------------------------------------------------

  /** 공격 고정(길막/우회) 상태 초기화 */
  private clearLock() {
    this.nav = null;
    this.travel = null;
    this.route = null;
    this.routeT = 0;
    this.moveDest = null;
    this.curWp = null;
    this.standFight = false;
    for (const s of this.soldiers) {
      s.blocker = null;
      s.avoidX = s.avoidZ = 0;
    }
  }

  /** 대기: 지정 진형으로 이동해 자리를 잡는다 (적 무시) */
  orderHold(f: Formation) {
    if (this.routing) return;
    if (this.immobile) {
      Unit.onLocked?.(this);
      return;
    }
    this.breaking = false;
    this.clearLock();
    this.order = 'hold';
    this.attackTarget = null;
    this.engaged = false;
    this.formed = false;
    const prev = this.formation;
    this.setFormation(f);
    this.startTravel(prev);
    if (!this.isCavalry) this.moveDest = this.formation;
  }

  /** 이동: 현재 진형 모양(열 수)을 유지한 채 (cx,cz)로 (cols 를 주면 그 열 수로). 적과 접촉 시 교전 */
  orderMove(cx: number, cz: number, cols?: number) {
    if (this.routing) return;
    if (this.immobile) {
      Unit.onLocked?.(this);
      return;
    }
    const dx = cx - this.center.x;
    const dz = cz - this.center.z;
    const facing = Math.hypot(dx, dz) > 3 ? Math.atan2(dx, dz) : this.facing;
    this.breaking = false;
    this.clearLock();
    this.order = 'move';
    this.attackTarget = null;
    this.engaged = false;
    const prev = this.formation;
    this.setFormation(this.fromCenter(cx, cz, facing, cols ?? this.formation.cols));
    this.startTravel(prev);
    if (!this.isCavalry) this.moveDest = this.formation;
  }

  /** 공격: 대상 부대를 향해 진격 */
  orderAttack(target: Unit) {
    // 숲에 은폐한 적은 공격 대상으로 지정 불가
    if (this.routing || target.team === this.team || !target.alive || target.hidden) return;
    if (this.immobile) {
      Unit.onLocked?.(this);
      return;
    }
    // 기병: 같은 목표를 다시 지정하면 돌격 주기(재정비/쿨다운)를 유지
    if (this.isCavalry && this.order === 'attack' && this.attackTarget === target && !this.standFight) return;
    this.chaseRouted = target.routing;
    this.breaking = false;
    this.clearLock();
    this.order = 'attack';
    this.attackTarget = target;
    this.meleeContact = false;
    this.engaged = false;
    this.attackRetarget = 0;
    this.firePositioned = false;
    this.fireCheckT = 0;
  }

  /** 배치 단계: 지정 진형 슬롯으로 병사들을 즉시 옮김 */
  teleportTo(f: Formation) {
    this.abilityOn = false;
    this.abilityP = 0;
    this.orderHold(f);
    this.travel = null;
    this.moveDest = null;
    this.route = null;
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
    if (this.routing) return;
    if (on && this.testudoOn) return; // 방패 대형 중엔 달리기 불가
    this.running = on;
    this.updateTravelSpeeds();
  }

  get isCavalry() {
    return this.type.cls === 'cavalry';
  }

  // -------------------------------------------------------------------------
  // 특수능력
  // -------------------------------------------------------------------------

  /** 이 병과의 특수능력 (없으면 null → '준비 중') */
  get ability(): 'spearWall' | 'pikeSquare' | 'wedge' | 'testudo' | null {
    return this.type.model === 'heavyShield' ? 'testudo' : this.isPike ? 'pikeSquare' : this.type.cls === 'spear' ? 'spearWall' : this.isCavalry ? 'wedge' : null;
  }

  /** 파이크병 (긴 파이크 · 앞 3열 찌르기 · 근접 밀어내기 · 파이크 방진) */
  /** 이 부대가 기병에게 돌파당한 횟수 (정면 / 측면 / 후방) — 테스트 측정용 */
  readonly brokenFrom = { front: 0, flank: 0, rear: 0 };

  get isPike() {
    return this.type.model === 'pike';
  }

  /** 창 계열 진형 특수능력 설정 (창벽진 / 파이크 방진 — 같은 이름의 값은 같은 뜻) */
  get wallCfg() {
    return this.isPike ? CONFIG.abilities.pikeSquare : CONFIG.abilities.spearWall;
  }

  /** 창벽진 진행도 (창병만) */
  get wallP() {
    return this.type.cls === 'spear' ? this.abilityP : 0;
  }

  /** 방패 대형 진행도 (대방패병만) */
  get testudoP() {
    return this.type.model === 'heavyShield' ? this.abilityP : 0;
  }

  /** 방패 대형이 켜져 있음 (달리기 불가) */
  get testudoOn() {
    return this.type.model === 'heavyShield' && this.abilityOn;
  }

  /** 쐐기대형 진행도 (기병만) */
  get wedgeP() {
    return this.isCavalry ? this.abilityP : 0;
  }

  /** 창벽진이 켜져 있거나 창을 거두는 중 → 이동·방향 전환 불가 */
  get immobile() {
    return this.type.cls === 'spear' && (this.abilityOn || this.abilityP > 0);
  }

  /** 특수능력 켜기/끄기 */
  toggleAbility() {
    if (!this.ability || this.routing || !this.alive) return;
    if (this.ability === 'spearWall' || this.ability === 'pikeSquare') {
      if (!this.abilityOn) {
        // 현재 위치·방향 그대로 간격을 좁힌 대기 진형
        const a = this.wallCfg;
        const f = this.fromCenter(this.center.x, this.center.z, this.facing);
        f.sx = (this.type.spacingX ?? CONFIG.formation.spacingX) * a.spacingMul;
        f.sz = (this.type.spacingZ ?? CONFIG.formation.spacingZ) * a.spacingMul;
        this.abilityOn = false;
        this.abilityP = 0;
        this.orderHold(f);
        this.abilityOn = true;
      } else this.abilityOn = false; // 창을 거둔 뒤(releaseTime) 원래 간격으로
      return;
    }
    if (this.ability === 'testudo') {
      // 방패 대형: 간격을 좁히고 달리기 해제. 이동은 가능 (느리게)
      this.abilityOn = !this.abilityOn;
      const k = this.abilityOn ? CONFIG.abilities.testudo.spacingMul : 1 / CONFIG.abilities.testudo.spacingMul;
      if (this.abilityOn) this.running = false;
      const f = this.formation;
      if (f.sx !== undefined) f.sx *= k;
      if (f.sz !== undefined) f.sz *= k;
      if (this.moveDest && this.moveDest !== f) {
        if (this.moveDest.sx !== undefined) this.moveDest.sx *= k;
        if (this.moveDest.sz !== undefined) this.moveDest.sz *= k;
      }
      this.reassign();
      if (this.order === 'hold') this.formed = false;
      return;
    }
    this.abilityOn = !this.abilityOn;
  }

  private updateAbility(dt: number) {
    const ab = this.ability;
    if (!ab) return;
    if (this.routing) this.abilityOn = false;
    const prev = this.abilityP;
    if (ab === 'spearWall' || ab === 'pikeSquare') {
      const a = this.wallCfg;
      this.abilityP = this.abilityOn ? Math.min(1, this.abilityP + dt / a.setTime) : Math.max(0, this.abilityP - dt / a.releaseTime);
      // 창을 다 거두면 원래 간격으로
      if (prev > 0 && this.abilityP === 0 && !this.routing) {
        const f = this.fromCenter(this.center.x, this.center.z, this.facing);
        this.orderHold(f);
      }
      return;
    }
    if (ab === 'testudo') {
      const a = CONFIG.abilities.testudo;
      this.abilityP = this.abilityOn ? Math.min(1, this.abilityP + dt / a.setTime) : Math.max(0, this.abilityP - dt / a.releaseTime);
      if (Math.abs(this.abilityP - prev) > 0 && (this.abilityP === 0 || this.abilityP === 1)) this.updateTravelSpeeds();
      return;
    }
    const w = CONFIG.abilities.wedge;
    this.abilityP = this.abilityOn ? Math.min(1, this.abilityP + dt / w.formTime) : Math.max(0, this.abilityP - dt / w.formTime);
    // 서 있는 기병 대형도 쐐기 모양을 따라 슬롯 갱신 (이동 중엔 매 프레임 슬롯을 다시 계산함)
    if (this.abilityP !== prev && this.order === 'hold' && !this.travel) {
      this.formation.wedge = this.abilityP;
      computeSlots(this.formation, this.aliveCount, this.slots);
    }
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
    // 방패 대형: 달리기 불가 · 속도 감소 (형성 정도에 비례)
    const tp = this.testudoP;
    const run = (this.running || this.charging) && !this.testudoOn;
    const tk = 1 - (1 - CONFIG.abilities.testudo.speedMul) * Math.max(tp, this.testudoOn ? 1 : 0);
    return this.type.walkSpeed * (run ? this.runMultiplier : 1) * k * tk;
  }

  get runMultiplier() {
    // 쐐기대형: 돌진(돌격·돌파) 속도 증가
    const w = this.isCavalry && (this.charging || this.breaking) ? 1 + CONFIG.abilities.wedge.chargeSpeed * this.wedgeP : 1;
    return (this.type.runMultiplier ?? CONFIG.movement.runMultiplier) * w;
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
    if (isMoving) d -= (running ? c.runDrain : c.walkDrain) * w * (1 + (CONFIG.abilities.testudo.moveDrainMul - 1) * this.testudoP);
    const st0 = this.stats;
    d *= this.tStamina * tutorialMods.staminaDrain * st0.staminaDrainMul; // 지형·오르막 배율 (튜토리얼 배율은 평소 1) × 테크
    // 회복: 숲 그늘에서 쉬면 +20%, 습지·여울 안에서는 -50%
    const tr = this.tRecover > 1 ? (isMoving || combat ? 1 : this.tRecover) : this.tRecover;
    const recov = (running ? c.recoverRunningRatio : isMoving ? c.recoverMovingRatio : 1) * tr;
    if (!combat) d += c.recoverIdle * recov * tutorialMods.staminaRecover * st0.staminaRecoverMul;
    this.stamina = THREE.MathUtils.clamp(this.stamina + d * dt, 0, st0.staminaMax);

    if (this.isCavalry) {
      const h = c.horse;
      let hd = 0;
      if (combat) hd -= h.combatDrain;
      if (isMoving) hd -= running ? h.runDrain : h.walkDrain;
      hd *= this.tStamina * st0.staminaDrainMul;
      if (!combat) hd += h.recoverIdle * recov * st0.staminaRecoverMul;
      this.horseStamina = THREE.MathUtils.clamp(this.horseStamina + hd * dt, 0, st0.staminaMax);
    }
    if (tutorialMods.noStamina) this.stamina = this.horseStamina = st0.staminaMax;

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
    // 숲·바위지대에선 대형 간격이 자동으로 조금 벌어짐
    const sp0 = f.sx === undefined;
    const sp = sp0 ? this.spacingMulAt(f) : 1;
    if (f.sx === undefined) f.sx = (this.type.spacingX ?? CONFIG.formation.spacingX) * sp;
    if (f.sz === undefined) f.sz = (this.type.spacingZ ?? CONFIG.formation.spacingZ) * sp;
    if (this.isCavalry) f.wedge = this.abilityP;
    if (this.testudoOn && sp0) {
      f.sx = f.sx! * CONFIG.abilities.testudo.spacingMul;
      f.sz = f.sz! * CONFIG.abilities.testudo.spacingMul;
    }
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
    this.updateAbility(dt);
    if (this.exposeT > 0) this.exposeT -= dt;
    if (this.ambushT > 0) this.ambushT -= dt;
    // 근접전이 계속된 시간 (창벽: 오래 싸운 진형은 흐트러져 효과 절반)
    this.meleeT = this.engaged || this.fightingCount > 0 ? this.meleeT + dt : 0;
    if (dt > 0) {
      if (Number.isNaN(this.prevCX)) {
        this.prevCX = this.center.x;
        this.prevCZ = this.center.z;
      }
      const k = Math.min(1, dt * 3);
      this.vel.x += ((this.center.x - this.prevCX) / dt - this.vel.x) * k;
      this.vel.z += ((this.center.z - this.prevCZ) / dt - this.vel.z) * k;
      this.prevCX = this.center.x;
      this.prevCZ = this.center.z;
    }
    for (const s of this.soldiers) s.goalVel = null;
    if (!this.nav) this.breakCooldown = Math.max(0, this.breakCooldown - dt);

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
    this.updateTerrainStats(dt, world);
    this.updateStamina(dt);
    this.updateMorale(dt, world);
    if (this.routing) {
      this.updateRout(dt, world);
      return;
    }

    // 기병 공격 명령: 곡선 돌격 → 돌파 → 크게 돌아 재정비 → 쿨다운 후 재돌격 (반복)
    if (this.isCavalry && this.order === 'attack' && !this.standFight) {
      const tgt = this.attackTarget;
      if (tgt && tgt.alive && !tgt.hidden && !(tgt.routing && !this.chaseRouted)) {
        this.updateCavalryCharge(dt, world, tgt);
        return;
      }
      this.breaking = false;
      this.nav = null;
    }
    // 기병 이동: 느슨한 대형 + 큰 방향 전환은 개별 회전
    if (this.travel && this.isCavalry && (this.order === 'move' || this.order === 'hold') && !this.engaged) {
      if (this.updateCavalryTravel(dt, world)) return;
    }
    if (this.moveDest && !this.isCavalry && (this.order === 'move' || this.order === 'hold') && !this.engaged) this.updateRouteMove(dt);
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
  /** 쇠뇌: 아군 부대가 사선을 막아 쏘지 못하고 기다리는 중 */
  lofBlocked = false;

  private updateRanged(dt: number, world: UnitWorld) {
    this.fireCheckT -= dt;
    if (this.fireCheckT <= 0) {
      this.fireCheckT = 0.5;
      const range = this.rangeTo(this.attackTarget);
      const busy = this.fightingCount > this.aliveCount * 0.25;
      let best: Unit | null = null;
      if (!busy && this.ammoLeft > 0 && (this.order !== 'hold' || this.formed)) {
        const tgt = this.attackTarget;
        if (this.order === 'attack' && tgt && tgt.alive && !tgt.hidden && distXZ(tgt.center, this.center) <= range) best = tgt;
        else {
          let bestD = range;
          const inRange: Unit[] = [];
          for (const e of world.enemyUnits(this.team)) {
            if (e.hidden) continue; // 숲에 숨은 부대는 멀리서 안 보임
            const d = distXZ(e.center, this.center) * (this.rangeTo(e) > 0 ? this.type.ranged!.range / this.rangeTo(e) : 1);
            if (d <= range) inRange.push(e);
            if (d <= bestD) {
              bestD = d;
              best = e;
            }
          }
          // 쇠뇌병: 사선이 열린 적 우선, 아군과 붙어 싸우는 적은 마지막 (그 안에서 가까운 순)
          if (this.type.ranged!.direct && inRange.length) {
            let bs = Infinity;
            for (const e of inRange) {
              const sc = distXZ(e.center, this.center) + (world.unitLineOfFire(this, e) !== 0 ? 1000 : 0) + (e.fightingCount > 0 ? 500 : 0);
              if (sc < bs) {
                bs = sc;
                best = e;
              }
            }
          }
          // 장별 자동 조준 규칙 (전술 교본 등) — 없으면 가장 가까운 적
          else if (Unit.rangedPick && inRange.length) best = Unit.rangedPick(this, inRange) ?? best;
        }
      }
      this.fireUnit = best;
      // 쇠뇌: 장전된 병사 중 절반 이상이 아군 때문에 못 쏘면 '사선 막힘' (깃발 아이콘)
      if (this.type.ranged!.direct) {
        let ready = 0;
        let blocked = 0;
        if (best)
          for (const s of this.soldiers)
            if (s.alive && s.weapon === 'bow' && s.xbLoaded) {
              ready++;
              if (s.lof === 3) blocked++;
            }
        this.lofBlocked = ready > 0 && blocked >= Math.max(1, ready * 0.5);
        if (!best) for (const s of this.soldiers) s.lof = 0;
      }
    }
    for (const s of this.soldiers) if (s.alive) s.shootUnit = this.fireUnit;
  }

  private updateAttackOrder(dt: number) {
    const tgt = this.attackTarget;
    if (!tgt || !tgt.alive || tgt.hidden || (tgt.routing && !this.chaseRouted)) {
      // 목표 전멸/패주/숲으로 숨음 → 현재 자리에서 대기 (패주 중인 부대를 직접 지정했으면 추격)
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
      const range = this.rangeTo(tgt);
      if (d <= range * (this.firePositioned ? 1.05 : 0.9)) {
        if (!this.firePositioned) {
          this.firePositioned = true;
          this.setFormation(this.fromCenter(this.center.x, this.center.z, facing));
        }
        return;
      }
      this.firePositioned = false;
      const wpA = this.routeTo(tgt.center.x, tgt.center.z, 0.5, false);
      if (wpA) {
        this.setFormation(this.fromCenter(wpA.x, wpA.z, Math.atan2(wpA.x - this.center.x, wpA.z - this.center.z)));
        return;
      }
      const stand = range * 0.8;
      this.setFormation(
        this.fromCenter(tgt.center.x - (dx / d) * stand, tgt.center.z - (dz / d) * stand, facing),
      );
      return;
    }
    // 지형 때문에 돌아가야 하면 웨이포인트로
    if (d > CONFIG.pathfind.directRange) {
      const wp = this.routeTo(tgt.center.x, tgt.center.z, 0.5, false);
      if (wp) {
        this.setFormation(this.fromCenter(wp.x, wp.z, Math.atan2(wp.x - this.center.x, wp.z - this.center.z)));
        return;
      }
    } else this.route = null;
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
    // 파이크병: 사거리가 길어 앞 3열이 자리에서 그대로 찌름
    const extra = this.isPike ? this.type.reach : this.type.weapon === 'spear' ? CONFIG.combat.spearSecondRankReach : 0;
    // 적과 맞붙은 상태면 뒷줄도 앞으로 나와 싸움 (앞줄만 싸우면 몰려드는 공격자에게 일방적으로 밀림)
    // 파이크병은 대열을 지킴 (뒤로 빠져나가 싸우지 않음)
    let contact = false;
    for (const s of this.soldiers) if (s.alive && s.target) contact = true;
    const more = contact && !this.isPike ? CONFIG.combat.holdContactExtra : 0;
    // 튜토리얼 스크립트: 가만히 서서 싸우지 않는 적
    const holdEngageRadius = this.passive ? 0 : CONFIG.combat.holdEngageRadius + extra + more;
    const holdLeash = CONFIG.combat.holdLeash + extra + more;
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
    // 앞줄이 실제로 맞붙기 전엔 가까운 적만 노림 → 진형을 유지한 채 전진
    // (멀리서부터 각자 목표를 골라 대각선으로 흩어지면 접촉 10m 전부터 대열이 무너지며 엉거주춤)
    const searchR = this.meleeContact ? engageSearchRadius : CONFIG.combat.lockApproachRadius;
    let contact = false;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      s.canAttack = true;
      const t = s.target;
      const atTarget = !!t && t.alive && t.unit === tgt && distXZ(t.position, s.position) < s.reachTo(t) + 0.8;
      if (atTarget) contact = true;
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
        const e = world.findTarget(s, s.position.x, s.position.z, searchR, tgt);
        if (e && e !== s.target && (!s.target || world.targetScore(s, e) < world.targetScore(s, s.target) - 0.8)) s.target = e;
      }
      if (s.target) {
        fighting++;
        s.goal = null;
        s.goalSpeed = this.moveSpeed;
      } else if (this.engaged) {
        // 이미 싸우는 동료 바로 뒤(가까이)에 있을 때만 받쳐 서고, 아직 멀면 하던 대로 자기 자리로 전진
        // (첫 접촉 순간 전원이 한 명의 뒤로 몰려들며 옆·뒤로 도는 '엉거주춤' 방지)
        this.supportGoal(s, CONFIG.combat.supportRange);
      }
      else {
        s.goal = this.slots[s.slotIndex];
        s.goalFacing = this.formation.facing;
      }
    }
    this.engaged = fighting > 0;
    this.meleeContact = contact;
  }

  // -------------------------------------------------------------------------
  // 기병 돌파
  // -------------------------------------------------------------------------

  /** approach: 접근·돌격 / break: 돌파 중(직진) / reform: 돌파 후 반원을 그리며 재정비 */
  get navMode(): NavMode {
    return this.nav?.mode ?? 'approach';
  }

  /** 빠르게 부딪힌 기병: 멈추지 않고 enemy 진형을 뚫고 반대편으로 (진행 방향 그대로 직진) */
  beginBreakthrough(enemy: Unit) {
    const n = this.nav;
    if (this.breaking || !this.isCavalry || !enemy.alive || this.breakCooldown > 0 || !n) return;
    // 돌진력이 약한 지형(숲·습지·여울·바위)에선 돌파 불가 — 우리 기병이 서 있거나 적이 서 있는 곳 모두
    const minC = CONFIG.terrain.breakthroughMinCharge;
    if (this.tCharge < minC || terrainInfo(enemy.terrainType).charge < minC) return;
    const ef = enemy.formation;
    n.mode = 'break';
    n.breakT = 0;
    n.ex = enemy.center.x;
    n.ez = enemy.center.z;
    n.dx = Math.sin(n.heading);
    n.dz = Math.cos(n.heading);
    n.edepth = Math.max(formationDepth(enemy.aliveCount, Math.min(ef.cols, enemy.aliveCount), ef.sz), (ef.cols - 1) * (ef.sx ?? 1.2) * 0.3);
    n.omega = 0;
    this.breaking = true;
    this.breakthroughs++;
    // 돌파 1회마다 말 스태미나 추가 소모 (무한 돌격 방지)
    this.drainHorse(CONFIG.stamina.horse.breakthrough);
    this.stallT = 0;
    for (const s of this.soldiers) s.target = null;
  }

  /** 창벽 등에 막힘 (Charge 에서 호출): 돌파 실패 → 적 진형 앞에서 멈춤 = 스탠딩 파이트 */
  stopBreakthrough() {
    if (this.breaking) this.enterStandFight();
  }

  /** 스탠딩 파이트: 돌격 반복을 멈추고 제자리 근접전 (목표 고정 공격) */
  private enterStandFight() {
    this.breaking = false;
    this.nav = null;
    this.standFight = true;
    this.chargeTimer = 0;
    this.engaged = false;
    this.attackRetarget = 0;
    this.updateTravelSpeeds();
  }

  /** 이 속도에서의 최대 회전 속도 (rad/s): 반경 0 이면 제자리 회전 */
  private maxOmega(v: number) {
    const r = cavTurnRadius(v, this.type.walkSpeed, this.type.walkSpeed * this.runMultiplier);
    return r <= 0 ? CONFIG.cavalry.turnRate : Math.min(CONFIG.cavalry.turnRate, v / r);
  }

  /**
   * 앵커 기동 1스텝 (실제 갱신·경로 예측 공용, unit 상태는 바꾸지 않음).
   *  approach: 예측 목표로 부드럽게 조향. 방향 변화가 bigTurnAngle 을 넘으면 '개별 회전'(wheel).
   *  break:    직진. 적 진형 뒤로 빠지면 reform(exit).
   *  reform:   exit(통과 후 exitRun 만큼 직진) → 개별 회전으로 적을 향함 → hold(쿨다운이 남았으면 거리 두고 대기)
   *            → 쿨다운 끝나면 approach.
   *  wheel:    앵커가 현재 대형 중심에서 새 방향으로 바로 바뀌고 멈춤 → 기병이 각자 감속·회전해 새 슬롯으로 →
   *            방향을 다 튼 비율(aligned)이 regroupRatio 이상이면 가속 시작.
   */
  private navStep(n: NavState, tgt: Unit, dt: number, speedMul = 1, aligned = 1, contact = false) {
    const nc = CONFIG.cavalryNav;
    const b = CONFIG.breakthrough;
    const walk = this.type.walkSpeed;
    const vmax = walk * this.runMultiplier;
    const eff = this.horseEfficiency;
    n.cd = Math.max(0, n.cd - dt);

    // 목표 예측 위치
    const rx = tgt.center.x - n.x;
    const rz = tgt.center.z - n.z;
    const dist = Math.hypot(rx, rz);
    const lead = Math.min(nc.leadMax, dist / Math.max(2, n.speed));
    let px = tgt.center.x + tgt.vel.x * lead;
    let pz = tgt.center.z + tgt.vel.z * lead;
    if (n.wpOn && n.mode === 'approach') {
      px = n.wpx;
      pz = n.wpz;
    }
    const want = Math.atan2(px - n.x, pz - n.z);
    let diff = want - n.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));

    let targetSpeed = 0;
    let cmd = 0;
    const maxW = this.maxOmega(Math.max(n.speed, 0.01));
    const steerTo = (d: number) => THREE.MathUtils.clamp(d * nc.steerGain, -maxW, maxW);
    const lim = MAP_HALF - nc.edgeMargin;
    // 개별 회전 시작: 새 방향의 대형을 지금 대형 중심에 놓고 앵커는 멈춤
    const beginWheel = (h: number) => {
      const gx = Math.sin(h);
      const gz = Math.cos(h);
      n.heading = h;
      n.x = THREE.MathUtils.clamp(n.cx + gx * n.depth * 0.5, -lim, lim);
      n.z = THREE.MathUtils.clamp(n.cz + gz * n.depth * 0.5, -lim, lim);
      n.speed = 0;
      n.omega = 0;
      n.wheel = true;
      n.wheelT = 0;
      diff = 0;
    };
    // 통과 방향 기준 (지금) 적 진형 중심에서 우리 대형 중심이 얼마나 지나왔나 — 적이 따라오면 더 달림
    const relPast = (n.cx - tgt.center.x) * n.dx + (n.cz - tgt.center.z) * n.dz;

    if (n.wheel) {
      // 기병들이 각자 도는 중: 앵커는 대기, 다 돈 비율이 차면 출발
      n.wheelT += dt;
      if ((n.wheelT > 0.4 && aligned >= nc.regroupRatio) || n.wheelT > nc.regroupMaxTime) n.wheel = false;
      // 도는 중 적이 들이닥침: 접근 중이면 근접전, 재정비 중이면 다시 빠져나감
      if (contact && n.wheelT > 0.3) {
        n.wheel = false;
        if (n.mode === 'reform') {
          n.phase = 'exit';
          n.exitT = 0;
          n.dx = Math.sin(n.heading);
          n.dz = Math.cos(n.heading);
        } else n.wantStand = true;
      }
    } else if (n.mode === 'break') {
      n.breakT += dt;
      targetSpeed = vmax * eff;
      if ((n.breakT > 0.5 && relPast > n.edepth / 2 + n.depth * 0.5 + 3) || n.breakT > b.maxTime) {
        n.mode = 'reform';
        n.phase = 'exit';
        n.exitT = 0;
        n.cd = b.cooldown;
      }
    } else if (n.mode === 'reform') {
      targetSpeed = walk * b.reformSpeed * eff;
      if (n.phase === 'exit') {
        // 진형을 통과한 뒤 exitRun 만큼만 직진 → 각자 감속하며 적 쪽으로 회전.
        // 적과 붙어 있으면 돌지 않고 계속 빠져나감 (적에게 둘러싸인 채 도는 것 방지)
        n.exitT += dt;
        if (contact) targetSpeed = vmax * eff;
        else if (relPast > n.edepth / 2 + n.depth / 2 + b.exitRun || n.exitT > b.exitMaxTime) {
          n.phase = 'hold';
          beginWheel(want);
        }
      } else if (contact) {
        // 재정비 중 적이 따라붙음: 기다리지 않고 바로 맞받아 돌격 (붙은 채면 근접전으로 이어짐)
        n.mode = 'approach';
      } else if (Math.abs(diff) > nc.bigTurnAngle) beginWheel(want);
      else {
        cmd = steerTo(diff);
        // 쿨다운이 남았으면 적과 거리를 두고 대기
        if (n.cd > 0 && dist < b.reformHoldDistance) targetSpeed = 0;
        if (n.cd <= 0) n.mode = 'approach';
      }
    } else {
      // 접근: 돌격 거리 안이면 전속력, 밖이면 처음부터 구보(달리기 켜면 전속력)
      const run = dist < CONFIG.cavalry.chargeDistance || this.running;
      targetSpeed = (run ? vmax : walk * CONFIG.cavalry.approachCanter) * eff;
      if (Math.abs(diff) > nc.bigTurnAngle) {
        // 적과 붙은 채로 목표가 옆·뒤 → 도는 대신 그 자리 근접전
        if (contact) n.wantStand = true;
        else beginWheel(want);
      } else cmd = steerTo(diff); // 작은 방향 변화는 멈추지 않고 부드럽게
    }

    // 맵 경계: 앞쪽 예상 지점이 경계 여유를 넘으면 맵 안쪽으로 조향 + 감속
    if (!n.wheel) {
      const look = cavTurnRadius(n.speed, walk, vmax) * 2 + 4;
      const lx = n.x + Math.sin(n.heading) * look;
      const lz = n.z + Math.cos(n.heading) * look;
      if (Math.abs(lx) > lim || Math.abs(lz) > lim) {
        let cd = Math.atan2(-n.x, -n.z) - n.heading;
        cd = Math.atan2(Math.sin(cd), Math.cos(cd));
        cmd = (cd >= 0 ? 1 : -1) * maxW;
        targetSpeed = Math.min(targetSpeed, walk);
      }
    }

    targetSpeed *= speedMul;
    n.omega += (cmd - n.omega) * Math.min(1, dt * nc.steerSmooth);
    const acc = targetSpeed > n.speed ? nc.accel : nc.decel;
    n.speed += THREE.MathUtils.clamp(targetSpeed - n.speed, -acc * dt, acc * dt);
    n.heading += n.omega * dt;
    const edge = MAP_HALF - 3;
    n.x = THREE.MathUtils.clamp(n.x + Math.sin(n.heading) * n.speed * dt, -edge, edge);
    n.z = THREE.MathUtils.clamp(n.z + Math.cos(n.heading) * n.speed * dt, -edge, edge);
    // (예측용) 대형 중심 ≈ 앵커 뒤 depth/2
    n.cx = n.x - Math.sin(n.heading) * n.depth * 0.5;
    n.cz = n.z - Math.cos(n.heading) * n.depth * 0.5;
  }

  /** 디버그: 앞으로 seconds 초 동안 앵커의 예정 경로 (x,z 쌍) */
  predictNavPath(out: number[], seconds = 6, dt = 0.1): number[] {
    out.length = 0;
    const tgt = this.attackTarget;
    if (!this.nav || !tgt || !tgt.alive) return out;
    const sim: NavState = { ...this.nav };
    out.push(sim.x, sim.z);
    for (let t = 0; t < seconds; t += dt) {
      this.navStep(sim, tgt, dt, 1, sim.wheelT > 1.8 ? 1 : 0);
      out.push(sim.x, sim.z);
    }
    return out;
  }

  /**
   * 기병 돌격 기동. 앵커(대형 앞줄 중앙)가 슬롯 목표점을 정하고,
   * 병사들은 슬롯을 느슨하게 따라감 (큰 방향 전환은 각자 감속 → 개별 회전 → 재집결).
   */
  private updateCavalryCharge(dt: number, world: UnitWorld, tgt: Unit) {
    const b = CONFIG.breakthrough;
    // 스탠딩 파이트 조건 ②: 스태미나 '숨이참' 이하
    if (Math.min(this.stamina, this.horseStamina) < 40) {
      this.enterStandFight();
      return;
    }
    const depth = formationDepth(this.aliveCount, Math.min(this.formation.cols, this.aliveCount), this.type.spacingZ);
    if (!this.nav) {
      let sp = 0;
      for (const s of this.soldiers) if (s.alive) sp += s.speed;
      this.nav = {
        x: this.center.x + Math.sin(this.facing) * depth * 0.5,
        z: this.center.z + Math.cos(this.facing) * depth * 0.5,
        heading: this.facing,
        speed: sp / Math.max(1, this.aliveCount),
        omega: 0,
        mode: 'approach',
        phase: 'exit',
        wheel: false,
        wheelT: 0,
        exitT: 0,
        wantStand: false,
        wpOn: false,
        wpx: 0,
        wpz: 0,
        cx: this.center.x,
        cz: this.center.z,
        cd: this.breakCooldown,
        breakT: 0,
        ex: 0,
        ez: 0,
        dx: 0,
        dz: 1,
        edepth: 0,
        depth,
      };
    }
    const n = this.nav;
    n.depth = depth;
    n.cd = this.breakCooldown;
    n.cx = this.center.x;
    n.cz = this.center.z;
    this.engaged = false;

    // 뒤처진 기병이 많으면 앵커가 속도를 늦춰 대형 유지
    const fx = Math.sin(n.heading);
    const fz = Math.cos(n.heading);
    let lag = 0;
    let cnt = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = this.slots[s.slotIndex];
      if (!p) continue;
      lag += (p.x - s.position.x) * fx + (p.z - s.position.z) * fz;
      cnt++;
    }
    lag /= Math.max(1, cnt);
    const lagMul = lag > 2 ? THREE.MathUtils.clamp(1 - (lag - 2) / 6, 0.45, 1) : 1;

    // 접근 중 지형 우회 (멀리 있을 때만)
    n.wpOn = false;
    if (n.mode === 'approach' && !n.wheel && Math.hypot(tgt.center.x - n.x, tgt.center.z - n.z) > CONFIG.pathfind.directRange) {
      const wp = this.routeTo(tgt.center.x, tgt.center.z, dt, false, n.x, n.z);
      if (wp) {
        n.wpOn = true;
        n.wpx = wp.x;
        n.wpz = wp.z;
      }
    }
    const wasBreaking = n.mode === 'break';
    // 방향을 다 튼(개별 회전 중이 아닌) 기병 비율
    let turned = 0;
    for (const s of this.soldiers) if (s.alive && s.cavState === 0) turned++;
    const aligned = turned / Math.max(1, this.aliveCount);
    // 적과 접촉 중인가 (대형 중심 근처 적 병사 수)
    const contact = world.countNear(this.center.x, this.center.z, Math.max(8, depth * 0.6 + 4), this.team).enemy >= 3;
    this.navStep(n, tgt, dt, n.wheel ? 1 : lagMul, n.wheel ? aligned : 1, contact);
    if (n.wantStand) {
      this.enterStandFight();
      return;
    }
    this.breakCooldown = n.cd;
    if (wasBreaking && n.mode !== 'break') this.breaking = false;
    this.chargeTimer = n.speed > this.type.walkSpeed * 1.5 ? CONFIG.cavalry.chargeSustain : 0;

    // 슬롯 = 앵커 기준 강체 대형 (재배정 없이 위치만 갱신)
    const f: Formation = { frontX: n.x, frontZ: n.z, facing: n.heading, cols: this.formation.cols, sx: this.type.spacingX, sz: this.type.spacingZ, wedge: this.wedgeP };
    this.formation = f;
    if (this.reformDirty) this.reassign();
    else computeSlots(f, this.aliveCount, this.slots);

    // 병사: 슬롯의 속도(전진 + 회전) 를 그대로 따라가며 위치 오차 보정
    const hx = Math.sin(n.heading);
    const hz = Math.cos(n.heading);
    let stalled = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = this.slots[s.slotIndex];
      s.target = null;
      s.canAttack = false;
      s.goal = p;
      s.goalFacing = n.heading;
      const ox = p.x - n.x;
      const oz = p.z - n.z;
      const gv = s.navVel;
      gv.x = hx * n.speed + n.omega * oz;
      gv.z = hz * n.speed - n.omega * ox;
      s.goalVel = gv;
      s.goalSpeed = Math.max(this.moveSpeed, n.speed) * 1.15;
      if (s.speed < s.maxSpeed * b.stallRatio) stalled++;
    }

    // 스탠딩 파이트 조건 ①: 돌파 중(또는 돌격 충돌 후) 속도가 떨어져 적 진형 안에서 멈춤
    const inside = world.countNear(this.center.x, this.center.z, 7, this.team).enemy >= 4;
    if (inside && stalled > this.aliveCount * 0.5 && n.mode !== 'reform' && !n.wheel) {
      this.stallT += dt;
      if (this.stallT > b.stallTime) this.enterStandFight();
    } else this.stallT = 0;
  }

  /**
   * 목표 지점까지 지형 경로. 직선이 충분하면 null(직진), 아니면 지금 향할 웨이포인트.
   * blockedOnly: 대기 명령 — 이동 불가 칸에 막힐 때만 우회 (느린 지형은 직선 우선)
   */
  private routeTo(tx: number, tz: number, dt: number, blockedOnly: boolean, fx = this.center.x, fz = this.center.z): { x: number; z: number } | null {
    const pc = CONFIG.pathfind;
    this.routeT -= dt;
    const r = this.route;
    if (!r || this.routeT <= 0 || Math.hypot(tx - r.tx, tz - r.tz) > pc.replanMove) {
      this.routeT = pc.replanInterval * (0.8 + Math.random() * 0.4);
      const cav = this.isCavalry;
      const need = blockedOnly ? needsPath(fx, fz, tx, tz, cav, true) : needsPath(fx, fz, tx, tz, cav);
      const pts = need ? findPath(fx, fz, tx, tz, cav) : null;
      this.route = pts && pts.length > 2 ? { pts, i: 0, tx, tz } : null;
    }
    const rt = this.route;
    if (!rt) return null;
    const n = rt.pts.length / 2;
    while (rt.i < n - 1 && Math.hypot(rt.pts[rt.i * 2] - fx, rt.pts[rt.i * 2 + 1] - fz) < pc.waypointReach) rt.i++;
    if (rt.i >= n - 1) {
      this.route = null;
      return null;
    }
    return { x: rt.pts[rt.i * 2], z: rt.pts[rt.i * 2 + 1] };
  }

  /** 보병 이동·대기: 지형 때문에 돌아가야 하면 웨이포인트마다 진형을 옮겨가며 이동 */
  private updateRouteMove(dt: number) {
    const dest = this.moveDest!;
    const c = formationCenter(dest, Math.max(1, this.aliveCount));
    const wp = this.routeTo(c.x, c.z, dt, this.order === 'hold');
    if (wp) {
      if (!this.curWp || Math.hypot(wp.x - this.curWp.x, wp.z - this.curWp.z) > 1) {
        this.curWp = wp;
        const facing = Math.atan2(wp.x - this.center.x, wp.z - this.center.z);
        this.formed = false;
        this.setFormation(this.fromCenter(wp.x, wp.z, facing, dest.cols));
      }
      return;
    }
    if (this.curWp) {
      this.curWp = null;
      this.formed = false;
      this.formation = dest;
      this.reassign();
    }
    // 직진으로 충분해졌거나 처음부터 직선 → 경로 관리 끝 (도착 전 재계산을 위해 잠깐 유지)
    if (Math.hypot(c.x - this.center.x, c.z - this.center.z) < 8) this.moveDest = null;
  }

  /** 기병 이동 시작: 이전 진형(prev) 앞줄 중앙에서 출발하는 앵커. 가까운 재배치는 바로 슬롯으로 */
  private startTravel(prev: Formation) {
    if (!this.isCavalry || this.aliveCount === 0) {
      this.travel = null;
      return;
    }
    const dest: Formation = { ...this.formation };
    const old = this.travel;
    if (old) {
      // 이동 중 새 명령: 지금 앵커 상태를 이어서
      old.dest = dest;
      old.done = false;
      return;
    }
    const depth = formationDepth(this.aliveCount, Math.min(dest.cols, this.aliveCount), this.type.spacingZ);
    const x = this.center.x + Math.sin(prev.facing) * depth * 0.5;
    const z = this.center.z + Math.cos(prev.facing) * depth * 0.5;
    let da = dest.facing - prev.facing;
    da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
    if (Math.hypot(dest.frontX - x, dest.frontZ - z) < 5 && da < CONFIG.cavalryNav.bigTurnAngle) {
      this.travel = null;
      return;
    }
    let sp = 0;
    for (const s of this.soldiers) if (s.alive) sp += s.speed;
    this.travel = { x, z, heading: prev.facing, speed: sp / Math.max(1, this.aliveCount), omega: 0, wheel: false, wheelT: 0, dest, done: false };
  }

  /**
   * 기병 이동 1프레임. 앵커가 목적지로 부드럽게 조향하며 가고(30° 넘는 방향 전환은 개별 회전),
   * 도착하면 최종 방향으로 개별 회전 후 목적지 진형으로 넘김. false 면 기존 로직으로.
   */
  private updateCavalryTravel(dt: number, world: UnitWorld): boolean {
    const t = this.travel!;
    const nc = CONFIG.cavalryNav;
    const dest = t.dest;
    const depth = formationDepth(this.aliveCount, Math.min(dest.cols, this.aliveCount), this.type.spacingZ);
    const lim = MAP_HALF - nc.edgeMargin;

    // 이동 명령: 적과 접촉하면 교전 (기존 로직)
    if (this.order === 'move') {
      for (const s of this.soldiers) {
        if (!s.alive) continue;
        s.retargetTimer -= dt;
        if (s.retargetTimer > 0) continue;
        s.retargetTimer = 0.25;
        if (world.nearestEnemy(s.position.x, s.position.z, CONFIG.combat.contactRadius, this.team)) {
          this.finishTravel();
          return false;
        }
      }
    }

    let turned = 0;
    for (const s of this.soldiers) if (s.alive && s.cavState === 0) turned++;
    const aligned = turned / Math.max(1, this.aliveCount);
    const beginWheel = (h: number, ax: number, az: number) => {
      t.heading = h;
      t.x = THREE.MathUtils.clamp(ax, -lim, lim);
      t.z = THREE.MathUtils.clamp(az, -lim, lim);
      t.speed = 0;
      t.omega = 0;
      t.wheel = true;
      t.wheelT = 0;
    };

    // 지형 때문에 돌아가야 하면 웨이포인트를 향함
    const dc = formationCenter(dest, Math.max(1, this.aliveCount));
    const wp = t.wheel ? null : this.routeTo(dc.x, dc.z, dt, this.order === 'hold', t.x, t.z);
    const dx = (wp ? wp.x : dest.frontX) - t.x;
    const dz = (wp ? wp.z : dest.frontZ) - t.z;
    const dist = Math.hypot(dx, dz);
    let targetSpeed = 0;
    let cmd = 0;
    if (t.wheel) {
      t.wheelT += dt;
      if ((t.wheelT > 0.4 && aligned >= nc.regroupRatio) || t.wheelT > nc.regroupMaxTime) t.wheel = false;
    } else if (!wp && dist < 1.5) {
      // 도착: 최종 방향이 다르면 그 자리에서 개별 회전, 같으면 끝
      let fd = dest.facing - t.heading;
      fd = Math.atan2(Math.sin(fd), Math.cos(fd));
      if (Math.abs(fd) > nc.bigTurnAngle) beginWheel(dest.facing, dest.frontX, dest.frontZ);
      else {
        this.finishTravel();
        return false;
      }
    } else {
      let diff = Math.atan2(dx, dz) - t.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) > nc.bigTurnAngle) {
        // 큰 방향 전환: 지금 대형 자리에서 새 방향으로 개별 회전
        const h = t.heading + diff;
        beginWheel(h, this.center.x + Math.sin(h) * depth * 0.5, this.center.z + Math.cos(h) * depth * 0.5);
      } else {
        const maxW = this.maxOmega(Math.max(t.speed, 0.01));
        cmd = THREE.MathUtils.clamp(diff * nc.steerGain, -maxW, maxW);
        // 도착 전에 감속 (웨이포인트는 지나쳐 감)
        targetSpeed = wp ? this.moveSpeed : Math.min(this.moveSpeed, Math.sqrt(2 * nc.decel * dist) * 0.8 + 0.3);
      }
    }
    t.omega += (cmd - t.omega) * Math.min(1, dt * nc.steerSmooth);
    const acc = targetSpeed > t.speed ? nc.accel : nc.decel;
    t.speed += THREE.MathUtils.clamp(targetSpeed - t.speed, -acc * dt, acc * dt);
    t.heading += t.omega * dt;
    const edge = MAP_HALF - 3;
    t.x = THREE.MathUtils.clamp(t.x + Math.sin(t.heading) * t.speed * dt, -edge, edge);
    t.z = THREE.MathUtils.clamp(t.z + Math.cos(t.heading) * t.speed * dt, -edge, edge);

    // 움직이는 진형 슬롯 (목적지 진형과 같은 열 수)
    const f: Formation = { frontX: t.x, frontZ: t.z, facing: t.heading, cols: dest.cols, sx: dest.sx, sz: dest.sz, wedge: this.wedgeP };
    this.formation = f;
    if (this.reformDirty) this.reassign();
    else computeSlots(f, this.aliveCount, this.slots);
    const hx = Math.sin(t.heading);
    const hz = Math.cos(t.heading);
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const p = this.slots[s.slotIndex];
      s.target = null;
      s.canAttack = false;
      s.goal = p;
      s.goalFacing = t.heading;
      const gv = s.navVel;
      gv.x = hx * t.speed + t.omega * (p.z - t.z);
      gv.z = hz * t.speed - t.omega * (p.x - t.x);
      s.goalVel = gv;
      s.goalSpeed = Math.max(this.moveSpeed, t.speed) * 1.15;
    }
    return true;
  }

  /** 기병 이동 끝: 목적지 진형으로 (슬롯 재배정) */
  private finishTravel() {
    const t = this.travel;
    this.travel = null;
    if (!t) return;
    this.formation = t.dest;
    this.reassign();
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
  private supportGoal(s: Soldier, range = 15) {
    let best: Soldier | null = null;
    let bestD = range * range;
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
    // 이미 싸우는 동료와 나란하거나 더 앞(적 쪽)에 있으면 뒤로 물러나 받쳐 서지 않고 하던 대로 앞으로
    // (접촉 순간 앞줄 병사들이 동료 뒤 자리로 되돌아가려 몸을 돌려 등을 보이던 문제)
    const ahead = (s.position.x - best.position.x) * dx + (s.position.z - best.position.z) * dz;
    if (!CONFIG.movement.facing.legacy && ahead > -CONFIG.combat.supportBehindMin && s.goal !== s.supportPoint) {
      s.goal = this.slots[s.slotIndex];
      s.goalFacing = this.formation.facing;
      return;
    }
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

const TERRAIN_COUNT_BUF = new Int32Array(TERRAIN_COUNT);
const MIX_BUF = new Float32Array(TERRAIN_COUNT);
