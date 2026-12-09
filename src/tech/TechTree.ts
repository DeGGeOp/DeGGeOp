/**
 * 테크트리 데이터 + 진행 저장 (노드별 단계 · 노드에 쓴 골드). 비용은 캠페인 골드에서 나감.
 * 페이지(내정·보병·창병·기병·궁병)마다 중심 노드 + 떨어진 칸들. 노드·연결선·좌표는 data/techtree.json —
 * 노드를 추가할 때는 그 파일만 고치면 된다 (새 효과 키를 쓸 때만 StatModifier.ts 에 반영 코드 추가).
 *
 * 해금 규칙:
 *   - 페이지 중심 노드(root)는 처음부터 해금 → 선행 조건이 없는 노드는 바로 찍을 수 있음
 *   - requires(다른 페이지 노드도 가능)가 있으면 requireMode 에 따라 하나만(any) / 모두(all) 필요
 *   - 연결선(connections)은 지도에 그리는 선일 뿐, 해금 조건과 무관 (적힌 것만 그림)
 * DOM 없음 (시뮬레이션에서도 사용).
 */
import type { UnitTypeId } from '../core/config';
import raw from '../../data/techtree.json';
import type { StatKey } from './StatModifier';
import { addGold, applyTechUnlocks, rosterCount, spendGold } from '../campaign/Campaign';
import { CONFIG } from '../core/config';

/** root = 병과(네모, 페이지 중심) · stat = 일반 능력(원) · special = 특수 능력(별) · unit = 병과(네모, 숨김 등장용) · slot = 빈 자리 */
export type TechKind = 'root' | 'stat' | 'special' | 'unit' | 'slot';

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
  /** 단계별 골드 비용 (cost[0] = 1단계) */
  cost?: number[];
  /** 단계당 효과 (배율 가산: 0.04 = +4%) */
  effects?: Partial<Record<StatKey, number>>;
  /** 추가 선행 노드 (다른 페이지 노드 id 도 가능) */
  requires?: string[];
  /** requires 중 하나만(any) / 모두(all, 기본) */
  requireMode?: 'any' | 'all';
  comingSoon?: boolean;
  desc?: string;
  /** 숨겨진 노드: revealedBy 노드를 마스터하기 전엔 아예 그리지 않음 (revealedBy 가 없으면 계속 숨김) */
  hidden?: boolean;
  revealedBy?: string;
  /** effects 를 받는 병과 (없으면 페이지 unitTypes 전부) */
  effectTypes?: UnitTypeId[];
  /** 병과 노드(kind unit): 등장하면 해금되는 병과 */
  unitType?: UnitTypeId;
  /** 파생 병과 노드: 해금 툴팁의 짧은 장단점 요약 */
  summary?: string;
  /** 파생 병과 노드: 해금 비용 (골드, 없으면 CONFIG.derivedUnlock) */
  unlockCost?: number;
  /** 파생 병과 노드: 자기 묶음 원 비용 조정 (stat → 단계별 비용) */
  groupCost?: Record<string, number[]>;
  /** 파생 병과 묶음 노드: 그 묶음의 병과 노드 id (자동 생성) */
  group?: string;
  /** 속한 페이지 (불러올 때 채움) */
  page: string;
}

export interface TechPage {
  id: string;
  label: string;
  /** 이 페이지 원·별이 적용되는 기본 병과 (파생 병과 제외, 내정처럼 없으면 병과 스탯 없음) */
  unitTypes?: UnitTypeId[];
  icon: string;
  nodes: TechNode[];
}

/** 파생 병과 노드 묶음 템플릿 (data 의 derivedGroup) */
interface DerivedGroupTemplate {
  radius: number;
  stats: { stat: string; dir: [number, number] }[];
  specials: { key: string; dir: 'outward' | [number, number]; label: string; comingSoon?: boolean; desc?: string }[];
}

