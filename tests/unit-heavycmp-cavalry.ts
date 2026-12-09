/** [병과] (비교) 방패 대형 vs 정면 기병 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { EZ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavycmp-cavalry',
  category: 'unit',
  order: 113,
  title: '(비교) 방패 대형 vs 정면 기병',
  desc: '같은 기병 2부대가 방패 대형 정면으로 돌격 — 측면·후방 기습과 비교용. 정면은 돌파 불가·돌격 피해 -30% 이지만, 기병 돌격 한 방이 여전히 대방패병 체력을 넘어 대형 자체는 대기병 진형이 아님',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 24, distance: 66, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('cavalry', OX - 10, OZ - 50, 0, { ability: true }), unit('cavalry', OX + 10, OZ - 50, 0, { ability: true })],
  enemy: [unit('heavyShield', OX, EZ, Math.PI, { ability: true })],
  charge: chargeAll(),
  ...cavalryMeter(),
  simLimit: 120,
});
