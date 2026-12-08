/** [특수능력] 일반 창병 vs 쐐기대형 — 창벽진 없으면 뚫리는지 확인 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

const EZ = OZ + 12;
export default defineTest({
  id: 'ability-hold-vs-wedge',
  category: 'ability',
  order: 2,
  title: '일반 창병 vs 쐐기대형',
  desc: '쐐기대형 기병이 창벽진 없이 대기한 창병 정면으로 돌격 — 돌파 가능해야 함',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 24, distance: 66, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('cavalry', OX, OZ - 48, 0, { ability: true })],
  enemy: [unit('spear', OX, EZ, Math.PI)],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['spearWall'],
  simLimit: 120,
});
