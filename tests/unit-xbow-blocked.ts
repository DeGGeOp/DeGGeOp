/** [병과] 사선 막힘: 앞에 선 아군 검방패병 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { boltDelta, boltMeter } from '../src/battle/xbowTests';

export default defineTest({
  id: 'unit-xbow-blocked',
  category: 'unit',
  order: 21,
  title: '쇠뇌 사선 막힘 (앞에 아군)',
  desc: '쇠뇌병 바로 앞에 아군 검방패병이 서 있음 — 사선이 막혀 쏘지 않고 기다림(자리 옮기지 않음), 깃발에 「사선 막힘」. 옆의 쇠뇌병(오른쪽)은 앞이 비어 정상 사격',
  map: MAP_BORDER_FIELD,
  camera: { x: OX + 6, z: OZ + 6, distance: 34, yaw: -Math.PI / 2 - 0.7 },
  player: [
    unit('crossbow', OX - 8, OZ, 0, { size: 15, cols: 8 }),
    unit('sword', OX - 8, OZ + 7, 0, { size: 24, cols: 12 }),
    unit('crossbow', OX + 12, OZ, 0, { size: 15, cols: 8 }),
  ],
  enemy: [unit('sword', OX + 2, OZ + 36, Math.PI, { size: 30, cols: 15 })],
  ...boltMeter(),
  debug: ['lof'],
  won: () => false,
  lost: () => false,
  simLimit: 25,
  expect: (o) => {
    const b = boltDelta(o.ctx);
    const blocked = o.ctx.player[0];
    if (b.friendly > 2) return `앞 아군을 맞힘 (${b.friendly}발)`;
    if (!o.ctx.mem.blockedT) return '사선 막힘 표시가 안 뜸';
    if (Math.hypot(blocked.center.x - (OX - 8), blocked.center.z - OZ) > 2) return '막힌 쇠뇌병이 자리를 옮김';
    return null;
  },
});
