/** [병과] 대방패병 vs 같은 비용 검방패병 정면 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { EZ, rateMeter, rates, SWORD_EQ } from '../src/battle/heavyTests';

export default defineTest({
  id: 'unit-heavy-sword',
  category: 'unit',
  order: 12,
  title: `대방패병 30 vs 검방패병 ${SWORD_EQ} (같은 비용)`,
  desc: '대방패병이 같은 비용의 검방패병에게 정면으로 진격 — (비교) 판(검방패병 30명)보다 교전 병사당 전사가 훨씬 적어야 함(오래 버팀). 한 번 휘두를 때의 처치력은 검방패병보다 약함(공격 -10%·공격 간격 1.25초)',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 20, distance: 60, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('heavyShield', OX, OZ - 30, 0)],
  enemy: [unit('sword', OX, EZ, Math.PI, { size: SWORD_EQ })],
  charge: chargeAll(),
  ...rateMeter(),
  simLimit: 180,
  /** 버팀: 교전 100병사·초당 전사 4.5 이하 — (비교) 판 검방패병 30명은 약 6~7 */
  expect: (o) => (rates(o.ctx).pDie <= 0.045 ? null : `대방패병이 잘 버티지 못함 (전사 ${(rates(o.ctx).pDie * 100).toFixed(1)})`),
});
