/** [기병] 돌파 기본 — 기병 vs 검방패병 (돌격, 관통, 회전, 재돌격, 스탠딩 파이트 전환) */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'cavalry-breakthrough',
  category: 'cavalry',
  order: 1,
  title: '돌파 기본',
  desc: '기병 vs 검방패병 — 돌격, 관통, 회전, 재돌격, 스탠딩 파이트 전환',
  map: MAP_BORDER_FIELD,
  camera: { x: OX - 14, z: OZ - 10, distance: 46, yaw: -Math.PI / 2 - 0.35 },
  player: [unit('cavalry', OX, OZ - 48, 0)],
  enemy: [unit('sword', OX, OZ + 12, Math.PI)],
  charge: chargeAll(),
  ...cavalryMeter(),
  debug: ['targets'],
  simLimit: 120,
});
