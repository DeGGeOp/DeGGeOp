/** [성능·사운드] 대규모 전투 — 양측 8부대, 프레임과 사운드 양 확인 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import type { UnitTypeId } from '../src/core/config';
import { defineTest, OX, unit } from '../src/battle/TestPreset';
import type { Placement } from '../src/battle/BattleSetup';

const Z0 = 110;
/** 한 진영: 보병 4 + 궁병 2 + 기병 2 (dir: +1 남쪽 진영) */
function side(z: number, facing: number, dir: number): Placement[] {
  const front: UnitTypeId[] = ['sword', 'spear', 'spear', 'sword'];
  return [
    ...front.map((t, i) => unit(t, OX + (i - 1.5) * 34, z, facing)),
    unit('archer', OX - 26, z - dir * 20, facing),
    unit('archer', OX + 26, z - dir * 20, facing),
    unit('cavalry', OX - 88, z - dir * 8, facing),
    unit('cavalry', OX + 88, z - dir * 8, facing),
  ];
}

export default defineTest({
  id: 'perf-large-battle',
  category: 'perf',
  order: 1,
  title: '대규모 전투',
  desc: '양측 8부대 (보병 4 · 궁병 2 · 기병 2) — [돌격!] 을 누르면 양쪽 AI 가 지휘. 프레임과 효과음 수 확인',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: Z0, distance: 110, yaw: -Math.PI / 2 - 0.25 },
  player: side(Z0 - 38, 0, 1),
  enemy: side(Z0 + 38, Math.PI, -1),
  ai: { player: true, startOn: 'charge', patience: 35 },
  debug: ['fps', 'sounds'],
  simLimit: 300,
});
