/**
 * [병과] 쇠뇌병 시나리오 도우미 (tests/unit-xbow-*.ts 가 씀).
 */
import { boltStats } from '../combat/Projectiles';
import type { BattleCtx } from './BattleSetup';

/** 볼트 측정: 발사·명중·아군 명중·바위 막힘 수 + 사선 막힘 시간 (전투 시작 값 기준) */
export function boltMeter() {
  return {
    update: (c: BattleCtx, dt: number) => {
      c.mem.bolt0 ??= { ...boltStats };
      const xb = c.player.filter((u) => u.type.ranged?.direct);
      if (xb.some((u) => u.lofBlocked)) c.mem.blockedT = (c.mem.blockedT ?? 0) + dt;
    },
    measure: (c: BattleCtx) => {
      const b = boltDelta(c);
      return `볼트 발사 ${b.fired} · 명중 ${b.hits} · 아군 명중 ${b.friendly} · 바위·나무 막힘 ${b.blocked} · 사선 막힘 깃발 ${(c.mem.blockedT ?? 0).toFixed(1)}초`;
    },
  };
}

export function boltDelta(c: BattleCtx) {
  const b0 = c.mem.bolt0 ?? { fired: 0, hits: 0, friendly: 0, blocked: 0 };
  return { fired: boltStats.fired - b0.fired, hits: boltStats.hits - b0.hits, friendly: boltStats.friendly - b0.friendly, blocked: boltStats.blocked - b0.blocked };
}
