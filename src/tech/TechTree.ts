/**
 * 테크트리 데이터 + 진행 저장 (훈장 · 노드별 단계).
 * 노드·연결선·지도 좌표는 data/techtree.json — 노드를 추가할 때는 그 파일만 고치면 된다
 * (새 효과 키를 쓸 때만 src/tech/StatModifier.ts 에 반영 코드 추가).
 *
 * 그물망 규칙: 노드는 여러 번 찍어 단계를 올림 (cost[단계-1] 훈장).
 *   - 연결된 이웃 중 하나라도 1단계 이상이면 찍을 수 있음 (중심 '왕국'은 처음부터 해금)
 *   - requires 에 적힌 노드(계열 허브)는 반드시 먼저 해금
 * DOM 없음 (시뮬레이션에서도 사용).
 */
import type { UnitTypeId } from '../core/config';
import raw from '../../data/techtree.json';
import type { StatKey } from './StatModifier';

export type TechKind = 'root' | 'hub' | 'stat' | 'slot';

export interface TechNode {
  id: string;
  kind: TechKind;
  label: string;
  /** 아이콘 이름 (TechScreen: sword/shield/heart/bolt/crown/castle/slot, 'unit:병과') */
  icon: string;
  /** 지도 좌표 (px, 중심 노드 = 0,0) */
  x: number;
  y: number;
  /** 최대 단계 (root·slot 은 없음) */
  maxLevel?: number;
  /** 단계별 훈장 비용 (cost[0] = 1단계) */
  cost?: number[];
  /** 단계당 효과 (배율 가산: 0.04 = +4%) */
  effects?: Partial<Record<StatKey, number>>;
  /** 반드시 먼저 해금할 노드 */
  requires?: string[];
  /** 허브: 이 계열이 적용되는 병과 */
  unitType?: UnitTypeId;
  /** 스탯 노드: 속한 계열(허브 id)과 스탯 */
  branch?: string;
  stat?: string;
  /** 아직 준비 중 (찍을 수 없음) */
  comingSoon?: boolean;
  desc?: string;
}

export interface TechData {
  version: number;
  stats: Record<string, { label: string; icon: string }>;
  nodes: TechNode[];
  links: [string, string][];
}

export const TECH = raw as unknown as TechData;
export const TECH_NODES = new Map(TECH.nodes.map((n) => [n.id, n]));
export const ROOT_ID = TECH.nodes.find((n) => n.kind === 'root')?.id ?? 'kingdom';
export const HUBS = TECH.nodes.filter((n) => n.kind === 'hub');

/** 이웃 노드 목록 */
const NEIGHBORS = new Map<string, string[]>();
for (const [a, b] of TECH.links) {
  if (!NEIGHBORS.has(a)) NEIGHBORS.set(a, []);
  if (!NEIGHBORS.has(b)) NEIGHBORS.set(b, []);
  NEIGHBORS.get(a)!.push(b);
  NEIGHBORS.get(b)!.push(a);
}
export const neighbors = (id: string) => NEIGHBORS.get(id) ?? [];

/** 찍을 수 있는 노드인지 (단계가 있는 노드) */
export const levelable = (n: TechNode) => !!n.maxLevel && !n.comingSoon && n.kind !== 'slot';
export const maxLevel = (n: TechNode) => n.maxLevel ?? 0;
/** 다음 단계 비용 (없으면 0) */
export const nextCost = (n: TechNode, lv: number) => n.cost?.[lv] ?? n.cost?.[n.cost.length - 1] ?? 0;
/** 계열 (허브 id): 허브는 자기 자신, 스탯은 branch */
export const branchOf = (n: TechNode) => (n.kind === 'hub' ? n.id : n.branch);

// ---------------------------------------------------------------------------
// 진행 저장
// ---------------------------------------------------------------------------

/** 노드별 단계 (없으면 0) */
export type TechLevels = Record<string, number>;

export interface TechSave {
  version: 2;
  levels: TechLevels;
  /** 스테이지별 이미 받은 훈장 (= 처음 달성한 별 수, 'campaign:1' · 'tactics:ch3') */
  earned: Record<string, number>;
  /** 테스트용으로 더한 훈장 */
  bonus: number;
}

const KEY = 'jollaman.tech.v1';

function newTech(): TechSave {
  return { version: 2, levels: {}, earned: {}, bonus: 0 };
}

