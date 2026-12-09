/** [보병·사기] 보병 협공 — 검방패병 2 (정면+후방) vs 창병 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'morale-pincer',
  category: 'morale',
  order: 1,
  title: '보병 협공',
  desc: '검방패병 2부대가 대기 창병을 정면과 등 뒤에서 협공 — 측면·후방 보너스, 사기 하락, 패주 확인',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 12, distance: 50, yaw: -Math.PI / 2 - 0.5 },
  player: [unit('sword', OX, OZ - 6, 0), unit('sword', OX, OZ + 34, Math.PI)],
  enemy: [unit('spear', OX, OZ + 12, Math.PI)],
  charge: chargeAll([0, 0]),
  measure: (c) => {
    const e = c.enemy[0];
    if (c.mem.routAt === undefined && e.routing) c.mem.routAt = c.time;
    return `적 사기 ${Math.round(e.morale)} · 후방 공격 ${e.rearAttackers}명` + (c.mem.routAt !== undefined ? ` · ${c.mem.routAt.toFixed(0)}초에 패주` : '');
  },
  simLimit: 150,
  expect: (o) => (o.result === 'win' ? null : '협공으로 창병을 무너뜨리지 못함'),
});
