/** [병과] 방패 대형 측면·후방 기병 기습 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, unit } from '../src/battle/TestPreset';
import { EZ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavy-cavalry',
  category: 'unit',
  order: 13,
  title: '방패 대형 vs 측면·후방 기병',
  desc: '쐐기 기병 2부대가 방패 대형의 옆구리(서쪽)와 등 뒤(북쪽)를 동시에 기습 — 옆·뒤가 약해 기병 우세',
  map: MAP_BORDER_FIELD,
  camera: { x: OX - 14, z: EZ + 10, distance: 72, yaw: -Math.PI / 2 - 0.5 },
  player: [unit('cavalry', OX - 62, EZ, Math.PI / 2, { ability: true }), unit('cavalry', OX, EZ + 58, Math.PI, { ability: true })],
  enemy: [unit('heavyShield', OX, EZ, Math.PI, { ability: true })],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['shieldDir'],
  simLimit: 120,
  expect: (o) => (o.redLoss > o.blueLoss ? null : '측면·후방 기습이 방패 대형보다 불리함'),
});
