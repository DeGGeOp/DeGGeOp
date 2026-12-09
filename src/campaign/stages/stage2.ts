/** 2. 밀밭의 소동 — 모병 (1스테이지 생존 부대 + 골드). 적: 농민 창병 2, 농민 낫병 1. 검방패병으로 창병 상대 */
import type { CampaignStage } from './types';
import { MAP_WHEAT } from './maps';

export const STAGE2: CampaignStage = {
  id: 2,
  title: '밀밭의 소동',
  story: ['추수를 앞둔 밀밭에 농민들이 모여들었다.', '새로 모집한 검방패병을 시험해 볼 때다.'],
  goal: '농민군 3부대를 모두 무찌르세요',
  hint: '검방패병은 창병에게 강합니다.',
  epilogue: ['농민들이 마을 다리를 건너 성읍으로 몰려간다는 소식이다.'],
  reward: { gold: 800 },
  recruit: true,
  maxUnits: 4,
  node: { x: 470, y: 380 },
  battle: {
    id: 'campaign-2',
    title: '밀밭의 소동',
    map: MAP_WHEAT,
    camera: { x: 0, z: -30, distance: 80, yaw: Math.PI },
    enemy: [
      { type: 'peasantSpear', size: 25, x: -22, z: 42, facing: Math.PI },
      { type: 'peasantSpear', size: 25, x: 22, z: 42, facing: Math.PI },
      { type: 'peasantScythe', size: 24, x: 0, z: 58, facing: Math.PI },
    ],
    deploy: { zone: { x0: -45, x1: 45, z0: -62, z1: -28 } },
    ai: { difficulty: 'normal', patience: 25 },
    simLimit: 360,
  },
  // 1스테이지 생존 창병 + 보상 600 으로 검방패병 1부대
  simArmy: [
    { type: 'spear', size: 28, xp: 8 },
    { type: 'sword', size: 30 },
  ],
};
