/** [병과] 방패 대형 vs 등 뒤 화살 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, unit } from '../src/battle/TestPreset';
import { approachMeter, EZ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavy-rear-arrows',
  category: 'unit',
  order: 16,
  title: '방패 대형 vs 등 뒤 화살',
  desc: '궁병 2부대가 서 있는 방패 대형의 등 뒤(북쪽)에서 사격 — 뒤는 방패가 없어 거의 막지 못함 (정면 판과 비교)',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ, distance: 80, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('archer', OX - 14, EZ + 60, Math.PI), unit('archer', OX + 14, EZ + 60, Math.PI)],
  enemy: [unit('heavyShield', OX, EZ, Math.PI, { ability: true })],
  charge: chargeAll(),
  ...approachMeter('enemy', '화살 손실'),
  debug: ['shieldDir'],
  simLimit: 90,
  expect: (o) => (o.redLoss >= 0.25 ? null : '등 뒤 화살을 너무 잘 막음 (' + Math.round(o.redLoss * 100) + '%)'),
});
