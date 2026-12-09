/**
 * 밸런스/튜닝 값 모음. 수치 조정은 이 파일만 고치면 된다.
 */
import type { WeaponType } from '../units/Weapons';

/**
 * 병과 계열 (전투 동작·상성·AI 판단의 기준). 진영마다 병과가 달라도 계열이 같으면 같은 규칙으로 싸운다.
 * 예: 농민 창병(peasantSpear)은 창병 계열 → 창벽진·2열 찌르기·기병 상성이 그대로 적용.
 */
export type UnitClass = 'spear' | 'sword' | 'archer' | 'cavalry';

/** 병과 id. 새 진영 병과는 여기에 추가하고 UNIT_TYPES 에 데이터를 넣는다 */
export type UnitTypeId = UnitClass | 'pike' | 'heavyShield' | 'crossbow' | 'peasantSpear' | 'peasantScythe';

/** 진영 (외형·이름표·모병 가능 여부 구분). 나중에 귀족군·바르크 왕국군 등을 추가 */
export type FactionId = 'edel' | 'peasant';
export const FACTIONS: Record<FactionId, { name: string; desc: string }> = {
  edel: { name: '에델 왕국군', desc: '왕국 정규군. 갑옷과 방패를 갖춘 훈련된 병사' },
  peasant: { name: '농민군', desc: '반란을 일으킨 농민들. 농기구를 들고 갑옷이 없으며 사기가 쉽게 꺾인다' },
};

/** 외형 (졸라맨 위에 덧붙이는 옷·모자). 없으면 정규군 기본 외형 */
export type UnitLook = 'peasant' | 'pike' | 'heavyShield' | 'crossbow';
/** 무기 모양 바꾸기 (동작은 weapon 그대로). 농민 창병 = 쇠스랑, 농민 낫병 = 낫·도끼 */
/** heavyShield = 대방패병: 넓은 검 + 키 2/3 높이 무쇠 사각 방패 */
/** crossbow = 쇠뇌병: 쇠뇌 (활 동작 대신 장전 → 조준 → 발사), 근접은 짧은 검 */
export type WeaponModel = 'pitchfork' | 'farmTool' | 'pike' | 'heavyShield' | 'crossbow';

export interface UnitTypeConfig {
  id: UnitTypeId;
  /** 전투 규칙 계열 */
  cls: UnitClass;
  faction: FactionId;
  name: string;
  weapon: WeaponType;
  /** 무기 모양 (없으면 weapon 기본 모양) */
  model?: WeaponModel;
  /** 외형 (없으면 정규군) */
  look?: UnitLook;
  /** 방패 (없으면 검 계열만 있음). 방패가 없으면 정면 화살도 못 막고 방패막기 동작 대신 피함 */
  shield?: boolean;
  /** 1부대 기본 병력 (모병 기본값, 비용 기준) */
  unitSize: number;
  /** 모병 시 정할 수 있는 병력 범위 */
  minSize: number;
  maxSize: number;
  /** 대형 모양: 가로 열 수 ≈ √(병력 × formAspect) (클수록 앞줄이 넓은 직사각형) */
  formAspect: number;
  hp: number;
  /** 근접 공격 기술 (명중률에 영향) */
  attack: number;
  /** 근접 방어 기술 (상대 명중률 감소) */
  defense: number;
  /** 1회 명중 피해 */
  damage: number;
  /** 무기 사거리 (몸 반경 제외, m) */
  reach: number;
  /** 공격 간격 (초) */
  attackInterval: number;
  /** 걷기 속도 (m/s) */
  walkSpeed: number;
  /** 달리기 배율 (없으면 CONFIG.movement.runMultiplier) */
  runMultiplier?: number;
  /** 모병 비용 */
  cost: number;
  /** 상대 병과 계열별 피해 배율 */
  bonusVs: Partial<Record<UnitClass, number>>;
  /** 장비 무게 → 스태미나 소모 배율 (기병은 기수만, 말은 따로 계산) */
  weight: number;
  /** 몸 반경 (없으면 0.35, 기병은 말 크기) */
  bodyRadius?: number;
  /** 대형 간격 (없으면 CONFIG.formation 기본값) */
  spacingX?: number;
  spacingZ?: number;
  /** 원거리 공격 (궁병) */
  ranged?: {
    /** 사거리 (m, 부대 중심 기준) */
    range: number;
    /** 병사 1명당 화살 수 */
    ammo: number;
    /** 사격 간격 (초, 쏘는 동작 제외) */
    reload: number;
    /** 화살 1발 피해 */
    damage: number;
    /** 명중 정확도 배율 */
    accuracy: number;
    /** 직사만 (쇠뇌): 곡사 불가, 사선이 열려야 쏨, 볼트는 거의 직선 */
    direct?: boolean;
    /** 원거리 공격에만 더하는 고정 관통력 (0.5 = 방어력 50% 무시) */
    penetration?: number;
  };
  /** 기본 막기 확률 추가 (%p, 0.15 = +15%p) — 근접 공격을 막을 확률에 더함 (대방패병) */
  blockBonus?: number;
  /** 스태미나 최대치 배율 (기본 1) */
  staminaMaxMul?: number;
  /** 기본 관통력 (근접·원거리 공통, 0.1 = 상대 방어력 10% 무시) */
  penetration?: number;
  /** 이번 단계에서 전투 배치 가능 여부 */
  implemented: boolean;
}

/** 일반 창병 기본 사거리 (파이크병 사거리의 기준) */
const SPEAR_REACH = 1.9;

/**
 * 파이크병 (창병 계열 파생 병과, 테크트리 창병 「사거리 증가」 마스터 시 해금).
 * 수치는 일반 창병 대비 배율로 — UNIT_TYPES.pike 가 이 값으로 만들어짐
 */
export const PIKE = {
  /** 사거리 = 일반 창병 기본 사거리 × 이 값 (고정, 창병 사거리 증가 노드 영향 없음). 눈에 보이는 파이크 길이도 같은 배율 */
  reachMul: 2.5,
  /** 방어력 배율 (판금 흉갑) · 이동 속도 배율 · 모병 비용 배율 */
  defenseMul: 1.4,
  speedMul: 0.9,
  costMul: 1.4,
  /** 동시에 찌를 수 있는 앞 열 수 (파이크가 앞줄 사이로 뻗음) */
  thrustRanks: 3,
  /** 적 한 명에게 동시에 붙을 수 있는 파이크 수 (일반 maxAttackers 에 더함) */
  extraAttackers: 6,
  /** 근접 약점: 이 거리(m, 몸 중심 사이) 안의 적은 찌를 수 없음 → 손과 창대로 밀어내기 */
  closeRange: 1.5,
  /** 밀어내기 피해 = 원래 공격 피해 × 이 값 */
  pushDamage: 0.2,
  /** 밀어내기: 적을 뒤로 미는 세기 (넉백) */
  pushKnock: 3.2,
  /** 자세: 앞 levelRanks 열은 파이크를 거의 수평으로 겨누고(levelAngle), 뒷열은 비스듬히 세움(raisedAngle, 라디안·위가 +) */
  levelRanks: 3,
  levelAngle: -0.05,
  raisedAngle: 1.05,
  /** 행군(빠르게 이동) 중에는 모두 세워 듦 */
  marchAngle: 1.3,
  /** 파이크 각도가 바뀌는 속도 (/초) */
  angleRate: 2.2,
};

/** 검방패병 기본값 (대방패병 수치의 기준) */
const SWORD_BASE = { hp: 100, attack: 46, defense: 32, damage: 16, walkSpeed: 1.55, cost: 500, weight: 1.15 };

/**
 * 대방패병 (보병 계열 파생 병과, 테크트리 보병 「방패 막기」 마스터 시 해금).
 * 수치는 검방패병 대비 배율로 — UNIT_TYPES.heavyShield 가 이 값으로 만들어짐.
 * 보병 페이지의 원(공격력·방어력·체력·기력) 보너스는 검방패병과 똑같이 받음
 */
export const HEAVY = {
  /** 공격력 (공격 기술·피해 모두) */
  attackMul: 0.9,
  hpMul: 1.25,
  /** 방어 기술 (상대 명중률 감소) */
  defenseMul: 1.5,
  /** 기본 막기 확률 추가 (%p) */
  blockBonus: 0.15,
  /** 스태미나 최대치 · 소모 속도 */
  staminaMaxMul: 1.3,
  drainMul: 1.5,
  speedMul: 0.85,
  costMul: 1.5,
  /** 공격 간격 (넓고 무거운 검) */
  attackInterval: 1.25,
};

/** 궁병 기본값 (쇠뇌병 수치의 기준) */
const ARCHER_BASE = { hp: 80, attack: 18, defense: 15, damage: 9, walkSpeed: 1.6, cost: 450, range: 70, arrowDamage: 24 };

/**
 * 쇠뇌병 (궁병 계열 파생 병과, 테크트리 궁병 「관통력」 마스터 시 해금).
 * 직사만 · 장전이 느림 · 볼트 피해 약 2배 · 관통력 50% 고정. 궁병 페이지 보너스는 받지 않고 쇠뇌병 전용 노드 묶음만 받음
 */
