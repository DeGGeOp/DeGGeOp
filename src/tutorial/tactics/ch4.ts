/** 제4장 · 각개 격파 */
import type { Unit } from '../../units/Unit';
import { formationFromCenter } from '../../units/Formation';
import { fieldMap } from './maps';
import { dist, down, nearestUnit, TacCtx, TacticsChapter, inMelee } from './types';

/** 적 반응 거리 (m) / 지원군 출발까지 걸리는 시간 (초) — 밸런스 조정은 여기서 */
const REACT_RANGE = 40;
const SUPPORT_DELAY = 20;
/** 외딴 수비대의 사기 상한 (기본 100) — 고립된 부대라 사기가 낮음 */
const GARRISON_MORALE = 75;

/** 적 수비대 자리 */
const POSTS: [number, number][] = [
  [-70, -85],
  [60, -95],
  [-5, -25],
  [-120, 15],
  [110, 10],
  [-40, 80],
  [75, 95],
  [0, 165],
];
/**
 * idle: 자기 자리 대기 / guard: 다가온 아군 쪽으로 돌아서서 맞섬
 * march: 지원군 — 싸움터로 걸어가 근처(GUARD_GAP m)에서 아군 쪽으로 진형을 짬 (그 뒤 guard)
 */
type EState = 'idle' | 'guard' | 'march';
const GUARD_GAP = 14;

function enemyAI(c: TacCtx, dt: number) {
  const m = c.mem;
  m.state ??= new Map<Unit, EState>();
  m.supports ??= [] as { at: number; from: { x: number; z: number } }[];
  m.engagedSeen ??= new Set<Unit>();
  const state: Map<Unit, EState> = m.state;
  // 흩어진 수비대: 사기가 낮고(GARRISON_MORALE 상한), 무너지면 재집결하지 않고 전장을 떠남 (한 번 무너뜨린 부대는 끝)
  if (!m.init) {
    m.init = true;
    for (const e of c.enemy) e.rallies = 99;
  }
  for (const e of c.enemy) if (e.morale > GARRISON_MORALE) e.morale = GARRISON_MORALE;
  const live = c.player.filter((u) => !down(u));
  if (!live.length) return;

  for (const e of c.enemy) {
    if (!e.alive || e.routing) continue;
    let st = state.get(e) ?? 'idle';
    const near = nearestUnit(live, e.center);
    if (!near) continue;
    const d = dist(near.center, e.center);
    // 아군이 반응 거리 안에 들어오면 그 부대만 반응
    if (st === 'idle' && d < REACT_RANGE) state.set(e, (st = 'guard'));
    const key = 'rt' + e.id;
    m[key] = (m[key] ?? 0) - dt;
    if (st === 'guard') {
      // 그 자리에서 가까운 아군 쪽으로 돌아서서 진형을 짜고 맞섬 (3초마다 방향 확인)
      if (m[key] <= 0 && !inMelee(e)) {
        m[key] = 3;
        const f = Math.atan2(near.center.x - e.center.x, near.center.z - e.center.z);
        const diff = Math.abs(Math.atan2(Math.sin(f - e.facing), Math.cos(f - e.facing)));
        if (diff > 0.5 || e.order !== 'hold') e.orderHold(formationFromCenter(e.center.x, e.center.z, f, e.baseCols, e.aliveCount, e.type.spacingX, e.type.spacingZ));
      }
    } else if (st === 'march') {
      // 싸움터로 이동 → 가까워지면 아군 쪽으로 돌아서서 진형 (guard)
      if (d < GUARD_GAP + 8) {
        state.set(e, 'guard');
        m[key] = 0;
      } else if (m[key] <= 0) {
        m[key] = 3;
        const f = Math.atan2(near.center.x - e.center.x, near.center.z - e.center.z);
        const k = d - GUARD_GAP;
        e.orderHold(formationFromCenter(e.center.x + Math.sin(f) * k, e.center.z + Math.cos(f) * k, f, e.baseCols, e.aliveCount, e.type.spacingX, e.type.spacingZ));
      }
    }
    // 교전이 시작되면 → SUPPORT_DELAY 뒤에 가장 가까운 대기 부대 1개만 지원 출발
    if (st !== 'idle' && inMelee(e) && !m.engagedSeen.has(e)) {
      m.engagedSeen.add(e);
      m.supports.push({ at: c.time + SUPPORT_DELAY, from: { x: e.center.x, z: e.center.z } });
    }
  }
  for (let i = m.supports.length - 1; i >= 0; i--) {
    const s = m.supports[i];
    if (c.time < s.at) continue;
    m.supports.splice(i, 1);
    const helper = nearestUnit(c.enemy, s.from, (u) => !down(u) && (state.get(u) ?? 'idle') === 'idle');
    if (helper) state.set(helper, 'march');
  }
}

