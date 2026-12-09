/**
 * 제6장 · 망치와 모루
 * 넓은 평원. 아군 검방패병 40×4(모루)가 가운데서 적 검방패병 30×10(5부대씩 앞뒤 2열)과 시작하자마자 맞붙고(자동 교전),
 * 적 뒷줄은 앞줄 부대가 무너지면 앞으로 나와 교대함 — 기병의 첫 목표는 이 뒷줄의 등.
 * 양 날개 끝(적에서 약 50m)의 기병 25×2(망치)가 옆으로 돌아 적의 등을 친다.
 * 적은 정면 보병만 노리고, 등을 맞기 전엔 돌아서지 않음. 단, 기병이 '걸어서' 가까이 오면 일부가 돌아섬.
 * 기병이 적의 정면에서 오면(적이 보고 방패로 맞받음) 효과가 크게 떨어지고, 등 뒤에서 오면 무방비.
 * 약 2~3분짜리 판이 되도록 이 장의 부대만 받는 피해·사기 하락을 늦춤 (Unit.hitTakenMul / moraleLossMul).
 * 이 장의 배율은 이 파일에만 있고 일반 게임 CONFIG 는 그대로.
 */
import type { Unit } from '../../units/Unit';
import { fieldMap } from './maps';
import { dist, down, inMelee, nearestUnit, TacCtx, TacticsChapter } from './types';

/** 밸런스 조정은 여기서 */
/** 적 전열 z, 아군 보병 z (시작하자마자 맞붙을 거리) */
const ENEMY_Z = 16;
/** 적 뒷줄 z (앞줄 바로 뒤, 교대 대기) */
const REAR_Z = 28;
const ANVIL_Z = 0;
/** 기병이 걸어서 이 거리 안으로 오면 가장 가까운 적 한 부대가 돌아서 맞섬 (m) */
const WALK_SPOT = 32;
/** 등을 맞은 적이 기병 쪽으로 돌아서기까지 걸리는 시간 (초) — 그동안 등이 무방비 */
const TURN_DELAY = 6;
/** 이 장 적의 사기 상한 */
const ENEMY_MORALE = 100;
/** 모루 보병이 근접 공격으로 받는 피해 배율 (방패를 맞댄 채 버팀 — 이 장 아군 보병에만) */
const ANVIL_TAKEN = 0.45;
/** 모루 보병의 사기 하락 배율 (적 2열에 둘러싸여도 버티게 — 이 장 아군 보병에만) */
const ANVIL_MORALE = 0.6;
/** 이 장 모든 부대의 근접 피해 배율 (전투를 약 3분으로 늘림 — 이 장에서만) */
const MELEE_PACE = 0.15;
/** 이 장 모든 부대의 사기 하락 배율 (같은 이유) */
const MORALE_PACE = 0.2;
/** 기병이 적의 '정면'에서 오면 적이 보고 방패로 맞받음: 받는 피해·사기 하락 배율 (등 뒤에서 오면 1) */
const SEEN_GUARD = 0.4;
/** 기병이 이 거리 안에 오면 정면/등 판단 (m) */
const SEEN_RANGE = 30;
/** 패주한 적이 사라지는 시간 (초) */
const FLEE_GONE = 5;

const ENEMY_X = [-34, -17, 0, 17, 34];
const ANVIL_X = [-27, -9, 9, 27];

const anvil = (c: TacCtx) => c.player.filter((u) => !u.isCavalry);
/** 적 앞줄 5부대 / 뒷줄 5부대 (배치 순서) */
const frontRow = (c: TacCtx) => c.enemy.slice(0, ENEMY_X.length);
const rearRow = (c: TacCtx) => c.enemy.slice(ENEMY_X.length);
const hammer = (c: TacCtx) => c.player.filter((u) => u.isCavalry);

/** 적 부대의 등 쪽 (적 진형 뒤 dist m) */
function rearPoint(e: Unit, d: number) {
  return { x: e.center.x + Math.sin(e.facing) * -d, z: e.center.z + Math.cos(e.facing) * -d };
}