interface TechData {
  version: number;
  derivedGroup?: DerivedGroupTemplate;
  stats: Record<string, { label: string; icon: string }>;
  /** 지도에 그릴 연결선 (적힌 것만) */
  connections?: [string, string][];
  pages: TechPage[];
}

const data = raw as unknown as TechData;
for (const p of data.pages) for (const n of p.nodes) n.page = p.id;

/**
 * 파생 병과 묶음 자동 생성: unitType 이 있는 병과 노드마다 원 4개(공·방·체·기력) + 별 자리.
 * 원 비용·효과·최대 단계는 같은 페이지의 같은 stat 원을 복사 (병과 노드 groupCost 로 조정),
 * 효과는 그 파생 병과에만 (effectTypes), 병과 노드와 함께 등장 (revealedBy 같음).
 */
function buildDerivedGroups() {
  const t = data.derivedGroup;
  if (!t) return;
  data.connections ??= [];
  for (const p of data.pages) {
    for (const u of [...p.nodes]) {
      if (u.kind !== 'unit' || !u.unitType || u.comingSoon) continue;
      // 병과 네모 = 1단계짜리 노드 (단계 1 = 골드로 해금함)
      const dc = CONFIG.derivedUnlock;
      u.maxLevel = 1;
      u.cost = [u.unlockCost ?? dc[u.unitType] ?? dc.default];
      // 묶음은 병과를 해금(네모 1단계)해야 펼쳐짐
      const add = (n: Omit<TechNode, 'page' | 'hidden' | 'revealedBy' | 'group'>) => {
        const full: TechNode = { ...n, page: p.id, hidden: true, revealedBy: u.id, group: u.id };
        p.nodes.push(full);
        data.connections!.push([u.id, full.id]);
      };
      for (const s of t.stats) {
        const base = p.nodes.find((x) => x.kind === 'stat' && x.stat === s.stat && !x.group);
        if (!base) continue;
        add({
          id: `${u.id}.${s.stat}`,
          kind: 'stat',
          stat: s.stat,
          label: `${u.label} ${data.stats[s.stat]?.label ?? s.stat}`,
          icon: base.icon,
          x: u.x + s.dir[0] * t.radius,
          y: u.y + s.dir[1] * t.radius,
          maxLevel: base.maxLevel,
          cost: [...(u.groupCost?.[s.stat] ?? base.cost ?? [])],
          effects: { ...base.effects },
          effectTypes: [u.unitType],
        });
      }
      for (const sp of t.specials) {
        // 바깥쪽 대각선: 페이지 중심 → 병과 노드 방향
        const d: [number, number] = sp.dir === 'outward' ? [Math.sign(u.x) || 1, Math.sign(u.y) || -1] : sp.dir;
        const k = t.radius * 0.72;
        add({
          id: `${u.id}.${sp.key}`,
          kind: 'special',
          label: sp.label.replace('{unit}', u.label),
          icon: 'special',
          x: u.x + d[0] * k,
          y: u.y + d[1] * k,
          comingSoon: sp.comingSoon,
          desc: sp.desc?.replace('{unit}', u.label),
          effectTypes: [u.unitType],
        });
      }
    }
  }
}
buildDerivedGroups();

// 보병 「방패 막기」: 단계·비용·적용 병과는 CONFIG.shieldBlock 이 정함 (json 값을 덮어씀)
{
  const sb = data.pages.flatMap((p) => p.nodes).find((n) => n.id === 'infantry.special1');
  const c = CONFIG.shieldBlock;
  if (sb) {
    sb.cost = [...c.cost];
    sb.maxLevel = c.cost.length;
    sb.effects = { block: c.perLevel };
    sb.effectTypes = ['sword'];
    sb.desc = `근접 공격 막기 확률 +${Math.round(c.perLevel * 1000) / 10}%p/단계 (검방패병만 — 대방패병은 자기 노드 묶음). ${c.cost.length}단계 마스터 시 신규 병과 대방패병 해금`;
  }
}