export const CROSSBOW = {
  /** 사거리 = 궁병 기본 사거리 × 이 값 */
  rangeMul: 0.65,
  /** 볼트 피해 = 궁병 화살 피해 × 이 값 */
  damageMul: 2,
  /** 원거리 관통력 (고정, 궁병 관통력 테크 미적용) */
  penetration: 0.5,
  /** 1인 볼트 수 */
  ammo: 15,
  /** 장전 (등자에 발 → 허리 숙여 갈고리 걸기 → 일어나며 당김 → 볼트 올림) / 조준 / 발사 후 반동 (초) */
  reloadTime: 4,
  aimTime: 0.8,
  recoilTime: 0.45,
  /** 장전 시작을 병사마다 0~이 값(초)만큼 엇갈림 */
  stagger: 2.5,
  /** 볼트 속도 (m/s) · 아래로 떨어지는 가속 (거의 직선) */
  boltSpeed: 55,
  boltGravity: 1.5,
  /** 조준 오차 (거리 1m 당, m) */
  spreadPerMeter: 0.018,
  /** 사선 판정: 다른 아군 병사가 사선에서 이 거리(m) 안이면 막힘 */
  allyClearance: 0.7,
  /** 볼트가 방패(방패 막기·방패 대형)를 뚫는 비율: 막기 확률 × (1 − 관통력 × 이 값) */
  shieldPierce: 0.3,
  /** 볼트가 사거리 × 이 값을 넘게 날면 사라짐 */
  maxFlightMul: 1.4,
  /** 근접전 능력치 배율 (궁병 대비) · 방어 · 속도 · 비용 */
  hp: 90,
  attack: 30,
  defense: 28,
  damage: 12,
  speedMul: 0.92,
  costMul: 1.4,
};

export const UNIT_TYPES: Record<UnitTypeId, UnitTypeConfig> = {
  spear: {
    id: 'spear',
    cls: 'spear',
    faction: 'edel',
    name: '창병',
    weapon: 'spear',
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    formAspect: 3.3,
    hp: 100,
    attack: 30,
    defense: 50,
    damage: 13,
    reach: SPEAR_REACH,
    attackInterval: 1.35,
    walkSpeed: 1.45,
    cost: 400,
    bonusVs: { cavalry: 2.0 },
    weight: 1.0,
    implemented: true,
  },
  pike: {
    id: 'pike',
    cls: 'spear',
    faction: 'edel',
    name: '파이크병',
    weapon: 'spear',
    model: 'pike',
    look: 'pike',
    shield: false,
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    /** 방진: 일반 창병보다 앞줄이 좁고 깊게 */
    formAspect: 2.4,
    hp: 100,
    attack: 30,
    defense: Math.round(50 * PIKE.defenseMul),
    damage: 13,
    reach: SPEAR_REACH * PIKE.reachMul,
    attackInterval: 1.5,
    walkSpeed: Math.round(1.45 * PIKE.speedMul * 100) / 100,
    cost: Math.round(400 * PIKE.costMul),
    bonusVs: { cavalry: 2.0 },
    weight: 1.3,
    implemented: true,
  },
  sword: {
    id: 'sword',
    cls: 'sword',
    faction: 'edel',
    name: '검방패병',
    weapon: 'sword',
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    formAspect: 3.3,
    hp: SWORD_BASE.hp,
    attack: SWORD_BASE.attack,
    defense: SWORD_BASE.defense,
    damage: SWORD_BASE.damage,
    reach: 1.15,
    attackInterval: 1.1,
    walkSpeed: SWORD_BASE.walkSpeed,
    cost: SWORD_BASE.cost,
    bonusVs: { spear: 1.25 },
    weight: SWORD_BASE.weight,
    implemented: true,
  },
  heavyShield: {
    id: 'heavyShield',
    cls: 'sword',
    faction: 'edel',
    name: '대방패병',
    weapon: 'sword',
    model: 'heavyShield',
    look: 'heavyShield',
    shield: true,
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    formAspect: 3.3,
    hp: Math.round(SWORD_BASE.hp * HEAVY.hpMul),
    attack: Math.round(SWORD_BASE.attack * HEAVY.attackMul),
    defense: Math.round(SWORD_BASE.defense * HEAVY.defenseMul),
    damage: Math.round(SWORD_BASE.damage * HEAVY.attackMul * 10) / 10,
    reach: 1.25,
    attackInterval: HEAVY.attackInterval,
    walkSpeed: Math.round(SWORD_BASE.walkSpeed * HEAVY.speedMul * 100) / 100,
    cost: Math.round(SWORD_BASE.cost * HEAVY.costMul),
    bonusVs: { spear: 1.25 },
    weight: SWORD_BASE.weight * HEAVY.drainMul,
    blockBonus: HEAVY.blockBonus,
    staminaMaxMul: HEAVY.staminaMaxMul,
    implemented: true,
  },
  archer: {
    id: 'archer',
    cls: 'archer',
    faction: 'edel',
    name: '궁병',
    weapon: 'bow',
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    formAspect: 3.3,
    hp: ARCHER_BASE.hp,
    attack: ARCHER_BASE.attack,
    defense: ARCHER_BASE.defense,
    damage: ARCHER_BASE.damage,
    reach: 1.0,
    attackInterval: 1.3,
    walkSpeed: ARCHER_BASE.walkSpeed,
    cost: ARCHER_BASE.cost,
    bonusVs: { cavalry: 0.8 },
    weight: 0.7,
    ranged: { range: ARCHER_BASE.range, ammo: 20, reload: 3.6, damage: ARCHER_BASE.arrowDamage, accuracy: 1 },
    implemented: true,
  },
  crossbow: {
    id: 'crossbow',
    cls: 'archer',
    faction: 'edel',
    name: '쇠뇌병',
    weapon: 'bow',
    model: 'crossbow',
    look: 'crossbow',
    shield: false,
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    formAspect: 3.3,
    hp: CROSSBOW.hp,
    attack: CROSSBOW.attack,
    defense: CROSSBOW.defense,
    damage: CROSSBOW.damage,
    reach: 1.05,
    attackInterval: 1.2,
    walkSpeed: Math.round(ARCHER_BASE.walkSpeed * CROSSBOW.speedMul * 100) / 100,
    cost: Math.round(ARCHER_BASE.cost * CROSSBOW.costMul),
    bonusVs: { cavalry: 0.9 },
    weight: 0.85,
    ranged: {
      range: Math.round(ARCHER_BASE.range * CROSSBOW.rangeMul),
      ammo: CROSSBOW.ammo,
      reload: CROSSBOW.reloadTime,
      damage: ARCHER_BASE.arrowDamage * CROSSBOW.damageMul,
      accuracy: 1,
      direct: true,
      penetration: CROSSBOW.penetration,
    },
    implemented: true,
  },
  cavalry: {
    id: 'cavalry',
    cls: 'cavalry',
    faction: 'edel',
    name: '기병',
    weapon: 'lance',
    unitSize: 20,
    minSize: 5,
    maxSize: 25,
    formAspect: 5,
    hp: 130,
    attack: 32,
    defense: 22,
    damage: 17,
    reach: 2.2,
    attackInterval: 1.3,
    /** 기본 2.6 → 1.5배 (달리기도 같이 1.5배) */
    walkSpeed: 3.9,
    cost: 700,
    bonusVs: { archer: 1.5 },
    weight: 0.6,
    runMultiplier: 2.2,
    bodyRadius: 0.75,
    spacingX: 1.9,
    spacingZ: 3.2,
    implemented: true,
  },

  // --- 농민군: 정규군의 약 70~80% (갑옷·훈련 부족), 방패 없음, 사기 낮음 (CONFIG.morale.resist) ---
  peasantSpear: {
    id: 'peasantSpear',
    cls: 'spear',
    faction: 'peasant',
    name: '농민 창병',
    weapon: 'spear',
    model: 'pitchfork',
    look: 'peasant',
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    formAspect: 3.3,
    hp: 85,
    attack: 32,
    defense: 44,
    damage: 11.5,
    reach: 1.75,
    attackInterval: 1.45,
    walkSpeed: 1.45,
    cost: 250,
    bonusVs: { cavalry: 1.6 },
    weight: 0.8,
    implemented: true,
  },
  peasantScythe: {
    id: 'peasantScythe',
    cls: 'sword',
    faction: 'peasant',
    name: '농민 낫병',
    weapon: 'sword',
    model: 'farmTool',
    look: 'peasant',
    shield: false,
    unitSize: 30,
    minSize: 10,
    maxSize: 40,
    formAspect: 3.3,
    hp: 82,
    attack: 44,
    defense: 18,
    damage: 14.5,
    reach: 1.1,
    attackInterval: 1.15,
    walkSpeed: 1.55,
    cost: 300,
    bonusVs: { spear: 1.15 },
    weight: 0.75,
    implemented: true,
  },
};

/** 계열이 같은 병과인지 */
export const isClass = (t: { cls: UnitClass }, c: UnitClass) => t.cls === c;
/** 방패를 든 병과인지 */
export const hasShield = (t: UnitTypeConfig) => t.shield ?? t.weapon === 'sword';
/** 진영의 병과 목록 */
export const factionTypes = (f: FactionId) => (Object.values(UNIT_TYPES) as UnitTypeConfig[]).filter((t) => t.faction === f);

