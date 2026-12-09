/** 제2장 · 고지 선점 */
import { fieldMap } from './maps';
import { TacticsChapter, inMelee } from './types';

/** 언덕 (x, z, 반경, 높이) — 밸런스 조정은 여기서 */
const HILL: [number, number, number, number] = [0, 0, 38, 13];

export const CH2: TacticsChapter = {
  id: 'ch2',
  num: 2,
  title: '고지 선점',
  desc: '창병은 평지에서 검방패병에게 불리합니다.\n하지만 높은 곳을 차지하면\n지형의 힘으로 이길 수 있습니다.',
  lesson: '지형 보너스로 불리한 상성 극복하기',
  goal: '언덕을 지키며 적 검방패병 부대를 무찌르세요',
  loseHint: '언덕 위에서 [대기]로 버티며 적이 지친 채 올라오게 하세요.',
  map: fieldMap('외딴 언덕', 12, { hills: [HILL] }),
  camera: { x: 0, z: 22, distance: 80, yaw: Math.PI + 0.45 },
  player: [{ type: 'spear', size: 30, x: 0, z: 0, facing: 0, label: '창병 30' }],
  enemy: [{ type: 'sword', size: 30, x: 0, z: 85, facing: Math.PI, label: '검방패병 30' }],
  diagram: {
    view: [-55, -35, 55, 100],
    arrows: [{ from: [0, 76], to: [0, 10], team: 'red', dashed: true }],
  },
  hints: [
    {
      id: 'start',
      text: '언덕에서 내려가지 마세요.\n적이 올라오게 하세요.',
      when: (c) => c.time > 0.3,
      duration: 7,
    },
    {
      id: 'climb',
      text: '적은 오르막을 오르며 지치고 있습니다.',
      when: (c) => {
        const e = c.enemy[0];
        c.mem.base ??= c.height(e.center.x, e.center.z);
        return e.alive && !inMelee(e) && c.height(e.center.x, e.center.z) > c.mem.base + 2;
      },
      duration: 6,
    },
    {
      id: 'fight',
      text: '높은 곳에서 싸우면 공격과 방어,\n사기에 보너스를 받습니다.',
      when: (c) => inMelee(c.player[0]),
      duration: 7,
    },
  ],
  update: (c) => {
    const e = c.enemy[0];
    const p = c.player[0];
    if (c.time < 3 || !e.alive || e.routing || !p.alive) return;
    // 언덕 위 창병을 향해 그대로 달려 돌격 (오르막에서 스태미나를 크게 소모)
    if (!e.running && !inMelee(e)) e.setRunning(true);
    if (e.order !== 'attack' || e.attackTarget !== p) e.orderAttack(p);
  },
};