function enemyAI(c: TacCtx, dt: number) {
  const m = c.mem;
  if (!m.init) {
    m.init = true;
    m.hitAt = new Map<Unit, number>();
    m.routT = new Map<Unit, number>();
    for (const e of c.enemy) e.rallies = 99;
    for (const u of [...c.player, ...c.enemy]) {
      u.hitTakenMul = MELEE_PACE;
      u.moraleLossMul = MORALE_PACE;
    }
    // 모루: 덜 다치지만 한 번 무너지면 다시 모이지 않음
    for (const u of anvil(c)) {
      u.hitTakenMul = MELEE_PACE * ANVIL_TAKEN;
      u.moraleLossMul = MORALE_PACE * ANVIL_MORALE;
      u.rallies = 99;
    }
  }
  for (const e of c.enemy) if (e.morale > ENEMY_MORALE) e.morale = ENEMY_MORALE;

  // 시작하자마자 아군 보병은 정면의 적과 자동으로 맞붙음 (명령 없이)
  if (!m.engaged && c.time > 0.5) {
    m.engaged = true;
    for (const u of anvil(c)) {
      const t = nearestUnit(c.enemy, u.center);
      if (t) u.orderAttack(t);
    }
  }

  // 패주한 적: 잠깐 뒤 사라짐
  for (const e of c.enemy) {
    if (!e.alive || !e.routing) continue;
    const t = (m.routT.get(e) ?? 0) + dt;
    m.routT.set(e, t);
    if (t > FLEE_GONE) for (const s of e.soldiers) if (s.alive) s.leave();
  }

  m.tick = (m.tick ?? 0) - dt;
  if (m.tick > 0) return;
  m.tick = 0.5;
  const inf = anvil(c).filter((u) => !down(u));
  const cav = hammer(c).filter((u) => !down(u));

  // 모루 보병은 상대가 무너지면 가장 가까운 적과 다시 자동으로 맞붙음 (멈춰 서 있지 않게)
  for (const u of inf) {
    if (u.order === 'attack' && u.attackTarget && !down(u.attackTarget)) continue;
    if (u.order === 'move') continue;
    const t = nearestUnit(c.enemy, u.center, (e) => !down(e) && dist(e.center, u.center) < 35);
    if (t) u.orderAttack(t);
  }

  // 기병이 걸어서 다가오면: 그 기병에 가장 가까운 적 한 부대가 돌아서 맞섬 (달려오면 눈치채지 못함)
  const facing = new Set<Unit>();
  for (const k of cav) {
    if (k.running || k.charging) continue;
    const e = nearestUnit(c.enemy, k.center);
    if (e && dist(e.center, k.center) < WALK_SPOT) {
      facing.add(e);
      m.hitAt.set(e, m.hitAt.get(e) ?? c.time - TURN_DELAY);
    }
  }

  // 뒷줄 교대: 앞줄 부대가 무너질 때마다 그 자리에서 가장 가까운 뒷줄 부대 하나가 앞으로 나옴
  m.reserve = m.reserve ?? new Set<Unit>(rearRow(c));
  m.gone = m.gone ?? new Set<Unit>();
  const reserve: Set<Unit> = m.reserve;
  for (const f of frontRow(c)) {
    if (!down(f) || m.gone.has(f)) continue;
    m.gone.add(f);
    const r = nearestUnit([...reserve].filter((u) => !down(u)), f.center);
    if (r) reserve.delete(r);
  }
  // 등을 맞았거나 기병을 보고 돌아선 뒷줄 부대는 더 이상 대기하지 않음
  for (const r of [...reserve]) if (down(r) || m.hitAt.has(r)) reserve.delete(r);

  for (const e of c.enemy) {
    if (down(e)) continue;
    // 뒷줄 대기: 제자리에서 앞을 보고 기다림 (교대 차례가 오거나 등을 맞기 전까지)
    if (reserve.has(e)) {
      if (e.order === 'attack') e.orderHold(e.formation);
      continue;
    }
    // 다가오는 기병이 정면에 보이면 방패로 맞받음 (등 뒤에서 오면 무방비).
    // 기병이 SEEN_RANGE 안으로 들어온 순간의 방향을 기억 (돌파해 앞으로 빠져나가도 그 돌격은 '등' 돌격)
    m.seen = m.seen ?? new Map<Unit, number>();
    const k = nearestUnit(cav, e.center);
    const d = k ? dist(k.center, e.center) : Infinity;
    if (d > SEEN_RANGE + 15) m.seen.delete(e);
    else if (k && d < SEEN_RANGE && !m.seen.has(e)) {
      const front = (k.center.x - e.center.x) * Math.sin(e.facing) + (k.center.z - e.center.z) * Math.cos(e.facing);
      m.seen.set(e, front > 0 ? SEEN_GUARD : 1);
    }
    const guard = m.seen.get(e) ?? 1;
    e.hitTakenMul = MELEE_PACE * guard;
    e.moraleLossMul = MORALE_PACE * guard;
    // 등(또는 옆)을 맞은 순간 기록
    if (!m.hitAt.has(e) && e.rearAttackers + e.flankAttackers > 0 && cav.some((k) => inMelee(k) && dist(k.center, e.center) < 25)) m.hitAt.set(e, c.time);
    const hit = m.hitAt.get(e);
    let tgt: Unit | null = null;
    if (hit !== undefined && c.time - hit >= TURN_DELAY) tgt = nearestUnit(cav, e.center);
    if (!tgt || (dist(tgt.center, e.center) > 30 && !facing.has(e))) tgt = nearestUnit(inf, e.center);
    if (!tgt) tgt = nearestUnit(cav, e.center);
    if (!tgt) continue;
    if (e.order !== 'attack' || e.attackTarget !== tgt) {
      // 이미 맞붙어 싸우는 상대를 굳이 버리지 않음 (보병끼리)
      if (inMelee(e) && e.attackTarget && !down(e.attackTarget) && !tgt.isCavalry) continue;
      e.orderAttack(tgt);
    }
  }
}

