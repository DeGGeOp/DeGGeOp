/** [병과] 대방패병 외형 확인 — 방패 대형·평소 대방패병·검방패병을 나란히, 맞은편에 적 대방패병 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'unit-heavy-look',
  category: 'unit',
  order: 10,
  title: '대방패병 외형 확인',
  desc: '방패 대형(앞줄 정면·양 끝 옆·안쪽 지붕)·대기 중 대방패병·검방패병을 나란히, 맞은편에 적 대방패병 — 싸우지 않음. [방패 방향] 디버그로 병사별 방패 앞면 방향 표시',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: OZ + 9, distance: 16, yaw: -Math.PI / 2 - 0.45 },
  player: [
    unit('heavyShield', OX - 10, OZ, 0, { size: 20, cols: 5, ability: true }),
    unit('heavyShield', OX + 2, OZ, 0, { size: 10, cols: 5 }),
    unit('sword', OX + 12, OZ, 0, { size: 10, cols: 5 }),
  ],
  enemy: [unit('heavyShield', OX, OZ + 18, Math.PI, { size: 10, cols: 5 })],
  peaceful: true,
  debug: ['shieldDir'],
  won: () => false,
  lost: () => false,
  simLimit: 5,
});
