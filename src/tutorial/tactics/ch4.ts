/**
 * 제4장 · 각개 격파 (약 3분짜리 짧은 판)
 * 적 5부대가 아군 진행 경로를 따라 좌우로 흩어져 있다가, 한 부대씩 차례로 다가온다 (파상 공격).
 * 한 부대가 무너지면 WAVE_GAP 초 카운트다운 (다음 부대가 STAGE m 앞까지 와서 섬) → 0초에 공격.
 * 그 사이 쉬며 스태미나 회복 (이 장만 회복 2배).
 * 흩어지면 불리: 대기 중인 적에 다가가면 근처 적까지 함께 돌격하고, 홀로 싸우는 아군 부대는
 * 사기가 계속 떨어지며 대기 중인 적이 포위하러 온다.
 * 패주한 적은 금방 전장에서 사라지고(격파로 집계), 아군은 패주병을 멀리 쫓지 않는다.
 * 이 장의 배율(사기·스태미나 회복·배속)은 이 파일에만 있고 일반 게임 CONFIG 는 그대로.
 */
import { formationFromCenter } from '../../units/Formation';
import { fieldMap } from './maps';
import { dist, down, nearestUnit, TacCtx, TacticsChapter, inMelee } from './types';

/** 밸런스 조정은 여기서 */
/** 다음 적 출발까지 대기 시간 (초) */
const WAVE_GAP = 10;
/** 첫 적 출발 시각 (초) */
const FIRST_WAVE = 15;
/** 대기 시간 동안 다음 적이 와서 서는 거리 (아군 무리 중심에서, m) */
const STAGE = 40;
/** 다른 아군 부대와 이만큼 떨어져 혼자 싸우는 부대는 포위당함 (m) */
const ISOLATE = 25;
/** 고립된 채 싸우는 아군 부대의 사기 감소 (초당) */
const ISOLATED_DRAIN = 5;
/** 고립된 아군 부대 하나에 포위하러 오는 적 부대 수 */
const HELPERS = 2;
/** 아군이 대기 중인 적을 건드리면 이 거리 안의 다른 대기 부대도 함께 옴 (m) */
const ALARM_RANGE = 45;
/** 아군 생존자가 이 수 이하면 패배 */
const LOSE_LEFT = 20;
/** 대기 중인 적 자리에 아군이 이만큼 다가가면 그 적도 바로 공격해 옴 (m) */
const WAKE_RANGE = 24;
/** 이 장 적의 사기 상한 (기본 100) — 빨리 무너짐 */
const ENEMY_MORALE = 70;
/** 패주한 적: 가까운 아군에서 이만큼 벗어나면 전장에서 사라짐 (m) / 늦어도 이 시간 뒤엔 모두 사라짐 (초) */
const FLEE_GONE = 14;
const FLEE_MAX = 5;
/** 깨어난 적은 달려와서 아군 FORM_RANGE m 앞에 멈춰 FORM_TIME 초 동안 진형을 정비한 뒤 걸어서 공격 */
const FORM_RANGE = 16;
const FORM_TIME = 5;
/** 아군 병사: 자기 부대 중심에서 이만큼 넘게 패주병을 쫓으면 추격 중단 (m) */
const CHASE_STOP = 8;

/** 적 자리 (아군 진행 경로 = 남 → 북, 좌우로 흩어져 서로 약 35m 이상 간격) — 이 순서대로 출발 */
const POSTS: [number, number, number][] = [
  [-32, -22, 25],
  [30, -14, 25],
  [-4, 12, 26],
  [-38, 40, 27],
  [34, 46, 28],
];

