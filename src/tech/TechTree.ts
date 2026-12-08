/**
 * 테크트리 데이터 + 진행 저장 (훈장 · 찍은 노드).
 * 노드 정의는 data/techtree.json — 노드를 추가할 때는 그 파일만 고치면 된다
 * (새 효과 키를 쓸 때만 src/tech/StatModifier.ts 에 반영 코드 추가).
 * DOM 없음 (시뮬레이션에서도 사용).
 */
import type { UnitTypeId } from '../core/config';
import raw from '../../data/techtree.json';
import type { StatKey } from './StatModifier';

export interface TechBranch {
  id: string;
  label: string;
  /** 이 계열 노드가 적용되는 병과 (내정처럼 병과가 없는 계열은 비움) */
  unitType?: UnitTypeId;
  /** 아직 노드가 없는 계열 ('준비 중' 탭) */
  comingSoon?: boolean;
}

export interface TechStatDef {
  label: string;
  /** 노드 아이콘 (TechIcons.ts 의 이름) */
  icon: string;
  /** 계열 중심에서 가지가 뻗는 방향 */
  dir: 'up' | 'right' | 'down' | 'left';
}

export interface TechNode {
  id: string;
  branch: string;
  stat: string;
  level: number;
  /** 훈장 비용 */
  cost: number;
  /** 효과 (배율 가산: 0.04 = +4%) */
  effects: Partial<Record<StatKey, number>>;
  /** 선행 노드 (모두 찍어야 찍을 수 있음) */
  requires: string[];
}

export interface TechData {
  version: number;
  branches: TechBranch[];
  stats: Record<string, TechStatDef>;
  nodes: TechNode[];
}

export const TECH = raw as TechData;
export const TECH_NODES = new Map(TECH.nodes.map((n) => [n.id, n]));

export const nodesOf = (branch: string) => TECH.nodes.filter((n) => n.branch === branch);
export const branchOf = (n: TechNode) => TECH.branches.find((b) => b.id === n.branch);
export const nodeName = (n: TechNode) => `${branchOf(n)?.label ?? ''} ${TECH.stats[n.stat]?.label ?? n.stat} ${n.level}단계`;

// ---------------------------------------------------------------------------
// 진행 저장
// ---------------------------------------------------------------------------

export interface TechSave {
  version: 1;
  /** 찍은 노드 id */
  nodes: string[];
  /** 스테이지별 이미 받은 훈장 (= 처음 달성한 별 수, 'campaign:1' · 'tactics:ch3') */
  earned: Record<string, number>;
  /** 테스트용으로 더한 훈장 */
  bonus: number;
}

const KEY = 'jollaman.tech.v1';

function newTech(): TechSave {
  return { version: 1, nodes: [], earned: {}, bonus: 0 };
}

export function loadTech(): TechSave {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TechSave | null;
    if (!s || s.version !== 1) return newTech();
    return { ...newTech(), ...s, nodes: (s.nodes ?? []).filter((id) => TECH_NODES.has(id)) };
  } catch {
    return newTech();
  }
}

export function writeTech(s: TechSave) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 저장 실패는 무시 */
  }
}

/** 지금까지 받은 훈장 전체 */
export const medalsEarned = (s: TechSave) => Object.values(s.earned).reduce((a, b) => a + b, 0) + s.bonus;
/** 찍은 노드에 쓴 훈장 */
export const medalsSpent = (s: TechSave, branch?: string) =>
  s.nodes.reduce((a, id) => {
    const n = TECH_NODES.get(id);
    return a + (n && (!branch || n.branch === branch) ? n.cost : 0);
  }, 0);
/** 보유 훈장 */
export const medals = (s: TechSave) => medalsEarned(s) - medalsSpent(s);

/**
 * 스테이지 별 평가 → 훈장. 그 스테이지에서 처음 달성한 별만큼만 줌 (반복 파밍 불가).
 * 돌려준 값 = 이번에 받은 훈장 수.
 */
export function awardStars(key: string, stars: number): number {
  const s = loadTech();
  const got = Math.max(0, stars - (s.earned[key] ?? 0));
  if (got > 0) {
    s.earned[key] = stars;
    writeTech(s);
  }
  return got;
}

/**
 * 테크트리 이전에 이미 받은 별도 훈장으로 인정 (시작할 때 한 번씩 맞춤).
 * 캠페인 기록을 지워도 이미 받은 훈장은 줄지 않음.
 */
export function syncEarned(records: Record<string, number>) {
  const s = loadTech();
  let changed = false;
  for (const [k, v] of Object.entries(records)) {
    if (v > (s.earned[k] ?? 0)) {
      s.earned[k] = v;
      changed = true;
    }
  }
  if (changed) writeTech(s);
}

export type UnlockState = 'owned' | 'available' | 'locked';

export function nodeState(s: TechSave, n: TechNode): UnlockState {
  if (s.nodes.includes(n.id)) return 'owned';
  return n.requires.every((r) => s.nodes.includes(r)) ? 'available' : 'locked';
}

/** 찍기: 선행 노드·훈장 확인. 실패하면 이유 문자열 */
export function unlockNode(id: string): string | null {
  const s = loadTech();
  const n = TECH_NODES.get(id);
  if (!n) return '없는 노드';
  const st = nodeState(s, n);
  if (st === 'owned') return '이미 찍음';
  if (st === 'locked') return '앞 단계를 먼저 찍어야 합니다';
  if (medals(s) < n.cost) return '훈장이 부족합니다';
  s.nodes.push(id);
  writeTech(s);
  return null;
}

/** 무료 초기화: 계열 하나의 노드를 모두 풀고 훈장을 돌려받음 */
export function resetBranch(branch: string) {
  const s = loadTech();
  s.nodes = s.nodes.filter((id) => TECH_NODES.get(id)?.branch !== branch);
  writeTech(s);
}

/** 테스트 메뉴: 테크 전부 초기화 (훈장은 모두 돌려받음) */
export function resetAllTech() {
  const s = loadTech();
  s.nodes = [];
  writeTech(s);
}

/** 테스트 메뉴: 훈장 더하기 */
export function addBonusMedals(n: number) {
  const s = loadTech();
  s.bonus += n;
  writeTech(s);
}

/** 전투 적용용: 찍은 노드 목록 */
export const ownedNodes = () => loadTech().nodes.slice();

/** 테스트용: 조건에 맞는 노드 전부 (예: 검병 공격력·방어력 최대) */
export const allNodesWhere = (f: (n: TechNode) => boolean) => TECH.nodes.filter(f).map((n) => n.id);
