/** [지형] 숲 은폐 — 시야 범위와 발견 판정 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'terrain-forest-conceal',
  category: 'terrain',
  order: 4,
  title: '숲 은폐',
  desc: '서쪽 숲에 숨은 적 검방패병 옆을 아군 검방패병이 걸어서 지나감 — 몇 m 에서 발견하는지 (원 = 발견 거리, 기본 25m)',
  map: MAP_BORDER_FIELD,
  camera: { x: -70, z: 0, distance: 95, yaw: -Math.PI / 2 - 0.2 },
  player: [unit('sword', -56, -70, 0)],
  enemy: [unit('sword', -80, 0, Math.PI / 2)],
  charge: (c) => c.player[0].orderMove(-58, 70),
  update: (c) => {
    // 발견된 순간: 가장 가까운 아군 병사와의 거리
    const e = c.enemy[0];
    const m = c.mem;
    if (m.hiddenOnce === undefined && e.hidden) m.hiddenOnce = true;
    if (m.hiddenOnce && m.spotAt === undefined && !e.hidden) {
      m.spotAt = c.time;
      let best = Infinity;
      for (const s of c.player[0].soldiers) if (s.alive) for (const o of e.soldiers) if (o.alive) best = Math.min(best, Math.hypot(s.position.x - o.position.x, s.position.z - o.position.z));
      m.spotDist = best;
    }
  },
  won: (c) => c.mem.spotAt !== undefined,
  lost: () => false,
  measure: (c) =>
    c.mem.spotAt !== undefined ? `${c.mem.spotAt.toFixed(0)}초에 발견 · 발견 거리 ${c.mem.spotDist.toFixed(1)}m` : c.mem.hiddenOnce ? '은폐 중 (아직 발견 못 함)' : '은폐 전',
  debug: ['conceal'],
  simLimit: 120,
  expect: (o) => (o.ctx.mem.spotAt !== undefined ? null : '숨은 적을 끝까지 발견하지 못함'),
});