function enemyAI(c: TacCtx, dt: number) {
  const m = c.mem;
  if (!m.init) {
    m.init = true;
    // 무너지면 재집결하지 않고 도망 (한 번 무너뜨린 부대는 끝)
    for (const e of c.enemy) e.rallies = 99;
    m.nextAt = FIRST_WAVE;
    m.queued = false;
    m.active = new Set();
    m.routT = new Map();
  }
  const active: Set<typeof c.enemy[0]> = m.active;
  for (const e of c.enemy) if (e.morale > ENEMY_MORALE) e.morale = ENEMY_MORALE;
  const live = c.player.filter((u) => !down(u));

  // ── 패주한 적은 빠르게 사라짐 (격파로 집계)
  for (const e of c.enemy) {
    if (!e.alive || !e.routing) continue;
    const t = (m.routT.get(e) ?? 0) + dt;
    m.routT.set(e, t);
    for (const s of e.soldiers) {
      if (!s.alive) continue;
      const near = nearestUnit(live, { x: s.position.x, z: s.position.z }, () => true);
      if (t > FLEE_MAX || !near || dist(near.center, { x: s.position.x, z: s.position.z }) > FLEE_GONE) s.leave();
    }
  }
  // ── 아군은 패주병을 오래 쫓지 않음 (부대 중심에서 멀어지면 추격 중단 → 대기)
  for (const u of live) {
    for (const s of u.soldiers) {
      const t = s.target;
      if (s.alive && t && t.unit.routing && dist(u.center, { x: s.position.x, z: s.position.z }) > CHASE_STOP) s.target = null;
    }
  }
  if (!live.length) return;

  // ── 파상 공격: 지금 싸우는 부대가 모두 무너지면 WAVE_GAP 뒤 다음 부대 출발
  const g = { x: live.reduce((a, u) => a + u.center.x, 0) / live.length, z: live.reduce((a, u) => a + u.center.z, 0) / live.length };
  const fighting = [...active].some((e) => !down(e));
  if (fighting) m.nextAt = null;
  else if (m.nextAt === null) {
    m.nextAt = c.time + WAVE_GAP;
    m.queued = false;
  }
  // 대기 시간이 시작되면 다음 부대가 아군 STAGE m 앞까지 달려와 섬 (카운트다운이 끝나면 공격)
  if (m.nextAt !== null && !m.queued) {
    m.queued = true;
    const e = c.enemy.find((u) => !down(u) && !active.has(u));
    if (e) {
      const dx = e.center.x - g.x;
      const dz = e.center.z - g.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > STAGE + 2) {
        const x = g.x + (dx / d) * STAGE;
        const z = g.z + (dz / d) * STAGE;
        e.orderHold(formationFromCenter(x, z, Math.atan2(-dx, -dz), e.baseCols, e.aliveCount, e.type.spacingX, e.type.spacingZ));
        e.setRunning(true);
      }
    }
  }
  const wake = (e: (typeof c.enemy)[0]) => {
    if (active.has(e) || down(e)) return;
    active.add(e);
  };
  if (m.nextAt !== null && c.time >= m.nextAt) {
    const next = c.enemy.find((e) => !down(e) && !active.has(e));
    if (next) wake(next);
    m.nextAt = null;
  }
  // 아군이 대기 중인 적에 다가가면 그 적은 바로 돌격하고, 가까운(ALARM_RANGE) 대기 부대들도 함께 달려옴
  const phase: Map<unknown, { p: 'go' | 'form' | 'charge'; t: number }> = (m.phase ??= new Map());
  for (const e of c.enemy) {
    if (active.has(e) || down(e)) continue;
    const near = nearestUnit(live, e.center);
    if (!near || dist(near.center, e.center) >= WAKE_RANGE) continue;
    for (const o of c.enemy) {
      if (o !== e && (active.has(o) || down(o) || dist(o.center, e.center) > ALARM_RANGE)) continue;
      wake(o);
      phase.set(o, { p: 'charge', t: 0 });
      m.alarmed = (m.alarmed ?? 0) + 1;
    }
  }
  // 홀로 떨어져 싸우는 아군 부대 → 대기 중인 적 중 가장 가까운 부대가 포위하러 옴 (흩어지면 불리)
  const forced: Map<unknown, (typeof live)[0]> = (m.forced ??= new Map());
  for (const p of live) {
    const alone = live.every((o) => o === p || dist(o.center, p.center) > ISOLATE);
    if (!alone || live.length < 2) continue;
    // 고립된 채 싸우는 부대는 사기가 계속 떨어짐 (도와줄 아군이 없음)
    if (inMelee(p)) p.morale = Math.max(0, p.morale - ISOLATED_DRAIN * dt);
    const engaged = inMelee(p) || [...active].some((e) => !down(e) && dist(e.center, p.center) < 25);
    if (!engaged || [...forced.values()].filter((o) => o === p).length >= HELPERS) continue;
    const helper = nearestUnit(c.enemy, p.center, (e) => !down(e) && !active.has(e));
    if (!helper) continue;
    forced.set(helper, p);
    wake(helper);
  }
  // 깨어난 적: 가장 가까운 아군 부대를 공격 (1초마다 목표 확인)
  m.tick = (m.tick ?? 0) - dt;
  if (m.tick > 0) return;
  m.tick = 1;
  // 아군 무리의 한가운데 부대를 노림 (뭉쳐 있으면 양옆 부대가 적의 옆구리를 침)
  const mid = nearestUnit(live, g)!;
  for (const e of active) {
    if (down(e)) continue;
    const near = nearestUnit(live, e.center);
    if (!near) continue;
    // 무리에서 떨어진 부대가 더 가까우면 그쪽, 아니면 한가운데 부대
    const f = forced.get(e);
    const want = f && !down(f) ? f : dist(near.center, e.center) + 15 < dist(mid.center, e.center) ? near : mid;
    const d = dist(want.center, e.center);
    const ph = phase.get(e) ?? { p: 'go', t: 0 };
    phase.set(e, ph);
    if (inMelee(e)) ph.p = 'charge';
    if (forced.has(e) && ph.p === 'go') ph.p = 'charge';
    if (ph.p === 'go') {
      // 달려서 다가옴 → FORM_RANGE 에서 멈춰 진형 정비 (그동안 아군이 먼저 칠 수 있음)
      if (d < FORM_RANGE) {
        ph.p = 'form';
        ph.t = c.time + FORM_TIME;
        const f = Math.atan2(want.center.x - e.center.x, want.center.z - e.center.z);
        e.orderHold(formationFromCenter(e.center.x, e.center.z, f, e.baseCols, e.aliveCount, e.type.spacingX, e.type.spacingZ));
      } else {
        if (e.attackTarget !== want || e.order !== 'attack') e.orderAttack(want);
        if (!e.running) e.setRunning(true);
      }
    } else if (ph.p === 'form') {
      if (c.time >= ph.t) ph.p = 'charge';
    }
    if (ph.p === 'charge') {
      const cur = e.attackTarget && !down(e.attackTarget) ? e.attackTarget : null;
      if (!cur || (!inMelee(e) && cur !== want)) e.orderAttack(want);
      // 포위·지원하러 가는 부대는 멀면 달려감
      const run = d > 20;
      if (e.running !== run) e.setRunning(run);
    }
  }
}

