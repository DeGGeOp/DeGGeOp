/** [특수능력] 창벽진 vs 쐐기대형 — 정면 돌격 저지 확인 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

const EZ = OZ + 12;
export default defineTest({
  id: 'ability-wall-vs-wedge',
  category: 'ability',
  order: 1,
  title: '창벽진 vs 쐐기대형',
  desc: '쐐기대형 기병이 창벽진 창병 정면으로 돌격 — 창병이 압승해야 함',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 24, distance: 66, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('cavalry', OX, OZ - 48, 0, { ability: true })],
  enemy: [unit('spear', OX, EZ, Math.PI, { ability: true })],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['spearWall'],
  simLimit: 120,
  expect: (o) => (o.blueLoss > o.redLoss ? null : '창벽진이 쐐기 기병을 막지 못함'),
});