export interface TerrainTypeConfig {
  name: string;
  icon: string;
  color: number;
  speed: number;
  cavSpeed?: number;
  stamina: number;
  charge: number;
  defense?: number;
  accuracy?: number;
  conceal?: boolean;
  spacing?: number;
  moraleDrain?: number;
  tripChance?: number;
  recover?: number;
}

export interface SoundGroup {
  files: string[];
  vol: number;
  max: number;
  gap: number;
  pitch: number;
  chance: number;
  prio: number;
}
/** 잘라 낸 발소리 조각 이름: base_1 … base_n */
function steps(base: string, n: number) {
  return Array.from({ length: n }, (_, i) => `${base}_${i + 1}`);
}

export const CONFIG = {
  /**
   * 테크트리 보병 「방패 막기」 별 노드: 단계당 근접 막기 확률 +perLevel(%p), 단계별 비용.
   * 마스터(마지막 단계) 시 대방패병 해금. 검방패병에만 적용 (파생 병과는 자기 노드 묶음만 받음)
   */
  /**
   * 파생 병과 해금 비용 (골드): 특수 능력 별을 마스터하면 병과 네모가 '잠긴 상태'로 등장하고, 이 골드를 내야 해금.
   * 병과별 값은 data/techtree.json 병과 노드의 unlockCost 가 우선 (없으면 여기 값 → default)
   */
  derivedUnlock: {
    default: 1200,
    pike: 1200,
    heavyShield: 1200,
    crossbow: 1200,
  } as Record<string, number>,
  shieldBlock: {
    perLevel: 0.025,
    cost: [400, 600, 800, 1000],
  },
  /**
   * 궁병 특수 능력 「관통력」 (궁병 페이지 별 archer.special1): 단계당 관통력, 단계별 비용.
   * 마스터 시 쇠뇌병 해금. 일반 궁병에만 적용 (쇠뇌병은 고정 관통력 + 자기 노드 묶음)
   */
  penetration: {
    perLevel: 0.04,
    cost: [500, 700, 900, 1100],
  },
  /** 쇠뇌병 (위 CROSSBOW 상수) */
  crossbow: CROSSBOW,
  /**
   * 게임 이름 — 게임 안의 모든 표기(탭 제목·메인 메뉴 로고·로딩 화면·HUD·홈 화면 manifest)가 이 값을 씀.
   * 이름을 바꿀 땐 여기만 고치면 됨 (package.json·README·CREDITS·워크플로 제목은 문서라 따로).
   */
  gameTitle: '토탈워 킹덤',
  gameTitleEn: 'Total War Kingdom',
  formation: {
    spacingX: 1.15, // 옆 간격
    spacingZ: 1.3, // 앞뒤 간격
    minCols: 4,
    /** 진형 완성 판정: 슬롯 허용 반경과 비율 */
    slotTolerance: 1.2,
    formedRatio: 0.6,
  },
  movement: {
    runMultiplier: 1.8,
    turnRate: 7, // rad/s
    separationRadius: 0.72,
    /**
     * 적 앞에서 몸 방향 (보병 공통 — 검·창·파이크·궁병 단검. 기병은 말 머리 방향으로 달리므로 제외).
     * 목표 적이나 가장 가까운 적이 lockDist 안이면 이동 방향이 아니라 그 적을 바라봄 → 물러나거나
     * 옆·뒤 자리로 옮길 때도 등을 보이지 않고 뒷걸음질·옆걸음.
     */
    facing: {
      lockDist: 4,
      /** 가장 가까운 적 다시 찾는 주기 (초) */
      scanInterval: 0.2,
      /** 이 속도(m/s) 이하로 움직일 땐 이동 방향 쪽으로 몸을 돌리지 않음 (떨림 방지) */
      minTurnSpeed: 0.2,
      /** 바라보는 방향 반대(뒤 ±60° 밖)로 움직일 때 뒷걸음질 최대 속도 (걷기 속도 배율) */
      backStepSpeed: 0.55,
      /** 적이 가까울 때 초당 최대 회전 (rad/s) — 평소 turnRate 보다 느리게, 갑자기 홱 돌지 않음 */
      nearTurnRate: 5,
      /** 공격 사거리 안에 붙은 적이 지금 목표보다 이만큼(m) 이상 가까우면 목표를 그 적으로 바꿈 (등 뒤로 파고든 적 대응) */
      threatGap: 1,
      /** true = 예전 동작 (비교용: npm run sim:facing -- --legacy) — 접촉 순간 뒤돌아보던 버그 재현 */
      legacy: false,
    },
  },
  combat: {
    /** 대기(진형 완성) 상태에서 슬롯 기준 교전 반경 */
    holdEngageRadius: 3.2,
    /** 대기 상태에서 슬롯으로부터 벗어날 수 있는 최대 거리 */
    holdLeash: 3.5,
    /** 대기 중 적과 맞붙으면 뒷줄도 앞으로 나와 빈틈·측면의 적과 싸움: 교전 반경·사슬에 더하는 거리 */
    holdContactExtra: 4,
    /** 공격 중 목표 없는 병사: 이 거리 안에 싸우는 동료가 있으면 그 뒤에 받쳐 서고, 아니면 자기 자리로 계속 전진 */
    supportRange: 3,
    /** 받쳐 서기는 싸우는 동료보다 이만큼(m) 이상 뒤에 있는 병사만 — 나란하거나 앞선 병사는 뒤로 되돌아가지 않음 */
    supportBehindMin: 0.4,
    /** 공격 명령: 앞줄이 맞붙기 전엔 이 거리 안의 적만 목표로 잡음 (진형 유지 전진) */
    lockApproachRadius: 4,
    /** 이동/공격 중 적과 "접촉"으로 보는 거리 */
    contactRadius: 2.6,
    /** 교전 중 새 목표를 찾는 반경 */
    engageSearchRadius: 12,
    /** 적 한 명에게 동시에 붙을 수 있는 공격자 수 (창병은 2열 찌르기로 추가 허용) */
    maxAttackers: 3,
    spearExtraAttackers: 2,
    /** 목표 선택 시 이미 붙은 공격자 1명당 거리 페널티 (m) → 고르게 퍼짐 */
    crowdPenalty: 1.1,
    /** 창병 뒷줄이 앞줄 어깨 너머로 찌를 수 있는 추가 사거리 */
    spearSecondRankReach: 1.35,
    /** 교전 상대가 없을 때 교전 해제까지 시간 */
    disengageDelay: 1.5,
    baseHitChance: 0.45,
    minHitChance: 0.08,
    maxHitChance: 0.92,
    /** 공격 애니메이션 길이 (초), 0.5 지점에 타격 판정 */
    attackAnimTime: 0.75,
    /** 킬 모션(처형): 마무리 일격 시 발동 확률, 동시 재생 최대 수 */
    execution: { chance: 0.12, maxActive: 3 },
  },
  /** 시체가 남아있는 시간 (초) → 이후 땅으로 가라앉아 사라짐 */
  corpseTime: 35,
  /** 시체가 가라앉는 데 걸리는 시간 */
  corpseSinkTime: 3,
  /** 연출 옵션 (설정 메뉴/자동 품질에서 변경) */
  effects: {
    /** 사망 시 간이 래그돌(스프링 관절) */
    ragdoll: true,
    /** 머리 분리 사망 */
    decapitation: true,
    /** 동시에 남는 최대 시체 수 (넘으면 오래된 것부터 가라앉음) */
    maxCorpses: 300,
    /** 킬 모션(처형 연출) */
    executions: true,
  },
  /** 화살 탄도/명중 */
  projectiles: {
    gravity: 9.8,
    /** 비행 시간 = base + 거리 × perMeter (초) → 멀수록 높은 포물선 */
    flightTimeBase: 0.9,
    flightTimePerMeter: 0.021,
    /** 오차 반경 = base + 거리 × perMeter (m) */
    spreadBase: 0.5,
    spreadPerMeter: 0.035,
    /** 움직이는 목표 예측 정도 (1 = 완벽 예측) */
    leadFactor: 0.6,
    /** 조준 높이 (지면 위) */
    aimHeight: 1.0,
    /** 명중 판정 반경 (병사 중심에서) */
    hitRadius: 0.42,
    /** 방패 막기 확률 (정면 / 측면) — 검방패병 */
    shieldFront: 0.6,
    shieldSide: 0.2,
    /** 갑옷: 방어 기술 / 이 값 = 화살이 튕겨 나갈 확률 */
    armorDivisor: 220,
    /** 땅에 꽂힌 화살 표시 시간, 최대 화살 수 */
    stuckTime: 8,
    maxArrows: 1500,
    /** 아군 오사 방지: 목표 주변 이 반경 안에 아군이 있으면 다른 목표를 고름 */
    friendlyClearance: 2.6,
  },
  /** 기병 돌격 */
  cavalry: {
    /** 말 회전 속도 (rad/s) */
    turnRate: 3.2,
    /** 이 속도 이상으로 부딪혀야 돌격 충격 (m/s) */
    chargeMinSpeed: 5.1,
    /** 돌격 충돌 판정: 말 가슴 앞 반경 */
    chargeRadius: 0.95,
    /** 돌격 피해 (최고 속도 기준) / 넉백 */
    chargeDamage: 72,
    chargeKnockback: 4.6,
    /** 부딪힐 때마다 속도 감소 비율 */
    speedLossPerHit: 0.8,
    /** 공격 명령 시 이 거리 안에서 자동으로 달려 돌격, 접촉 후 이 시간 동안 돌격 속도 유지 */
    chargeDistance: 52,
    /** 공격 명령 접근 속도 (걷기 배율, 구보): 돌격 거리 밖에서도 이 속도로 접근 */
    approachCanter: 1.45,
    chargeSustain: 1.8,
    /** 창병 방진(대기 진형 완성 + 정면): 말이 받는 피해, 멈추는 비율 */
    braceDamage: 30,
    braceStop: 0.15,
    /** 방진이 돌격을 받을 수 있는 정면 각도 (내적) */
    braceFacing: 0.35,
    /**
     * 돌진 피해 배율 하나로 조정 (1.5~2.0 권장): 돌격 충돌 피해, 돌파 충돌 피해, 짓밟기,
     * 기병 모멘텀(첫 충돌 보너스) 계수에 모두 곱해짐
     */
    cavalryChargeMultiplier: 1.75,
  },
  /** 특수능력 (명령창 [특수능력] 버튼, 병과마다 다름). 없는 병과는 '준비 중' */
  abilities: {
    /** 창병: 창벽진 (토글) */
    spearWall: {
      name: '창벽진',
      icon: '🛡',
      /** 완벽한 진형까지 걸리는 시간 (초) — 그 전엔 효과가 진행도에 비례 */
      setTime: 2,
      /** 끌 때 창을 거두는 시간 (초) — 끝나야 이동 가능 */
      releaseTime: 1,
      /** 대형 간격 배율 (옹기종기) */
      spacingMul: 0.72,
      /** 정면(부대 방향 ±60°) 돌격 피해 감소 비율 */
      chargeReduce: 0.5,
      /** 창 사거리 증가 비율 */
      reachBonus: 0.5,
      /** 돌격 피해 반사 배율: 기병 / 보병 */
      reflectCavalry: 2,
      reflectInfantry: 1,
      /** 받는 화살 피해 배율 */
      arrowTakenMul: 1.5,
      /** 창벽진·파이크 방진 병사가 적 보병과 몸으로 밀칠 때 밀리는 몫 (1 = 보통, 작을수록 버팀) */
      bodyHold: 0.3,
      /** (파이크 방진 전용 효과 — 창벽진은 없음) */
      hitPush: 0,
      infantrySlow: 0,
      infantryPushChance: 0,
      infantryPush: 0,
      sideMoraleMul: 1,
      levelRanks: 0,
    },
    /**
     * 파이크병: 파이크 방진 (토글) — 창벽진의 상위 호환. 같은 이름의 값은 창벽진과 같은 뜻
     * + 대보병: 정면의 적 보병이 파이크 거리 안이면 전진 속도 감소·확률적으로 밀려남
     */
    pikeSquare: {
      name: '파이크 방진',
      icon: '✳',
      setTime: 2.5,
      releaseTime: 1.2,
      spacingMul: 0.68,
      /** 정면 돌격 피해 감소 (기병·보병 모두) */
      chargeReduce: 0.65,
      /** 파이크 사거리는 고정 (방진으로 늘지 않음) */
      reachBonus: 0,
      reflectCavalry: 2.5,
      reflectInfantry: 1.5,
      arrowTakenMul: 1.75,
      /** 정면 적 보병: 파이크 거리 안에서 전진 속도 감소 비율, 초당 뒤로 밀려날 확률, 미는 세기 */
      infantrySlow: 0.6,
      infantryPushChance: 0.35,
      infantryPush: 2.4,
      /** 방진 파이크가 정면 보병을 찌르면 그 적을 파이크 거리 쪽으로 밀어냄 (세기) */
      hitPush: 2.2,
      /** 측면·후방 공격을 받을 때 사기 하락 배율 (방진은 옆·뒤가 무방비) */
      sideMoraleMul: 2,
      /** 앞 몇 열이 파이크를 겨누는지 (나머지는 비스듬히) */
      levelRanks: 4,
    },
    /**
     * 대방패병: 방패 대형 (토글, 테스투도) — 촘촘히 붙어 방패를 맞대 상자 모양 방패 벽.
     * 앞열 = 정면, 양 끝 열 = 바깥 옆, 안쪽·뒷열 = 머리 위 지붕. 후방은 방패가 없음
     */
    testudo: {
      name: '방패 대형',
      icon: '▣',
      /** 완성까지 / 푸는 데 걸리는 시간 (초) */
      setTime: 2,
      releaseTime: 1,
      /** 대형 간격 배율 (촘촘하게) */
      spacingMul: 0.72,
      /** 받는 화살 피해 감소: 정면·위(가파르게 떨어지는 화살) / 측면 (후방은 그대로) */
      arrowFront: 0.8,
      arrowSide: 0.5,
      /** 이 각도(도) 이상 내리꽂히는 화살은 '위에서' 온 것으로 봄 (지붕 방패) */
      arrowTopPitch: 40,
      /** 정면 근접 막기 확률 추가 (%p) */
      frontBlock: 0.12,
      /** 정면 돌격(모멘텀 공격·기병 돌격) 피해 감소 */
      chargeReduce: 0.3,
      /** 정면 기병 돌격이 돌파로 이어지지 않을 확률 (방패 벽, 부딪힐 때마다 판정 → 1 이면 다 짠 대형은 정면 돌파 불가) */
      breakResist: 1,
      /** 정면 기병 돌격에 부딪힌 방패병이 넘어지지 않고 버틸 확률 */
      knockResist: 0.5,
      /** 정면 기병 돌격이 방패 벽에 부딪힐 때 말 속도 감소 */
      chargeStop: 0.35,
      /** 이동 속도 배율 (달리기 불가) */
      speedMul: 0.5,
      /** 공격: 앞 몇 열만 · 피해 배율 */
      attackRanks: 1,
      damageMul: 0.5,
      /** 방패 대형으로 움직일 때 스태미나 소모 배율 */
      moveDrainMul: 1.6,
    },
    /** 기병: 쐐기대형 (토글) */
    wedge: {
      name: '쐐기대형',
      icon: '🔺',
      /** 대형 전환 시간 (초) */
      formTime: 2,
      /** 가운데에서 한 열 멀어질 때마다 뒤로 처지는 거리 (열 간격 배율) */
      backPerCol: 0.9,
      /** 옆 간격 배율 (좁혀서 뾰족하게) */
      spacingMul: 0.8,
      /** 돌진 속도 / 돌진 피해 증가 */
      chargeSpeed: 0.25,
      chargeDamage: 0.5,
      /** 일반 대기 창벽(창벽진 아님)의 막는 세기를 이만큼 깎음 → 돌파 가능 (창벽진은 못 뚫음) */
      pierce: 0.3,
    },
  },
  /**
   * 창벽: 창병이 돌격을 막고 반격하는 조건.
   *  - 부대가 바라보는 방향 기준 좌우 unitAngle(도) 안에서 들어온 돌격만
   *  - 부딪힌 창병도 기병 쪽을 soldierAngle(도) 안으로 보고, 창을 다 내린 상태여야 함
   *    (몸을 크게 돌리면 setTime 초 동안 창을 다시 내리는 중 → 그 사이엔 못 막음)
   *  - 대기 진형 완성: 효과 100%, 근접전 중(진형 깨짐): engagedMul
   */
  spearWall: {
    unitAngle: 60,
    soldierAngle: 70,
    /** 창을 다시 내리는 데 걸리는 시간 (병사마다 이 범위에서 랜덤, 초) */
    setTime: [1.5, 2.0] as [number, number],
    /** 이 각도(도) 이상 몸을 돌리면 창을 다시 내려야 함 */
    resetTurn: 60,
    /** 제자리에서 이 거리(m) 넘게 벗어나면 창을 들었다가 다시 내려야 함 */
    resetMove: 3,
    /** 창벽진 없이 일반 대기 진형일 때 창벽 세기 (창벽진을 켜야 확실히 막음) */
    holdMul: 0.5,
    engagedMul: 0.25,
    /** 대기 진형이 근접전을 이 시간(초) 넘게 이어 가면 '진형이 깨진' 것으로 봄 */
    freshMelee: 3,
    /** 측면·후방 돌격 피해 배율 (근접 측면 보너스와 별개) */
    chargeSideMul: { flank: 1.25, rear: 1.5 },
    /** 측면·후방 돌격에 맞은 병사 1명당 부대 사기 하락 배율, 후방 돌파 시작 순간 추가 사기 하락 */
    chargeSideMorale: { flank: 1.8, rear: 3 },
    rearBreakShock: 12,
  },
  /**
   * 모멘텀(속도) 공격 보너스: 피해 배율 = 1 + factor × (공격 시작 순간 속도 / 병과 최대 속도).
   * 속도 기억은 decay(/초)로 줄어들고, 공격 한 번에 소모됨 → 달려와 부딪힌 첫 공격만 강함.
   */
  momentum: {
    factor: { spear: 0.3, sword: 0.3, archer: 0.2, cavalry: 1.0 } as Record<string, number>,
    decay: 1.4,
    /** factor×속도비 가 이 값 이상이면 넘어뜨릴 수 있음, 넘어뜨릴 확률 배율 */
    knockdownAt: 0.22,
    knockdownChance: 1.6,
    /** 넘어진 동안(무방비) 명중률 보너스 (누운 적은 아예 막지 못함), 누운 적 추가 피해 */
    downedHitBonus: 0.35,
    downedDamageMul: 1.5,
    /** 돌격하는 말이 누운 병사를 밟을 때 피해 배율 */
    trampleMul: 0.5,
    /** 창벽 반격: 속도비 이 이상(달리기)으로 대기 창병 정면에 달려들면, 공격자가 창병 피해×배율×속도비 만큼 받음 */
    braceMin: 0.7,
    braceCounter: 1.4,
  },
  /** 기병 돌파 (자동): 최대 속도의 speedRatio 이상으로 적 부대와 부딪히면 진형을 뚫고 지나감 */
  breakthrough: {
    speedRatio: 0.7,
    /** 돌파 중 충돌 피해 배율 (돌파는 살상보다 진형 붕괴·넘어뜨리기가 주목적) */
    damageMul: 0.55,
    /** 적을 칠 때마다 속도 × 이 값 */
    speedLossPerHit: 0.93,
    /** 이 속도 비율 아래로 떨어진 기병이 절반을 넘으면 돌파 실패 → 근접전 */
    stallRatio: 0.45,
    maxTime: 9,
    /** 맞은 병사 넘어짐 시간 배율 (1 = 클립 기본, 무방비 ~1.6초) */
    knockdownRate: [0.85, 1.15] as [number, number],
    /** 맞은 부대 사기 하락 (병사 1명 칠 때마다) */
    moraleHit: 0.9,
    /** 옆으로 튕겨내는 힘 */
    sidePush: 3.2,
    /** 돌파 후 내부 쿨다운 (초): 이 동안 돌파 재발동 없음, 각자 돌아 대형 재정비 */
    cooldown: 8,
    /** 재정비 중 속도 (걷기 속도 배율, 구보) */
    reformSpeed: 1.4,
    /** 통과 후 적 진형 뒤로 이만큼 더 달린 뒤 각자 감속 → 개별 회전 → 재집결 (m) */
    exitRun: 14,
    /** 통과 후 직진 최대 시간 (초): 적이 붙어 있지 않으면 이 뒤엔 회전 시작 */
    exitMaxTime: 6,
    /** 재정비 후 쿨다운이 남았으면 적과 이 거리 밖에서 멈춰 대기 (m) */
    reformHoldDistance: 24,
    /** 적 진형 안에서 멈춘 것으로 보는 시간 (→ 스탠딩 파이트) */
    stallTime: 1.2,
  },
  /**
   * 기병 기동. 부대 앵커(대형 앞줄 중앙)가 슬롯 '목표점'을 정하고, 기병은 각자 느슨하게 따라감.
   * 큰 방향 전환(bigTurnAngle 이상): 각자 감속 → 각자 제자리 근처에서 회전 → 다 돈 기병부터 새 슬롯으로 →
   * regroupRatio 이상이 돌면 부대 전체 가속.
   */
  cavalryNav: {
    /** 이 속도(m/s) 이하 = 거의 정지 → 제자리 회전 허용 */
    pivotSpeed: 1.2,
    /** 회전 반경 (m): 걷는 속도일 때 / 전속력일 때 (사이는 속도에 비례) */
    turnRadiusWalk: 3,
    turnRadiusFull: 12,
    /** 목표가 측면·뒤(진행 방향 기준 90도 이상)면 이 속도(걷기 배율)까지 줄여 좁게 돈 뒤 다시 가속 */
    sharpTurnSpeed: 0.85,
    /** 이 각도(라디안) 안으로 방향을 틀면 다시 전속 가속 */
    alignAngle: 0.45,
    /** 조향: 각도 오차 → 회전 속도 이득, 회전 속도 스무딩(/초) */
    steerGain: 1.6,
    steerSmooth: 4,
    /** 목표 이동 예측 최대 시간 (초) */
    leadMax: 2.5,
    /** 가속/감속 (m/s²) */
    accel: 3.3,
    decel: 5.2,
    /** 이 각도(라디안, ≈30°) 이하의 방향 변화는 멈추지 않고 각자 부드럽게 조향, 넘으면 감속→개별 회전→재집결 */
    bigTurnAngle: 0.52,
    /** 감속 시작 타이밍 개인차 (0 ~ 이 값 초) */
    brakeDelayMax: 0.5,
    /** 감속 거리 (m): 이 거리 안에 회전 속도까지 줄임 */
    brakeDistance: 7.5,
    /** 개별 회전 속도 (걷기 속도 배율) */
    turnSpeed: 0.55,
    /** 개인차 범위 (±비율): 회전 반경·회전 속도 */
    personalVar: 0.3,
    /** 회전 시작 시 말 동작(앞발 들기·고개 흔들기 등)을 할 확률 */
    turnMotionChance: 0.5,
    /** 방향을 다 튼 기병 비율이 이 이상이면 부대 전체 가속 시작 */
    regroupRatio: 0.7,
    /** 개별 회전 최대 대기 시간 (초): 넘으면 비율과 상관없이 출발 */
    regroupMaxTime: 5,
    /** 슬롯 추종 이득: 느릴 때(느슨하게 모임) → 빠를 때(대형이 잡힘) */
    looseGainSlow: 0.3,
    looseGainFast: 0.9,
    /** 슬롯 보정으로 낼 수 있는 최대 추가 속도 (m/s) */
    catchUpMax: 3.3,
    /** 슬롯 주변 개인 흔들림 (m): 앞뒤 / 좌우 */
    looseAmp: 1.1,
    looseLat: 0.35,
    /** 회전 속도 스무딩 (/초): 순간적으로 각지게 꺾이지 않게 */
    yawSmooth: 6,
    /** 맵 경계 여유 (m): 앞쪽 예상 지점이 이 안쪽을 벗어나면 맵 안쪽으로 조향 */
    edgeMargin: 18,
  },
  /**
   * 스태미나 (0~100). 초당 변화량.
   * 소모: 달리기 > 전투 > 걷기, 병과 weight 배율.
   * 회복: 전투 중 없음, 이동 중 50%, 대기 100%.
   */
  stamina: {
    // 기준 (weight 1.0, 생생함 100 → '지침' 시작 60 = 40 소모):
    //   계속 달리기 40 / 0.667 ≈ 60초, 계속 전투 40 / 0.444 ≈ 90초
    runDrain: 0.667,
    combatDrain: 0.444,
    /** 걷기: 거의 소모 없음 (걷는 동안 회복이 더 큼) */
    walkDrain: 0.02,
    recoverIdle: 1.1,
    /** 걷는 중 회복 비율 (달리는 중엔 회복 없음) */
    recoverMovingRatio: 0.5,
    recoverRunningRatio: 0,
    /** 효율이 이동 속도에 반영되는 정도 (1 = 효율 그대로, 0.6 = 탈진 시 속도 60%가 아닌 ~60% 감쇠 반영) */
    speedInfluence: 0.6,
    /** 이동 중으로 보는 병사 속도 / 비율 */
    movingSpeed: 0.4,
    movingRatio: 0.3,
    /** 말 (기병): 달리기 소모가 크고, 전투 중엔 조금만 소모 */
    horse: { runDrain: 0.75, combatDrain: 0.15, walkDrain: 0.02, recoverIdle: 1.4, chargeImpact: 0.8, breakthrough: 7 },
    /** 지친 모습: 숨 헐떡임/구부정함 강도 */
    fatigueLook: 1,
  },
  /**
   * 사기 (0~100). 0이 되면 패주.
   * 하락: 사상자(최근 손실이 몰릴수록 더 큼), 측면·후방 공격, 수적 열세, 피로, 근처 아군 패주/전멸, 돌격.
   * 회복: 적과 떨어져 있을 때 천천히 (최대치는 손실 비율만큼 낮아짐).
   */
  morale: {
    /**
     * 병사 1명 사망당 하락, 최근 손실 1명당 추가 비율 (최근 손실은 recentHalfLife 초마다 절반).
     * 병과 기본 인원(unitSize) 부대 기준 값 → 실제로는 손실률(%) 기준이 되도록 '기본 인원 ÷ 부대 인원' 배 (작은 부대는 1명 손실이 더 큼)
     */
    perDeath: 2.6,
    recentMul: 0.15,
    recentHalfLife: 8,
    /** 사상자 비율에 따른 사기 상한: 100 - 손실비율 × capLoss */
    capLoss: 100,
    /** 우리 병사를 노리는 적 1명당 초당 하락 (부대 대형 기준 측면 / 후방), 초당 최대 */
    flankDrain: 0.13,
    rearDrain: 0.3,
    positionDrainMax: 7,
    /** 근처(localRadius) 적/아군 병사 비율이 outnumberedAt 이상이면 초당 (비율-outnumberedAt)×outnumberedDrain */
    localRadius: 16,
    outnumberedAt: 1.4,
    outnumberedDrain: 0.9,
    /** 스태미나 효율이 낮으면 하락 배율 (1 + (1-효율) × fatigueMul) */
    fatigueMul: 0.8,
    /** 개별 타격: 측면 / 후방 명중 시 하락, 화살 명중 시 하락 */
    flankHit: 0.3,
    rearHit: 0.6,
    arrowHit: 0.18,
    /** 근처(nearbyRadius) 아군 부대 패주 / 전멸 시 하락, 적 부대 패주 시 상승 */
    nearbyRadius: 45,
    allyRout: 12,
    allyDestroyed: 9,
    enemyRout: 6,
    /** 교전이 없고 적이 calmRadius 밖이면 초당 회복 */
    calmRadius: 22,
    recover: 2.2,
    /** 병과별 사기 하락 배율 (낮을수록 단단함) */
    resist: { spear: 0.9, sword: 0.85, archer: 1.25, cavalry: 0.95, peasantSpear: 1.25, peasantScythe: 1.2 } as Record<string, number>,
    /** 동요(이 값 미만)하면 공격·방어 배율 */
    waverAt: 20,
    waverEfficiency: 0.88,
  },
  /** 패주: 도망 → 안전해지면 재집결, 두 번째 패주는 붕괴(전장 이탈) */
  rout: {
    /** 패주 최소 시간 (초) 후, 적이 safeRadius 안에 없는 시간이 safeTime 이상이면 재집결 */
    minTime: 7,
    safeRadius: 26,
    safeTime: 4,
    /** 재집결 시 사기 */
    rallyMorale: 40,
    /** 남은 병력이 이 비율 미만이면 재집결 불가 (붕괴) */
    minRallyRatio: 0.25,
    /** 재집결 가능 횟수 (이후 패주는 붕괴: 맵 밖으로 이탈) */
    maxRallies: 1,
    /** 패주 중 방어 배율, 맵 가장자리 이탈 여유 */
    defenseMul: 0.35,
    edgeMargin: 6,
  },
  /** 측면/후방 공격 보너스 (공격자 위치 기준, 맞는 병사가 바라보는 방향과 비교) */
  flank: {
    /** 정면: 각도 < frontAngle, 후방: > rearAngle (도) */
    frontAngle: 60,
    rearAngle: 120,
    hitBonus: { flank: 0.1, rear: 0.18 },
    damageMul: { flank: 1.15, rear: 1.3 },
    /** 화살: 뒤에서 맞으면 피해 배율 */
    arrowRearMul: 1.25,
  },
  /**
   * 지형. 효과 배율은 1 = 평지 기준.
   *  speed: 이동속도 / cavSpeed: 기병 이동속도(없으면 speed) / stamina: 스태미나 소모 / charge: 돌진력(모멘텀·돌파)
   *  defense: 방어 배율 / accuracy: 이 지형 안 궁병 명중률 / spacing: 대형 간격 배율
   *  conceal: 은폐(멀리서 잘 안 보임) / moraleDrain: 안에 있는 동안 사기 하락(/초)
   *  tripChance: 기병이 달릴 때 초당 넘어질 확률 / recover: 대기 중 스태미나 회복 배율
   */
  terrain: {
    /** 지형 타입 칸 크기 (m) */
    cell: 2,
    /** 돌진력이 이 값 미만인 지형에선 기병 돌파 발동 불가 */
    breakthroughMinCharge: 0.5,
    types: {
      grass: { name: '평지(초원)', icon: '🌾', color: 0x7da34c, speed: 1, stamina: 1, charge: 1 },
      road: { name: '도로', icon: '🛤', color: 0xb39a6e, speed: 1.1, stamina: 0.8, charge: 1 },
      forest: { name: '숲', icon: '🌲', color: 0x4e6e35, speed: 0.7, cavSpeed: 0.5, stamina: 1.3, charge: 0.4, accuracy: 0.6, conceal: true, spacing: 1.2, recover: 1.2 },
      mud: { name: '진흙/습지', icon: '🟤', color: 0x6b5a3c, speed: 0.6, stamina: 1.6, charge: 0.3, defense: 0.9, recover: 0.5 },
      ford: { name: '얕은 여울', icon: '🌊', color: 0x6f8f9c, speed: 0.55, stamina: 1.7, charge: 0.2, defense: 0.8, moraleDrain: 0.4, recover: 0.5 },
      rock: { name: '바위지대', icon: '🪨', color: 0x8f8a80, speed: 0.75, stamina: 1.3, charge: 0.5, tripChance: 0.015, spacing: 1.15 },
      sand: { name: '모래/자갈', icon: '🏖', color: 0xc9b98a, speed: 0.85, stamina: 1.2, charge: 0.8 },
      bridge: { name: '나무 다리', icon: '🌉', color: 0x8a6a45, speed: 1, stamina: 1, charge: 0.8 },
    } as Record<string, TerrainTypeConfig>,
    /** 경사·고지 (적용은 지형 효과 단계에서) */
    slope: {
      /** 오르막: 경사(높이/거리) 1 당 이동속도 감소, 스태미나 증가(최대 +50%) */
      upSpeedLoss: 1.2,
      upStaminaGain: 2.5,
      upStaminaMax: 0.5,
      /** 내리막: 이동속도 소폭 증가, 돌진력 증가(최대 +30%) */
      downSpeedGain: 0.4,
      downChargeGain: 1.5,
      downChargeMax: 0.3,
      /** 이 경사(높이/거리, ≈31°) 이상은 이동 불가 */
      impassable: 0.6,
      /** 고지 우위: 상대보다 이 높이(m) 이상 높으면 근접 공격·방어 +10% */
      highGroundDiff: 1.2,
      /** 근접전: 맞붙은 두 병사 높이 차 이 이상이면 고지 우위 (1~2m 거리라 작게) */
      meleeHighDiff: 0.1,
      highGroundBonus: 0.1,
      /** 궁병: 높은 곳에서 쏘면 사거리 +20%, 낮은 곳에서 위로 쏘면 -15% */
      archerHighRange: 0.2,
      archerLowRange: -0.15,
      /** 고지: 사기 하락 -10%, 평온할 때 사기 회복 (/초) */
      highGroundMorale: 0.1,
      highGroundMoraleGain: 0.5,
    },
    /** 지형 메시: 청크 크기(m), 정점 간격(m) — 모바일/저품질은 lowResStep */
    chunk: 50,
    step: 1,
    lowResStep: 2,
  },
  /** 경로탐색 (지형 격자 A*) */
  /** 지형지물 (바위·나무) */
  obstacles: {
    /** 이 높이(m) 미만 바위는 밟고 넘어감, 이상은 돌아가야 하는 큰 바위 */
    smallMaxHeight: 0.5,
    /** 바위지대 칸 바위 중 큰 바위(메시 크기 1.4~2.3) 비율 */
    bigChance: 0.12,
    /** 바위지대 칸마다 바위가 놓일 확률 */
    rockDensity: 0.38,
    /** 충돌 반경 배율 (메시 바닥 둘레 대비) */
    rockRadiusMul: 1,
    treeRadiusMul: 1,
    /** 경로탐색: 큰 바위 둘레에 더하는 여유 (m) */
    pathMargin: 0.6,
    /** 병사 충돌 반경: 보병 / 기병(말) */
    footRadius: 0.32,
    horseRadius: 0.75,
    /** 작은 바위를 밟고 지나갈 때 속도 배율 */
    smallRockSpeed: 0.85,
    /** 회피 조향: 앞을 내다보는 거리 (보병 / 기병) */
    lookFoot: 2.2,
    lookHorse: 5,
    /** 기병이 큰 바위를 정면으로 들이받음: 이 속도 이상이면 멈추고 피해 */
    crashSpeed: 3.5,
    crashDamage: 8,
    /** 기병이 작은 바위를 뛰어넘는 동작 (초, 높이 m) */
    hopTime: 0.45,
    hopHeight: 0.35,
  },
  pathfind: {
    /** 직선 경로의 최대 칸 비용이 출발·도착보다 이 배 이상이면 우회 경로 탐색 */
    detourThreshold: 1.25,
    /** A* 휴리스틱 계수 (가장 싼 지형 비용 이하 → 최단 보장) */
    heuristic: 0.9,
    maxNodes: 40000,
    /** 웨이포인트 도착 판정 거리 (m) */
    waypointReach: 6,
    /** 공격 명령 경로 재계산 주기 (초) / 목표가 이만큼 움직이면 재계산 (m) */
    replanInterval: 2,
    replanMove: 10,
    /** 목표가 이 거리 안이면 경로 없이 직진 (m) */
    directRange: 22,
  },
  /** 디버그 표시 (설정 메뉴) */
  /** 모병: 부대 비용 = (병과 기본 비용 ÷ 기본 인원) × 인원 + fixedCost (작은 부대 여러 개가 무조건 이득이 되지 않게) */
  recruit: {
    fixedCost: 50,
  },
  /**
   * 방어 무시 (근접 공격만, 화살 제외): 맞는 병사가
   *  1) 교전 자세가 아니면서 이동 중 (이동·진형 자리 찾기·회전·재집결·패주…) — 근접전 중 작은 발걸음·옆걸음은 제외
   *  2) 등을 보임: 공격이 바라보는 방향에서 rearAngle(도) 바깥(뒤쪽 120° 범위)에서 들어옴
   * 이면 방어력·막기 확률·막기 모션 모두 0 → 무조건 명중, 막는 모션 없이 바로 피격. 측면·후방 피해 보너스는 따로 그대로.
   */
  /**
   * 숲 은폐: 병사 절반 이상이 숲 칸에 있는 부대는 상대 진영에게 안 보임
   * (병사·깃발 렌더링 생략, 선택·공격 지정·적 AI·궁병 조준 불가).
   * 상대 병사 한 명이라도 sightRange 안에 들면 부대 전체가 발견됨 (달리는 부대는 runSightMul 배).
   * 근접 공격·화살 발사 후 exposeTime 초 동안 노출.
   */
  conceal: {
    sightRange: 25,
    runSightMul: 1.5,
    exposeTime: 5,
    /** 판정 주기 (초) */
    interval: 0.2,
    /** 아군 은폐 부대 반투명도 */
    allyOpacity: 0.45,
    /** 이 시간(초) 넘게 숨어 있다가 드러나야 '!' 발견 알림 */
    spotMinHidden: 1,
    ambush: {
      /** 은폐 상태가 끝난 뒤에도 이 시간(초) 안에 첫 공격이 들어가면 매복 */
      window: 12,
      /** 매복 공격 지속 시간 (초) / 공격 배율 */
      duration: 8,
      attackMul: 1.2,
      /** 매복당한 부대 사기 하락 (한 번) */
      moraleShock: 35,
    },
  },
  defenseIgnore: {
    rearAngle: 120,
    /** 이 속도(m/s) 이상으로 움직이면 이동 중 (근접전 옆걸음 0.7) */
    moveSpeed: 1.2,
    /** 적이 이 거리(공격 사거리 + m) 안이면 교전 자세로 봄 (붙는 중 포함) */
    engageMargin: 1.5,
    /** 교전 자세를 잠깐 벗어나도 이 시간(초) 동안은 교전 자세 유지 (작은 발걸음 흔들림 방지) */
    engageGrace: 0.6,
  },
  debug: { facing: false, stamina: false, targets: false, cavPath: false, colliders: false, sounds: false, spearWall: false, defenseIgnore: false, conceal: false, pikeRange: false, shieldDir: false, lof: false },
  /**
   * 사운드 (public/sounds/*.mp3). 같은 그룹 파일이 여러 개면 랜덤 재생.
   * 파일이 없거나 불러오지 못한 그룹은 합성 소리(synth)로 대신함.
   */
  sounds: {
    /** 전체 볼륨 (설정 메뉴에서 바뀜) */
    master: 0.8,
    /** 효과음 기본 볼륨 배율 (모든 그룹 vol 에 곱함) */
    sfxGain: 0.7,
    /** 동시에 재생할 수 있는 개별 효과음 최대 수 (루프 제외) */
    maxVoices: 12,
    /** 3D 거리 감쇠: 이 거리(m)까지는 원래 크기, 이후 inverse 감쇠 (rolloff 클수록 빨리 작아짐) */
    refDistance: 14,
    rolloff: 1.6,
    /** 카메라에서 이보다 먼 개별 효과음은 재생 안 함 */
    maxDistance: 120,
    /** 우선순위 = 거리 × (1 + centerWeight × 화면 중앙에서 벗어난 정도). 작을수록 먼저 재생 */
    centerWeight: 1.5,
    /** 상한에 걸렸을 때 새 소리가 이 배율만큼 더 중요해야 기존 소리를 끊고 재생 */
    replaceMargin: 1.25,
    /** 줌 아웃: 카메라 거리 near~far 사이에서 개별 효과음이 minIndividual 배까지 작아짐 */
    zoom: { near: 50, far: 150, minIndividual: 0.2 },
    /** 전투 소음 배경 루프: 싸우는 병사 수(full 명이면 최대) × (가까울 때 close ~ 멀 때 1) */
    ambience: { vol: 0.55, full: 120, close: 0.12 },
    /** 마스터 컴프레서 → 리미터 */
    compressor: { threshold: -20, knee: 10, ratio: 4, attack: 0.005, release: 0.25 },
    limiter: { threshold: -4, ratio: 20, attack: 0.001, release: 0.1 },
    /**
     * 그룹: 파일 목록, 볼륨, 동시 재생 상한, 최소 간격(초), 피치 랜덤 폭,
     * chance: 일반 상황 재생 확률 (중요한 순간은 항상), prio: 우선순위 배율 (클수록 덜 중요)
     */
    groups: {
      sword_clash: { files: ['sword_clash_1', 'sword_clash_2', 'sword_clash_3'], vol: 0.55, max: 4, gap: 0.08, pitch: 0.12, chance: 0.3, prio: 1 },
      shield_block: { files: ['shield_block_1', 'shield_block_2'], vol: 0.6, max: 3, gap: 0.08, pitch: 0.1, chance: 0.4, prio: 1 },
      death_cry: { files: ['death_cry_1', 'death_cry_2', 'death_cry_3', 'death_cry_4', 'death_cry_5'], vol: 0.6, max: 2, gap: 0.4, pitch: 0.1, chance: 0.25, prio: 0.8 },
      charge_shout: { files: ['charge_shout'], vol: 0.7, max: 1, gap: 2, pitch: 0.06, chance: 1, prio: 0.5 },
      arrow_single: { files: ['arrow_single'], vol: 0.45, max: 2, gap: 0.06, pitch: 0.18, chance: 1, prio: 1.2 },
      arrow_volley: { files: ['arrow_volley'], vol: 0.75, max: 2, gap: 0.3, pitch: 0.06, chance: 1, prio: 0.6 },
      horse_gallop: { files: ['horse_gallop'], vol: 0.6, max: 4, gap: 0, pitch: 0, chance: 1, prio: 1 },
      horse_neigh: { files: ['horse_neigh'], vol: 0.5, max: 1, gap: 1, pitch: 0.1, chance: 1, prio: 1 },
      horse_neigh_charge: { files: ['horse_neigh_charge'], vol: 0.6, max: 2, gap: 0.25, pitch: 0.08, chance: 1, prio: 0.6 },
      horse_snort: { files: ['horse_snort_1', 'horse_snort_2'], vol: 0.4, max: 2, gap: 0.6, pitch: 0.1, chance: 1, prio: 1.5 },
      step_grass: { files: steps('step_grass', 8), vol: 0.32, max: 4, gap: 0, pitch: 0.1, chance: 1, prio: 1.6 },
      step_dirt: { files: steps('step_dirt', 5), vol: 0.32, max: 4, gap: 0, pitch: 0.1, chance: 1, prio: 1.6 },
      step_mud: { files: steps('step_mud', 8), vol: 0.32, max: 4, gap: 0, pitch: 0.1, chance: 1, prio: 1.6 },
      step_water: { files: steps('step_water', 8), vol: 0.32, max: 4, gap: 0, pitch: 0.1, chance: 1, prio: 1.6 },
      step_swamp: { files: steps('step_swamp', 8), vol: 0.32, max: 4, gap: 0, pitch: 0.1, chance: 1, prio: 1.6 },
      battle_ambience: { files: ['battle_ambience'], vol: 1, max: 1, gap: 0, pitch: 0, chance: 1, prio: 1 },
      // 테크트리 (화면 효과음, 위치 없음): 강화 '딸깍' / 마스터 '팡'+종 / 숨겨진 노드 등장 짧은 종소리. files 가 비어 있거나 못 불러오면 Web Audio 합성 소리
      // → 파일로 바꾸려면 public/sounds/에 mp3 를 넣고 files: ['techtree_upgrade'] 처럼 적기
      techtree_upgrade: { files: [], vol: 0.7, max: 2, gap: 0.05, pitch: 0.04, chance: 1, prio: 1 },
      techtree_master: { files: [], vol: 0.8, max: 1, gap: 0.2, pitch: 0, chance: 1, prio: 1 },
      techtree_reveal: { files: [], vol: 0.6, max: 2, gap: 0.05, pitch: 0.03, chance: 1, prio: 1 },
      // 명령 확인 (화면 효과음, 작게): 근접 공격 = 칼 맞부딪힘, 궁병 공격 = 활시위 당김(bow_draw), 이동 = 북 한 번
      // files 가 비면 합성 소리 → 파일로 바꾸려면 public/sounds/에 mp3 를 넣고 files: ['bow_draw'] 처럼 적기
      order_melee: { files: ['sword_clash_1', 'sword_clash_2', 'sword_clash_3'], vol: 0.28, max: 1, gap: 0.12, pitch: 0.08, chance: 1, prio: 1 },
      bow_draw: { files: [], vol: 0.45, max: 1, gap: 0.12, pitch: 0.05, chance: 1, prio: 1 },
      order_move: { files: [], vol: 0.35, max: 1, gap: 0.12, pitch: 0.05, chance: 1, prio: 1 },
      // 쇠뇌: 장전 '딸깍'(시위가 걸쇠에 걸림) / 발사 '퉁'. files 가 비면 합성 소리 → public/sounds/에 mp3 를 넣고 files: ['crossbow_shot'] 처럼 적기
      crossbow_reload: { files: [], vol: 0.45, max: 3, gap: 0.05, pitch: 0.12, chance: 0.5, prio: 1.3 },
      crossbow_shot: { files: [], vol: 0.6, max: 3, gap: 0.05, pitch: 0.1, chance: 1, prio: 1.1 },
    } as Record<string, SoundGroup>,
    /** 지형별 발소리 그룹 (여러 개면 걸음마다 랜덤) */
    stepByTerrain: {
      grass: ['step_grass'],
      road: ['step_dirt'],
      forest: ['step_grass', 'step_dirt'],
      mud: ['step_mud', 'step_swamp'],
      ford: ['step_water'],
      rock: ['step_dirt'],
      sand: ['step_dirt'],
    } as Record<string, string[]>,
    arrows: {
      /** 이 시간(초) 동안 한 부대에서 쏜 화살 수를 모아 판단 */
      window: 0.5,
      /** 이 수 이상(단, 부대 병력 × volleyRatio 가 더 작으면 그 수)이면 낱개 대신 일제 사격 소리 한 번 */
      volleyMin: 10,
      volleyRatio: 0.33,
    },
    horse: {
      /** 대기 중인 말: 콧김 간격(초) */
      snortMin: 8,
      snortMax: 20,
      /** 돌격 시작 시 부대당 울음 1회 + 이 확률로 1회 더 */
      chargeSecondChance: 0.6,
      /** 회전·피격·놀람 때 울음 확률 */
      neighChance: 0.06,
      /** 말발굽 루프: 걷기~질주 재생 속도, 이 속도(m/s) 이하면 무음 */
      gallopRateMin: 0.55,
      gallopRateMax: 1.25,
      gallopMinSpeed: 0.6,
    },
    steps: {
      /** 한 사람 걸음 간격(초): 걷기 / 달리기 */
      walkInterval: 0.55,
      runInterval: 0.34,
      /** 부대 인원이 많을수록 한 박자에 겹쳐 재생하는 조각 수 (최대) */
      maxLayers: 2,
      /** 발소리를 내는 부대 수 (카메라에 가까운 순) */
      maxUnits: 5,
      /** 이 속도(m/s) 미만이면 발소리 없음 */
      minSpeed: 0.35,
    },
    /** 돌격 함성: 보병 부대가 공격 명령으로 적에게 달려들 때 (부대당 쿨다운) */
    shoutCooldown: 25,
    shoutMinSoldiers: 8,
  },
  /**
   * 조작 (우클릭·탭 명령, 더블클릭 달리기, 표시)
   * 효과음은 sounds.groups 의 order_melee / bow_draw / order_move
   */
  controls: {
    /** 같은 대상을 이 시간(ms) 안에 두 번 우클릭(모바일 탭)하면 달리기 */
    doubleClickMs: 300,
    /** 두 번째 클릭이 같은 땅으로 인정되는 화면 거리(px) */
    doubleClickPx: 28,
    /** 이 거리(px) 이상 끌면 클릭이 아니라 드래그 (마우스) */
    dragPx: 8,
    /** 모바일: 이 시간(ms) 이상 누른 채 끌면 진형 지정 (짧게 끌면 화면 이동) */
    longPressMs: 350,
    /** 이동 마커: 색 · 보이는 시간(초) · 원 반지름(m) */
    moveMarkerColor: 0x2a5cb4,
    runMarkerColor: 0x163370,
    markerTime: 1.2,
    markerRadius: 1.6,
    /** 공격 대상 부대 강조: 색 · 시간(초) · 깜빡임 횟수 */
    attackFlashColor: 0x9e2b22,
    attackFlashTime: 0.9,
    attackFlashBlinks: 3,
    /** 사거리 표시 */
    showArcherRange: true,
    /** 창병·파이크병 창 사거리도 표시 (설정 메뉴) */
    showSpearReach: false,
  },
  /** 재화 (골드 하나): 모병·보충·재훈련·테크 */
  economy: {
    /** 처음 달성한 별 1개당 골드 (캠페인·전술 교본) */
    starGold: 200,
    /** 이미 깬 스테이지를 연속으로 다시 이길 때 기본 보상 배율 (1회째, 2회째, … 마지막 값 고정). 새 스테이지를 깨면 처음으로 */
    replayFactors: [1, 0.8, 0.6, 0.5],
    /** 예전 저장의 남은 훈장 1개 → 골드 */
    medalToGold: 200,
    /** 재훈련(병과 교환) 비용 = 새 병과 1명 비용 × 인원 × 이 비율 */
    retrainRate: 0.5,
    /** 재훈련하면 경험치가 이 비율만 남음 */
    retrainXpKeep: 0.5,
  },
  /** 렌더 품질 (설정 메뉴에서 변경) */
  render: {
    /** 애니메이션 LOD 거리 배율 (작을수록 가까운 병사만 매 프레임 포즈 계산) */
    lodScale: 1,
    /** 이 거리(m, lodScale 배율 적용)보다 먼 병사는 문장·버클·토시 띠 같은 작은 장식을 그리지 않음 */
    detailDist: 38,
  },
  /** 테크트리 연출 */
  techFx: {
    /** 마스터 순간 금색 파편 수 (모바일은 절반) */
    particles: 40,
    /** 숨겨진 노드 등장: 선이 뻗는 시간 → 노드가 튀어나오는 시간 (초) */
    lineTime: 0.5,
    popTime: 0.38,
    /** 초기화로 사라질 때: 노드가 줄어드는 시간 → 선이 거둬지는 시간 (초) */
    hideNodeTime: 0.25,
    hideLineTime: 0.4,
    /** 파생 병과 묶음 펼침 (병과 네모가 나타난 뒤): 선 · 튀어나옴 · 노드 사이 간격 (초) — 합 ≈ 0.5초 */
    groupLineTime: 0.16,
    groupPopTime: 0.22,
    groupStagger: 0.04,
  },
  /** 직접 그린 에셋 (public/art/) — 파일이 없으면 기본 그림 사용 */
  art: {
    /** emblem.png 를 흰색 단색 문장으로 바꿔 쓸지 (false 면 원래 색 그대로) */
    emblemWhite: true,
    /** 배경 제거: 가장자리 바탕색과 이 거리(0~441, RGB) 안의 픽셀을 투명하게 */
    keyTolerance: 48,
  },
};

