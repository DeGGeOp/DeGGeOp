/** [병과] (비교) 방패 대형 vs 정면 화살 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, unit } from '../src/battle/TestPreset';
import { approachMeter, EZ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavycmp-rear-arrows',
  category: 'unit',
  order: 116,
  title: '(비교) 방패 대형 vs 정면 화살',
  desc: '같은 궁병 2부대가 정면(남쪽)에서 사격 — 등 뒤 화살 판과 비교용',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ, distance: 80, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('archer', OX - 14, EZ - 60, 0), unit('archer', OX + 14, EZ - 60, 0)],
  enemy: [unit('heavyShield', OX, EZ, Math.PI, { ability: true })],
  charge: chargeAll(),
  ...approachMeter('enemy', '화살 손실'),
  debug: ['shieldDir'],
  simLimit: 90,
  expect: (o) => (o.redLoss <= 0.2 ? null : '정면 화살을 막지 못함 (' + Math.round(o.redLoss * 100) + '%)'),
});
