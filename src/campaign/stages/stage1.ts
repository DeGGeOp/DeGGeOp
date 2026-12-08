/** 1. 첫 진압 — 정규군 창병 1부대(지급) vs 농민 창병 1부대. 기본 조작 복습, 쉬움 */
import type { CampaignStage } from './types';
import { MAP_VILLAGE_EDGE } from './maps';

export const STAGE1: CampaignStage = {
  id: 1,
  title: '첫 진압',
  story: ['국경 마을에서 농민들이 들고일어났다.', '정규군 한 부대로 진압하라.'],
  goal: '농민 창병 부대를 무찌르세요',
  hint: '부대를 고르고 적을 [공격]하세요. 맞붙기 전에 [달리기]로 기력을 낭비하지 마세요.',
  epilogue: ['반란은 진압됐지만, 이웃 마을에서도 소란이 들려온다.'],
  reward: { gold: 600, unlock: ['sword'] },
  recruit: false,
  maxUnits: 1,
  node: { x: 250, y: 470 },
  battle: {
    id: 'campaign-1',
    title: '첫 진압',
    map: MAP_VILLAGE_EDGE,
    camera: { x: 0, z: -20, distance: 75, yaw: Math.PI },
    enemy: [{ type: 'peasantSpear', size: 30, x: 0, z: 40, facing: Math.PI }],
    deploy: { zone: { x0: -40, x1: 40, z0: -50, z1: -18 } },
    ai: { difficulty: 'easy', patience: 25 },
    simLimit: 300,
  },
  simArmy: [{ type: 'spear', size: 30 }],
};
