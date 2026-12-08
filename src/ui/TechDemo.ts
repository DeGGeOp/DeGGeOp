/**
 * 테스트 메뉴 → [노드 등장 연출 확인]: 가짜 노드로 숨겨진 노드 등장/사라짐 연출을 시연.
 * 실제 저장·골드·전투 보정에는 손대지 않음 (모두 메모리, 화면을 닫으면 사라짐).
 *
 *  - 북동쪽 별 '시범 특수 능력'(3단계)을 마스터 → 바깥으로 선이 뻗고 '신규 병과(시범)' 네모 등장
 *  - 위쪽 원 '공격력'(5단계)을 마스터 → 위로 선이 뻗고 '숨은 능력(시범)' 별 등장
 *  - 가운데 네모 → [초기화] → 거꾸로 사라짐
 */
import { levelable, levelOf, maxLevel, nextCost, nodeVisible, registerTechPage, TECH_NODES, TechLevels, TechNode, TechPage } from '../tech/TechTree';
import type { TechSource } from './TechScreen';

const P = 'demo';
const stat = (id: string, stat: string, label: string, icon: string, x: number, y: number): Omit<TechNode, 'page'> => ({
  id: `${P}.${id}`,
  kind: 'stat',
  stat,
  label,
  icon,
  x,
  y,
  maxLevel: 5,
  cost: [10, 10, 10, 10, 10],
  effects: {},
  desc: '시연용 노드 (효과 없음)',
});
const star = (id: string, x: number, y: number, extra: Partial<TechNode> = {}): Omit<TechNode, 'page'> => ({
  id: `${P}.${id}`,
  kind: 'special',
  label: '특수 능력',
  icon: 'special',
  x,
  y,
  comingSoon: true,
  desc: '특수 능력 자리 (준비 중)',
  ...extra,
});

const NODES = [
  { id: `${P}.core`, kind: 'root', label: '시범 병과', icon: 'unit:sword', x: 0, y: 0, desc: '노드 등장 연출 시연 페이지 — 실제 저장과 무관' },
  stat('attack', 'attack', '공격력', 'sword', 0, -185),
  stat('defense', 'defense', '방어력', 'shield', 185, 0),
  stat('hp', 'hp', '체력', 'heart', 0, 185),
  stat('stamina', 'stamina', '기력', 'bolt', -185, 0),
  star('sp1', 185, -185, { comingSoon: false, label: '시범 특수 능력', maxLevel: 3, cost: [10, 10, 10], effects: {}, desc: '마스터하면 숨겨진 병과가 등장 (시연)' }),
  star('sp2', 185, 185),
  star('sp3', -185, 185),
  star('sp4', -185, -185),
  { id: `${P}.new1`, kind: 'unit', label: '신규 병과(시범)', icon: 'derived', x: 360, y: -360, hidden: true, revealedBy: `${P}.sp1`, desc: '숨겨진 노드 (시연)' },
  star('new2', 0, -390, { hidden: true, revealedBy: `${P}.attack`, label: '숨은 능력(시범)', desc: '숨겨진 노드 (시연)' }),
] as TechNode[];

const CONNECTIONS: [string, string][] = [
  ...NODES.filter((n) => n.id !== `${P}.core` && !n.hidden).map((n): [string, string] => [`${P}.core`, n.id]),
  [`${P}.sp1`, `${P}.new1`],
  [`${P}.attack`, `${P}.new2`],
];

let registered = false;

/** 시연용 소스 (열 때마다 처음 상태) */
export function demoTechSource(): TechSource {
  if (!registered) {
    registerTechPage({ id: P, label: '등장 연출 시연', icon: 'unit:sword', nodes: NODES } as TechPage, CONNECTIONS);
    registered = true;
  }
  const levels: TechLevels = {};
  const paid: Record<string, number> = {};
  let gold = 9999;
  return {
    pages: [P],
    levels: () => levels,
    gold: () => gold,
    upgrade(id) {
      const n = TECH_NODES.get(id);
      if (!n || !levelable(n)) return '찍을 수 없는 노드';
      if (!nodeVisible(levels, n)) return '아직 드러나지 않은 노드';
      const lv = levelOf(levels, id);
      if (lv >= maxLevel(n)) return '이미 최대 단계';
      const c = nextCost(n, lv);
      if (gold < c) return '골드가 부족합니다';
      gold -= c;
      levels[id] = lv + 1;
      paid[id] = (paid[id] ?? 0) + c;
      return null;
    },
    reset() {
      let back = 0;
      for (const k of Object.keys(levels)) delete levels[k];
      for (const k of Object.keys(paid)) {
        back += paid[k];
        delete paid[k];
      }
      gold += back;
      return back;
    },
    refund: () => Object.values(paid).reduce((a, b) => a + b, 0),
    lock: () => null,
    shown: new Set(),
    saveShown: () => {},
  };
}
