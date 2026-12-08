/** [기병] 창병 측면 돌격 — 기병 vs 창병 측면 (창벽 무시 확인) */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

const EZ = OZ + 12;
export default defineTest({
  id: 'cavalry-spear-flank',
  category: 'cavalry',
  order: 3,
  title: '창병 측면 돌격',
  desc: '기병이 대기 창병의 옆구리(서쪽)로 돌격 — 창벽 무시, 측면 보너스 확인',
  map: MAP_BORDER_FIELD,
  camera: { x: OX - 26, z: EZ, distance: 62, yaw: -Math.PI / 2 - 0.35 },
  player: [unit('cavalry', OX - 62, EZ, Math.PI / 2)],
  enemy: [unit('spear', OX, EZ, Math.PI)],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['spearWall'],
  simLimit: 120,
});
