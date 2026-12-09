import * as THREE from 'three';
import { CONFIG, cavSpeedForRadius, cavTurnRadius, hasShield, PIKE, UnitTypeConfig } from '../core/config';
import { cellIndex, cellSlope, cellSlopeAlong, cellType, isImpassable, slopeAlong, terrainInfo } from '../core/Terrain';
import { avoidSteer, groundHeight, hitInfo, resolveCircle, smallRockHeight, steerOut } from '../core/Obstacles';
import { bowShoot, drawDagger, LANCE_CHARGE_POSE, pickAttack, pickDownAttack, pickPikeAttack, pikePush } from '../animations/attacks';
import { ArrowSystem } from '../combat/Projectiles';
import { xbowAim, xbowReload } from '../animations/crossbow';
import type { XbState } from './CrossbowRig';
import { Clip, ClipPlayer, EASE } from '../animations/Clip';
import { chooseDeath, DeathCause, DeathKind, DeathMotion } from '../animations/death';
import { ExecutionDef, executionStats, ExecutionState } from '../animations/executions';
import { COMBAT_FIDGETS, FIDGETS, pickFrom } from '../animations/idle';
import { guardPose, idlePose, runPose, seatPose, supportPose, walkPose, WeaponStance } from '../animations/locomotion';
import { sfx } from '../audio/Sound';
import { unitWallMul } from '../combat/SpearWall';
import { createHorsePose, horseFallen, horseGait, horseStride, horseTurnOverlay, HorseTurnMotion, HORSE_TURN_DURATION, HORSE_TURN_MOTIONS, SADDLE_LIFT } from './Horse';
import { applyHitReaction, defenseClip, KNOCKDOWN_HELPLESS, knockdownClip } from '../animations/reactions';
import { Team } from './Materials';
import { createPose, lerpPose, Pose } from './Pose';
import type { Unit } from './Unit';
import type { WeaponType } from './Weapons';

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
  /** 궁병이 unit 중 쏠 병사 고르기 (아군과 붙어 있는 적은 피함). 없으면 null */
  pickArrowTarget(s: Soldier, unit: Unit): Soldier | null;
  /** 화살 발사 */
  fireArrow(s: Soldier, target: Soldier, accuracy: number): void;
  /** 쇠뇌병: 사선이 열린 적 병사 고르기 (없으면 null, 이유는 s.lof) */
  pickBoltTarget(s: Soldier, unit: Unit): Soldier | null;
  /** 쇠뇌 볼트 발사 */
  fireBolt(s: Soldier, target: Soldier, accuracy: number): void;
  /** (x,z) 에서 r 안 가장 가까운 team 의 적 병사 */
  nearestEnemy(x: number, z: number, r: number, team: Team): Soldier | null;
}

type ActionKind = 'attack' | 'defend' | 'fidget' | 'exec' | 'shoot' | 'down' | 'swap' | 'reload';

/** 쇠뇌 사선: 0 = 열림, 1 = 언덕, 2 = 바위·나무, 3 = 아군 부대 */
export type LofState = 0 | 1 | 2 | 3;