/** 상태 줄: 다음 적까지 남은 시간 */
function status(c: TacCtx): string | null {
  const m = c.mem;
  if (m.nextAt == null) return null;
  const left = c.enemy.filter((e) => !down(e) && !m.active?.has(e)).length;
  if (!left) return null;
  return `다음 적까지 ${Math.max(0, Math.ceil(m.nextAt - c.time))}초 · 남은 적 ${left}부대`;
}

export const CH4: TacticsChapter = {
  id: 'ch4',
  num: 4,
  title: '각개 격파',
  desc: '흩어진 적이 한 부대씩 차례로 몰려옵니다.\n세 부대를 뭉쳐 하나씩 무너뜨리세요.\n전체 병력은 적이 많아도, 싸우는 순간에 더 많으면 이깁니다.',
  lesson: '국지적 수적 우위 만들기, 스태미나 관리',
  goal: '차례로 오는 적 5부대를 모두 무찌르세요 (아군 20명 이하면 패배)',
  loseHint: '세 부대를 한데 모아 다가오는 적 하나씩만 노리고, 사이사이 쉬세요.',
  map: fieldMap('넓은 평원', 14, {
    relief: 0.5,
    flatRadius: 100,
    // 언덕·숲은 가장자리에만 (지형 보너스가 아니라 병력 집중으로 이기는 장)
    hills: [
      [-90, -85, 16, 4],
      [90, -90, 15, 4],
      [-92, 75, 16, 4],
      [85, 90, 15, 4],
    ],
    forests: [
      { x: -90, z: -20, rx: 9, rz: 16 },
      { x: 92, z: 30, rx: 9, rz: 15 },
      { x: -55, z: 92, rx: 11, rz: 8 },
    ],
  }),
  camera: { x: 0, z: -40, distance: 95, yaw: Math.PI + 0.25 },
  player: [
    { type: 'sword', size: 30, x: -14, z: -65, facing: 0, label: '' },
    { type: 'sword', size: 30, x: 0, z: -65, facing: 0, label: '검방패병 30 × 3' },
    { type: 'sword', size: 30, x: 14, z: -65, facing: 0, label: '' },
  ],
  enemy: POSTS.map(([x, z, size], i) => ({ type: 'sword' as const, size, x, z, facing: Math.PI, label: `${i + 1}` })),

  diagram: {
    view: [-62, -80, 62, 62],
    arrows: [
      { from: [-28, -30], to: [-10, -52], team: 'red', dashed: true },
    ],
  },
  hints: [
    {
      id: 'start',
      text: '적이 한 부대씩 다가옵니다.\n세 부대를 뭉쳐 함께 맞서세요.',
      when: (c) => c.time > 0.3,
      duration: 8,
    },
    {
      id: 'first',
      text: '좋아요! 다음 적이 오기 전에\n잠시 쉬며 스태미나를 회복하세요.',
      when: (c) => c.enemy.some(down),
      duration: 7,
    },
    {
      id: 'split',
      text: '부대가 흩어지면 하나씩 포위당합니다.\n다시 모이세요!',
      repeat: true,
      maxShows: 2,
      when: (c) => {
        const l = c.player.filter((u) => !down(u));
        for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (dist(l[i].center, l[j].center) > 40) return true;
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
  update: enemyAI,
  // 아군이 LOSE_LEFT 명 이하만 남으면 패배 (흩어져서 각개 격파당함)
  lost: (c) => c.player.reduce((a, u) => a + u.aliveCount, 0) <= LOSE_LEFT || c.player.every(down),
  status,
  options: { staminaRecover: 2 },
  speed: 2,
  simLimit: 600,
};
