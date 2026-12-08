/**
 * 테크트리 데이터 + 진행 저장 (훈장 · 노드별 단계).
 * 페이지(내정·보병·창병·기병·궁병)마다 독립된 그물망. 노드·연결선·좌표는 data/techtree.json —
 * 노드를 추가할 때는 그 파일만 고치면 된다 (새 효과 키를 쓸 때만 StatModifier.ts 에 반영 코드 추가).
 *
 * 해금 규칙:
 *   - 페이지 중심 노드(root)는 처음부터 해금
 *   - 같은 페이지에서 연결된 이웃 중 하나라도 1단계 이상이면 찍을 수 있음
 *   - requires(다른 페이지 노드도 가능)가 있으면 requireMode 에 따라 하나만(any) / 모두(all) 필요
 * DOM 없음 (시뮬레이션에서도 사용).
 */
import type { UnitTypeId } from '../core/config';
import raw from '../../data/techtree.json';
import type { StatKey } from './StatModifier';

export type TechKind = 'root' | 'stat' | 'slot';

export interface TechNode {
  id: string;
  kind: TechKind;
  label: string;
  /** 아이콘 이름 (TechScreen: sword/shield/heart/bolt/crown/castle/coin/refill/flag/special/derived, 'unit:병과') */
  icon: string;
  /** 지도 좌표 (px, 중심 노드 = 0,0) */
  x: number;
  y: number;
  /** 스탯 이름 (stats 의 키) */
  stat?: string;
  maxLevel?: number;
  /** 단계별 훈장 비용 (cost[0] = 1단계) */
  cost?: number[];
  /** 단계당 효과 (배율 가산: 0.04 = +4%) */
  effects?: Partial<Record<StatKey, number>>;
  /** 추가 선행 노드 (다른 페이지 노드 id 도 가능) */
  requires?: string[];
  /** requires 중 하나만(any) / 모두(all, 기본) */
  requireMode?: 'any' | 'all';
  comingSoon?: boolean;
  desc?: string;
  /** 속한 페이지 (불러올 때 채움) */
  page: string;
}

export interface TechPage {
  id: string;
  label: string;
  /** 이 페이지 스탯이 적용되는 병과 (내정처럼 없으면 병과 스탯 없음) */
  unitTypes?: UnitTypeId[];
  icon: string;
  nodes: TechNode[];
  links: [string, string][];
}

interface TechData {
  version: number;
  stats: Record<string, { label: string; icon: string }>;
  pages: TechPage[];
}

const data = raw as unknown as TechData;
for (const p of data.pages) for (const n of p.nodes) n.page = p.id;

export const TECH = {
  stats: data.stats,
  pages: data.pages,
  /** 모든 페이지의 노드 */
  nodes: data.pages.flatMap((p) => p.nodes),
};
export const TECH_NODES = new Map(TECH.nodes.map((n) => [n.id, n]));
export const TECH_PAGES = new Map(TECH.pages.map((p) => [p.id, p]));
/** 처음 열 페이지 */
export const START_PAGE = 'infantry';
export const pageRoot = (page: string) => TECH_PAGES.get(page)?.nodes.find((n) => n.kind === 'root');

/** 같은 페이지 안의 이웃 */
const NEIGHBORS = new Map<string, string[]>();
for (const p of TECH.pages)
  for (const [a, b] of p.links) {
    if (!NEIGHBORS.has(a)) NEIGHBORS.set(a, []);
    if (!NEIGHBORS.has(b)) NEIGHBORS.set(b, []);
    NEIGHBORS.get(a)!.push(b);
    NEIGHBORS.get(b)!.push(a);
  }
export const neighbors = (id: string) => NEIGHBORS.get(id) ?? [];

/** 찍을 수 있는 노드인지 (단계가 있는 노드) */
export const levelable = (n: TechNode) => n.kind === 'stat' && !!n.maxLevel && !n.comingSoon;
export const maxLevel = (n: TechNode) => n.maxLevel ?? 0;
/** 다음 단계 비용 (없으면 0) */
export const nextCost = (n: TechNode, lv: number) => n.cost?.[lv] ?? n.cost?.[n.cost.length - 1] ?? 0;
export const pageLabel = (id: string) => TECH_PAGES.get(id)?.label ?? id;

// ---------------------------------------------------------------------------
// 진행 저장
// ---------------------------------------------------------------------------

/** 노드별 단계 (없으면 0) */
export type TechLevels = Record<string, number>;

export interface TechSave {
  version: 3;
  levels: TechLevels;
  /** 스테이지별 이미 받은 훈장 (= 처음 달성한 별 수, 'campaign:1' · 'tactics:ch3') */
  earned: Record<string, number>;
  /** 테스트용으로 더한 훈장 */
  bonus: number;
}

