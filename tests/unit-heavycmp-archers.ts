/** [병과] (비교) 대형 없이 궁병 집중 사격 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, unit } from '../src/battle/TestPreset';
import { approachMeter, EZ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavycmp-archers',
  category: 'unit',
  order: 111,
  title: '(비교) 대형 없이 궁병 집중 사격',
  desc: '같은 상황에서 방패 대형 없이 (일반 방패만) — 방패 대형과 비교용',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 30, distance: 70, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('heavyShield', OX, EZ - 62, 0, { ability: false })],
  enemy: [unit('archer', OX - 14, EZ, Math.PI), unit('archer', OX + 14, EZ, Math.PI)],
  charge: chargeAll(),
  ...approachMeter('player'),
  debug: ['shieldDir'],
  simLimit: 180,
});
