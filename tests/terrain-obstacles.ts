/** [지형] 장애물 통과 — 큰 바위, 작은 바위, 숲 나무 통과 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, unit } from '../src/battle/TestPreset';
import { down } from '../src/battle/BattleSetup';

/** 숲 통과 부대의 목적지 (숲 북쪽 밖) */
const FOREST_GOAL = { x: -96, z: 72 };
/** 바위지대 (-62, -104, 반경 14×10) 북쪽 끝 */
const ROCKS_END = -90;
export default defineTest({
  id: 'terrain-obstacles',
  category: 'terrain',
  order: 3,
  title: '장애물 통과',
  desc: '검방패병은 바위지대(큰 바위 우회·작은 바위 밟기)를 건너고 기병은 그 너머 궁병에게 돌격, 기병 1부대는 서쪽 숲을 가로지름',
  map: MAP_BORDER_FIELD,
  camera: { x: -70, z: -60, distance: 110, yaw: -Math.PI / 2 - 0.4 },
  player: [unit('sword', -64, -134, 0), unit('cavalry', -48, -140, 0), unit('cavalry', -96, -70, 0)],
  enemy: [unit('archer', -60, -66, Math.PI)],
  charge: (c) => {
    const [inf, cav, forest] = c.player;
    const arch = c.enemy[0];
    // 검방패병은 바위지대 건너편까지 걸어서, 기병은 궁병을 향해 돌격 (바위 뒤는 화살 엄폐)
    inf.orderMove(-62, -80);
    if (!down(arch)) cav.orderAttack(arch);
    forest.orderMove(FOREST_GOAL.x, FOREST_GOAL.z);
  },
  update: (c) => {
    // 통과 시각: 바위 쪽은 부대 중심이 바위지대 북쪽 끝(z = -90)을 넘은 순간, 숲 쪽은 목적지 8m 안
    const m = c.mem;
    const [inf, cav, forest] = c.player;
    if (m.infAt === undefined && inf.center.z > ROCKS_END) m.infAt = c.time;
    if (m.cavAt === undefined && cav.center.z > ROCKS_END) m.cavAt = c.time;
    if (m.forestAt === undefined && Math.hypot(forest.center.x - FOREST_GOAL.x, forest.center.z - FOREST_GOAL.z) < 8) m.forestAt = c.time;
  },
  won: (c) => c.mem.infAt !== undefined && c.mem.cavAt !== undefined && c.mem.forestAt !== undefined,
  measure: (c) => {
    const t = (v?: number) => (v === undefined ? '—' : `${v.toFixed(0)}초`);
    return `바위 통과 검방패병 ${t(c.mem.infAt)} · 기병 ${t(c.mem.cavAt)} · 숲 통과 기병 ${t(c.mem.forestAt)}`;
  },
  debug: ['colliders'],
  simLimit: 180,
  expect: (o) => (o.ctx.mem.infAt !== undefined && o.ctx.mem.cavAt !== undefined && o.ctx.mem.forestAt !== undefined ? null : '장애물을 지나지 못한 부대가 있음'),
});
