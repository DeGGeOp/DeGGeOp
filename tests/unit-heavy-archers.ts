/** [병과] 방패 대형 vs 궁병 집중 사격 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, unit } from '../src/battle/TestPreset';
import { approachLoss, approachMeter, EZ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavy-archers',
  category: 'unit',
  order: 11,
  title: '방패 대형 vs 궁병 집중 사격',
  desc: '방패 대형을 짠 대방패병이 궁병 2부대에게 걸어 다가감 — 정면·위 화살을 막아 적은 손실로 도착해야 함',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 30, distance: 70, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('heavyShield', OX, EZ - 62, 0, { ability: true })],
  enemy: [unit('archer', OX - 14, EZ, Math.PI), unit('archer', OX + 14, EZ, Math.PI)],
  charge: chargeAll(),
  ...approachMeter('player'),
  debug: ['shieldDir'],
  simLimit: 180,
  expect: (o) => (approachLoss(o.ctx) <= 0.25 ? null : '접근 중 손실이 큼 (' + Math.round(approachLoss(o.ctx) * 100) + '%)'),
});
