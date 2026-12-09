/** 제3장 · 측면 공격 */
import { fieldMap } from './maps';
import { dist, down, nearestUnit, TacticsChapter, inMelee } from './types';

export const CH3: TacticsChapter = {
  id: 'ch3',
  num: 3,
  title: '측면 공격',
  desc: '정면에서 버티는 동안 다른 부대로 적의 옆구리를 치세요.\n측면과 후방 공격은 적의 사기를 크게 떨어뜨립니다.',
  lesson: '정면에서 버티고 측면으로 사기 깎기',
  goal: '본대를 지키며 적 2부대를 무찌르세요',
  loseHint: '본대가 버티는 동안 별동대로 적의 옆이나 뒤를 [공격]하세요.',
  map: fieldMap('숲가 들판', 13, { forests: [{ x: -23, z: 2, rx: 7, rz: 13 }] }),
  camera: { x: -8, z: 12, distance: 85, yaw: Math.PI + 0.3 },
  player: [
    { type: 'sword', size: 30, x: 0, z: -15, facing: 0, label: '본대' },
    { type: 'sword', size: 10, x: -23, z: -4, facing: 0, label: '별동대' },
  ],
  enemy: [
    { type: 'sword', size: 20, x: -11, z: 45, facing: Math.PI, label: '검방패병 20' },
    { type: 'sword', size: 20, x: 11, z: 45, facing: Math.PI, label: '검방패병 20' },
  ],
  diagram: {
    view: [-45, -32, 35, 55],
    arrows: [
      { from: [-11, 37], to: [-6, 0], team: 'red', dashed: true },
      { from: [11, 37], to: [6, 0], team: 'red', dashed: true },
      { from: [-23, -2], to: [-12, -2], team: 'blue' },
    ],
  },
  hints: [
    {
      id: 'start',
      text: '본대는 [대기]로 진형을 갖추고\n적을 받아내세요.',
      when: (c) => c.time > 0.3,
      duration: 8,
    },
    {
      id: 'flank',
      text: '이제 별동대로 적의 옆이나 뒤를\n[공격]하세요!',
      // 본대 교전 시작 (적이 본대 코앞에 오면 조금 일찍)
      when: (c) => inMelee(c.player[0]) || c.enemy.some((e) => !down(e) && dist(e.center, c.player[0].center) < 14),
      duration: 10,
      // 별동대에 가장 가까운 적 부대의 옆구리(별동대 쪽)
      arrow: (c) => {
        const f = c.player[1];
        const t = nearestUnit(c.enemy, f.alive ? f.center : c.player[0].center);
        if (!t) return null;
        // 부대 오른쪽 방향 = (cos f, -sin f)
        const rx = Math.cos(t.facing);
        const rz = -Math.sin(t.facing);
        const s = (f.center.x - t.center.x) * rx + (f.center.z - t.center.z) * rz >= 0 ? 1 : -1;
        return { x: t.center.x + rx * s * 9, z: t.center.z + rz * s * 9 };
      },
    },
    {
      id: 'shock',
      text: '적의 사기가 크게 떨어지고 있습니다!',
      when: (c) => inMelee(c.player[1]) && c.enemy.some((e) => e.alive && e.flankAttackers + e.rearAttackers >= 3),
      duration: 6,
    },
  ],
  update: (c) => {
    const main = c.player[0];
    if (c.time < 3 || down(main)) return;
    for (const e of c.enemy) {
      if (!e.alive || e.routing) continue;
      // 본대만 노림. 별동대는 측면·후방에서 공격받기 전까지 무시
      const key = 'hit' + e.id;
      if (!c.mem[key] && e.flankAttackers + e.rearAttackers > 0) {
        if (inMelee(c.player[1]) && dist(c.player[1].center, e.center) < 25) c.mem[key] = true;
      }
      // 옆·뒤를 맞은 부대는 별동대 쪽으로 돌아섬 (본대 압박이 줄어듦), 별동대가 없으면 다시 본대
      const f = c.player[1];
      const tgt = c.mem[key] && !down(f) ? f : main;
      if (e.order !== 'attack' || e.attackTarget !== tgt) e.orderAttack(tgt);
    }
  },
  lost: (c) => down(c.player[0]),
};
