/** [지형] 고지 vs 저지 — 같은 병력, 고지 보너스 확인 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'terrain-high-ground',
  category: 'terrain',
  order: 1,
  title: '고지 vs 저지',
  desc: '같은 검방패병끼리: 저지의 아군이 중앙 언덕 위에서 대기하는 적을 공격 — 오르막·고지 보너스 확인',
  map: MAP_BORDER_FIELD,
  camera: { x: 0, z: -24, distance: 80, yaw: -Math.PI / 2 - 0.3 },
  player: [unit('sword', 0, -50, 0)],
  enemy: [unit('sword', 0, -4, Math.PI)],
  charge: chargeAll(),
  update: (c) => {
    c.mem.dh ??= c.enemy[0].center.y - c.player[0].center.y;
    if (c.mem.meetAt === undefined && c.player[0].fightingCount > 0) c.mem.meetAt = c.time;
  },
  measure: (c) => `시작 높이 차 ${(c.mem.dh ?? 0).toFixed(1)}m` + (c.mem.meetAt !== undefined ? ` · ${c.mem.meetAt.toFixed(0)}초에 맞붙음` : ''),
  simLimit: 240,
  expect: (o) => (o.result === 'lose' || o.redLoss < o.blueLoss ? null : '고지의 적이 불리함'),
});
