/** [진영] 농민군 외형 확인 — 농민 창병·농민 낫병을 정규군 창병·검방패병과 나란히 세워 비교 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { UNIT_TYPES } from '../src/core/config';

const ROW = (t: keyof typeof UNIT_TYPES) => {
  const u = UNIT_TYPES[t];
  return `${u.name} 체력 ${u.hp}·공 ${u.attack}·방 ${u.defense}·피해 ${u.damage}`;
};

export default defineTest({
  id: 'faction-peasant-look',
  category: 'faction',
  order: 1,
  title: '농민군 외형 확인',
  desc: '농민 창병(쇠스랑)·농민 낫병(낫·도끼, 방패 없음)과 정규군 창병·검방패병을 마주 세움 — 싸우지 않음, 카메라를 돌려 외형 비교',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 9, distance: 20, yaw: -Math.PI / 2 - 0.5 },
  player: [unit('spear', OX - 7, OZ, 0, { size: 12, cols: 6 }), unit('sword', OX + 7, OZ, 0, { size: 12, cols: 6 })],
  enemy: [unit('peasantSpear', OX - 7, OZ + 14, Math.PI, { size: 12, cols: 6 }), unit('peasantScythe', OX + 7, OZ + 14, Math.PI, { size: 12, cols: 6 })],
  peaceful: true,
  won: () => false,
  lost: () => false,
  measure: () => `${ROW('peasantSpear')} | ${ROW('peasantScythe')}`,
  simLimit: 5,
});
