/** [병과] 궁병 새 외형 vs 쇠뇌병 외형 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'unit-xbow-look',
  category: 'unit',
  order: 24,
  title: '궁병 · 쇠뇌병 외형 비교',
  desc: '왼쪽 = 궁병(누빈 갬비슨·가죽 모자·천 두건·가죽 토시), 오른쪽 = 쇠뇌병(사슬 갑옷·사슬 두건·철 투구·타바드·쇠뇌). 맞은편에 적 쇠뇌병 — 싸우지 않음',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 5, distance: 9, yaw: -Math.PI / 2 - 0.35 },
  player: [unit('archer', OX - 3.5, OZ, 0, { size: 6, cols: 3 }), unit('crossbow', OX + 3.5, OZ, 0, { size: 6, cols: 3 })],
  enemy: [unit('crossbow', OX, OZ + 14, Math.PI, { size: 6, cols: 3 })],
  peaceful: true,
  won: () => false,
  lost: () => false,
  simLimit: 5,
});
