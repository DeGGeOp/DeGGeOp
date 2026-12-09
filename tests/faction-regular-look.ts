/** [진영] 정규군 외형 확인 — 왕국 정규군 제복 네 병과를 나란히, 맞은편에 농민군·적 정규군(색·문장만 바뀜)과 비교 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'faction-regular-look',
  category: 'faction',
  order: 0,
  title: '정규군 외형 확인',
  desc: '에델 왕국 정규군 창병·검방패병·궁병·기병(파랑 제복·가슴 문장)과 맞은편 농민 창병·낫병·적 정규군 검방패병(빨강·다른 문장) — 싸우지 않음, 카메라를 돌려 외형 비교',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 7, distance: 17, yaw: -Math.PI / 2 - 0.35 },
  player: [
    unit('spear', OX - 15, OZ, 0, { size: 10, cols: 5 }),
    unit('sword', OX - 5, OZ, 0, { size: 10, cols: 5 }),
    unit('archer', OX + 5, OZ, 0, { size: 10, cols: 5 }),
    unit('cavalry', OX + 16, OZ, 0, { size: 5, cols: 5 }),
  ],
  enemy: [
    unit('peasantSpear', OX - 12, OZ + 14, Math.PI, { size: 10, cols: 5 }),
    unit('peasantScythe', OX - 1, OZ + 14, Math.PI, { size: 10, cols: 5 }),
    unit('sword', OX + 10, OZ + 14, Math.PI, { size: 10, cols: 5 }),
  ],
  peaceful: true,
  won: () => false,
  lost: () => false,
  simLimit: 5,
});
