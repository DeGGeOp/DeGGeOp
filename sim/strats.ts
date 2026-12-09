/** 시뮬레이션용 플레이어 전술 스크립트 (장별 올바른/잘못된 전술) */
import { formationFromCenter } from '../src/units/Formation';
import type { Unit } from '../src/units/Unit';
import { dist, down, nearestUnit, TacCtx, inMelee } from '../src/tutorial/tactics/types';
import { CH7_GEOM } from '../src/tutorial/tactics/ch7';

/** compare: 승률 목표 대신 같은 장 첫 전술과 비교만 (승률·별이 더 낮아야 함) */
export type Strategy = { name: string; good: boolean; compare?: boolean; act: (c: TacCtx, dt: number) => void };

const hold = (u: Unit, x: number, z: number, facing: number, cols: number) =>
  u.orderHold(formationFromCenter(x, z, facing, cols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
const once = (c: TacCtx, key: string, fn: () => void) => {
  if (c.mem['s_' + key]) return;
  c.mem['s_' + key] = true;
  fn();
};

export const STRATS: Record<string, Strategy[]> = {
  ch1: [
    {
      name: '넓은 대기 진형 (15열)',
      good: true,
      act: (c) => c.time > 1 && once(c, 'w', () => hold(c.player[0], 0, -20, 0, 15)),
    },
    { name: '명령 없이 기본 진형 그대로', good: true, act: () => {} },
  ],
  ch2: [
    { name: '언덕 위에서 대기', good: true, act: () => {} },
    {
      name: '평지로 내려가서 싸움',
      good: false,
      act: (c) => c.time > 0.5 && once(c, 'down', () => hold(c.player[0], 0, 68, 0, c.player[0].baseCols)),
    },
  ],
  ch3: [
    { name: '본대 버티기 + 별동대 달려서 측면 공격', good: true, act: flankAttack },
    { name: '본대만 싸움 (별동대 대기)', good: false, act: () => {} },
  ],
  ch5: [
    { name: '검방패병으로 출구 봉쇄 + 궁병 4부대 집중 사격', good: true, act: (c, dt) => ch5Block(c, dt, 'focus') },
    { name: '검방패병이 다리를 건너 적 쪽으로 나가 싸움', good: false, act: ch5Cross },
    { name: '출구 봉쇄 + 궁병이 흩어져 각자 다른 적을 쏨 (비교용)', good: true, compare: true, act: (c, dt) => ch5Block(c, dt, 'spread') },
  ],
  ch6: [
    { name: '기병이 달려서 양옆으로 돌아 적 등 뒤 돌격 (쐐기대형)', good: true, act: (c, dt) => ch6Hammer(c, dt, 'rear') },
    { name: '기병 미사용 (보병만 싸움)', good: false, act: () => {} },
    { name: '기병이 정면 싸움에 합류 (비교용)', good: true, compare: true, act: (c, dt) => ch6Hammer(c, dt, 'front') },
  ],
  ch7: [
    { name: '맞붙기 → 후퇴 지점까지 물러남 → 돌아서 진형 → 숲 기병 매복', good: true, act: (c, dt) => ch7Feint(c, dt, true) },
    { name: '언덕 위 적을 계속 정면 공격 (기병도 함께)', good: false, act: ch7Assault },
    { name: '거짓 후퇴만 (기병 미사용, 비교용)', good: true, compare: true, act: (c, dt) => ch7Feint(c, dt, false) },
    { name: '맞붙기 전에 후퇴 (적이 따라오지 않아야 함, 비교용)', good: false, compare: true, act: ch7EarlyRetreat },
  ],
  ch4: [
    { name: '3부대 뭉쳐서 다가오는 적 하나씩 맞받아침 (사이사이 휴식)', good: true, act: concentrate },
    { name: '3부대 흩어져 각자 공격', good: false, act: split },
  ],
};

function flankAttack(c: TacCtx) {
  const [main, flank] = c.player;
  // 힌트와 같은 순간 (본대 교전 시작 / 적이 본대 코앞)
  if (inMelee(main) || c.enemy.some((e) => !down(e) && dist(e.center, main.center) < 14)) c.mem.s_go = true;
  if (!c.mem.s_go || down(flank)) return;
  const t = flank.attackTarget && !down(flank.attackTarget) ? flank.attackTarget : nearestUnit(c.enemy, flank.center);
  if (t && (flank.order !== 'attack' || flank.attackTarget !== t)) {
    flank.orderAttack(t);
    flank.setRunning(true);
  }
}

/** 올바른 전술: 셋이 뭉쳐 쉬며 기다림 → 다가오는 적 하나를 셋이 함께 공격 → 무너지면 다시 쉬며 다음 적을 기다림 */
function concentrate(c: TacCtx, dt: number) {
  c.mem.s_t = (c.mem.s_t ?? 0) - dt;
  if (c.mem.s_t > 0) return;
  c.mem.s_t = 0.5;
  const live = c.player.filter((u) => !down(u));
  if (!live.length) return;
  const g = { x: live.reduce((a, u) => a + u.center.x, 0) / live.length, z: live.reduce((a, u) => a + u.center.z, 0) / live.length };
  let tgt: Unit | null = c.mem.s_tgt && !down(c.mem.s_tgt) ? c.mem.s_tgt : null;
  // 이미 다가오는 적이 있으면 그 적부터
  if (!tgt) tgt = nearestUnit(c.enemy, g, (e) => !down(e) && !!c.mem.active?.has(e) && dist(e.center, g) < 40);
  c.mem.s_tgt = tgt;
  if (!tgt) return;
  for (const u of live) if (u.order !== 'attack' || u.attackTarget !== tgt) u.orderAttack(tgt);
}

function split(c: TacCtx, dt: number) {
  c.mem.s_t = (c.mem.s_t ?? 0) - dt;
  if (c.mem.s_t > 0) return;
  c.mem.s_t = 1;
  const claimed = new Set<Unit>();
  for (const u of c.player) if (!down(u) && u.attackTarget && !down(u.attackTarget)) claimed.add(u.attackTarget);
  for (const u of c.player) {
    if (down(u)) continue;
    if (u.order === 'attack' && u.attackTarget && !down(u.attackTarget)) continue;
    const t = nearestUnit(c.enemy, u.center, (e) => !down(e) && !claimed.has(e)) ?? nearestUnit(c.enemy, u.center);
    if (t) {
      claimed.add(t);
      u.orderAttack(t);
    }
  }
}


// ---------------------------------------------------------------------------
// 제5장 · 화력 집중
// ---------------------------------------------------------------------------
const EXIT_Z = -13;

/** 검방패병 2부대: 출구 바로 앞에 넓은 대기 진형 */
function ch5Hold(c: TacCtx) {
  once(c, 'block', () => {
    const [a, b] = c.player;
    hold(a, -6.5, EXIT_Z - 4, 0, 10);
    hold(b, 6.5, EXIT_Z - 4, 0, 10);
  });
  if (c.time < 2) return;
  // 출구로 나온 적은 맞받아침 (지키고만 있으면 공격자가 유리), 출구가 비면 다시 제자리에 진형
  const exit = { x: 0, z: EXIT_Z };
  const at = nearestUnit(c.enemy, exit, (e) => !down(e) && e.center.z < EXIT_Z + 4 && dist(e.center, exit) < 14);
  c.player.slice(0, 2).forEach((u, i) => {
    if (down(u)) return;
    if (at) {
      if (u.order !== 'attack' || down(u.attackTarget!)) u.orderAttack(at);
    } else if (u.order === 'attack' && (!u.attackTarget || down(u.attackTarget))) hold(u, i ? 6.5 : -6.5, EXIT_Z - 4, 0, 10);
  });
}

function ch5Block(c: TacCtx, dt: number, mode: 'focus' | 'spread') {
  ch5Hold(c);
  c.mem.s_t = (c.mem.s_t ?? 0) - dt;
  if (c.mem.s_t > 0) return;
  c.mem.s_t = 1;
  const archers = c.player.filter((u) => u.type.id === 'archer' && !down(u));
  const exit = { x: 0, z: EXIT_Z };
  // 다리를 건너는 중이거나 출구에 붙은 적 (출구에서 가까운 순)
  const near = c.enemy.filter((e) => !down(e) && dist(e.center, exit) < 45).sort((p, q) => dist(p.center, exit) - dist(q.center, exit));
  if (!near.length) return;
  if (mode === 'focus') {
    // 모두 같은 적: 출구 앞에서 맞붙은 적보다 다리 위(출구에서 2번째로 가까운 적이 다리 위면 그쪽)
    const onB = near.find((e) => e.center.z > EXIT_Z + 1) ?? near[0];
    // 사거리 안인 궁병만 (밖이면 자동 사격 — 둔덕을 떠나 다가가지 않게)
    for (const a of archers) {
      if (dist(a.center, onB.center) <= a.rangeTo(onB) * 0.95) {
        if (a.attackTarget !== onB) a.orderAttack(onB);
      } else if (a.order === 'attack') hold(a, a.center.x, a.center.z, a.facing, a.formation.cols);
    }
  } else {
    // 각자 다른 적 (궁병마다 자기에게 가장 가까운, 아직 아무도 안 쏘는 적)
    const taken = new Set<Unit>();
    for (const a of archers) {
      const cur = a.attackTarget && !down(a.attackTarget) ? a.attackTarget : null;
      if (cur && !taken.has(cur)) {
        taken.add(cur);
        continue;
      }
      const all = c.enemy.filter((e) => !down(e) && !taken.has(e) && dist(a.center, e.center) <= a.rangeTo(e) * 0.95);
      const t = nearestUnit(all, a.center, () => true);
      if (t) {
        taken.add(t);
        a.orderAttack(t);
      }
    }
  }
}

/** 잘못된 전술: 검방패병이 다리를 건너 적 쪽 강둑에서 싸움 (궁병은 자동 사격) */
function ch5Cross(c: TacCtx, dt: number) {
  c.mem.s_t = (c.mem.s_t ?? 0) - dt;
  if (c.mem.s_t > 0) return;
  c.mem.s_t = 1;
  for (const u of c.player.slice(0, 2)) {
    if (down(u)) continue;
    if (u.order === 'attack' && u.attackTarget && !down(u.attackTarget)) continue;
    const t = nearestUnit(c.enemy, u.center);
    if (t) u.orderAttack(t);
  }
}

// ---------------------------------------------------------------------------
// 제6장 · 망치와 모루
// ---------------------------------------------------------------------------
const CH6_ENEMY_Z = 16;

/** 기병: 'rear' = 달려서 크게 돌아 적 뒤로 → 등 돌격 / 'front' = 아군 보병 뒤로 와서 정면 적을 공격 */
function ch6Hammer(c: TacCtx, dt: number, mode: 'rear' | 'front') {
  c.mem.s_t = (c.mem.s_t ?? 0) - dt;
  if (c.mem.s_t > 0) return;
  c.mem.s_t = 0.5;
  const cav = c.player.filter((u) => u.isCavalry);
  cav.forEach((k, i) => {
    if (down(k)) return;
    const side = k.center.x < 0 ? -1 : 1;
    const key = 's6_' + i;
    const st: string = c.mem[key] ?? 'go';
    if (st === 'go') {
      once(c, 'w' + i, () => {
        if (!k.abilityOn) k.toggleAbility();
        k.setRunning(true);
        if (mode === 'rear') k.orderMove(side * 60, CH6_ENEMY_Z + 40);
        else k.orderMove(side * 14, -14);
      });
      const goal = mode === 'rear' ? { x: side * 60, z: CH6_ENEMY_Z + 40 } : { x: side * 14, z: -14 };
      if (dist(k.center, goal) < 10) c.mem[key] = 'attack';
      return;
    }
    // 공격: 'front' = 가장 가까운 적 / 'rear' = 등을 보이는 적만 (없으면 가장 가까운 적의 뒤로 돌아감)
    let t = k.attackTarget && !down(k.attackTarget) ? k.attackTarget : null;
    if (!t && mode === 'rear') {
      const back = (e: Unit) => (k.center.x - e.center.x) * Math.sin(e.facing) + (k.center.z - e.center.z) * Math.cos(e.facing) < 0;
      t = nearestUnit(c.enemy, k.center, (e) => !down(e) && back(e));
      if (!t) {
        const e = nearestUnit(c.enemy, k.center);
        if (e && k.order !== 'move') {
          k.orderMove(e.center.x - Math.sin(e.facing) * 22, e.center.z - Math.cos(e.facing) * 22);
          k.setRunning(true);
        }
        return;
      }
    }
    if (!t) t = nearestUnit(c.enemy, k.center);
    if (t && (k.order !== 'attack' || k.attackTarget !== t)) {
      k.orderAttack(t);
      k.setRunning(true);
    }
    if (c.mem.s6_arrive === undefined && inMelee(k)) c.mem.s6_arrive = c.time;
  });
}

// ---------------------------------------------------------------------------
// 제7장 · 거짓 후퇴
// ---------------------------------------------------------------------------
const { MARKER } = CH7_GEOM;
const CH7_SLOTS = [-15, 0, 15];

/** 검방패병이 언덕 위 적과 맞붙음 */
function ch7Engage(c: TacCtx) {
  CH7_GEOM.swords(c).forEach((u, i) => {
    if (down(u)) return;
    const t = u.attackTarget && !down(u.attackTarget) ? u.attackTarget : nearestUnit(c.enemy, { x: CH7_SLOTS[i] * 2, z: 60 });
    if (t && (u.order !== 'attack' || u.attackTarget !== t)) u.orderAttack(t);
  });
}

/** 기병: 적과 맞붙은(또는 가까운) 적 부대의 옆·뒤로 돌격 */
function ch7Cav(c: TacCtx) {
  for (const k of CH7_GEOM.cavalry(c)) {
    if (down(k)) continue;
    const t = k.attackTarget && !down(k.attackTarget) ? k.attackTarget : nearestUnit(c.enemy, k.center);
    if (t && (k.order !== 'attack' || k.attackTarget !== t)) {
      if (!k.abilityOn) k.toggleAbility();
      k.orderAttack(t);
      k.setRunning(true);
    }
  }
}

function ch7Feint(c: TacCtx, dt: number, useCav: boolean) {
  const m = c.mem;
  m.s_t = (m.s_t ?? 0) - dt;
  if (m.s_t > 0) return;
  m.s_t = 0.25;
  const sw = CH7_GEOM.swords(c);
  const phase: string = m.s7 ?? 'engage';
  if (phase === 'engage') {
    ch7Engage(c);
    // 힌트와 같은 순간: 어느 적이든 3초 맞붙음
    if (c.enemy.some((e) => (m.contact?.get(e) ?? 0) >= 3)) {
      m.s7 = 'retreat';
      sw.forEach((u, i) => {
        if (down(u)) return;
        u.setRunning(true);
        // 후퇴 지점에 적(북쪽)을 바라보는 대기 진형
        hold(u, MARKER.x + CH7_SLOTS[i] * 1.1, MARKER.z, 0, 10);
      });
    }
    return;
  }
  if (phase === 'retreat') {
    // 도착하면 (진형을 갖춘 채) 기다림 → 적이 붙으면 맞받아침
    const arrived = sw.filter((u) => !down(u) && dist(u.center, MARKER) < MARKER.r + 10).length;
    if (arrived >= 2) {
      m.s7 = 'turn';
      for (const u of sw) u.setRunning(false);
    }
    return;
  }
  // 돌아선 뒤: 다가온 적과 맞붙으면 맞받아침, 기병은 재교전 순간 덮침
  for (const u of sw) {
    if (down(u)) continue;
    const e = nearestUnit(c.enemy, u.center);
    if (e && dist(e.center, u.center) < 30 && (u.order !== "attack" || down(u.attackTarget!))) u.orderAttack(e);
  }
  if (useCav && (m.reengaged || m.s7cav)) {
    m.s7cav = true;
    ch7Cav(c);
  }
  // 적이 추격을 포기하고 돌아가면 다시 맞붙으러 감
  if (!c.enemy.some((e) => !down(e) && dist(e.center, MARKER) < 70) && c.enemy.some((e) => !down(e))) {
    m.s7 = 'engage';
  }
}

function ch7Assault(c: TacCtx, dt: number) {
  c.mem.s_t = (c.mem.s_t ?? 0) - dt;
  if (c.mem.s_t > 0) return;
  c.mem.s_t = 0.5;
  ch7Engage(c);
  if (c.time > 8) ch7Cav(c);
}

/** 언덕 아래(적 자리에서 약 30m)까지 갔다가 맞붙기 전에 후퇴 지점으로 물러남 */
function ch7EarlyRetreat(c: TacCtx) {
  const sw = CH7_GEOM.swords(c);
  once(c, 'go', () => sw.forEach((u, i) => hold(u, CH7_SLOTS[i] * 1.6, 36, 0, 10)));
  if (!c.mem.s_back && sw.some((u) => u.center.z > 33)) {
    c.mem.s_back = true;
    sw.forEach((u, i) => hold(u, MARKER.x + CH7_SLOTS[i] * 1.1, MARKER.z, 0, 10));
  }
  // 결과 확인용: 적이 따라왔는지 (시간 절약 — 후퇴 후 40초 지나면 끝)
  if (c.mem.s_back && !c.mem.s_backT) c.mem.s_backT = c.time;
  if (c.mem.s_backT && c.time - c.mem.s_backT > 40) for (const u of sw) for (const s of u.soldiers) if (s.alive) s.leave();
}
