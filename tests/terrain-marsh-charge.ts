/** [지형] 평지 돌격 vs 습지 돌격 — 지형별 기병 돌진력 비교 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { cavalryMeter, chargeAll, defineTest, unit } from '../src/battle/TestPreset';
import type { BattleCtx } from '../src/battle/BattleSetup';

const meter = cavalryMeter();
const lost = (c: BattleCtx, i: number) => c.enemy[i].size - c.enemy[i].aliveCount;
export default defineTest({
  id: 'terrain-marsh-charge',
  category: 'terrain',
  order: 2,
  title: '평지 돌격 vs 습지 돌격',
  desc: '기병 2부대가 같은 검방패병에게 동시에 돌격: 왼쪽은 평지, 오른쪽은 습지(돌격력 30%, 돌파 불가)',
  map: MAP_BORDER_FIELD,
  camera: { x: 51, z: 36, distance: 85, yaw: 0.15 },
  player: [unit('cavalry', 34, 74, Math.PI), unit('cavalry', 68, 74, Math.PI)],
  enemy: [unit('sword', 34, 16, 0), unit('sword', 68, 14, 0)],
  charge: chargeAll([0, 1]),
  update: meter.update,
  measure: (c) => `돌파 평지 ${c.player[0].breakthroughs}회 · 습지 ${c.player[1].breakthroughs}회 · 적 손실 평지 ${lost(c, 0)} · 습지 ${lost(c, 1)}`,
  simLimit: 40,
  expect: (o) => (o.ctx.player[0].breakthroughs >= o.ctx.player[1].breakthroughs && lost(o.ctx, 0) > lost(o.ctx, 1) ? null : '습지 돌격이 평지보다 강함'),
});
