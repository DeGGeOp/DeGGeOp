/** [특수능력] 창벽진 vs 궁병 — 움직이지 못하는 창벽진의 화살 취약점 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { chargeAll, defineTest, OX, OZ, unit } from '../src/battle/TestPreset';

const EZ = OZ + 12;
export default defineTest({
  id: 'ability-wall-vs-archers',
  category: 'ability',
  order: 3,
  title: '창벽진 vs 궁병',
  desc: '궁병 2부대가 창벽진 창병을 사격 — 움직이지 못해 화살에 취약',
  map: MAP_BORDER_FIELD,
  camera: { x: OX, z: EZ - 24, distance: 66, yaw: -Math.PI / 2 - 0.6 },
  player: [unit('archer', OX - 16, EZ - 70, 0), unit('archer', OX + 16, EZ - 70, 0)],
  enemy: [unit('spear', OX, EZ, Math.PI, { ability: true })],
  charge: chargeAll(),
  measure: (c) => `남은 화살 ${c.player.reduce((a, u) => a + u.ammoLeft, 0)}발`,
  simLimit: 150,
  expect: (o) => (o.redLoss > o.blueLoss ? null : '궁병이 창벽진에 피해를 주지 못함'),
});
