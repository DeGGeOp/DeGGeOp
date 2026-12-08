/**
 * 전술 교본 공통 타입. 장마다 파일 하나(ch1.ts …)에 배치·지형·적 AI 스크립트·문구를 담는다.
 * 여기 있는 것은 DOM 없이 돌아가야 함 (npm run sim:tactics 에서도 그대로 사용).
 */
import type { BattleCtx, BattleSetup } from '../../battle/BattleSetup';

export type { Placement } from '../../battle/BattleSetup';
export { down, dist, inMelee, nearestUnit } from '../../battle/BattleSetup';

/** 스크립트·힌트가 보는 전투 상황 (BattleSetup 공통) */
export type TacCtx = BattleCtx;

/** 텍스트: 문자열 하나 또는 PC/모바일 따로 */
export type TacText = string | { pc: string; mobile: string };

export interface TacHint {
  id: string;
  /** 최대 2줄 (\n 으로 줄바꿈) */
  text: TacText;
  /** 이 조건이 처음 참이 되는 순간 한 번 표시 */
  when: (c: TacCtx) => boolean;
  /** 같은 힌트를 다시 보여줄 수 있음 (조건이 거짓이 됐다가 다시 참이 되면) */
  repeat?: boolean;
  /** repeat 일 때 최대 표시 횟수 (기본 2) */
  maxShows?: number;
  /** 표시 시간 (초, 기본 6) */
  duration?: number;
  /** 땅 위의 한 점을 화살표로 강조 (매 프레임 다시 계산) */
  arrow?: (c: TacCtx) => { x: number; z: number } | null;
}

export interface DiagramArrow {
  from: [number, number];
  to: [number, number];
  team: 'blue' | 'red';
  /** 점선 (예정 경로) */
  dashed?: boolean;
}

/** 전술 교본 한 장 = 전투 설정(BattleSetup) + 장 소개·목표·힌트·배치도 */
export interface TacticsChapter extends BattleSetup {
  num: number;
  /** 시작 화면 설명 (2~3줄, \n 으로 줄바꿈) */
  desc: string;
  /** 핵심 학습 (한 줄) */
  lesson: string;
  /** 상단 목표 */
  goal: string;
  /** 패배 시 핵심 힌트 (한 줄) */
  loseHint: string;
  /** 배치도 범위 [x0, z0, x1, z1] 와 화살표 */
  diagram: { view: [number, number, number, number]; arrows: DiagramArrow[] };
  hints: TacHint[];
}

/** 목록에 보이는 장 (준비 중인 장은 chapter 없음) */
export interface TacticsEntry {
  num: number;
  title: string;
  chapter?: TacticsChapter;
}