// 궁병 「관통력」: 단계·비용·적용 병과는 CONFIG.penetration 이 정함
{
  const pn = data.pages.flatMap((p) => p.nodes).find((n) => n.id === 'archer.special1');
  const c = CONFIG.penetration;
  if (pn) {
    pn.cost = [...c.cost];
    pn.maxLevel = c.cost.length;
    pn.effects = { penetration: c.perLevel };
    pn.effectTypes = ['archer'];
    pn.desc = `관통력 +${Math.round(c.perLevel * 100)}%/단계 — 상대 방어력을 그만큼 무시 (일반 궁병만 — 쇠뇌병은 고정 관통력 + 자기 노드 묶음). ${c.cost.length}단계 마스터 시 신규 병과 쇠뇌병 해금`;
  }
}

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

/** 시연용 연결선 (registerTechPage) */
const extraConnections: [string, string][] = [];

/** 페이지에 그릴 연결선 (data 의 connections 중 두 끝이 모두 그 페이지에 있는 것) */
export const pageConnections = (page: string): [TechNode, TechNode][] =>
  [...(data.connections ?? []), ...extraConnections]
    .map(([a, b]) => [TECH_NODES.get(a), TECH_NODES.get(b)] as const)
    .filter((c): c is readonly [TechNode, TechNode] => !!c[0] && !!c[1] && c[0].page === page && c[1].page === page)
    .map(([a, b]) => [a, b]);

/**
 * 데이터에 없는 페이지 등록 (테스트 메뉴의 '노드 등장 연출 확인' 시연용).
 * TECH.pages / TECH.nodes 에는 넣지 않으므로 비용 합계·전투 보정에는 영향 없음.
 */
export function registerTechPage(p: TechPage, connections: [string, string][]) {
  if (TECH_PAGES.has(p.id)) return;
  for (const n of p.nodes) {
    n.page = p.id;
    TECH_NODES.set(n.id, n);
  }
  TECH_PAGES.set(p.id, p);
  extraConnections.push(...connections);
}

/** 찍을 수 있는 노드인지 (단계가 있는 노드: 원, 준비 중이 아닌 별, 골드로 해금하는 파생 병과 네모) */
export const levelable = (n: TechNode) => (n.kind === 'stat' || n.kind === 'special' || (n.kind === 'unit' && !!n.unitType)) && !!n.maxLevel && !n.comingSoon;
/** 파생 병과 네모가 해금됐는지 (등장 + 골드로 해금) */
export const unitUnlocked = (levels: TechLevels, n: TechNode) => n.kind === 'unit' && !!n.unitType && !n.comingSoon && nodeVisible(levels, n) && (levels[n.id] ?? 0) >= 1;
/** 노드가 지금 보이는지: 숨겨진 노드는 revealedBy 노드가 마스터됐을 때만 */
export function nodeVisible(levels: TechLevels, n: TechNode): boolean {
  if (!n.hidden) return true;
  const by = n.revealedBy ? TECH_NODES.get(n.revealedBy) : undefined;
  return !!by && levelOf(levels, by.id) >= Math.max(1, maxLevel(by));
}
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
  version: 5;
  levels: TechLevels;
  /** 스테이지별 이미 보상받은 별 수 ('kingdom:1' · 'tactics:ch3') — 처음 달성한 별만 골드 */
  earned: Record<string, number>;
  /** 노드별로 실제 낸 골드 (페이지 초기화 때 그대로 돌려줌). 훈장 시절에 찍은 단계는 0 */
  paid: Record<string, number>;
}

const KEY = 'jollaman.tech.v1';

/** 예전 계열 id → 페이지 */
const OLD_BRANCH: Record<string, string> = { sword: 'infantry', spear: 'spear', cavalry: 'cavalry', archer: 'archer' };

function newTech(): TechSave {
  return { version: 5, levels: {}, earned: {}, paid: {} };
}

