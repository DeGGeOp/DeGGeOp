/** [기병] 창병 정면 돌격 — 기병 vs 대기 중인 창병 (정면 저지 확인) */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'cavalry-spear-front',
  category: 'cavalry',
  order: 2,
  title: '창병 정면 돌격',
  desc: '기병 vs 대기 중인 창병 — 정면 창벽에 돌격이 저지되는지 확인',
  map: MAP_BORDER_FIELD,
  camera: { x: OX - 14, z: OZ - 10, distance: 46, yaw: -Math.PI / 2 - 0.35 },
  player: [unit('cavalry', OX, OZ - 48, 0)],
  enemy: [unit('spear', OX, OZ + 12, Math.PI)],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['spearWall'],
  simLimit: 120,
});