export const CH6: TacticsChapter = {
  id: 'ch6',
  num: 6,
  title: '망치와 모루',
  desc: "보병이 적을 붙잡아 두는 '모루'가 되고,\n기병이 뒤에서 내리치는 '망치'가 됩니다.",
  lesson: '보병으로 붙잡고 기병으로 등 치기',
  goal: '적 10부대를 모두 무찌르세요 (보병 4부대가 모두 패주하면 패배)',
  loseHint: '기병의 [달리기]를 켜고 양옆으로 크게 돌아 적의 뒤에서 [공격]하세요.',
  map: fieldMap('넓은 평원', 16, { flatRadius: 160, relief: 0.12 }),
  camera: { x: 0, z: 4, distance: 110, yaw: Math.PI + 0.25 },
  player: [
    ...ANVIL_X.map((x, i) => ({ type: 'sword' as const, size: 40, x, z: ANVIL_Z, facing: 0, label: i === 1 ? '검방패병 40 × 4 (모루)' : '' })),
    { type: 'cavalry', size: 25, x: -72, z: -8, facing: 0, label: '기병 (망치)' },
    { type: 'cavalry', size: 25, x: 72, z: -8, facing: 0, label: '기병 (망치)' },
  ],
  enemy: [
    ...ENEMY_X.map((x, i) => ({ type: 'sword' as const, size: 30, x, z: ENEMY_Z, facing: Math.PI, label: i === 2 ? '검방패병 30 × 10 (2열)' : '' })),
    ...ENEMY_X.map((x) => ({ type: 'sword' as const, size: 30, x, z: REAR_Z, facing: Math.PI, label: '' })),
  ],
  diagram: {
    view: [-90, -25, 90, 60],
    arrows: [
      { from: [-72, -4], to: [-62, 52], team: 'blue', dashed: true },
      { from: [-62, 52], to: [-30, 38], team: 'blue', dashed: true },
      { from: [72, -4], to: [62, 52], team: 'blue', dashed: true },
      { from: [62, 52], to: [30, 38], team: 'blue', dashed: true },
    ],
  },
  hints: [
    {
      id: 'start',
      text: '보병이 버티는 시간은 길지 않습니다.\n기병의 [달리기]를 켜고 양옆으로 돌아 적의 뒤로 가세요.',
      when: (c) => c.time > 0.3,
      duration: 10,
      // 적 뒷줄 왼쪽 끝 부대의 등 뒤 (기병의 첫 목표)
      arrow: (c) => {
        const e = rearRow(c).find((u) => !down(u));
        return e && c.time < 12 ? rearPoint(e, 16) : null;
      },
    },
    {
      id: 'rear',
      text: '[공격]으로 적 뒷줄의 등을 노리세요!\n쐐기대형을 켜면 더 강해집니다.',
      arrow: (c) => {
        const e = rearRow(c).find((u) => !down(u)) ?? c.enemy.find((u) => !down(u));
        return e ? rearPoint(e, 10) : null;
      },
      // 기병이 적 전열 뒤로 넘어감
      when: (c) => hammer(c).some((k) => !down(k) && k.center.z > ENEMY_Z + 6 && Math.abs(k.center.x) < 70),
      duration: 8,
    },
    {
      id: 'break',
      text: '등을 보인 적은 방어하지 못합니다.\n적의 사기가 무너지고 있습니다!',
      when: (c) => c.enemy.some((e) => e.alive && e.rearAttackers >= 3) && hammer(c).some((k) => inMelee(k)),
      duration: 7,
    },
    {
      id: 'anvil',
      text: '모루가 깨지고 있습니다! 서두르세요!',
      when: (c) => anvil(c).some((u) => u.alive && u.routing),
      duration: 6,
    },
  ],
  update: enemyAI,
  lost: (c) => anvil(c).every(down),
  simLimit: 420,
};
