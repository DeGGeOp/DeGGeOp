/** 제1장 · 수적 우위 */
import { fieldMap } from './maps';
import { TacticsChapter, inMelee } from './types';

export const CH1: TacticsChapter = {
  id: 'ch1',
  num: 1,
  title: '수적 우위',
  desc: '병력이 많은 쪽이 유리합니다.\n더 많은 병사로 적을 감싸면\n한 명의 적을 여러 명이 동시에 공격할 수 있습니다.',
  lesson: '넓은 진형으로 숫자의 이점 살리기',
  goal: '적 검방패병 부대를 무찌르세요',
  loseHint: '진형을 적보다 넓게 펼쳐 양 끝 병사들도 싸우게 하세요.',
  map: fieldMap('평원', 11),
  camera: { x: 0, z: 2, distance: 70, yaw: Math.PI + 0.35 },
  player: [{ type: 'sword', size: 30, x: 0, z: -20, facing: 0, label: '검방패병 30' }],
  enemy: [{ type: 'sword', size: 20, x: 0, z: 50, facing: Math.PI, label: '검방패병 20' }],
  diagram: {
    view: [-45, -40, 45, 70],
    arrows: [{ from: [0, 42], to: [0, 2], team: 'red', dashed: true }],
  },
  hints: [
    {
      id: 'start',
      text: {
        pc: '[대기]로 적보다 넓은 진형을 만드세요.\n부대 선택 → [대기](H) → 땅을 옆으로 길게 드래그',
        mobile: '[대기]로 적보다 넓은 진형을 만드세요.\n부대 탭 → [대기] → 땅을 옆으로 길게 드래그',
      },
      when: (c) => c.time > 0.3,
      duration: 9,
    },
    {
      id: 'engaged',
      text: '진형이 넓으면 양 끝 병사들이\n적을 감싸 공격합니다.',
      when: (c) => inMelee(c.player[0]),
      duration: 7,
    },
  ],
  update: (c) => {
    const e = c.enemy[0];
    const p = c.player[0];
    // 4초 뒤 천천히(걸어서) 전진해 공격
    if (c.time < 4 || !e.alive || e.routing || !p.alive) return;
    if (e.order !== 'attack' || e.attackTarget !== p) e.orderAttack(p);
  },
};