/** 사망 방식 강제 (처형 연출 등) */
export interface DieOptions {
  kind?: DeathKind;
  /** 이 높이에서 떨어지며 시작 (기수) */
  fromHeight?: number;
  skipPre?: boolean;
  /** 머리가 날아갈 방향 (월드) */
  headDir?: [number, number];
}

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
  /** 이동 목표의 속도 (기병 대형 기동: 슬롯이 움직이는 속도, 없으면 null) */
  goalVel: { x: number; z: number } | null = null;
  readonly navVel = { x: 0, z: 0 };
  /** 패주 시 도망 목표 */
  readonly fleePoint = { x: 0, z: 0 };
  /** 패주해 전장을 벗어남 (사망 아님) */
  left = false;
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
  /** 지친 정도 0~1 (헐떡임·구부정한 자세) */
  fatigue = 0;

  // --- 기병 (말) ---
  readonly mounted: boolean;
  readonly horsePose = createHorsePose();
  private gaitPhase = Math.random() * Math.PI * 2;
  /** 말 위치 (살아있을 땐 병사 위치와 같고, 죽으면 기수와 따로 남음) */
  readonly horsePos = new THREE.Vector3();
  /** 발밑 작은 바위 높이 (밟고 지나가는 중이면 > 0) */
  rockH = 0;
  /** 말이 작은 바위를 뛰어넘는 동작 경과 (-1 = 없음) */
  hopT = -1;
  horseHeading = 0;
  private horseFallT = -1;
  private horseSide = 1;
  /** 기수 root 높이 (말 들썩임 포함) */
  riderLift = 0;
  /** 기병창을 진행 방향으로 고정하는 정도 0~1 (찌를 때 풀렸다가 다시 고정) */
  lanceLock = 1;
  /** 마지막으로 돌격에 받힌 시각 (중복 충돌 방지, Battle 시간) */
  chargedT = -10;
  /** 현재 서 있는 지형 칸 (칸이 바뀔 때만 타입·경사 갱신) */
  terrainCell = -1;
  terrain = 0;
  slope = 0;
  /** 현재 칸 지형 배율 (칸이 바뀔 때 갱신) */
  tSpeed = 1;
  tCharge = 1;
  tDefense = 1;
  tAccuracy = 1;
  tStamina = 1;
  private tTrip = 0;
  /** 이동 방향 기준 오르막/내리막 경사 (이번 프레임) */
  upSlope = 0;
  downSlope = 0;
  /** 돌진력 배율 = 지형 × 내리막 보너스 (모멘텀·돌격 충돌에 곱함) */
  chargeMul = 1;
  /** 기병 개별 회전 상태: 0 따라가기 / 1 감속(타이밍 개인차) / 2 개별 회전 */
  cavState: 0 | 1 | 2 = 0;
  private cavT = 0;
  private brakeDecel = 5;
  /** 개인차 (-1~1): 회전 반경 / 회전 속도 */
  private readonly turnVar = Math.random() * 2 - 1;
  private readonly speedVar = Math.random() * 2 - 1;
  /** 스무딩된 회전 속도 (rad/s) — 말이 각지게 꺾이지 않게 */
  private yawRate = 0;
  private turnMotion: HorseTurnMotion | null = null;
  private turnMotionT = 0;

  // --- 원거리 (궁병) ---
  /** 사격 대상 부대 (Unit이 지정) */
  shootUnit: Unit | null = null;
  ammo: number;
  private shootTarget: Soldier | null = null;
  /** 발사 각도 (조준 자세) */
  private aimPitch = 0;
  // --- 쇠뇌병 ---
  /** 장전됨 (볼트가 홈 위) */
  xbLoaded = true;
  /** 마지막 목표 고르기의 사선 결과 · 그때 본 적 (깃발 '사선 막힘'·디버그 선) */
  lof: LofState = 0;
  lofTarget: Soldier | null = null;
  /** 렌더러가 읽는 쇠뇌 상태 (재사용 객체) */
  readonly xb: XbState = { mode: 'carry', u: 0, loaded: true, pitch: 0, fireU: xbowAim.hitTime / xbowAim.duration };
  /** 직사 무기(쇠뇌)인지 */
  get direct() {
    return !!this.type.ranged?.direct;
  }

  // --- 개체 차이 (똑같이 움직이지 않게) ---
  readonly seed = Math.random();
  /** 외형 변형 (농민군 조끼 색·무기 모양 등, 0 또는 1) */
  readonly variant = Math.random() < 0.5 ? 0 : 1;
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
  // --- 창벽: 몸을 크게 돌리면 창을 다시 내리는 데 시간이 걸림 ---
  private braceHeading = 0;
  private braceX = 0;
  private braceZ = 0;
  private braceSetT = 0;
  private readonly braceDelay = CONFIG.spearWall.setTime[0] + Math.random() * (CONFIG.spearWall.setTime[1] - CONFIG.spearWall.setTime[0]);
  private braceW = 0;
  /** 창을 다 내려 창벽을 세운 상태 */
  get braceReady() {
    return this.braceSetT >= this.braceDelay;
  }
  /** 대기 중인 말: 다음 콧김(+고개 흔들기)까지 남은 시간 */
  private snortTimer = CONFIG.sounds.horse.snortMin + Math.random() * (CONFIG.sounds.horse.snortMax - CONFIG.sounds.horse.snortMin);
  private strafeT = 0;
  private strafeDir = 1;
  private phase = Math.random() * Math.PI * 2;
  private time = Math.random() * 10;
  /** 현재 무기 자세 (궁병은 활 ↔ 단검 전환) */
  stance: WeaponStance;
  /** 현재 들고 있는 무기 (렌더 템플릿 선택) */
  weapon: WeaponType;
  /** 단검을 든 채 근접 상대가 없던 시간 (활로 되돌리기) */
  private daggerIdleT = 0;

  // --- 모멘텀 ---
  /** 최근 속도 / 최대 속도 (0~1, 서서히 감소) */
  momentum = 0;
  /** 이번 공격에 실린 모멘텀 (공격 시작 순간 값, 타격 때 소모) */
  attackMomentum = 0;
  /** 길막/우회: Unit 이 계산한 회피 방향 (0이면 없음) */
  avoidX = 0;
  avoidZ = 0;
  /** 공격 명령 중 길을 막은 다른 적 (그 적만 처리) */
  blocker: Soldier | null = null;
  blockScanT = Math.random() * 0.25;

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

  // --- 킬 모션 (처형) ---
  exec: ExecutionState | null = null;
  execRole: 'attacker' | 'victim' | null = null;
  execPartner: Soldier | null = null;

  constructor(
    readonly unit: Unit,
    readonly team: Team,
    readonly type: UnitTypeConfig,
  ) {
    this.hp = unit.stats?.hp ?? type.hp;
    this.stance = type.weapon;
    this.weapon = type.weapon;
    this.ammo = type.ranged?.ammo ?? 0;
    // 쇠뇌병: 첫 발 시점을 병사마다 엇갈림
    if (type.ranged?.direct) this.cooldown = Math.random() * CONFIG.crossbow.stagger;
    this.mounted = type.cls === 'cavalry';
    if (this.mounted) this.riderLift = SADDLE_LIFT;
  }

  /** 파이크 각도 (라디안, 0 = 수평, + = 위로 세움) — 렌더러가 파이크를 이 각도로 고정 */
  pikeAngle = PIKE.raisedAngle;
  /** 파이크병: 너무 가까이 붙은 적이 있음 (찌르기 불가 → 밀어내기) */
  pikeClose = false;
  /** 파이크 방진에 막혀 전진 속도가 줄어드는 비율 (0~1, Battle 이 매 프레임 정함) */
  pikeSlow = 0;

  /** 대형에서 몇째 열인지 (0 = 앞줄) */
  get rank() {
    const u = this.unit;
    return Math.floor(this.slotIndex / Math.max(1, Math.min(u.formation.cols, u.aliveCount)));
  }

  /** 방패를 들고 있음 (검 자세 + 방패 있는 병과) — 정면 화살 막기·방패막기 동작 */
  get shielded() {
    return this.stance === 'sword' && hasShield(this.type);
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

  /** 몸 반경 (말은 더 큼) */
  get radius() {
    return this.type.bodyRadius ?? BODY_RADIUS;
  }

  /** 화살 명중 판정용 몸 높이 */
  get bodyHeight() {
    return (this.type.cls === 'cavalry' ? 2.7 : 1.75) * this.scaleH;
  }

  /** 근접 공격이 닿는 중심 간 거리 (상대 몸 크기 고려, 말은 큼) */
  reachTo(t: Soldier | null) {
    // 창벽진: 창 사거리 증가 (진행도 비례)
    // 테크 사거리 보정(일반 창병만) × 창벽진 사거리 증가 (파이크는 고정)
    const r = this.type.reach * this.unit.stats.reachMul * (1 + this.unit.wallCfg.reachBonus * this.unit.wallP);
    return r + this.radius + (t ? t.radius : BODY_RADIUS);
  }

  /** 활 ↔ 단검 교체 동작 시작 (클립 hitTime 에 무기가 바뀜) */
  private startSwap() {
    this.action.play(drawDagger, this.animSpeed * this.animRate);
    this.actionKind = 'swap';
    this.attackTarget = null;
    this.shootTarget = null;
  }

  /**
   * 넘어져 누운 정도 0~1 (넘어지는 중 0→1, 누워 있음 1, 일어나는 중 1→0).
   * 누우면 몸통이 발(위치) 뒤쪽으로 길게 눕기 때문에 공격 지점을 몸통으로 옮기는 데 사용.
   */
  get lieAmount() {
    if (this.actionKind !== 'down' || !this.action.playing) return 0;
    const t = this.action.time;
    if (t < 0.32) return t / 0.32;
    if (t < 1.55) return 1;
    if (t < 1.9) return 1 - (t - 1.55) / 0.35;
    return 0;
  }

  /** 공격이 노리는 지점 (누워 있으면 몸통 = 위치에서 등 뒤로 ~0.75m) */
  get hitX() {
    return this.position.x - Math.sin(this.heading) * 0.75 * this.lieAmount;
  }

  get hitZ() {
    return this.position.z - Math.cos(this.heading) * 0.75 * this.lieAmount;
  }

  /** 넘어져 무방비 상태 */
  get downed() {
    return this.actionKind === 'down' && this.action.playing && this.action.time < KNOCKDOWN_HELPLESS;
  }

  /** 넘어짐 → 일어남 (기병 제외). from 반대 방향으로 쓰러짐 */
  knockdown(from: Soldier, rateMul = 1) {
    if (!this.alive || this.mounted || this.exec || this.actionKind === 'down') return;
    this.heading = Math.atan2(from.position.x - this.position.x, from.position.z - this.position.z);
    this.action.play(knockdownClip, rateMul * (0.9 + Math.random() * 0.2));
    this.actionKind = 'down';
    this.attackTarget = null;
    this.speed = 0;
    this.hitT = -1;
    this.cooldown = Math.max(this.cooldown, 0.4);
  }

  /** 외부 충격으로 밀림 (돌파 등) */
  push(vx: number, vz: number) {
    this.knockVX += vx;
    this.knockVZ += vz;
  }

  /** 이동: 너무 가파른 칸(이동 불가)으로는 들어가지 않음 — 축 하나만이라도 되면 미끄러지듯 이동 */
  private moveBy(dx: number, dz: number) {
    const p = this.position;
    const cur = this.terrainCell >= 0 ? this.terrainCell : cellIndex(p.x, p.z);
    if (isImpassable(cur)) {
      p.x += dx;
      p.z += dz;
      return;
    }
    if (!isImpassable(cellIndex(p.x + dx, p.z + dz))) {
      p.x += dx;
      p.z += dz;
    } else if (!isImpassable(cellIndex(p.x + dx, p.z))) p.x += dx;
    else if (!isImpassable(cellIndex(p.x, p.z + dz))) p.z += dz;
    else this.speed *= 0.5;
  }

  /**
   * 큰 바위·나무 밖으로 밀어냄 (표면을 따라 미끄러짐). 넉백·밀치기·돌파·시체 모두 적용.
   * moving: 자기 이동 중 — 기병이 정면으로 들이받으면 멈추고 소량 피해
   */
  resolveObstacles(moving = false) {
    const oc = CONFIG.obstacles;
    const p = this.position;
    if (!resolveCircle(p.x, p.z, this.mounted ? oc.horseRadius : oc.footRadius, OBS_TMP)) return;
    p.x = OBS_TMP.x;
    p.z = OBS_TMP.z;
    const nx = hitInfo.nx;
    const nz = hitInfo.nz;
    // 바위 쪽으로 향하던 넉백 속도는 없앰 (튕겨 나가지 않고 멈춤)
    const kn = this.knockVX * nx + this.knockVZ * nz;
    if (kn < 0) {
      this.knockVX -= kn * nx;
      this.knockVZ -= kn * nz;
    }
    if (moving && this.alive && this.mounted && this.speed > oc.crashSpeed && hitInfo.kind === 'large') {
      const head = Math.sin(this.heading) * nx + Math.cos(this.heading) * nz;
      if (head < -0.8) {
        // 정면 충돌: 말이 멈춰 서며 앞발을 듦, 기수·말 소량 피해
        this.speed *= 0.15;
        this.hp = Math.max(1, this.hp - oc.crashDamage * (0.7 + Math.random() * 0.6));
        this.turnMotion = 'rear';
        this.turnMotionT = 0;
        sfx.neigh(this, 4);
      } else this.speed *= 0.97;
    }
  }

  /** 지형 칸 갱신: 칸이 바뀔 때만 타입·경사 조회 */
  updateTerrainCell() {
    const ci = cellIndex(this.position.x, this.position.z);
    if (ci === this.terrainCell) return;
    this.terrainCell = ci;
    this.terrain = cellType(ci);
    this.slope = cellSlope(ci);
    const info = terrainInfo(this.terrain);
    this.tSpeed = this.mounted ? (info.cavSpeed ?? info.speed) : info.speed;
    this.tCharge = info.charge;
    this.tDefense = info.defense ?? 1;
    this.tAccuracy = info.accuracy ?? 1;
    this.tStamina = info.stamina;
    this.tTrip = this.mounted ? (info.tripChance ?? 0) : 0;
  }

  /** 개별 회전 시작 (가끔 짧은 말 동작) */
  private beginCavTurn() {
    this.cavState = 2;
    if (!this.turnMotion && Math.random() < CONFIG.cavalryNav.turnMotionChance) {
      this.turnMotion = HORSE_TURN_MOTIONS[Math.floor(Math.random() * HORSE_TURN_MOTIONS.length)];
      this.turnMotionT = 0;
      sfx.neigh(this);
    }
  }

  /** 말 회전 반경 (속도에 비례) */
  turnRadius(v: number) {
    return cavTurnRadius(v, this.type.walkSpeed, this.maxSpeed);
  }

  /** 병과 최대 속도 (달리기) */
  get maxSpeed() {
    // 기병은 부대 배율(쐐기대형 돌진 속도 포함)
    if (this.mounted) return this.type.walkSpeed * this.unit.runMultiplier;
    return this.type.walkSpeed * (this.type.runMultiplier ?? CONFIG.movement.runMultiplier);
  }

  /** 디버그: 이번 프레임 이동 판단 상태 이름 (병사 방향 디버그 표시·로그용) */
  navState = '';
  /** 적 앞 몸 방향 고정용: 가까운 적 (scanInterval 마다 다시 찾음) */
  private nearFoe: Soldier | null = null;
  private nearScanT = Math.random() * 0.2;
  /** 보행 주기 진행 방향: 뒷걸음질이면 -1 (다리를 거꾸로 놀림) */
  private gaitDir = 1;
  /** 마지막 이동 방향 (멈추며 감속할 때 미끄러지는 방향 — 뒷걸음질 중이면 뒤로) */
  private lastMoveX = 0;
  private lastMoveZ = 0;

  /** 마지막으로 교전 자세였던 뒤 지난 시간 (방어 무시 '이동 중' 판정) */
  engageT = 99;

  /** 교전 자세가 아니면서 움직이는 중 → 근접 방어 무시 (창벽진은 이동 불가라 해당 없음) */
  /** 방패 대형 안쪽·뒷줄 (공격하지 않고 자리를 지킴) */
  get testudoBack() {
    return this.unit.testudoP > 0.5 && this.rank >= CONFIG.abilities.testudo.attackRanks;
  }

  /** 방패 대형에서 이 병사의 방패 역할: 앞줄 정면 · 양 끝 열 바깥 · 나머지 머리 위 */
  get testudoRole(): 'front' | 'left' | 'right' | 'roof' {
    const u = this.unit;
    const cols = Math.max(1, Math.min(u.formation.cols, u.aliveCount));
    const r = this.rank;
    if (r === 0) return 'front';
    const rows = Math.ceil(u.aliveCount / cols);
    const inRow = r === rows - 1 ? u.aliveCount - r * cols : cols;
    const c = this.slotIndex - r * cols;
    if (c === 0) return 'left';
    if (c === inRow - 1) return 'right';
    return 'roof';
  }

  get exposedMoving() {
    const di = CONFIG.defenseIgnore;
    if (this.unit.immobile) return false;
    // 방패 대형: 이동 중에도 방패를 든 채 → '이동 중 방어 무시' 적용 안 됨 (후방 공격은 여전히 무시)
    if (this.unit.testudoP >= 0.5) return false;
    return this.speed >= di.moveSpeed && this.engageT > di.engageGrace && !this.attacking;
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

  /** quiet: 소리 없음 (기병 충돌) */
  takeHit(damage: number, from: Soldier, knockback = 0, cause: DeathCause = 'melee', quiet = false) {
    if (!this.alive || this.execRole === 'victim') return; // 처형당하는 중엔 다른 공격 무시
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
    if (!quiet) {
      // 화살 명중은 소리 없음 (화살은 발사음만)
      if (cause !== 'arrow') sfx.meleeHit(this);
      if (this.mounted) sfx.neigh(this);
    }
    // 방어/잔동작 중이었다면 끊김 (처형 동작은 유지)
    // 쇠뇌 장전은 맞아도 이어 감 (끊기면 장전을 영영 못 함)
    if (this.actionKind !== 'attack' && this.actionKind !== 'exec' && this.actionKind !== 'down' && this.actionKind !== 'swap' && this.actionKind !== 'reload') this.action.stop();
    if (this.hp <= 0) this.die(from, cause, knockback);
  }

  /** 공격을 막거나 피했을 때 */
  onDefended(from: Soldier, arrow = false) {
    if (!this.alive) return;
    {
      // 소리: 정면이면 방패(검방패병) 또는 무기로 막음, 그 밖은 피함(소리 없음)
      const [, fz] = this.localDir(from);
      const front = fz < -0.2 || arrow;
      sfx.defended(this, front && this.shielded, front && !arrow && this.stance !== 'none', arrow);
    }
    if (this.attacking || this.exec || this.actionKind === 'down') return;
    const [, lz] = this.localDir(from);
    // 앞쪽에서 온 공격이면 무기별 방어 모션, 아니면 피하기
    const clip = lz < -0.2 ? defenseClip(this.stance === 'sword' && !this.shielded ? 'none' : this.stance) : defenseClip('none');
    this.action.play(clip, this.animSpeed);
    this.actionKind = 'defend';
    const dx = this.position.x - from.position.x;
    const dz = this.position.z - from.position.z;
    const d = Math.hypot(dx, dz) || 1;
    this.knockVX += (dx / d) * 0.5;
    this.knockVZ += (dz / d) * 0.5;
  }

  die(from: Soldier | null, cause: DeathCause = 'melee', knockback = 0, opts: DieOptions = {}) {
    if (!this.alive) return;
    if (this.exec) this.abortExecution();
    // 처형 연출·기병 돌격으로 죽으면 중요한 순간 → 비명 항상
    sfx.death(this, !!opts.kind || cause === 'charge');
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
    if (this.mounted) {
      // 기수는 말에서 떨어지고, 말은 그 자리에 옆으로 쓰러짐
      this.horsePos.copy(this.position);
      this.horseHeading = this.heading;
      this.horseFallT = 0;
      this.horseSide = Math.random() < 0.5 ? -1 : 1;
      opts = { ...opts, kind: 'launched', fromHeight: this.riderLift };
      this.riderLift = 0;
    }
    const kind = opts.kind ?? chooseDeath(cause, lz, knockback, fx.decapitation);
    this.death = new DeathMotion(kind, this.pose, lx, lz, px, pz, fx.ragdoll, opts.skipPre, opts.fromHeight ?? 0);
    if (kind === 'decapitated') {
      const [hx, hz] = opts.headDir ?? [px, pz];
      Soldier.onDecapitate?.(this, hx, hz);
    }
    this.knockVX *= 0.5;
    this.knockVZ *= 0.5;
    this.unit.onSoldierDied(this);
    if (from && from.team !== this.team) from.unit.kills++;
  }

  /** 패주 병사가 맵 밖으로 이탈: 시체 없이 사라짐 */
  leave() {
    if (!this.alive) return;
    if (this.exec) this.abortExecution();
    this.alive = false;
    this.left = true;
    this.visible = false;
    this.action.stop();
    this.actionKind = null;
    this.target = null;
    this.goal = null;
    this.unit.onSoldierLeft(this);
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
    this.engageT += dt;
    this.frame++;
    const poseNow = this.frame % this.lodStride === 0;

    if (!this.alive) {
      this.deathT += dt;
      if (this.horseFallT >= 0 && this.horseFallT < 1.2) {
        this.horseFallT += dt;
        horseFallen(this.horsePose, Math.min(1, this.horseFallT / 0.85), this.horseSide, this.seed);
      }
      const dm = this.death!;
      if (!dm.settled) {
        this.applyKnock(dt);
        dm.update(dt, this.pose, this);
        this.resolveObstacles();
        if (dm.kind !== 'launched' && dm.kind !== 'stagger') this.position.y = groundHeight(this.position.x, this.position.z);
      }
      // 시체 정리: 일정 시간 후(또는 시체 수 초과 시) 땅으로 가라앉음
      if (this.sinkT < 0 && this.deathT > CONFIG.corpseTime) this.sinkT = 0;
      if (this.sinkT >= 0) {
        this.sinkT += dt;
        this.position.y = groundHeight(this.position.x, this.position.z) - (this.sinkT / CONFIG.corpseSinkTime) * 0.6;
        if (this.mounted) this.horsePos.y = groundHeight(this.horsePos.x, this.horsePos.z) - (this.sinkT / CONFIG.corpseSinkTime) * 1.0;
        if (this.sinkT >= CONFIG.corpseSinkTime) this.visible = false;
      }
      return;
    }

    if (this.exec) {
      this.updateExecution(dt, poseNow);
      return;
    }

    const rate = this.animSpeed * this.animRate;
    this.cooldown -= dt * rate;

    const down = this.actionKind === 'down' && this.action.playing;
    const breaking = this.unit.breaking && this.mounted;
    if (!this.goalVel || down) this.cavState = 0; // 개별 회전은 대형 기동 중에만

    // --- 궁병: 화살이 떨어졌거나 적이 바로 붙으면 활을 등에 메고 단검, 한가해지면 다시 활 ---
    if (this.type.ranged && !down && this.actionKind !== 'swap' && !this.attacking) {
      const t0 = this.target;
      const close = !!t0 && t0.alive && Math.hypot(t0.position.x - this.position.x, t0.position.z - this.position.z) < 3.5;
      if (this.weapon === 'bow' && (this.ammo === 0 || close)) this.startSwap();
      else if (this.weapon === 'dagger' && this.ammo > 0) {
        this.daggerIdleT = t0 && t0.alive ? 0 : this.daggerIdleT + dt;
        if (this.daggerIdleT > 3 && this.shootUnit) this.startSwap();
      }
    }

    // --- 이동 목표 결정 ---
    let desiredSpeed = 0;
    let moveX = 0;
    let moveZ = 0;
    let face: number | null = null;
    const fc = CONFIG.movement.facing;
    // 가까운 적 (몸 방향 고정·바로 옆 위협 확인용, 보병만)
    if (!this.mounted && !down) {
      this.nearScanT -= dt;
      if (this.nearScanT <= 0) {
        this.nearScanT = fc.scanInterval * (0.8 + Math.random() * 0.4);
        this.nearFoe = world.nearestEnemy(this.position.x, this.position.z, fc.lockDist, this.team);
      }
      if (this.nearFoe && !this.nearFoe.alive) this.nearFoe = null;
      // 바로 옆·뒤에 붙은 적이 지금 목표보다 훨씬 가까우면 그쪽으로 (멀리 있는 목표만 보다 등을 찔리지 않게)
      const f = this.nearFoe;
      const t0 = this.target;
      if (!fc.legacy && f && t0 && t0.alive && f !== t0 && !this.attacking && !this.unit.immobile && (this.unit.order !== 'attack' || f.unit === t0.unit)) {
        const df = Math.hypot(f.position.x - this.position.x, f.position.z - this.position.z);
        const dtg = Math.hypot(t0.position.x - this.position.x, t0.position.z - this.position.z);
        if (df < this.reachTo(f) + 0.3 && dtg > df + fc.threatGap) this.target = f;
      }
    }
    const t = this.target;
    let inCombat = this.unit.engaged;
    /** 목표 지점까지 거리 (기병 회전 반경 감속 판단용) */
    let aimDist = Infinity;

    this.navState = 'idle';
    if (down) {
      // 넘어진 동안: 아무것도 못 함
      this.navState = 'down';
    } else if (t && t.alive) {
      inCombat = true;
      this.navState = 'fight';
      // 누운 적은 몸통 쪽을 노림
      const dx = t.hitX - this.position.x;
      const dz = t.hitZ - this.position.z;
      const d = Math.hypot(dx, dz);
      face = Math.atan2(dx, dz);
      aimDist = d;
      // 창병 2열: 앞에 아군이 막고 있으면 그 어깨 너머로 찌른다
      this.pokeBonus = 0;
      const reach = this.reachTo(t);
      // 파이크: 몸 중심 사이 closeRange 안으로 파고든 적은 찌를 수 없음 → 밀어내기
      const pike = this.unit.isPike && this.stance === 'spear';
      this.pikeClose = pike && Math.hypot(t.position.x - this.position.x, t.position.z - this.position.z) < PIKE.closeRange;
      // 공격 사거리 근처(붙는 중 포함)면 교전 자세
      if (d <= reach + this.pokeBonus + CONFIG.defenseIgnore.engageMargin) this.engageT = 0;
      if (this.stance === 'spear' && !pike && d > reach * 0.9 && d <= reach + CONFIG.combat.spearSecondRankReach) {
        this.blockCheckT -= dt;
        if (this.blockCheckT <= 0) {
          this.blockCheckT = 0.3;
          this.blocked = world.allyBetween(this, t);
        }
        if (this.blocked) this.pokeBonus = CONFIG.combat.spearSecondRankReach;
      }
      // 창벽진·파이크 방진: 대열을 지킴 — 닿지 않는 적을 쫓아 나가지 않고 자기 자리로, 몸도 정면 ±45° 안에서만 돌림
      const wall = this.unit.immobile && !this.mounted;
      // 방패 대형: 맨 앞줄만 공격, 나머지는 자기 자리에서 방패를 든 채 버팀
      const shellHold = this.testudoBack;
      if (wall) {
        const gf = this.unit.formation.facing;
        let da = face - gf;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        const lim = Math.PI / 4;
        if (Math.abs(da) > lim) face = gf + Math.sign(da) * lim;
      }
      if (shellHold) face = this.unit.formation.facing;
      if ((wall || shellHold) && (d > reach * 0.9 + this.pokeBonus || shellHold)) {
        this.navState = 'wall';
        this.strafeT = 0;
        if (this.goal) {
          const gx = this.goal.x - this.position.x;
          const gz = this.goal.z - this.position.z;
          const gd = Math.hypot(gx, gz);
          if (gd > 0.15) {
            desiredSpeed = Math.min(this.goalSpeed, gd * 2.2);
            moveX = gx / gd;
            moveZ = gz / gd;
          }
        }
      } else if (d > reach * 0.9 + this.pokeBonus) {
        this.navState = 'chase';
        desiredSpeed = this.goalSpeed;
        moveX = dx / d;
        moveZ = dz / d;
        this.strafeT = 0;
      } else if (
        this.canAttack &&
        !this.attacking &&
        this.cooldown <= 0 &&
        this.actionKind !== 'defend' &&
        this.actionKind !== 'swap' &&
        !(this.type.ranged && this.weapon === 'bow')
      ) {
        // 공격 시작: 무기별 가중치 랜덤. 달려온 속도(모멘텀)를 이번 공격에 싣는다
        // 누운 적에겐 내려찍기 전용 모션
        // 파이크: 찌르기만, 너무 가까우면 밀어내기
        const clip = this.pikeClose
          ? pikePush
          : (t.lieAmount > 0.4 && pickDownAttack(this.stance)) || (pike ? pickPikeAttack() : pickAttack(this.stance));
        this.action.play(clip, rate);
        this.actionKind = 'attack';
        this.navState = 'attack';
        this.attackTarget = t;
        this.attackMomentum = this.momentum;
        this.momentum = 0;
        this.cooldown = this.type.attackInterval * (0.75 + Math.random() * 0.5) * (this.stance === 'dagger' ? 0.65 : 1);
      } else if (!this.action.playing) {
        // 쿨다운 대기 중: 가끔 옆걸음
        if (this.strafeT <= 0 && !this.mounted && !wall && Math.random() < dt * 0.35) {
          this.strafeT = 0.35 + Math.random() * 0.35;
          this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        }
        if (this.strafeT > 0) {
          this.navState = 'strafe';
          this.strafeT -= dt;
          desiredSpeed = 0.7;
          // 상대를 바라본 채 옆으로
          moveX = (dz / d) * this.strafeDir;
          moveZ = (-dx / d) * this.strafeDir;
        }
      }
    } else if (this.goal && !down && this.goalVel) {
      // 기병 대형 기동: 슬롯은 목표점일 뿐, 각자 느슨하게 따라감 (앞서거나 뒤처지며 흔들림)
      this.navState = 'cav';
      const nc = CONFIG.cavalryNav;
      const gv = this.goalVel;
      const gvs = Math.hypot(gv.x, gv.z);
      const k = nc.looseGainSlow + (nc.looseGainFast - nc.looseGainSlow) * Math.min(1, gvs / this.maxSpeed);
      const gf = this.goalFacing ?? this.heading;
      const fx = Math.sin(gf);
      const fz = Math.cos(gf);
      const wf = nc.looseAmp * Math.sin(this.time * 0.35 + this.seed * 40);
      const wl = nc.looseLat * Math.sin(this.time * 0.27 + this.seed * 17);
      const ex = this.goal.x + fx * wf + fz * wl - this.position.x;
      const ez = this.goal.z + fz * wf - fx * wl - this.position.z;
      let cx = ex * k;
      let cz = ez * k;
      const cl = Math.hypot(cx, cz);
      if (cl > nc.catchUpMax) {
        cx *= nc.catchUpMax / cl;
        cz *= nc.catchUpMax / cl;
      }
      const vx = gv.x + cx;
      const vz = gv.z + cz;
      const v = Math.hypot(vx, vz);
      const dir = v > CONFIG.movement.facing.minTurnSpeed ? Math.atan2(vx, vz) : gf;
      let da = dir - this.heading;
      da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
      const turnSpd = this.type.walkSpeed * nc.turnSpeed * (1 + this.speedVar * nc.personalVar);
      // 큰 방향 전환 감지 → 감속(시작 타이밍 개인차) → 개별 회전
      if (this.cavState === 0 && da > nc.bigTurnAngle && v > 0.5) {
        if (this.speed > turnSpd + 0.3) {
          this.cavState = 1;
          this.cavT = Math.random() * nc.brakeDelayMax;
        } else this.beginCavTurn();
      }
      if (this.cavState === 1) {
        face = this.heading;
        moveX = Math.sin(this.heading);
        moveZ = Math.cos(this.heading);
        this.cavT -= dt;
        if (this.cavT > 0) desiredSpeed = this.speed;
        else {
          desiredSpeed = turnSpd;
          this.brakeDecel = THREE.MathUtils.clamp((this.speed * this.speed - turnSpd * turnSpd) / (2 * nc.brakeDistance), 2.25, 9);
          if (this.speed <= turnSpd + 0.15) this.beginCavTurn();
        }
        if (da < nc.alignAngle) this.cavState = 0; // 감속하는 사이 방향이 맞춰짐
      } else if (this.cavState === 2) {
        // 자기 자리 근처에서 목표 쪽(가까운 방향)으로 돈다
        desiredSpeed = this.turnMotion === 'rear' ? 0.3 : turnSpd;
        face = dir;
        moveX = Math.sin(this.heading);
        moveZ = Math.cos(this.heading);
        aimDist = Math.hypot(ex, ez);
        if (da < nc.alignAngle) this.cavState = 0;
      } else if (v > 0.15) {
        desiredSpeed = Math.min(v, this.goalSpeed);
        moveX = vx / v;
        moveZ = vz / v;
        face = dir;
      } else face = gf;
    } else if (this.goal && !down) {
      const dx = this.goal.x - this.position.x;
      const dz = this.goal.z - this.position.z;
      const d = Math.hypot(dx, dz);
      aimDist = d;
      this.navState = this.goal === this.supportPoint ? 'support' : 'slot';
      if (d > 0.12) {
        desiredSpeed = Math.min(this.goalSpeed, d * 2.2);
        moveX = dx / d;
        moveZ = dz / d;
        // 이동 방향으로 몸을 돌리는 건 충분히 움직일 때만 (작은 떨림·밀림에 몸이 돌지 않게)
        if (d > 0.6 && desiredSpeed > CONFIG.movement.facing.minTurnSpeed) face = Math.atan2(dx, dz);
        else face = this.goalFacing;
      } else face = this.goalFacing;
    }

    // 우회: 길을 막지 않은 다른 적 옆을 돌아감
    if (desiredSpeed > 0 && (this.avoidX !== 0 || this.avoidZ !== 0)) {
      moveX += this.avoidX;
      moveZ += this.avoidZ;
      const l = Math.hypot(moveX, moveZ) || 1;
      moveX /= l;
      moveZ /= l;
    }

    // --- 원거리 사격 (궁병): 근접 상대가 없고 거의 멈춰 있을 때 ---
    let shooting = false;
    const su = this.shootUnit;
    const direct = this.direct;
    if (direct && !down && this.weapon === 'bow' && !(t && t.alive) && this.ammo > 0 && this.canAttack && desiredSpeed < 0.6) {
      // --- 쇠뇌: 장전(4초) → 사선이 열린 목표 조준(0.8초) → 발사 → 반동 → 다시 장전 ---
      const aiming = this.actionKind === 'shoot' && this.action.playing;
      const reloading = this.actionKind === 'reload' && this.action.playing;
      if (su && su.alive && !su.hidden) {
        shooting = true;
        this.navState = 'shoot';
        face = Math.atan2(su.center.x - this.position.x, su.center.z - this.position.z);
      }
      if (reloading || aiming) {
        shooting = true;
        desiredSpeed = 0;
      }
      if (!this.action.playing && this.cooldown <= 0) {
        if (!this.xbLoaded && this.speed < 0.4) {
          this.action.play(xbowReload, rate);
          this.actionKind = 'reload';
          shooting = true;
          desiredSpeed = 0;
        } else if (this.xbLoaded && su && su.alive && !su.hidden) {
          const tgt = world.pickBoltTarget(this, su);
          if (tgt) {
            this.shootTarget = tgt;
            const o = ArrowSystem.boltOrigin(this);
            this.aimPitch = Math.atan2(tgt.position.y + 1.15 * tgt.scaleH - o.y, Math.hypot(tgt.position.x - o.x, tgt.position.z - o.z));
            this.action.play(xbowAim, rate);
            this.actionKind = 'shoot';
            this.cooldown = 0.15 + Math.random() * 0.35;
            desiredSpeed = 0;
          } else this.cooldown = 0.45 + Math.random() * 0.3; // 사선 막힘: 기다림 (자리를 옮기지 않음)
        }
      }
      if (this.actionKind === 'shoot' && this.shootTarget) {
        const st = this.shootTarget;
        face = Math.atan2(st.position.x - this.position.x, st.position.z - this.position.z);
      }
    } else if (!direct && !down && this.weapon === 'bow' && !(t && t.alive) && su && su.alive && !su.hidden && this.ammo > 0 && this.canAttack && desiredSpeed < 0.6) {
      shooting = true;
      this.navState = 'shoot';
      face = Math.atan2(su.center.x - this.position.x, su.center.z - this.position.z);
      desiredSpeed = 0;
      if (!this.action.playing && this.cooldown <= 0) {
        const tgt = world.pickArrowTarget(this, su);
        if (tgt) {
          this.shootTarget = tgt;
          this.aimPitch = ArrowSystem.launchPitch(Math.hypot(tgt.position.x - this.position.x, tgt.position.z - this.position.z));
          face = Math.atan2(tgt.position.x - this.position.x, tgt.position.z - this.position.z);
          this.action.play(bowShoot, rate);
          this.actionKind = 'shoot';
          this.cooldown = this.type.ranged!.reload * (0.8 + Math.random() * 0.4) + bowShoot.duration;
        } else this.cooldown = 0.4 + Math.random() * 0.3; // 쏠 만한 목표 없음 (아군과 뒤엉킴)
      }
      if (this.actionKind === 'shoot' && this.shootTarget) {
        const st = this.shootTarget;
        face = Math.atan2(st.position.x - this.position.x, st.position.z - this.position.z);
      }
    }

    // --- 클립 진행 (공격 타격 판정 포함) ---
    if (this.action.playing) {
      const clip = this.action.clip!;
      if (this.action.advance(dt)) {
        if (this.actionKind === 'attack' && this.attackTarget) resolveHit(this, this.attackTarget, clip);
        else if (this.actionKind === 'shoot' && this.shootTarget && this.ammo > 0) {
          this.unit.markAttack(this.shootTarget.unit, false);
          const acc = this.unit.efficiency * (this.type.ranged?.accuracy ?? 1) * Math.min(this.tAccuracy, this.shootTarget.tAccuracy);
          if (direct) {
            // 쏘는 순간에도 사선 다시 확인 (그 사이 아군이 끼어들었으면 쏘지 않고 다시 고름 — 이미 들어선 아군은 맞을 수 있음)
            if (this.xbLoaded) {
              world.fireBolt(this, this.shootTarget, acc);
              this.xbLoaded = false;
              this.ammo--;
            }
          } else {
            world.fireArrow(this, this.shootTarget, acc);
            this.ammo--;
          }
        } else if (this.actionKind === 'reload') {
          // 시위가 걸쇠에 걸림 '딸깍'
          this.xbLoaded = true;
          sfx.crossbowReload(this);
        } else if (this.actionKind === 'swap') {
          // 무기 교체 순간
          const toDagger = this.weapon === 'bow';
          this.weapon = toDagger ? 'dagger' : 'bow';
          this.stance = toDagger ? 'dagger' : 'bow';
          this.daggerIdleT = 0;
        }
      }
      if (!this.action.playing) this.actionKind = null;
      if (this.actionKind === 'reload' && desiredSpeed > 0.6) {
        // 이동 명령: 장전을 멈추고 움직임 (걸쇠에 걸리기 전이면 처음부터 다시)
        this.action.stop();
        this.actionKind = null;
      } else if (this.actionKind === 'reload') desiredSpeed = 0;
      if (this.actionKind === 'attack' || this.actionKind === 'shoot' || this.actionKind === 'down') desiredSpeed = 0; // 휘두르는/쏘는/넘어진 동안 멈춤
      else if (this.actionKind === 'swap') desiredSpeed = Math.min(desiredSpeed, 0.6);
      else if (this.actionKind === 'defend') desiredSpeed = Math.min(desiredSpeed, 0.3);
    }

    // --- 대기 중인 말: 가끔 고개를 흔들며 콧김 ---
    if (this.mounted && this.speed < 0.3 && !inCombat && !this.turnMotion && !breaking && !this.downed) {
      this.snortTimer -= dt;
      if (this.snortTimer <= 0) {
        const h = CONFIG.sounds.horse;
        this.snortTimer = h.snortMin + Math.random() * (h.snortMax - h.snortMin);
        this.turnMotion = Math.random() < 0.6 ? 'shake' : 'toss';
        this.turnMotionT = 0;
        sfx.snort(this);
      }
    }

    // --- 잔동작 ---
    if (!this.action.playing && this.speed < 0.2 && !shooting && !breaking) {
      this.fidgetTimer -= dt;
      if (this.fidgetTimer <= 0) {
        this.fidgetTimer = (inCombat ? 1.5 : 4) + Math.random() * (inCombat ? 3 : 8);
        this.action.play(pickFrom((inCombat ? COMBAT_FIDGETS : FIDGETS)[this.stance]), rate);
        this.actionKind = 'fidget';
      }
    }

    // --- 지형지물 회피: 앞에 큰 바위·나무가 있으면 옆으로 비켜 감 (바위 표면을 따라 미끄러지듯) ---
    if (desiredSpeed > 0 && !down) {
      const ml = Math.hypot(moveX, moveZ);
      if (ml > 1e-3) {
        const oc = CONFIG.obstacles;
        const look = Math.min(this.mounted ? oc.lookHorse : oc.lookFoot, 0.8 + this.speed * (this.mounted ? 0.9 : 0.6));
        if (avoidSteer(this.position.x, this.position.z, moveX, moveZ, this.mounted ? oc.horseRadius : oc.footRadius, look)) {
          moveX = steerOut.x * ml;
          moveZ = steerOut.z * ml;
          // 싸우는 중이 아니면 몸도 비켜 가는 쪽으로 (기병은 머리 방향으로만 달리므로 필수)
          if (!inCombat || this.mounted) face = Math.atan2(steerOut.x, steerOut.z);
        }
      }
    }
    // 작은 바위를 밟고 지나가는 중: 조금 느려짐
    if (this.rockH > 0.04 && desiredSpeed > 0) desiredSpeed *= CONFIG.obstacles.smallRockSpeed;
    // 파이크 방진 정면: 계속 찔리며 전진이 크게 느려짐
    if (this.pikeSlow > 0 && desiredSpeed > 0) desiredSpeed *= 1 - this.pikeSlow;
    this.pikeSlow = 0;

    // --- 지형·경사: 이동 속도 배율, 돌진력 ---
    if (this.terrainCell < 0) this.updateTerrainCell();
    {
      const sc = CONFIG.terrain.slope;
      const ml = Math.hypot(moveX, moveZ);
      const along = desiredSpeed > 0 && ml > 1e-3 ? cellSlopeAlong(this.terrainCell, moveX / ml, moveZ / ml) : 0;
      this.upSlope = Math.max(0, along);
      this.downSlope = Math.max(0, -along);
      if (desiredSpeed > 0) {
        let mul = this.tSpeed;
        if (along > 0) mul *= Math.max(0.45, 1 - along * sc.upSpeedLoss);
        else mul *= 1 + Math.min(0.15, -along * sc.downSpeedGain);
        desiredSpeed *= mul;
      }
      this.chargeMul = this.tCharge * (1 + Math.min(sc.downChargeMax, this.downSlope * sc.downChargeGain));
      // 바위지대를 달리는 말: 가끔 발을 헛디뎌 휘청 (크게 감속, 약간 다침)
      if (this.tTrip > 0 && !down && this.speed > this.type.walkSpeed * 1.3 && Math.random() < this.tTrip * dt) {
        this.speed *= 0.25;
        this.hp = Math.max(1, this.hp - 4 - Math.random() * 6);
        this.turnMotion = 'rear';
        this.turnMotionT = 0;
        sfx.neigh(this, 4);
      }
    }

    // --- 적 앞 몸 방향: 목표 적(또는 가장 가까운 적)이 lockDist 안이면 이동 방향이 아니라 그 적을 바라봄 ---
    // 접촉 직전 '지원 자리·진형 자리로 옮기기', 밀림·넉백 뒤 제자리 복귀가 몸을 뒤로 돌려 등(방어 무시)을 보이던 문제.
    // 보병 공통 (검·창·파이크·궁병 단검). 기병은 말 머리 방향으로만 달리므로 제외, 패주·이동 명령(후퇴)도 제외.
    let lockFace = false;
    if (!fc.legacy && !this.mounted && !down && !shooting && !breaking && !this.unit.routing) {
      const px = this.position.x;
      const pz = this.position.z;
      if (t && t.alive && Math.hypot(t.position.x - px, t.position.z - pz) < fc.lockDist) {
        lockFace = true; // face 는 이미 목표 적 쪽 (창벽진은 정면 ±45° 제한 포함)
      } else if (this.unit.order !== 'move' && (!this.goal || Math.hypot(this.goal.x - px, this.goal.z - pz) < fc.lockDist)) {
        // 목표 없이 근처 자리로 옮기는 중(받쳐 서기·자리 복귀·밀린 뒤 제자리): 가까운 적을 본 채로.
        // 멀리 가는 이동(후퇴 지점으로 대기 명령 등)은 평소처럼 돌아서 걷거나 달림
        const f = this.nearFoe;
        if (f && f.alive && Math.hypot(f.position.x - px, f.position.z - pz) < fc.lockDist * 1.15) {
          lockFace = true;
          face = Math.atan2(f.position.x - px, f.position.z - pz);
          if (this.unit.immobile) {
            const gf = this.unit.formation.facing;
            const da = Math.atan2(Math.sin(face - gf), Math.cos(face - gf));
            if (Math.abs(da) > Math.PI / 4) face = gf + Math.sign(da) * (Math.PI / 4);
          }
        } else this.nearFoe = null;
      }
    }
    // 바라보는 쪽 반대로 움직이면 뒷걸음질: 느리게, 다리는 거꾸로
    if (desiredSpeed > 0 || this.speed < 0.05) this.gaitDir = 1;
    if (lockFace && desiredSpeed > 0 && face !== null) {
      const ml = Math.hypot(moveX, moveZ) || 1;
      const along = (moveX * Math.sin(face) + moveZ * Math.cos(face)) / ml;
      if (along < -0.5) {
        desiredSpeed = Math.min(desiredSpeed, this.type.walkSpeed * fc.backStepSpeed);
        this.gaitDir = -1;
      }
    }

    // --- 이동/회전 적용 ---
    // 말은 가속이 느리고(돌격하려면 거리가 필요) 회전도 느림
    const accel = this.mounted
      ? desiredSpeed > this.speed
        ? CONFIG.cavalryNav.accel * 1.18
        : this.cavState === 1
          ? this.brakeDecel
          : CONFIG.cavalryNav.decel * 1.45
      : desiredSpeed > this.speed
        ? 5
        : 9;
    this.speed += THREE.MathUtils.clamp(desiredSpeed - this.speed, -accel * dt, accel * dt);
    let turn = this.mounted ? CONFIG.cavalry.turnRate : lockFace ? Math.min(CONFIG.movement.turnRate, fc.nearTurnRate) : CONFIG.movement.turnRate;
    // 말: 일정 속도 이상에서는 제자리 회전 불가 — 진행 방향(머리 방향)으로만 달리며 회전 반경만큼 돌아감
    const nav = CONFIG.cavalryNav;
    const gallopTurn = this.mounted && !down && face !== null && desiredSpeed > nav.pivotSpeed;
    if (gallopTurn) {
      let ang = face! - this.heading;
      ang = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
      // 목표가 회전원 안쪽이면 감속해서 더 작게 돈다 (목표 주위를 맴도는 것 방지)
      if (aimDist < Infinity && ang > 0.2) {
        const need = aimDist / (2 * Math.max(0.05, Math.sin(Math.min(ang, Math.PI / 2))));
        const vAllowed = cavSpeedForRadius(need, this.type.walkSpeed, this.maxSpeed);
        desiredSpeed = Math.min(desiredSpeed, Math.max(nav.pivotSpeed, vAllowed));
      }
      // 목표가 측면·뒤: 걷는 속도 이하로 줄여 좁게 돈다
      if (ang > Math.PI / 2) desiredSpeed = Math.max(nav.pivotSpeed, Math.min(desiredSpeed, this.type.walkSpeed * nav.sharpTurnSpeed));
      // 회전 반경 개인차 ±personalVar
      const r = this.turnRadius(this.speed) * (1 + this.turnVar * nav.personalVar);
      if (r > 0) turn = Math.min(turn, this.speed / r);
    }
    if (this.mounted && !down) {
      // 말: 회전 속도를 스무딩 → 순간적으로 각지게 꺾이지 않음
      let want = 0;
      if (face !== null) {
        let d = face - this.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        want = THREE.MathUtils.clamp(d * 4, -turn, turn);
      }
      this.yawRate += (want - this.yawRate) * Math.min(1, dt * nav.yawSmooth);
      this.heading += this.yawRate * dt;
    } else if (face !== null && !down) this.heading = turnTowards(this.heading, face, turn * dt);
    if (gallopTurn) {
      moveX = Math.sin(this.heading);
      moveZ = Math.cos(this.heading);
    }
    const step = this.speed * dt;
    if (desiredSpeed > 0) {
      this.moveBy(moveX * step, moveZ * step);
      const ml = Math.hypot(moveX, moveZ);
      if (ml > 1e-3) {
        this.lastMoveX = moveX / ml;
        this.lastMoveZ = moveZ / ml;
      }
    } else if (this.speed > 0) {
      // 감속: 마지막으로 움직이던 쪽으로 (뒷걸음질이었으면 뒤로). 기병·처음엔 머리 방향
      const back = this.gaitDir < 0 && !this.mounted;
      this.moveBy((back ? this.lastMoveX : Math.sin(this.heading)) * step, (back ? this.lastMoveZ : Math.cos(this.heading)) * step);
    }
    this.applyKnock(dt);
    this.resolveObstacles(true);
    this.rockH = smallRockHeight(this.position.x, this.position.z);
    this.position.y = groundHeight(this.position.x, this.position.z);
    this.updateTerrainCell();
    // 모멘텀: 최근 최고 속도 비율을 기억하고 서서히 잊음
    this.momentum = Math.max(this.speed / this.maxSpeed, this.momentum - CONFIG.momentum.decay * dt);

    // --- 파이크 자세: 앞 몇 열은 수평으로 겨누고 뒷열은 비스듬히, 행군 중엔 세워 듦, 바짝 붙은 적은 창대로 밀어냄 ---
    if (this.unit.isPike && this.stance === 'spear') {
      if (!t || !t.alive) this.pikeClose = false;
      const wp = this.unit.wallP;
      const levelRanks = wp > 0.5 ? Math.max(PIKE.levelRanks, this.unit.wallCfg.levelRanks) : PIKE.levelRanks;
      const r = this.rank;
      const marching = !inCombat && this.speed > this.type.walkSpeed * 0.55;
      const want = down
        ? PIKE.raisedAngle
        : this.pikeClose
          ? PIKE.raisedAngle * 0.85
          : marching
            ? PIKE.marchAngle
            : r < levelRanks
              ? PIKE.levelAngle + r * 0.025
              : Math.min(PIKE.marchAngle, PIKE.raisedAngle + (r - levelRanks) * 0.08);
      const da = want - this.pikeAngle;
      this.pikeAngle += Math.sign(da) * Math.min(Math.abs(da), PIKE.angleRate * dt);
    }

    // --- 창벽 준비: 걷거나 크게 돌면 창을 들었다가, 멈춘 뒤 braceDelay 동안 다시 내림 ---
    if (this.stance === 'spear') {
      let dh = this.heading - this.braceHeading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      // 근접전 중 한두 걸음 내딛는 건 괜찮고, 자리를 벗어나 걸어가면 창을 듦
      const moved = Math.hypot(this.position.x - this.braceX, this.position.z - this.braceZ) > CONFIG.spearWall.resetMove;
      if (Math.abs(dh) > (CONFIG.spearWall.resetTurn * Math.PI) / 180 || moved || down) {
        this.braceHeading = this.heading;
        this.braceX = this.position.x;
        this.braceZ = this.position.z;
        this.braceSetT = 0;
      } else this.braceSetT += dt;
      const wall = unitWallMul(this.unit) > 0 && !inCombat;
      const tw = wall ? Math.min(1, this.braceSetT / this.braceDelay) : 0;
      this.braceW += (tw - this.braceW) * Math.min(1, dt * (tw < this.braceW ? 6 : 3));
    }
    // --- 가드 자세 가중치 (0.2초 정도로 부드럽게 전환) ---
    this.guardW += ((inCombat && !down ? 1 : 0) - this.guardW) * Math.min(1, dt * 7);
    // 아군은 싸우는데 나는 상대가 없음 → 앞줄을 밀어주거나 방패를 든 지원 자세
    const supporting = !this.target && !down && this.unit.fightingCount > 0 && this.speed < 0.6;
    this.supportW += ((supporting ? 1 : 0) - this.supportW) * Math.min(1, dt * 5);
    if (this.hitT >= 0) {
      this.hitT += dt;
      if (this.hitT > 0.6) this.hitT = -1;
    }

    // --- 애니메이션 ---
    const wRun = THREE.MathUtils.smoothstep(this.speed, WALK_SPEED, RUN_SPEED * 0.85);
    const stride = THREE.MathUtils.lerp(WALK_STRIDE, RUN_STRIDE, wRun);
    this.phase += this.gaitDir * (step / stride) * Math.PI * 2;
    if (this.mounted) {
      this.gaitPhase += (step / horseStride(this.speed)) * Math.PI * 2;
      if (poseNow) {
        horseGait(this.horsePose, this.gaitPhase, this.speed, this.time, this.seed);
        // 경사를 따라 말 몸을 기울임 (오르막 = 앞이 들림)
        if (this.slope > 0.03) this.horsePose.pitch += Math.atan(slopeAlong(this.position.x, this.position.z, Math.sin(this.heading), Math.cos(this.heading))) * 0.9;
      }
      // 작은 바위 뛰어넘기: 앞 1.3m 에 작은 바위가 있고 속보 이상이면 가볍게 도약
      const oc = CONFIG.obstacles;
      if (this.hopT < 0 && !down && this.speed > this.type.walkSpeed * 1.1) {
        // 말 앞발 자리: 정면 1.3m, 좌우 ±0.35m
        const fx = Math.sin(this.heading);
        const fz = Math.cos(this.heading);
        for (const side of [0, -0.35, 0.35]) {
          if (smallRockHeight(this.position.x + fx * 1.3 + fz * side, this.position.z + fz * 1.3 - fx * side) > 0.1) {
            this.hopT = 0;
            break;
          }
        }
      }
      if (this.hopT >= 0) {
        const u = this.hopT / oc.hopTime;
        if (poseNow) {
          const arc = Math.sin(Math.PI * u);
          this.horsePose.bob += oc.hopHeight * arc;
          this.horsePose.pitch += 0.3 * Math.sin(Math.PI * 2 * u); // 앞이 먼저 들렸다가 내려옴
          this.horsePose.hipFL += 0.7 * arc;
          this.horsePose.hipFR += 0.7 * arc;
          this.horsePose.kneeFL += 1.1 * arc;
          this.horsePose.kneeFR += 1.1 * arc;
          this.horsePose.hipBL -= 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.4));
          this.horsePose.hipBR -= 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.4));
        }
        this.hopT += dt;
        if (this.hopT >= oc.hopTime) this.hopT = -1;
      }
      // 회전 동작 (앞발 들기·고개 흔들기 등)
      if (this.turnMotion) {
        if (poseNow) horseTurnOverlay(this.horsePose, this.turnMotion, this.turnMotionT, this.seed);
        this.turnMotionT += dt;
        if (this.turnMotionT >= HORSE_TURN_DURATION[this.turnMotion] || down) this.turnMotion = null;
      }
      // 기수는 말의 상하 움직임만 살짝 따라감 (앞발을 들면 같이 들림)
      this.riderLift = SADDLE_LIFT + this.horsePose.bob * 0.6 + (this.turnMotion ? this.horsePose.lift * 0.7 : 0);
      const free = (this.actionKind === 'attack' && this.action.playing) || this.actionKind === 'down';
      this.lanceLock += ((free ? 0 : 1) - this.lanceLock) * Math.min(1, dt * 10);
    }
    if (poseNow) {
      this.composePose(wRun);
      // 작은 바위 위: 발을 딛느라 무릎을 굽히고 몸이 좌우로 살짝 흔들림 (간단한 발 높이 보정)
      if (!this.mounted && this.rockH > 0.04) {
        const k = Math.min(1, this.rockH / 0.35);
        this.pose.kneeL += 0.35 * k * (0.6 + 0.4 * Math.sin(this.phase));
        this.pose.kneeR += 0.35 * k * (0.6 - 0.4 * Math.sin(this.phase));
        this.pose.hipL -= 0.15 * k;
        this.pose.hipR -= 0.15 * k;
        this.pose.pelvisY -= 0.05 * k;
        this.pose.bodyRoll += 0.09 * k * Math.sin(this.phase + this.seed * 6);
        this.pose.torsoRoll -= 0.05 * k * Math.sin(this.phase + this.seed * 6);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 킬 모션 (처형)
  // -------------------------------------------------------------------------

  /** 이 병사(공격자)가 victim 을 처형하기 시작 */
  beginExecution(victim: Soldier, def: ExecutionDef) {
    let ux = victim.position.x - this.position.x;
    let uz = victim.position.z - this.position.z;
    const d = Math.hypot(ux, uz);
    if (d < 1e-4) {
      ux = Math.sin(this.heading);
      uz = Math.cos(this.heading);
    } else {
      ux /= d;
      uz /= d;
    }
    const e: ExecutionState = {
      def,
      t: 0,
      killed: false,
      mx: (this.position.x + victim.position.x) / 2,
      mz: (this.position.z + victim.position.z) / 2,
      ux,
      uz,
      ax0: this.position.x,
      az0: this.position.z,
      vx0: victim.position.x,
      vz0: victim.position.z,
    };
    for (const [s, role, partner, clip] of [
      [this, 'attacker', victim, def.attacker],
      [victim, 'victim', this, def.victim],
    ] as const) {
      s.exec = e;
      s.execRole = role;
      s.execPartner = partner;
      s.action.play(clip, 1);
      s.actionKind = 'exec';
      s.attackTarget = null;
      s.knockVX = s.knockVZ = 0;
      s.hitT = -1;
      s.speed = 0;
    }
    victim.hp = 0; // 이미 죽은 것과 같음 (연출이 끝나면 사망)
    victim.target = null;
    this.target = victim;
    executionStats.active++;
    executionStats.total++;
  }

  private updateExecution(dt: number, poseNow: boolean) {
    const e = this.exec!;
    const def = e.def;
    const attacker = this.execRole === 'attacker';
    if (attacker) e.t += dt;
    const t = e.t;
    // 처음 0.22초 동안 정해진 간격으로 마주 보게 정렬
    const align = EASE.inOut(Math.min(1, t / 0.22));
    let tx: number;
    let tz: number;
    let up = 0;
    let face: number;
    if (attacker) {
      const f = def.attackerRoot?.(t) ?? 0;
      tx = e.mx - e.ux * (def.dist / 2 - f);
      tz = e.mz - e.uz * (def.dist / 2 - f);
      this.position.x = e.ax0 + (tx - e.ax0) * align;
      this.position.z = e.az0 + (tz - e.az0) * align;
      face = Math.atan2(e.ux, e.uz);
    } else {
      const r = def.victimRoot?.(t) ?? { back: 0, up: 0 };
      tx = e.mx + e.ux * (def.dist / 2 + r.back);
      tz = e.mz + e.uz * (def.dist / 2 + r.back);
      this.position.x = e.vx0 + (tx - e.vx0) * align;
      this.position.z = e.vz0 + (tz - e.vz0) * align;
      up = r.up;
      face = Math.atan2(-e.ux, -e.uz);
    }
    this.heading = turnTowards(this.heading, face, 14 * dt);
    this.position.y = groundHeight(this.position.x, this.position.z) + up;
    this.speed = 0;
    this.knockVX = this.knockVZ = 0;
    this.action.advance(dt);
    if (this.hitT >= 0) {
      this.hitT += dt;
      if (this.hitT > 0.6) this.hitT = -1;
    }
    if (poseNow) this.composePose(0);

    if (!attacker) return;
    // 사망 순간
    if (!e.killed && t >= def.killTime) this.killExecutionVictim();
    // 연출 끝 → 일반 전투로 복귀
    if (t >= def.attacker.duration) this.endExecution();
  }

  private killExecutionVictim() {
    const e = this.exec!;
    const v = this.execPartner!;
    const def = e.def;
    e.killed = true;
    v.exec = null;
    v.execRole = null;
    v.execPartner = null;
    v.action.stop();
    v.actionKind = null;
    let headDir: [number, number] | undefined;
    if (def.headSide) {
      // 공격자 기준 왼쪽(가로베기가 끝나는 쪽) + 약간 앞으로
      const lx = Math.cos(this.heading) * def.headSide + e.ux * 0.5;
      const lz = -Math.sin(this.heading) * def.headSide + e.uz * 0.5;
      const l = Math.hypot(lx, lz) || 1;
      headDir = [lx / l, lz / l];
    }
    const kind = def.death[Math.floor(Math.random() * def.death.length)];
    v.die(this, 'melee', 0, { kind, skipPre: def.skipPre, headDir });
    v.knockVX = e.ux * def.push;
    v.knockVZ = e.uz * def.push;
  }

  private endExecution() {
    this.exec = null;
    this.execRole = null;
    this.execPartner = null;
    if (this.actionKind === 'exec') {
      this.action.stop();
      this.actionKind = null;
    }
    this.cooldown = 0.4 + Math.random() * 0.4;
    executionStats.active--;
  }

  /** 처형 도중 한쪽이 죽거나 중단될 때 */
  private abortExecution() {
    const e = this.exec!;
    const p = this.execPartner;
    const wasAttacker = this.execRole === 'attacker';
    this.exec = null;
    this.execRole = null;
    this.execPartner = null;
    this.action.stop();
    this.actionKind = null;
    executionStats.active--;
    if (!p || p.exec !== e) return;
    p.exec = null;
    p.execRole = null;
    p.execPartner = null;
    p.action.stop();
    p.actionKind = null;
    // 공격자가 먼저 죽으면 희생자도 (이미 치명상) 그대로 쓰러짐
    if (wasAttacker && !e.killed) p.die(this);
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
    // 기수는 걷기/달리기 팔다리 흔들기를 쓰지 않음 (상체는 안장 위에서 거의 고정)
    const wMove = this.mounted ? 0 : THREE.MathUtils.smoothstep(this.speed, 0.05, WALK_SPEED * 0.6);
    let pose: Pose = lerpPose(this.poseIdle, this.poseWalk, wMove, this.pose);
    if (wRun > 0 && !this.mounted) {
      runPose(this.poseRun, this.phase, stance);
      pose = lerpPose(pose, this.poseRun, wRun, this.pose);
    }
    // 가드: 움직일수록 다리는 보행 쪽으로
    if (this.guardW > 0.01) {
      guardPose(this.poseGuard, tm, this.seed, stance);
      lerpPose(pose, this.poseGuard, this.guardW * (1 - wMove * 0.8), pose);
    }
    // 창벽: 창을 앞으로 낮게 겨눔 (가드 자세)
    if (this.braceW > 0.01 && this.guardW < 0.99) {
      guardPose(this.poseGuard, tm, this.seed, stance);
      lerpPose(pose, this.poseGuard, this.braceW * (1 - this.guardW) * (1 - wMove * 0.8), pose);
    }
    if (this.supportW > 0.01) {
      supportPose(this.poseGuard, tm, this.seed, stance);
      lerpPose(pose, this.poseGuard, this.supportW * (1 - wMove * 0.8), pose);
    }
    // 지침: 몸이 구부정해지고 숨을 크게 헐떡임 (서 있을수록 잘 보이게)
    if (this.fatigue > 0.05) {
      const f = this.fatigue * (1 - wMove * 0.5);
      const pant = Math.sin(this.time * (4 + this.fatigue * 3) + this.seed * 6);
      pose.torsoPitch += f * 0.22 + pant * 0.03 * f;
      pose.headPitch += f * 0.25;
      pose.squash += pant * 0.035 * f;
      pose.pelvisY -= f * 0.03;
      pose.kneeL += f * 0.12;
      pose.kneeR += f * 0.12;
      if (!this.action.playing && this.guardW < 0.5) {
        // 팔이 처짐
        pose.shoulderL -= f * 0.15;
        pose.shoulderR -= f * 0.15;
      }
    }
    this.action.apply(pose);
    // 기수: 다리는 항상 말을 감싼 자세 (걸음/공격 클립의 다리 값을 덮어씀)
    // 돌파 중 기수: 창을 앞으로 강하게 내지른 고정 자세
    if (this.mounted && this.unit.breaking && !this.action.playing) {
      const k = Math.min(1, this.speed / 3);
      for (const [key, v] of Object.entries(LANCE_CHARGE_POSE) as [keyof Pose, number][]) pose[key] += (v - pose[key]) * k;
    }
    if (this.mounted) seatPose(pose, Math.min(1, this.speed / 5), this.time, this.seed);
    // 활 조준: 발사 각도만큼 두 팔을 들고 몸을 살짝 젖힘
    // 쇠뇌 상태 (렌더러가 쇠뇌 자리·손 IK 에 씀)
    if (this.direct) {
      const xb = this.xb;
      const pl = this.action.playing && (this.actionKind === 'reload' || this.actionKind === 'shoot');
      xb.mode = pl ? (this.actionKind === 'reload' ? 'reload' : 'aim') : 'carry';
      xb.u = pl ? Math.min(1, this.action.time / this.action.clip!.duration) : 0;
      xb.loaded = this.xbLoaded;
      xb.pitch = this.aimPitch;
    }
    if (this.actionKind === 'shoot' && this.action.playing && !this.direct) {
      const a = this.aimPitch * this.action.weight();
      pose.shoulderL += a;
      pose.shoulderR += a;
      pose.torsoPitch -= a * 0.3;
      pose.headPitch -= a * 0.5;
    }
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

const OBS_TMP = { x: 0, z: 0 };
