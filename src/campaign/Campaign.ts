import { clampSize, UNIT_TYPES, UnitTypeId } from '../core/config';

/**
 * 캠페인 데이터 + 저장 (localStorage).
 * 좌표계: 아군은 남쪽(-Z)에서 북쪽(+Z)을 바라보고 시작.
 */

export interface EnemyPlacement {
  type: UnitTypeId;
  x: number;
  z: number;
  /** 병력 (없으면 병과 기본 인원) */
  size?: number;
}

/** 모병한 부대 하나: 병과 + 인원 */
export interface ArmyEntry {
  type: UnitTypeId;
  size: number;
}

/** 병과 기본 인원으로 부대 만들기 */
export function entry(type: UnitTypeId, size = UNIT_TYPES[type].unitSize): ArmyEntry {
  return { type, size: clampSize(UNIT_TYPES[type], size) };
}

export interface StageDef {
  id: number;
  title: string;
  subtitle: string;
  story: string[];
  budget: number;
  maxUnits: number;
  /** 아군 배치 구역 (x0..x1, z0..z1) */
  deployZone: { x0: number; x1: number; z0: number; z1: number };
  enemies: EnemyPlacement[];
  /** 승리 보상 금화 */
  reward: number;
}

export const STAGES: StageDef[] = [
  {
    id: 1,
    title: '1장 · 국경의 들판',
    subtitle: '붉은 군단의 선봉대를 막아라',
    story: [
      '붉은 군단이 국경을 넘었다. 선봉대가 마을로 향하는 들판에 진을 쳤다.',
      '정찰병 보고: 큰 창병 부대 2, 검병 2, 궁병 2, 작은 기병 2 — 약 200명.',
      '금화 3000으로 병력을 모아 들판에서 적을 섬멸하라.',
    ],
    budget: 3000,
    maxUnits: 8,
    deployZone: { x0: -55, x1: 55, z0: -62, z1: -24 },
    // 적 진형: 앞줄 창·검, 뒤에 궁병, 오른쪽 날개에 기병
    // 부대마다 인원이 다름: 가운데 큰 창병(40), 양옆 검병, 작은 궁병, 양 날개 작은 기병(10)
    enemies: [
      { type: 'sword', x: -32, z: 30, size: 25 },
      { type: 'spear', x: -11, z: 29, size: 40 },
      { type: 'spear', x: 11, z: 29, size: 35 },
      { type: 'sword', x: 32, z: 30, size: 30 },
      { type: 'archer', x: -12, z: 46, size: 30 },
      { type: 'archer', x: 12, z: 46, size: 20 },
      { type: 'cavalry', x: 54, z: 40, size: 10 },
      { type: 'cavalry', x: -54, z: 42, size: 15 },
    ],
    reward: 1500,
  },
];

export interface StageRecord {
  cleared: boolean;
  stars: number;
  bestTime: number;
  plays: number;
}

export interface CampaignSave {
  version: 1;
  /** 누적 금화 (보상) — 다음 장 모병에 보탬 */
  gold: number;
  stages: Record<number, StageRecord>;
  /** 진행 중인 장: 모병 결과를 저장해 새로고침해도 배치부터 이어감 */
  pending: { stage: number; army: ArmyEntry[] } | null;
}

const KEY = 'jollaman.campaign.v1';

export function newSave(): CampaignSave {
  return { version: 1, gold: 0, stages: {}, pending: null };
}

export function loadSave(): CampaignSave {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return newSave();
    const s = JSON.parse(raw) as CampaignSave;
    if (s.version !== 1) return newSave();
    // 예전 저장(병과 이름만)은 기본 인원 부대로 변환
    if (s.pending) s.pending.army = (s.pending.army as (ArmyEntry | UnitTypeId)[]).map((a) => (typeof a === 'string' ? entry(a) : entry(a.type, a.size)));
    return { ...newSave(), ...s };
  } catch {
    return newSave();
  }
}

export function writeSave(s: CampaignSave) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 저장 불가 (사생활 모드 등) — 무시 */
  }
}

export function resetSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** 별점: 승리 1, 아군 생존 50% 이상 2, 75% 이상 3 */
export function starsFor(victory: boolean, survivalRatio: number) {
  if (!victory) return 0;
  return survivalRatio >= 0.75 ? 3 : survivalRatio >= 0.5 ? 2 : 1;
}
