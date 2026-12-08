/** [병과] 파이크병 외형 확인 — 파이크병(방진)과 일반 창병을 나란히, 맞은편에 적 파이크병 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'unit-pike-look',
  category: 'unit',
  order: 0,
  title: '파이크병 외형 확인',
  desc: '파이크 방진(앞 열은 수평, 뒤 열은 비스듬히)·대기 중 파이크병·일반 창병을 나란히, 맞은편에 적 파이크병 — 싸우지 않음, 카메라를 돌려 외형·파이크 길이 비교',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 9, distance: 16, yaw: -Math.PI / 2 - 0.45 },
  player: [
    unit('pike', OX - 10, OZ, 0, { size: 20, cols: 5, ability: true }),
    unit('pike', OX + 2, OZ, 0, { size: 10, cols: 5 }),
    unit('spear', OX + 12, OZ, 0, { size: 10, cols: 5 }),
  ],
  enemy: [unit('pike', OX, OZ + 18, Math.PI, { size: 10, cols: 5 })],
  peaceful: true,
  won: () => false,
  lost: () => false,
  simLimit: 5,
});
