/** [병과] 쇠뇌 vs 방패 대형 (관통력) — 같은 상황에서 궁병과 비교 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, unit } from '../src/battle/TestPreset';
import { approachLoss, approachMeter, EZ } from '../src/battle/heavyTests';
import { boltMeter } from '../src/battle/xbowTests';

export default defineTest({
  id: 'unit-xbow-testudo',
  category: 'unit',
  order: 23,
  title: '쇠뇌 vs 방패 대형 (관통력)',
  desc: '적 대방패병이 방패 대형으로 쇠뇌병 2부대에게 걸어옴 — 볼트는 관통력 50%로 방패·갑옷을 일부 뚫음. 비교: 「방패 대형 vs 궁병 집중 사격」(같은 배치, 궁병)',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 30, distance: 70, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('crossbow', OX - 14, EZ - 62, 0), unit('crossbow', OX + 14, EZ - 62, 0)],
  enemy: [unit('heavyShield', OX, EZ, Math.PI, { ability: true })],
  charge: (c) => {
    // 적이 걸어옴 (쇠뇌병은 제자리에서 자유 사격)
    const p = c.player[0];
    c.enemy[0].orderAttack(p);
  },
  ...(() => {
    const a = approachMeter('enemy', '대방패병 접근 중 손실');
    const b = boltMeter();
    return { update: (c: Parameters<typeof a.update>[0], dt: number) => (a.update(c), b.update(c, dt)), measure: (c: Parameters<typeof a.measure>[0]) => `${a.measure(c)} · ${b.measure(c)}` };
  })(),
  debug: ['shieldDir'],
  simLimit: 120,
  expect: (o) => {
    const l = approachLoss({ ...o.ctx, player: o.ctx.enemy });
    return l >= 0.1 ? null : `방패 대형을 거의 못 뚫음 (접근 중 손실 ${Math.round(l * 100)}%)`;
  },
});