export const CH4: TacticsChapter = {
  id: 'ch4',
  num: 4,
  title: '각개 격파',
  desc: '적이 흩어져 있다면 힘을 모아 하나씩 무너뜨리세요.\n전체 병력은 적이 많아도,\n싸우는 순간에 더 많으면 이깁니다.',
  lesson: '국지적 수적 우위 만들기, 스태미나 관리',
  goal: '적 8부대를 모두 무찌르세요',
  loseHint: '세 부대를 한데 모아 가장 가까운 적 하나씩만 노리세요.',
  map: fieldMap('넓은 평원', 14, {
    relief: 0.5,
    flatRadius: 170,
    // 언덕·숲은 적 수비대 자리를 피해 둠 (지형 보너스가 아니라 병력 집중으로 이기는 장)
    hills: [
      [-150, -140, 26, 6],
      [150, -150, 24, 5],
      [-155, 120, 26, 6],
      [140, 150, 24, 5],
    ],
    forests: [
      { x: -150, z: -40, rx: 14, rz: 26 },
      { x: 30, z: 40, rx: 12, rz: 10 },
      { x: 160, z: 60, rx: 14, rz: 24 },
      { x: -95, z: 150, rx: 18, rz: 12 },
    ],
  }),
  camera: { x: 0, z: -110, distance: 110, yaw: Math.PI + 0.25 },
  player: [
    { type: 'sword', size: 30, x: -14, z: -150, facing: 0, label: '' },
    { type: 'sword', size: 30, x: 0, z: -150, facing: 0, label: '검병 30 × 3' },
    { type: 'sword', size: 30, x: 14, z: -150, facing: 0, label: '' },
  ],
  enemy: POSTS.map(([x, z]) => ({ type: 'sword' as const, size: 20, x, z, facing: Math.PI })),

  diagram: {
    view: [-150, -175, 150, 185],
    arrows: [{ from: [-4, -138], to: [-60, -92], team: 'blue' }],
  },
  hints: [
    {
      id: 'start',
      text: '세 부대를 뭉쳐서\n가장 가까운 적 부대 하나만 노리세요.',
      when: (c) => c.time > 0.3,
      duration: 8,
    },
    {
      id: 'first',
      text: '좋아요! 지원군이 오기 전에\n다음 목표로 이동하세요.',
      when: (c) => c.enemy.some(down),
      duration: 7,
    },
    {
      id: 'split',
      text: '부대가 흩어지면 하나씩 포위당합니다.\n다시 모이세요!',
      repeat: true,
      when: (c) => {
        const l = c.player.filter((u) => !down(u));
        for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (dist(l[i].center, l[j].center) > 45) return true;
        return false;
      },
      duration: 6,
    },
    {
      id: 'tired',
      text: '다음 전투 전에 잠시 쉬며 회복하세요.',
      when: (c) => c.player.some((u) => !down(u) && u.stamina < 60 && !inMelee(u)),
      duration: 6,
    },
  ],
  enemyAI,
  simLimit: 1500,
};