const KEY = 'jollaman.tech.v1';

/** 예전 계열 id → 페이지 */
const OLD_BRANCH: Record<string, string> = { sword: 'infantry', spear: 'spear', cavalry: 'cavalry', archer: 'archer' };

function newTech(): TechSave {
  return { version: 3, levels: {}, earned: {}, bonus: 0 };
}

/** 예전 저장을 지금 구조로 (찍은 단계·훈장 유지) */
function migrate(s: { version?: number; nodes?: string[]; levels?: Record<string, number> }): TechLevels {
  const out: TechLevels = {};
  const put = (id: string, lv: number) => {
    const n = TECH_NODES.get(id);
    if (n && levelable(n)) out[id] = Math.max(out[id] ?? 0, Math.min(maxLevel(n), Math.floor(lv) || 0));
  };
  if (s.version === 1 && Array.isArray(s.nodes)) {
    // 1차: 'sword.attack.3' (단계마다 노드 하나)
    for (const id of s.nodes) {
      const [b, stat, lv] = id.split('.');
      if (OLD_BRANCH[b]) put(`${OLD_BRANCH[b]}.${stat}`, Number(lv));
    }
  } else if (s.version === 2 && s.levels) {
    // 2차: 'sword.attack' = 단계 (계열 허브 노드는 없어짐 → 훈장은 저절로 돌려받음)
    for (const [id, lv] of Object.entries(s.levels)) {
      const [b, stat] = id.split('.');
      if (stat && OLD_BRANCH[b]) put(`${OLD_BRANCH[b]}.${stat}`, lv);
    }
  } else if (s.levels) for (const [id, lv] of Object.entries(s.levels)) put(id, lv);
  return out;
}

export function loadTech(): TechSave {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!s) return newTech();
    return { version: 3, levels: migrate(s), earned: s.earned ?? {}, bonus: Number(s.bonus) || 0 };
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

/** 노드 단계 (페이지 중심은 항상 1) */
export const levelOf = (levels: TechLevels, id: string) => (TECH_NODES.get(id)?.kind === 'root' ? 1 : (levels[id] ?? 0));

/** 노드 하나에 쓴 훈장 */
export const nodeSpent = (n: TechNode, lv: number) => {
  let a = 0;
  for (let i = 0; i < lv; i++) a += nextCost(n, i);
  return a;
};

/** 지금까지 받은 훈장 전체 */
export const medalsEarned = (s: TechSave) => Object.values(s.earned).reduce((a, b) => a + b, 0) + s.bonus;
/** 찍은 노드에 쓴 훈장 (page 를 주면 그 페이지만) */
export const medalsSpent = (s: TechSave, page?: string) =>
  Object.entries(s.levels).reduce((a, [id, lv]) => {
    const n = TECH_NODES.get(id);
    return a + (n && (!page || n.page === page) ? nodeSpent(n, lv) : 0);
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

/** 추가 선행 조건 충족 (requireMode: any = 하나만, all = 모두) */
export function requiresMet(levels: TechLevels, n: TechNode) {
  const r = n.requires ?? [];
  if (!r.length) return true;
  const ok = (id: string) => levelOf(levels, id) >= 1;
  return n.requireMode === 'any' ? r.some(ok) : r.every(ok);
}

/** 해금 조건: 선행 조건 + 같은 페이지 이웃 중 하나라도 1단계 이상 */
export function canReach(levels: TechLevels, n: TechNode) {
  return requiresMet(levels, n) && neighbors(n.id).some((m) => levelOf(levels, m) >= 1);
}

/** 선행 조건 안내 문구 (충족했으면 '') */
export function requiresText(levels: TechLevels, n: TechNode) {
  if (requiresMet(levels, n)) return '';
  const names = (n.requires ?? []).map((id) => {
    const m = TECH_NODES.get(id);
    return m ? (m.page === n.page ? m.label : `${pageLabel(m.page)} 페이지의 ${m.label}`) : id;
  });
  return `${n.requireMode === 'any' ? '다음 중 하나 먼저' : '먼저'} 찍기: ${names.join(', ')}`;
}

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

/** 무료 초기화: 페이지 하나를 모두 풀고 훈장을 돌려받음 */
export function resetPage(page: string) {
  const s = loadTech();
  for (const id of Object.keys(s.levels)) if (TECH_NODES.get(id)?.page === page) delete s.levels[id];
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

/** 테스트용: 조건에 맞는 노드를 최대 단계로 */
export function maxLevelsWhere(f: (n: TechNode) => boolean): TechLevels {
  const out: TechLevels = {};
  for (const n of TECH.nodes) if (levelable(n) && f(n)) out[n.id] = maxLevel(n);
  return out;
}
