/** [조작] 조작 확인 — 우클릭/탭 명령, 더블클릭 달리기, 진형 드래그, 커서, 궁병 사거리 표시 */
import { MAP_BORDER_FIELD } from '../src/core/MapDef';
import { defineTest, unit } from '../src/battle/TestPreset';

export default defineTest({
  id: 'control-basics',
  category: 'control',
  order: 0,
  title: '조작 확인',
  desc: '아군 궁병(중앙 언덕 위 — 고지라 사거리가 넓음)·검방패병·기병, 적 창병·검방패병·궁병은 멀리서 대기. 부대를 고르고 적 우클릭(모바일: 탭) = 공격, 땅 우클릭 = 이동, 빠르게 두 번 = 달리기, 우클릭 드래그(모바일: 길게 누른 뒤 끌기) = 진형. 궁병을 고르면 바닥에 사거리, 적 위 커서가 흐리면 사거리 밖',
  map: MAP_BORDER_FIELD,
  camera: { x: 0, z: 10, distance: 95, yaw: -Math.PI / 2 - 0.3 },
  player: [unit('archer', 0, -4, 0), unit('sword', -22, -14, 0), unit('cavalry', 22, -16, 0)],
  enemy: [unit('spear', -26, 92, Math.PI), unit('sword', 4, 100, Math.PI), unit('archer', 34, 96, Math.PI)],
  simLimit: 5,
});
