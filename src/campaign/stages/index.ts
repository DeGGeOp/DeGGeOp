/** 캠페인 "왕국의 칼" 스테이지 목록 (순서 = 진행 순서). 다음 스테이지는 파일을 추가해 여기에 등록 */
import { STAGE1 } from './stage1';
import { STAGE2 } from './stage2';
import { STAGE3 } from './stage3';
import type { CampaignStage } from './types';

export type { CampaignStage } from './types';
export { stageSetup } from './types';

export const CAMPAIGN_TITLE = '왕국의 칼';
export const STAGES: CampaignStage[] = [STAGE1, STAGE2, STAGE3];
/** 지도에 길만 그려 두는 다음 이야기 (잠김) */
export const NEXT_NODES = [
  { x: 840, y: 190, label: '다음 이야기 준비 중' },
];

/** 스테이지가 열려 있는지: 첫 스테이지 또는 앞 스테이지 클리어 */
export function stageOpen(i: number, cleared: (id: number) => boolean) {
  return i === 0 || cleared(STAGES[i - 1].id);
}
