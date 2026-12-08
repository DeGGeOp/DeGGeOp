/**
 * 캠페인 스테이지 정의: 이야기 + 보상 + 전투 설정(BattleSetup, 아군 자리는 보유 부대로 채움).
 * 스테이지 하나 = 파일 하나 (stage1.ts …), index.ts 의 STAGES 에 순서대로 등록.
 */
import type { UnitTypeId } from '../../core/config';
import { UNIT_TYPES } from '../../core/config';
import type { BattleSetup, Placement } from '../../battle/BattleSetup';
import type { TechLevels } from '../../tech/TechTree';
import { RosterUnit, vetBonus } from '../Campaign';

export interface CampaignStage {
  id: number;
  title: string;
  /** 시작 전 이야기 (2~3줄) */
  story: string[];
  /** 목표 한 줄 */
  goal: string;
  /** 힌트 (소개 화면 + 전투 시작 알림) */
  hint?: string;
  /** 끝나면 후일담 (1~2줄) */
  epilogue: string[];
  reward: { gold: number; unlock?: UnitTypeId[] };
  /** 모병 화면을 거치는지 (1스테이지는 지급 부대로 바로 출정) */
  recruit: boolean;
  /** 출정 가능한 최대 부대 수 */
  maxUnits: number;
  /** 캠페인 지도 위 위치 (지도 SVG 좌표 1000×620) */
  node: { x: number; y: number };
  /** 전투 설정 (player 는 비워 두고 출정 부대로 채움, deploy 구역 필수) */
  battle: Omit<BattleSetup, 'player'> & { deploy: NonNullable<BattleSetup['deploy']> };
  /** 시뮬레이션 기본 편성 (npm run sim:campaign) */
  simArmy: { type: UnitTypeId; size: number; xp?: number }[];
}

/**
 * 출정 부대를 배치 구역 안에 앞줄 보병·뒷줄 궁병으로 늘어놓아 BattleSetup 을 완성
 * (화면에서는 배치 단계에서 다시 옮길 수 있음). 베테랑 보정은 부대별 bonus, 테크는 아군 전체.
 */
export function stageSetup(st: CampaignStage, army: Pick<RosterUnit, 'uid' | 'type' | 'size' | 'xp'>[], tech: TechLevels | null): BattleSetup {
  const z = st.battle.deploy.zone;
  const front = army.filter((u) => !UNIT_TYPES[u.type].ranged);
  const back = army.filter((u) => UNIT_TYPES[u.type].ranged);
  const row = (list: typeof army, zc: number): Placement[] => {
    const w = (z.x1 - z.x0) / Math.max(1, list.length);
    return list.map((u, i) => ({ type: u.type, size: u.size, x: z.x0 + w * (i + 0.5), z: zc, facing: 0, bonus: vetBonus(u), uid: u.uid }));
  };
  const player = [...row(front, z.z1 - 8), ...row(back, z.z1 - 20)];
  return { ...st.battle, id: `campaign-${st.id}`, title: st.title, player, tech: tech ? { player: tech } : undefined };
}