/** 스태미나 단계 (3단계에서 소모/회복 로직 연결) */
export interface StaminaStage {
  name: string;
  min: number; // 이 값 이상이면 해당 단계
  efficiency: number; // 공격·방어·이동속도·명중률 배율
  color: string; // UI 색
  animRate: number; // 애니메이션 속도 배율
}

export const STAMINA_STAGES: StaminaStage[] = [
  { name: '생생함', min: 80, efficiency: 1.0, color: '#5ee07a', animRate: 1.0 },
  { name: '활기참', min: 60, efficiency: 0.9, color: '#b6e35a', animRate: 1.0 },
  { name: '지침', min: 40, efficiency: 0.75, color: '#f2c94c', animRate: 0.95 },
  { name: '숨이참', min: 20, efficiency: 0.55, color: '#f2994a', animRate: 0.8 },
  { name: '탈진함', min: 0, efficiency: 0.33, color: '#eb5757', animRate: 0.65 },
];

export function staminaStage(stamina: number): StaminaStage {
  for (const s of STAMINA_STAGES) if (stamina >= s.min) return s;
  return STAMINA_STAGES[STAMINA_STAGES.length - 1];
}

/** 사기 단계 (UI 표시) */
export interface MoraleState {
  name: string;
  color: string;
}

export function moraleState(morale: number, routing = false, shattered = false): MoraleState {
  if (shattered) return { name: '붕괴', color: '#9b51e0' };
  if (routing) return { name: '패주', color: '#eb5757' };
  if (morale >= 70) return { name: '굳건함', color: '#5aa0ff' };
  if (morale >= 40) return { name: '안정', color: '#8fc1f0' };
  if (morale >= CONFIG.morale.waverAt) return { name: '흔들림', color: '#f2c94c' };
  return { name: '동요', color: '#f2994a' };
}

