/** 시뮬레이션용 플레이어 전술 스크립트 (장별 올바른/잘못된 전술) */
import { formationFromCenter } from '../src/units/Formation';
import type { Unit } from '../src/units/Unit';
import { dist, down, nearestUnit, TacCtx, inMelee } from '../src/tutorial/tactics/types';

export type Strategy = { name: string; good: boolean; act: (c: TacCtx, dt: number) => void };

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
  ch4: [
    { name: '3부대 함께 가장 가까운 적부터 하나씩 (지치면 휴식)', good: true, act: concentrate },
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

/** 올바른 전술: 셋 다 선택해 가장 가까운 적 하나를 함께 공격 → 다음 목표. 지쳤으면 (다가오는 적이 없을 때) 쉼 */
function concentrate(c: TacCtx, dt: number) {
  c.mem.s_t = (c.mem.s_t ?? 0) - dt;
  if (c.mem.s_t > 0) return;
  c.mem.s_t = 0.5;
  const live = c.player.filter((u) => !down(u));
  if (!live.length) return;
  const g = { x: live.reduce((a, u) => a + u.center.x, 0) / live.length, z: live.reduce((a, u) => a + u.center.z, 0) / live.length };
  const fightingNow = live.some((u) => inMelee(u));
  // 우리 쪽으로 오는 적이 있으면 그 적부터 (셋이 함께 맞받아침)
  const incoming = nearestUnit(c.enemy, g, (e) => !down(e) && e.order !== 'hold' && dist(e.center, g) < 45);
  let tgt: Unit | null = c.mem.s_tgt && !down(c.mem.s_tgt) ? c.mem.s_tgt : null;
  if (!tgt && !fightingNow && !incoming) {
    const avgSt = live.reduce((a, u) => a + u.stamina, 0) / live.length;
    if (c.mem.s_rest ? avgSt < 85 : avgSt < 55) {
      if (!c.mem.s_rest) live.forEach((u) => hold(u, u.center.x, u.center.z, u.facing, u.baseCols));
      c.mem.s_rest = true;
      return;
    }
  }
  c.mem.s_rest = false;
  if (!tgt) tgt = incoming ?? nearestUnit(c.enemy, g);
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

