/** [진영] 정규군 창병 vs 농민 창병 — 같은 30명끼리 정면으로 맞붙어 농민군 능력치 확인 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, lossText, OX, OZ, unit } from '../src/battle/TestPreset';
import { down } from '../src/battle/BattleSetup';

export default defineTest({
  id: 'faction-spear-vs-peasant',
  category: 'faction',
  order: 2,
  title: '정규군 창병 vs 농민 창병',
  desc: '에델 정규군 창병 30명(파랑) vs 농민 창병 30명(빨강), 테크 없이 정면 대결 — 정규군이 대부분 이기고 손실이 적어야 함',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 10, distance: 45, yaw: -Math.PI / 2 - 0.4 },
  player: [unit('spear', OX, OZ, 0, { size: 30 })],
  enemy: [unit('peasantSpear', OX, OZ + 20, Math.PI, { size: 30 })],
  charge: (c) => {
    if (!down(c.player[0])) c.player[0].orderAttack(c.enemy[0]);
    if (!down(c.enemy[0])) c.enemy[0].orderAttack(c.player[0]);
  },
  measure: (c) => {
    const [b, r] = [c.player[0], c.enemy[0]];
    return `정규군 ${b.aliveCount}명 (사기 ${b.morale.toFixed(0)}) vs 농민 ${r.aliveCount}명 (사기 ${r.morale.toFixed(0)})${r.routing ? ' · 농민 패주' : ''}`;
  },
  simLimit: 240,
  /** 목표: 정규군 승률 90% 이상 (npm run sim:tests -- faction --runs 20) */
  winRate: [0.9, 1],
  expect: (o) => (o.result === 'win' && o.blueLoss > 0.6 ? `정규군 손실이 너무 큼 (${lossText(o)})` : null),
});