/**
 * 기병 회전 반경 (m): 속도에 비례. 거의 정지(pivotSpeed 이하)면 0 = 제자리 회전.
 * pivot → 걷기: 0 → turnRadiusWalk, 걷기 → 전속력: turnRadiusWalk → turnRadiusFull
 */
export function cavTurnRadius(v: number, walk: number, vmax: number): number {
  const c = CONFIG.cavalryNav;
  if (v <= c.pivotSpeed) return 0;
  if (v <= walk) return (c.turnRadiusWalk * (v - c.pivotSpeed)) / Math.max(0.01, walk - c.pivotSpeed);
  return c.turnRadiusWalk + (c.turnRadiusFull - c.turnRadiusWalk) * Math.min(1, (v - walk) / Math.max(0.01, vmax - walk));
}

/** 회전 반경 r 로 돌 수 있는 최대 속도 (cavTurnRadius 의 역함수) */
export function cavSpeedForRadius(r: number, walk: number, vmax: number): number {
  const c = CONFIG.cavalryNav;
  if (r >= c.turnRadiusFull) return vmax;
  if (r >= c.turnRadiusWalk) return walk + ((r - c.turnRadiusWalk) / (c.turnRadiusFull - c.turnRadiusWalk)) * (vmax - walk);
  return c.pivotSpeed + (Math.max(0, r) / c.turnRadiusWalk) * (walk - c.pivotSpeed);
}

/** 모병 병력을 병과 범위(minSize~maxSize)로 제한 */
export function clampSize(t: UnitTypeConfig, n: number) {
  return Math.max(t.minSize, Math.min(t.maxSize, Math.round(n)));
}

/** 부대 비용 = (기본 비용 ÷ 기본 인원) × 인원 + 부대 고정비 */
export function unitCost(t: UnitTypeConfig, n: number) {
  return Math.round((t.cost / t.unitSize) * clampSize(t, n)) + CONFIG.recruit.fixedCost;
}
