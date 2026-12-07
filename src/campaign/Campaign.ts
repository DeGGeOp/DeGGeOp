import { UnitTypeId } from '../core/config';

/**
 * 캠페인 데이터 + 저장 (localStorage).
 * 좌표계: 아군은 남쪽(-Z)에서 북쪽(+Z)을 바라보고 시작.
 */

export interface EnemyPlacement {
  type: UnitTypeId;
  x: number;
  z: number;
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
      '정찰병 보고: 창병 2, 검병 2, 궁병 2, 기병 1 — 약 210명.',
      '금화 3000으로 병력을 모아 들판에서 적을 섬멸하라.',
    ],
    budget: 3000,
    maxUnits: 8,
    deployZone: { x0: -55, x1: 55, z0: -62, z1: -24 },
    // 적 진형: 앞줄 창·검, 뒤에 궁병, 오른쪽 날개에 기병
    enemies: [
      { type: 'sword', x: -30, z: 30 },
      { type: 'spear', x: -10, z: 28 },
      { type: 'spear', x: 10, z: 28 },
      { type: 'sword', x: 30, z: 30 },
      { type: 'archer', x: -12, z: 44 },
      { type: 'archer', x: 12, z: 44 },
      { type: 'cavalry', x: 52, z: 40 },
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
  pending: { stage: number; army: UnitTypeId[] } | null;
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