/** 훈장 시절 노드 비용 (단계 n = n 훈장) — 저장 변환용 */
const OLD_MEDAL_COST = (lv: number) => (lv * (lv + 1)) / 2;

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
    const out: TechSave = { version: 5, levels: migrate(s), earned: s.earned ?? {}, paid: s.paid ?? {} };
    if ((s.version ?? 0) < 5) {
      // v5: 파생 병과는 골드로 해금. 이미 드러나(해금돼) 있던 병과는 해금 상태 유지 (비용 소급 없음)
      for (const n of unitNodes()) if (nodeVisible(out.levels, n) && !out.levels[n.id]) out.levels[n.id] = 1;
      writeTech(out);
      syncTechUnits(out.levels);
    }
    if ((s.version ?? 0) < 4) {
      // 훈장 → 골드: 남은 훈장 1개당 200골드 (찍어 둔 단계는 그대로, 이미 쓴 훈장은 변환 안 함)
      const earned = Object.values(out.earned).reduce((a, b) => a + b, 0) + (Number(s.bonus) || 0);
      const spent = Object.values(out.levels).reduce((a, lv) => a + OLD_MEDAL_COST(lv), 0);
      writeTech(out);
      addGold(Math.max(0, earned - spent) * CONFIG.economy.medalToGold);
    }
    return out;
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

/** 노드 하나의 단계까지 비용 합 (골드) */
export const nodeSpent = (n: TechNode, lv: number) => {
  let a = 0;
  for (let i = 0; i < lv; i++) a += nextCost(n, i);
  return a;
};

/** 페이지 초기화 때 돌려받을 골드 (실제로 낸 골드) */
export const pageRefund = (s: TechSave, page: string) =>
  Object.entries(s.paid).reduce((a, [id, g]) => a + (TECH_NODES.get(id)?.page === page ? g : 0), 0);

/** 이 스테이지에서 이미 보상받은 별 수 */
export const starsRewarded = (key: string) => loadTech().earned[key] ?? 0;

/** 별 기록만 (골드는 호출한 쪽이 줌). 돌려준 값 = 처음 달성한 별 수 */
export function markStars(key: string, stars: number): number {
  const s = loadTech();
  const got = Math.max(0, stars - (s.earned[key] ?? 0));
  if (got > 0) {
    s.earned[key] = stars;
    writeTech(s);
  }
  return got;
}

/**
 * 스테이지 별 평가 → 골드. 처음 달성한 별 1개당 CONFIG.economy.starGold (반복 파밍 불가).
 * 돌려준 값 = 이번에 받은 골드.
 */
export function awardStars(key: string, stars: number): number {
  const gold = markStars(key, stars) * CONFIG.economy.starGold;
  addGold(gold);
  return gold;
}

