/** [병과] 대방패병 장기전 기력 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { EZ, staminaMeter } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavy-stamina',
  category: 'unit',
  order: 14,
  title: '대방패병 장기전 기력',
  desc: '대방패병 30 vs 검방패병 30 — 기력 최대 +30% 이지만 소모 +50%: 15초마다 양쪽 기력 기록 (아군 대방패병 / 적 검방패병)',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 20, distance: 60, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('heavyShield', OX, OZ - 20, 0)],
  enemy: [unit('sword', OX, EZ, Math.PI)],
  charge: chargeAll(),
  ...staminaMeter(),
  simLimit: 150,
});
