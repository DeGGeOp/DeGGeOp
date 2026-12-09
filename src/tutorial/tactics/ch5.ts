/**
 * 제5장 · 화력 집중
 * 맵을 가로지르는 깊은 강(건널 수 없음) + 가운데 나무 다리 하나 (폭 6m, 길이 26m).
 * 적 창병 8부대가 두 파도로 건너옴: 1파 4부대가 동시에 출발해 다리 입구에 몰려 종대로 연달아 건너고(다리 위·입구에 밀집),
 * 1파 선두가 출구에서 맞붙고 15초 뒤(또는 1파 2부대가 무너지면 즉시) 2파 4부대가 동시에 출발.
 * 궁병 3부대 이상이 한 적을 동시에 쏘면 그 적의 사기가 빠르게 꺾임(집중 사격 공포) — 흩어 쏘면 출구가 버티지 못함.
 * 아군 검방패병 2부대로 출구를 막고, 둔덕 위 궁병 4부대가 다리 위에 몰린 적을 집중 사격.
 * 출구가 뚫리면(앞을 막는 검방패병이 없으면) 건너온 적은 넓게 펼쳐 궁병을 덮침.
 * 이 장의 배율(적 사기 상한·궁병 조준 규칙)은 이 파일에만 있고 일반 게임 CONFIG 는 그대로.
 */
import { bridges, bridgeLocal, TT, terrainAt } from '../../core/Terrain';
import { formationFromCenter } from '../../units/Formation';
import type { Unit } from '../../units/Unit';
import { fieldMap } from './maps';
import { dist, down, inMelee, nearestUnit, TacCtx, TacticsChapter } from './types';

/** 밸런스 조정은 여기서 */
/** 이 장 적의 사기 상한 (기본 100) */
const ENEMY_MORALE = 100;
/** 이 장 적이 받는 사기 하락 배율 — 일반 부대보다 약간 쉽게 흔들림 (다리 위에서 화살 맞으며 무너지게) */
const ENEMY_MORALE_LOSS = 1.0;
/** 1파(앞 4부대) 출발 시각 (초) — 그동안 배치 */
const FIRST_GO = 25;
/** 한 파도는 WAVE 부대가 동시에 출발 (다리 입구에서 WAVE_STAGGER 초 차이로 종대로 몰려듦) */
const WAVE = 4;
const WAVE_STAGGER = 1;
/** 2파: 1파 선두가 출구에서 아군과 맞붙고 WAVE2_DELAY 초 뒤 (또는 1파 중 WAVE2_ROUTED 부대가 무너지면 즉시) */
const WAVE2_DELAY = 15;
const WAVE2_ROUTED = 2;
/** 집중 사격 공포: 궁병 FOCUS_MIN 부대 이상이 한 부대를 동시에 쏘면 초당 FOCUS_RATE × (초과+1) 사기 하락 */
const FOCUS_MIN = 3;
const FOCUS_RATE = 6;
/** 다리 위 종대 폭 (열) */
const COLUMN_COLS = 4;
/** 패주한 적은 이 시간 뒤 전장에서 사라짐 (다리가 막히지 않게) */
const FLEE_GONE = 4;

/** 다리 (강은 z=0 을 따라 동서로 흐름, 다리는 남북) */
const BRIDGE = { x: 0, z: 0, length: 26, width: 6 };
const EXIT_Z = -BRIDGE.length / 2; // 아군 쪽 출구
const ENTRY_Z = BRIDGE.length / 2; // 적 쪽 입구

/** 둔덕: 출구를 둘러싼 반원 (출구에서 약 28m) */
const MOUND: [number, number, number, number][] = [200, 230, 255, 285, 310, 340].map((deg) => {
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a) * 30, EXIT_Z + Math.sin(a) * 30, 10, 2.6];
});

/** 적 창병 집결지 (적 쪽 강둑) — 이 순서대로 다리를 건넘 */
const ENEMY_POS: [number, number][] = [
  [0, 32],
  [-22, 40],
  [22, 40],
  [0, 52],
  [-30, 60],
  [30, 60],
  [-12, 74],
  [14, 76],
];

type EState = 'wait' | 'cross' | 'fight';

/** 다리 위(또는 입구 바로 앞)에 있는 부대 */
function onBridge(u: Unit) {
  const b = bridges()[0];
  if (!b) return false;
  const l = bridgeLocal(b, u.center.x, u.center.z);
  return Math.abs(l.lx) < b.hw + 4 && Math.abs(l.lz) < b.hl + 6;
}

/** 출구 앞을 막고 있는 아군 부대 (패주 안 함 + 출구 근처) */
function blockers(c: TacCtx) {
  return c.player.filter((u) => !down(u) && u.type.id !== 'archer' && dist(u.center, { x: 0, z: EXIT_Z }) < 18);
}