/**
 * 기록된 별을 '이미 보상받음'으로 맞춤 (시작할 때 한 번씩 — 골드는 주지 않음).
 * 캠페인 기록을 지워도 장부는 줄지 않아 같은 별로 두 번 받지 않음.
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

/** 해금 조건: 데이터에 적힌 선행 조건만 (중심 노드는 항상 해금이므로 없으면 바로 가능) */
export function canReach(levels: TechLevels, n: TechNode) {
  return requiresMet(levels, n);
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
/** 병과 노드 (드러나면 그 병과 해금: 파이크병 등) */
const unitNodes = () => [...TECH_NODES.values()].filter((n) => n.kind === 'unit' && n.unitType);

/** 테크 단계 → 캠페인 병과 해금 맞추기. 숨겨진 병과의 부대는 기본 병과로 되돌림 (되돌린 부대 수) */
export function syncTechUnits(levels = loadTech().levels): number {
  const on: UnitTypeId[] = [];
  const off: UnitTypeId[] = [];
  for (const n of unitNodes()) (unitUnlocked(levels, n) ? on : off).push(n.unitType!);
  return applyTechUnlocks(on, off);
}

/** 이 페이지를 초기화하면 다시 잠기는 병과와 그 병과의 보유 부대 수 */
export function resetLosses(page: string, levels = loadTech().levels): { type: UnitTypeId; label: string; squads: number }[] {
  const after: TechLevels = {};
  for (const [id, lv] of Object.entries(levels)) if (TECH_NODES.get(id)?.page !== page) after[id] = lv;
  return unitNodes()
    .filter((n) => unitUnlocked(levels, n) && !unitUnlocked(after, n))
    .map((n) => ({ type: n.unitType!, label: n.label, squads: rosterCount(n.unitType!) }));
}

export function upgradeNode(id: string): string | null {
  const s = loadTech();
  const n = TECH_NODES.get(id);
  if (!n || !levelable(n)) return '찍을 수 없는 노드';
  const lv = levelOf(s.levels, id);
  if (!nodeVisible(s.levels, n)) return '아직 드러나지 않은 노드';
  if (lv >= maxLevel(n)) return '이미 최대 단계';
  if (lv === 0 && !canReach(s.levels, n)) return requiresText(s.levels, n) || '선행 노드를 먼저 찍어야 합니다';
  const cost = nextCost(n, lv);
  if (!spendGold(cost)) return '골드가 부족합니다';
  s.levels[id] = lv + 1;
  s.paid[id] = (s.paid[id] ?? 0) + cost;
  writeTech(s);
  syncTechUnits(s.levels);
  return null;
}

/** 파생 병과 묶음 노드들 (병과 노드 id) */
export const groupNodes = (unitId: string) => TECH.nodes.filter((n) => n.group === unitId);
/** 파생 병과 묶음 초기화 때 돌려받을 골드 */
export const groupRefund = (s: TechSave, unitId: string) => Object.entries(s.paid).reduce((a, [id, g]) => a + (TECH_NODES.get(id)?.group === unitId ? g : 0), 0);
/** 묶음에 찍은 단계가 있는지 */
export const groupLevelsOn = (L: TechLevels, unitId: string) => Object.entries(L).some(([id, lv]) => lv > 0 && TECH_NODES.get(id)?.group === unitId);

/** 파생 병과 묶음만 초기화 (병과 해금은 그대로). 돌려준 골드 */
export function resetGroup(unitId: string): number {
  const s = loadTech();
  const back = groupRefund(s, unitId);
  for (const id of Object.keys(s.levels)) if (TECH_NODES.get(id)?.group === unitId) delete s.levels[id];
  for (const id of Object.keys(s.paid)) if (TECH_NODES.get(id)?.group === unitId) delete s.paid[id];
  writeTech(s);
  addGold(back);
  return back;
}

/** 페이지 초기화: 페이지 하나를 모두 풀고 낸 골드를 100% 돌려받음. 돌려준 골드 */
export function resetPage(page: string): number {
  const s = loadTech();
  const back = pageRefund(s, page);
  for (const id of Object.keys(s.levels)) if (TECH_NODES.get(id)?.page === page) delete s.levels[id];
  for (const id of Object.keys(s.paid)) if (TECH_NODES.get(id)?.page === page) delete s.paid[id];
  writeTech(s);
  addGold(back);
  syncTechUnits(s.levels);
  return back;
}

/** 테스트 메뉴: 테크 전부 초기화 (낸 골드는 모두 돌려받음) */
export function resetAllTech() {
  for (const p of TECH.pages) resetPage(p.id);
}

/** 테크 전체 비용 (모든 노드 최대 단계) — 비용 표 */
export const totalTechCost = (page?: string) => TECH.nodes.reduce((a, n) => a + (levelable(n) && (!page || n.page === page) ? nodeSpent(n, maxLevel(n)) : 0), 0);

/** 전투 적용용: 노드별 단계 */
export const ownedLevels = (): TechLevels => ({ ...loadTech().levels });

/** 테스트용: 조건에 맞는 노드를 최대 단계로 */
export function maxLevelsWhere(f: (n: TechNode) => boolean): TechLevels {
  const out: TechLevels = {};
  for (const n of TECH.nodes) if (levelable(n) && f(n)) out[n.id] = maxLevel(n);
  return out;
}