export function loadTech(): TechSave {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<TechSave> & { version?: number }) | null;
    if (!s) return newTech();
    // 1차(노드 5개 일렬) 저장: 찍은 노드는 개편으로 초기화 (훈장은 earned 에 그대로 → 모두 돌려받음)
    const levels: TechLevels = {};
    if (s.version === 2 && s.levels) {
      for (const [id, lv] of Object.entries(s.levels)) {
        const n = TECH_NODES.get(id);
        if (n && levelable(n)) levels[id] = Math.max(0, Math.min(maxLevel(n), Math.floor(Number(lv) || 0)));
      }
    }
    return { version: 2, levels, earned: s.earned ?? {}, bonus: Number(s.bonus) || 0 };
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

/** 노드 단계 (중심 노드는 항상 1) */
export const levelOf = (levels: TechLevels, id: string) => (id === ROOT_ID ? 1 : (levels[id] ?? 0));

/** 노드 하나에 쓴 훈장 */
export const nodeSpent = (n: TechNode, lv: number) => {
  let a = 0;
  for (let i = 0; i < lv; i++) a += nextCost(n, i);
  return a;
};

/** 지금까지 받은 훈장 전체 */
export const medalsEarned = (s: TechSave) => Object.values(s.earned).reduce((a, b) => a + b, 0) + s.bonus;
/** 찍은 노드에 쓴 훈장 (branch 를 주면 그 계열만, 허브 포함) */
export const medalsSpent = (s: TechSave, branch?: string) =>
  Object.entries(s.levels).reduce((a, [id, lv]) => {
    const n = TECH_NODES.get(id);
    return a + (n && (!branch || branchOf(n) === branch) ? nodeSpent(n, lv) : 0);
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

export type NodeState = 'max' | 'owned' | 'available' | 'locked' | 'soon';

/** 노드 상태: 최대 / 찍음(1단계 이상) / 찍을 수 있음 / 잠김 / 준비 중 */
export function nodeState(levels: TechLevels, n: TechNode): NodeState {
  if (n.kind === 'root') return 'max';
  if (!levelable(n)) return 'soon';
  const lv = levelOf(levels, n.id);
  if (lv >= maxLevel(n)) return 'max';
  if (lv > 0) return 'owned';
  return canReach(levels, n) ? 'available' : 'locked';
}

/** 해금 조건: 필수 노드 모두 해금 + 이웃 중 하나라도 1단계 이상 */
export function canReach(levels: TechLevels, n: TechNode) {
  if ((n.requires ?? []).some((r) => levelOf(levels, r) < 1)) return false;
  return neighbors(n.id).some((m) => levelOf(levels, m) >= 1);
}

/** 해금 안 된 필수 노드 이름 (툴팁 안내) */
export const missingRequires = (levels: TechLevels, n: TechNode) =>
  (n.requires ?? []).filter((r) => levelOf(levels, r) < 1).map((r) => TECH_NODES.get(r)?.label ?? r);

/** 강화(한 단계 올리기). 실패하면 이유 문자열 */
export function upgradeNode(id: string): string | null {
  const s = loadTech();
  const n = TECH_NODES.get(id);
  if (!n || !levelable(n)) return '찍을 수 없는 노드';
  const lv = levelOf(s.levels, id);
  if (lv >= maxLevel(n)) return '이미 최대 단계';
  if (lv === 0 && !canReach(s.levels, n)) return '연결된 노드를 먼저 찍어야 합니다';
  if (medals(s) < nextCost(n, lv)) return '훈장이 부족합니다';
  s.levels[id] = lv + 1;
  writeTech(s);
  return null;
}

/** 무료 초기화: 계열 하나(허브 + 스탯)를 모두 풀고 훈장을 돌려받음 */
export function resetBranch(branch: string) {
  const s = loadTech();
  for (const id of Object.keys(s.levels)) {
    const n = TECH_NODES.get(id);
    if (n && branchOf(n) === branch) delete s.levels[id];
  }
  writeTech(s);
}

/** 테스트 메뉴: 테크 전부 초기화 (훈장은 모두 돌려받음) */
export function resetAllTech() {
  const s = loadTech();
  s.levels = {};
  writeTech(s);
}

/** 테스트 메뉴: 훈장 더하기 */
export function addBonusMedals(n: number) {
  const s = loadTech();
  s.bonus += n;
  writeTech(s);
}

/** 전투 적용용: 노드별 단계 */
export const ownedLevels = (): TechLevels => ({ ...loadTech().levels });

/** 테스트용: 조건에 맞는 노드를 최대 단계로 (허브도 함께) */
export function maxLevelsWhere(f: (n: TechNode) => boolean): TechLevels {
  const out: TechLevels = {};
  for (const n of TECH.nodes) {
    if (!levelable(n) || !f(n)) continue;
    out[n.id] = maxLevel(n);
    for (const r of n.requires ?? []) out[r] = Math.max(out[r] ?? 0, 1);
  }
  return out;
}
