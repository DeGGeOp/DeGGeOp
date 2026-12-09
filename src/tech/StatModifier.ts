/**
 * 능력치 보정 계층 (StatModifier) — 부대 능력치는 여기 한 곳에서 계산한다.
 *
 *   최종 값 = config 기본값 × 테크 보정 (이 파일) × 지형·스태미나·사기 등 기존 배율 (전투 코드)
 *
 * 보정은 '가산 비율'을 모아 (1 + 합) 으로 곱한다: 공격력 3단계 = +12% → ×1.12.
 * 출처(source)는 지금은 테크뿐이지만, 나중에 스테이지별 적 테크·장비·장군 등을 같은 형식으로 더하면 된다.
 */
import type { UnitTypeConfig, UnitTypeId } from '../core/config';
import { TECH_NODES, TECH_PAGES, TechLevels } from './TechTree';

/** 보정할 수 있는 능력치 */
export type StatKey = 'attack' | 'defense' | 'hp' | 'staminaMax' | 'staminaRecover' | 'staminaDrain' | 'reach' | 'block' | 'range' | 'penetration';

/** 가산 비율 묶음 (0.04 = +4%) */
export type StatBonus = Partial<Record<StatKey, number>>;

export const STAT_LABELS: Record<StatKey, string> = {
  attack: '공격력',
  defense: '방어력',
  hp: '체력',
  staminaMax: '기력 최대치',
  staminaRecover: '기력 회복',
  staminaDrain: '기력 소모',
  reach: '창 사거리',
  block: '막기 확률',
  range: '활 사거리',
  penetration: '관통력',
};

export function addBonus(a: StatBonus, b: StatBonus): StatBonus {
  const out: StatBonus = { ...a };
  for (const [k, v] of Object.entries(b) as [StatKey, number][]) out[k] = (out[k] ?? 0) + v;
  return out;
}

/**
 * 노드별 단계 중 이 병과에 적용되는 효과 합 (단계당 효과 × 단계).
 * 적용 병과 = 노드의 effectTypes, 없으면 그 페이지의 unitTypes (기본 병과만).
 * 파생 병과(파이크병·대방패병·쇠뇌병 …)는 페이지 unitTypes 에 없으므로 자기 묶음 노드(effectTypes = 그 병과)만 받음.
 */
export function techBonus(levels: TechLevels, unitType: UnitTypeId): StatBonus {
  let b: StatBonus = {};
  for (const [id, lv] of Object.entries(levels)) {
    const n = TECH_NODES.get(id);
    if (!n?.effects || lv <= 0) continue;
    const types = n.effectTypes ?? TECH_PAGES.get(n.page)?.unitTypes;
    if (!types?.includes(unitType)) continue;
    const e: StatBonus = {};
    for (const [k, v] of Object.entries(n.effects) as [StatKey, number][]) e[k] = v * lv;
    b = addBonus(b, e);
  }
  return b;
}

/**
 * 보정 규칙: 공격력 보정이 피해량에도 얼마나 들어가는지 (1 = 공격 기술과 같은 비율, 0 = 명중률에만).
 * npm run sim:tech 로 승률을 보며 조정.
 */
export const STAT_RULES = { attackToDamage: 1 };

/** 부대의 최종 기본 능력치 (전투 중 상황 배율 적용 전) */
export class UnitStats {
  readonly attack: number;
  readonly defense: number;
  readonly hp: number;
  /** 근접·화살 피해 배율 (공격력 보정과 같음) */
  readonly damageMul: number;
  /** 스태미나 최대치 (기본 100) */
  readonly staminaMax: number;
  readonly staminaRecoverMul: number;
  readonly staminaDrainMul: number;
  /** 근접 무기 사거리 배율 (테크 사거리 증가) */
  readonly reachMul: number;
  /** 활 사거리 배율 (테크 사거리 강화) */
  readonly rangeMul: number;
  /** 근접 막기 확률 추가 (%p 합: 병과 기본 blockBonus + 테크 방패 막기) */
  readonly block: number;
  /** 관통력 (0~1): 상대 실효 방어 = 방어 × (1 − 관통력). 병과 기본값 + 테크 (가산) */
  readonly penetration: number;

  constructor(
    readonly base: UnitTypeConfig,
    readonly bonus: StatBonus = {},
  ) {
    const m = (k: StatKey) => 1 + (bonus[k] ?? 0);
    this.attack = base.attack * m('attack');
    this.defense = base.defense * m('defense');
    this.hp = base.hp * m('hp');
    this.damageMul = 1 + (bonus.attack ?? 0) * STAT_RULES.attackToDamage;
    this.staminaMax = 100 * (base.staminaMaxMul ?? 1) * m('staminaMax');
    this.staminaRecoverMul = m('staminaRecover');
    this.staminaDrainMul = Math.max(0.1, m('staminaDrain'));
    this.reachMul = m('reach');
    this.rangeMul = m('range');
    this.block = (base.blockBonus ?? 0) + (bonus.block ?? 0);
    this.penetration = Math.min(0.95, (base.penetration ?? 0) + (bonus.penetration ?? 0));
  }

  /** 보정이 하나라도 있는지 */
  get boosted() {
    return Object.values(this.bonus).some((v) => v);
  }
}

/**
 * 전투 한 판의 테크 적용 (진영별 노드 단계, 없으면 미적용).
 * 지금은 아군만 쓰고, 적은 나중에 스테이지별 적 테크 레벨을 여기에 넣으면 된다.
 */
export interface TeamTech {
  player?: TechLevels;
  enemy?: TechLevels;
}