function enemyAI(c: TacCtx, dt: number) {
  const m = c.mem;
  if (!m.init) {
    m.init = true;
    m.state = new Map<Unit, EState>();
    m.next = 0;
    m.routT = new Map<Unit, number>();
    m.goAt = new Map<Unit, number>();
    m.life = [] as number[];
    for (const e of c.enemy) e.rallies = 99;
  }
  const state: Map<Unit, EState> = m.state;
  for (const e of c.enemy) {
    if (e.morale > ENEMY_MORALE) e.morale = ENEMY_MORALE;
    e.moraleLossMul = ENEMY_MORALE_LOSS;
  }

  // 패주한 적: 잠깐 뒤 사라짐 (격파로 집계, 다리를 막지 않게)
  for (const e of c.enemy) {
    if (!e.alive || !e.routing) continue;
    if (!m.routT.has(e) && m.goAt.has(e)) m.life.push(c.time - m.goAt.get(e));
    const t = (m.routT.get(e) ?? 0) + dt;
    m.routT.set(e, t);
    if (t > FLEE_GONE) for (const s of e.soldiers) if (s.alive) s.leave();
  }

  const live = c.player.filter((u) => !down(u));
  if (!live.length) return;

  // 출발: 1파 4부대 동시 → 1파 선두가 출구에서 맞붙고 WAVE2_DELAY 초 뒤 (또는 1파 2부대 패주 시 즉시) 2파 4부대 동시
  const first = c.enemy.slice(0, WAVE);
  if (m.contactAt === undefined && first.some((e) => state.get(e) === 'fight' && inMelee(e))) m.contactAt = c.time;
  const wave2Due =
    m.wave2At === undefined &&
    m.next >= WAVE &&
    ((m.contactAt !== undefined && c.time - m.contactAt >= WAVE2_DELAY) || first.filter(down).length >= WAVE2_ROUTED);
  if (wave2Due) m.wave2At = c.time;
  const goFrom = (start: number) => {
    const t0 = start === 0 ? FIRST_GO : m.wave2At;
    while (m.next < Math.min(start + WAVE, c.enemy.length) && c.time >= t0 + (m.next - start) * WAVE_STAGGER) {
      const e = c.enemy[m.next++];
      if (down(e)) continue;
      state.set(e, 'cross');
      m.goAt.set(e, c.time);
      // 다리 건너편 출구 너머로 좁은 종대 (앞이 막히면 그대로 줄 서서 대기) — 화살을 피해 뛰어서 건넘
      e.orderMove(0, EXIT_Z - 8, COLUMN_COLS);
      e.setRunning(true);
    }
  };
  if (c.time >= FIRST_GO) goFrom(0);
  if (m.wave2At !== undefined) goFrom(WAVE);

  // 집중 사격 공포: 여러 궁병 부대가 한 부대를 동시에 쏘면(사방에서 화살) 사기가 빠르게 꺾임 — 흩어 쏘면 생기지 않음
  const archers = c.player.filter((u) => u.type.ranged && !down(u) && u.ammoLeft > 0);
  for (const e of c.enemy) {
    if (down(e)) continue;
    const n = archers.filter((a) => a.fireUnit === e).length;
    if (n >= FOCUS_MIN) e.morale -= FOCUS_RATE * (n - FOCUS_MIN + 1) * dt;
  }

  m.tick = (m.tick ?? 0) - dt;
  if (m.tick > 0) return;
  m.tick = 0.5;
  const blocked = blockers(c).length > 0;
  for (const e of c.enemy) {
    if (down(e)) continue;
    const st = state.get(e) ?? 'wait';
    if (st === 'cross') {
      // 다리 위에서는 좁은 종대 유지 (진형 폭이 다리를 넘지 않게)
      // 출구를 빠져나왔거나 출구에서 맞붙음 → 싸움
      if (e.center.z < EXIT_Z + 1 || inMelee(e)) state.set(e, 'fight');
      continue;
    }
    if (st === 'fight') {
      // 출구가 막혀 있으면 막는 부대와 싸움, 뚫렸으면 넓게 펼쳐 가장 가까운 아군(궁병 포함)을 덮침
      const pool = blocked ? blockers(c) : live;
      const near = nearestUnit(pool, e.center) ?? nearestUnit(live, e.center);
      if (!near) continue;
      const cur = e.attackTarget && !down(e.attackTarget) ? e.attackTarget : null;
      if (!cur || (!inMelee(e) && cur !== near)) e.orderAttack(near);
    }
  }
}

/** 궁병 자동 조준: 다리 위(밀집)의 적 > 아군과 맞붙지 않은 적 > 가장 가까운 적 (오사 방지) */
function rangedPick(archer: Unit, inRange: Unit[]): Unit | null {
  const score = (e: Unit) => (onBridge(e) ? 0 : inMelee(e) ? 200 : 100) + dist(e.center, archer.center);
  let best: Unit | null = null;
  let bs = Infinity;
  for (const e of inRange) {
    if (e.routing) continue;
    const s = score(e);
    if (s < bs) {
      bs = s;
      best = e;
    }
  }
  return best;
}

