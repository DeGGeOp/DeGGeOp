/** [기병] 창병 후방 돌격 — 기병 vs 창병 후방 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

const EZ = OZ - 30;
export default defineTest({
  id: 'cavalry-spear-rear',
  category: 'cavalry',
  order: 4,
  title: '창병 후방 돌격',
  desc: '기병이 대기 창병의 등 뒤로 돌격 — 창벽 없음, 후방 보너스·사기 급락 확인',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ + 24, distance: 62, yaw: -Math.PI / 2 - 0.9 },
  player: [unit('cavalry', OX, EZ + 58, Math.PI)],
  enemy: [unit('spear', OX, EZ, Math.PI)],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['spearWall'],
  simLimit: 120,
});
