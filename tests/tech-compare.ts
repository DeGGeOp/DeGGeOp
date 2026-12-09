/** [테크] 테크 비교 — 같은 검방패병 30명끼리, 아군만 공격력·방어력 최대 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { down } from '../src/battle/BattleSetup';
import { maxLevelsWhere } from '../src/tech/TechTree';

/** 검방패병 공격력·방어력 5단계 전부 (+20% · +20%) */
const MAX_SWORD = maxLevelsWhere((n) => n.page === 'infantry' && (n.stat === 'attack' || n.stat === 'defense'));

export default defineTest({
  id: 'tech-compare',
  category: 'tech',
  order: 1,
  title: '테크 비교',
  desc: '같은 검방패병 30명끼리, 아군(파랑)만 공격력·방어력 최대 (+20%) — 정면으로 맞붙어 테크 효과 확인',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 10, distance: 45, yaw: -Math.PI / 2 - 0.4 },
  player: [unit('sword', OX, OZ, 0, { size: 30 })],
  enemy: [unit('sword', OX, OZ + 20, Math.PI, { size: 30 })],
  tech: { player: MAX_SWORD },
  charge: (c) => {
    if (!down(c.player[0])) c.player[0].orderAttack(c.enemy[0]);
    if (!down(c.enemy[0])) c.enemy[0].orderAttack(c.player[0]);
  },
  measure: (c) => {
    const [b, r] = [c.player[0], c.enemy[0]];
    return `테크 최대 ${b.aliveCount}명 (공 ${b.stats.attack.toFixed(1)} · 방 ${b.stats.defense.toFixed(1)}) vs 기본 ${r.aliveCount}명 (공 ${r.stats.attack} · 방 ${r.stats.defense})`;
  },
  simLimit: 240,
  /** 목표: 테크 최대 쪽 승률 약 80~90% (npm run sim:tests -- tech --runs 20) */
  winRate: [0.8, 0.9],
});
