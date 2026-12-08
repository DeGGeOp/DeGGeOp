/** [특수능력] 창벽진 측면·후방 기습 — 기병의 측면/후방 공격 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

const EZ = OZ + 12;
export default defineTest({
  id: 'ability-wall-flank-rear',
  category: 'ability',
  order: 4,
  title: '창벽진 측면·후방 기습',
  desc: '쐐기 기병 2부대가 창벽진의 옆구리(서쪽)와 등 뒤(북쪽)를 동시에 기습 — 기병 우세',
  map: MAP_BORDER_FIELD,
  camera: { x: OX - 14, z: EZ + 10, distance: 72, yaw: -Math.PI / 2 - 0.5 },
  player: [unit('cavalry', OX - 62, EZ, Math.PI / 2, { ability: true }), unit('cavalry', OX, EZ + 58, Math.PI, { ability: true })],
  enemy: [unit('spear', OX, EZ, Math.PI, { ability: true })],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['spearWall'],
  simLimit: 120,
  expect: (o) => (o.redLoss > o.blueLoss ? null : '측면·후방 기습이 창벽진보다 불리함'),
});
