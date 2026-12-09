/** [병과] (비교) 검방패병 30 vs 검방패병 45 — 대방패병 판과 비교용 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { EZ, rateMeter, SWORD_EQ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavycmp-sword',
  category: 'unit',
  order: 112,
  title: `(비교) 검방패병 30 vs 검방패병 ${SWORD_EQ}`,
  desc: '같은 상황에서 대방패병 대신 검방패병 30명 — 대방패병의 처치 속도·버티는 정도 비교용',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 20, distance: 60, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('sword', OX, OZ - 30, 0)],
  enemy: [unit('sword', OX, EZ, Math.PI, { size: SWORD_EQ })],
  charge: chargeAll(),
  ...rateMeter(),
  simLimit: 180,
});
