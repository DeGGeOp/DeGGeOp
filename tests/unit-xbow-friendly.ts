/** [병과] 쇠뇌 아군 오사: 쏘는 중 아군이 사선으로 걸어 들어옴 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { boltDelta, boltMeter } from '../src/battle/xbowTests';

export default defineTest({
  id: 'unit-xbow-friendly',
  category: 'unit',
  order: 22,
  title: '쇠뇌 아군 오사',
  desc: '쇠뇌병이 쏘는 동안 아군 검방패병이 사선을 가로질러 걸어감 — 조준을 마친 볼트는 그대로 날아가 사선에 들어선 아군이 맞을 수 있음. 새로 조준할 때는 막힌 사선을 피함',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 16, distance: 36, yaw: -Math.PI / 2 - 0.5 },
  player: [unit('crossbow', OX, OZ, 0, { size: 20, cols: 10 }), unit('sword', OX - 26, OZ + 18, Math.PI / 2, { size: 20, cols: 4 })],
  enemy: [unit('sword', OX, OZ + 38, Math.PI, { size: 30, cols: 15 })],
  charge: (c) => c.player[1].orderMove(OX + 30, OZ + 18),
  ...boltMeter(),
  debug: ['lof'],
  won: () => false,
  lost: () => false,
  simLimit: 40,
  expect: (o) => (boltDelta(o.ctx).fired > 0 ? null : '볼트를 쏘지 않음'),
});
