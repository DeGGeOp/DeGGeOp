/** [병과] 쇠뇌 장전 → 조준 → 발사 동작 (가까이서) */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, OX, OZ, unit } from '../src/battle/TestPreset';
import { boltDelta, boltMeter } from '../src/battle/xbowTests';

export default defineTest({
  id: 'unit-xbow-motion',
  category: 'unit',
  order: 20,
  title: '쇠뇌 장전·조준·발사 동작',
  desc: '쇠뇌병 10명이 40m 앞 적 검방패병을 쏨 — 중쇠뇌 앞을 땅에 대고 등자에 발(발끝을 봄) → 굽혀 갈고리를 시위에(시위를 봄) → 힘주어 천천히 일어나며 당김(딸깍) → 볼트 올림(홈을 봄) → 고개를 들어 조준 → 발사(반동). 병사마다 장전 시작이 엇갈림. 「시점」 버튼으로 옆·앞·뒤에서 가까이. [사선] 디버그 = 병사별 사선',
  map: MAP_BORDER_FIELD,
  camera: { x: OX + 1, z: OZ + 1, distance: 7, yaw: -Math.PI / 2 - 0.9 },
  player: [unit('crossbow', OX, OZ, 0, { size: 10, cols: 5 })],
  enemy: [unit('sword', OX, OZ + 40, Math.PI, { size: 20, cols: 10 })],
  ...boltMeter(),
  views: [
    { label: '옆에서', yaw: -Math.PI / 2, dist: 4, lift: -0.45 },
    { label: '앞에서', yaw: 0.25, dist: 4, lift: -0.45 },
    { label: '뒤에서', yaw: Math.PI - 0.35, dist: 4, lift: -0.45 },
  ],
  debug: ['lof'],
  won: () => false,
  lost: () => false,
  simLimit: 30,
  expect: (o) => (boltDelta(o.ctx).fired >= 10 ? null : `30초 동안 볼트를 거의 안 쏨 (${boltDelta(o.ctx).fired}발)`),
});
