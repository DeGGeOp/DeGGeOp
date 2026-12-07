/**
 * 밸런스/튜닝 값 모음. 수치 조정은 이 파일만 고치면 된다.
 */
import type { WeaponType } from '../units/Weapons';

export type UnitTypeId = 'spear' | 'sword' | 'archer' | 'cavalry';

export interface UnitTypeConfig {
  id: UnitTypeId;
  name: string;
  weapon: WeaponType;
  /** 1부대 병력 */
  size: number;
  /** 기본 대형 가로 열 수 */
  cols: number;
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
  /** 모병 비용 */
  cost: number;
  /** 상대 병과별 피해 배율 */
  bonusVs: Partial<Record<UnitTypeId, number>>;
  /** 이번 단계에서 전투 배치 가능 여부 */
  implemented: boolean;
}

export const UNIT_TYPES: Record<UnitTypeId, UnitTypeConfig> = {
  spear: {
    id: 'spear',
    name: '창병',
    weapon: 'spear',
    size: 30,
    cols: 10,
    hp: 100,
    attack: 30,
    defense: 50,
    damage: 13,
    reach: 1.9,
    attackInterval: 1.35,
    walkSpeed: 1.45,
    cost: 400,
    bonusVs: { cavalry: 2.0 },
    implemented: true,
  },
  sword: {
    id: 'sword',
    name: '검병',
    weapon: 'sword',
    size: 30,
    cols: 10,
    hp: 100,
    attack: 46,
    defense: 32,
    damage: 16,
    reach: 1.15,
    attackInterval: 1.1,
    walkSpeed: 1.55,
    cost: 500,
    bonusVs: { spear: 1.25 },
    implemented: true,
  },
  archer: {
    id: 'archer',
    name: '궁병',
    weapon: 'bow',
    size: 30,
    cols: 10,
    hp: 80,
    attack: 18,
    defense: 15,
    damage: 10,
    reach: 1.0,
    attackInterval: 1.3,
    walkSpeed: 1.6,
    cost: 450,
    bonusVs: {},
    implemented: false,
  },
  cavalry: {
    id: 'cavalry',
    name: '기병',
    weapon: 'lance',
    size: 30,
    cols: 10,
    hp: 130,
    attack: 40,
    defense: 25,
    damage: 26,
    reach: 2.2,
    attackInterval: 1.3,
    walkSpeed: 2.6,
    cost: 700,
    bonusVs: { archer: 1.5 },
    implemented: false,
  },
};

export const CONFIG = {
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
  },
  combat: {
    /** 대기(진형 완성) 상태에서 슬롯 기준 교전 반경 */
    holdEngageRadius: 3.2,
    /** 대기 상태에서 슬롯으로부터 벗어날 수 있는 최대 거리 */
    holdLeash: 3.5,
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
  /** 렌더 품질 (설정 메뉴에서 변경) */
  render: {
    /** 애니메이션 LOD 거리 배율 (작을수록 가까운 병사만 매 프레임 포즈 계산) */
    lodScale: 1,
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