export const CH5: TacticsChapter = {
  id: 'ch5',
  num: 5,
  title: '화력 집중',
  desc: '좁은 길목은 적의 숫자를 무의미하게 만듭니다.\n길목을 막고, 몰려 있는 적에게 화살을 집중하세요.',
  lesson: '길목 봉쇄, 집중 사격',
  goal: '다리를 건너오는 적 8부대를 모두 무찌르세요 (검방패병 2부대가 모두 패주하면 패배)',
  loseHint: '검방패병 2부대로 다리 출구 앞을 [대기]로 막고, 궁병 여러 부대로 같은 적을 [공격]하세요.',
  map: fieldMap('강가 나루', 15, {
    relief: 0.3,
    flatRadius: 120,
    hills: MOUND,
    streams: [
      {
        pts: [
          [-215, 3],
          [-120, -2],
          [-40, 1],
          [0, 0],
          [40, -1],
          [120, 2],
          [215, -3],
        ],
        width: 16,
        depth: 2.6,
        level: 2.0,
        fordDepth: 2.6,
        bank: 3,
        fordBank: 3,
        fords: [],
      },
    ],
    bridges: [BRIDGE],
    forests: [
      { x: -75, z: -70, rx: 16, rz: 12 },
      { x: 80, z: -75, rx: 15, rz: 12 },
      { x: -90, z: 70, rx: 18, rz: 14 },
      { x: 85, z: 80, rx: 16, rz: 13 },
    ],
  }),
  camera: { x: 0, z: -22, distance: 85, yaw: Math.PI + 0.35 },
  player: [
    { type: 'sword', size: 30, x: -9, z: EXIT_Z - 9, facing: 0, label: '' },
    { type: 'sword', size: 30, x: 9, z: EXIT_Z - 9, facing: 0, label: '검방패병 30 × 2' },
    { type: 'archer', size: 30, x: -30, z: EXIT_Z - 34, facing: 0, label: '' },
    { type: 'archer', size: 30, x: -10, z: EXIT_Z - 40, facing: 0, label: '' },
    { type: 'archer', size: 30, x: 10, z: EXIT_Z - 40, facing: 0, label: '궁병 30 × 4' },
    { type: 'archer', size: 30, x: 30, z: EXIT_Z - 34, facing: 0, label: '' },
  ],
  enemy: ENEMY_POS.map(([x, z]) => ({ type: 'spear' as const, size: 30, x, z, facing: Math.PI, label: '' })),
  diagram: {
    view: [-60, -62, 60, 85],
    arrows: [
      { from: [0, 26], to: [0, EXIT_Z - 2], team: 'red', dashed: true },
      { from: [-26, -40], to: [-3, EXIT_Z - 2], team: 'blue', dashed: true },
      { from: [26, -40], to: [3, EXIT_Z - 2], team: 'blue', dashed: true },
    ],
  },
  hints: [
    {
      id: 'start',
      text: '검방패병 두 부대로 다리 출구를 막으세요.\n[대기]로 출구 앞에 진형을 짜면 됩니다.',
      when: (c) => c.time > 0.3,
      duration: 9,
    },
    {
      id: 'archerSel',
      text: '궁병은 다리 출구를 둘러싸도록\n둔덕에 배치하세요.',
      when: (c) => c.player.some((u) => u.type.id === 'archer' && u.selected),
      duration: 7,
    },
    {
      id: 'crossing',
      text: '여러 궁병 부대로 같은 적 부대를\n[공격]해 집중 사격하세요!',
      when: (c) => c.enemy.some((e) => !down(e) && terrainAt(e.center.x, e.center.z) === TT.Bridge),
      duration: 8,
      arrow: (c) => {
        const e = c.enemy.find((u) => !down(u) && onBridge(u));
        return e ? { x: e.center.x, z: e.center.z } : null;
      },
    },
    {
      id: 'wave2',
      text: '적 후속 부대가 진격합니다! 화살을 아끼세요.',
      when: (c) => c.mem.wave2At !== undefined,
      duration: 7,
    },
    {
      id: 'ammo',
      text: '화살을 아끼세요.\n다리 위에 몰린 적을 노리세요.',
      when: (c) => {
        const a = c.player.filter((u) => u.type.id === 'archer' && u.alive);
        const left = a.reduce((s, u) => s + u.ammoLeft, 0);
        const full = a.reduce((s, u) => s + u.aliveCount * (u.type.ranged?.ammo ?? 20), 0);
        return a.length > 0 && left <= full * 0.5;
      },
      duration: 7,
    },
  ],
  update: enemyAI,
  rangedPick: (a, l) => rangedPick(a, l),
  // 다리 출구를 막던 검방패병 2부대가 모두 패주(또는 전멸)하면 패배
  lost: (c) => c.player.filter((u) => u.type.id === 'sword').every(down),
  simLimit: 480,
};

/** 시뮬레이션·힌트용으로 내보냄 */
export const CH5_GEOM = { EXIT_Z, ENTRY_Z, onBridge, formationFromCenter };
