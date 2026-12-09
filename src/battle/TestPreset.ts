/**
 * 테스트 시나리오 = 전투 설정(BattleSetup) + 분류·설명·기본 디버그 표시.
 * tests/ 폴더에 파일 하나(export default defineTest({...}))를 만들면 테스트 메뉴와 npm run sim:tests 에 자동 등록된다.
 */
import { UNIT_TYPES, UnitTypeId } from '../core/config';
import type { Unit } from '../units/Unit';
import { BattleCtx, BattleSetup, down, nearestUnit, Placement } from './BattleSetup';

export type TestCategory = 'control' | 'cavalry' | 'unit' | 'ability' | 'terrain' | 'morale' | 'tech' | 'faction' | 'perf';
export const TEST_CATEGORIES: { id: TestCategory; label: string }[] = [
  { id: 'control', label: '조작' },
  { id: 'cavalry', label: '기병' },
  { id: 'unit', label: '병과' },
  { id: 'ability', label: '특수능력' },
  { id: 'terrain', label: '지형' },
  { id: 'morale', label: '보병·사기' },
  { id: 'tech', label: '테크' },
  { id: 'faction', label: '진영' },
  { id: 'perf', label: '성능·사운드' },
];

/** 테스트 패널 디버그 토글 */
export type DebugKey = 'facing' | 'targets' | 'colliders' | 'conceal' | 'spearWall' | 'pikeRange' | 'shieldDir' | 'lof' | 'sounds' | 'fps';
export const DEBUG_KEYS: { id: DebugKey; label: string }[] = [
  { id: 'targets', label: '목표선' },
  { id: 'facing', label: '병사 방향' },
  { id: 'colliders', label: '충돌체' },
  { id: 'conceal', label: '시야 범위' },
  { id: 'spearWall', label: '창벽 범위' },
  { id: 'pikeRange', label: '파이크 사거리' },
  { id: 'shieldDir', label: '방패 방향' },
  { id: 'lof', label: '사선' },
  { id: 'sounds', label: '사운드 수' },
  { id: 'fps', label: 'FPS' },
];

export interface TestPreset extends BattleSetup {
  category: TestCategory;
  /** 같은 분류 안 순서 */
  order: number;
  /** 한 줄 설명 */
  desc: string;
  /** 외형 확인용: 서로 찾지 않음 (사격·교전 없음) */
  peaceful?: boolean;
  /**
   * 테스트 패널 시점 버튼: 아군 첫 부대 가운데 병사를 가까이서 봄.
   * yaw = 병사 정면 기준 카메라 방위 (0 = 앞에서, π/2 = 옆에서), dist = 거리(m), lift = 주시점 높이 보정
   */
  views?: TestView[];
  /** 시작할 때 켜 두는 디버그 표시 */
  debug?: DebugKey[];
  /**
   * sim:tests 판정: 결과를 보고 문제가 있으면 이유 문자열, 괜찮으면 null.
   * 없으면 결과만 보고 (판정 없음).
   */
  expect?: (r: TestOutcome) => string | null;
  /** sim:tests 판정: 여러 판의 아군 승률 목표 범위 (예: [0.8, 0.9]) — 한 판씩이 아니라 승률로 볼 때 */
  winRate?: [number, number];
}

/** sim:tests 한 판 결과 */
export interface TestOutcome {
  result: 'win' | 'lose' | null;
  time: number;
  /** 손실 비율 (0~1) */
  blueLoss: number;
  redLoss: number;
  measure: string;
  ctx: BattleCtx;
}

export interface TestView {
  label: string;
  yaw: number;
  dist: number;
  lift?: number;
}

export const defineTest = (t: TestPreset) => t;

// ---------------------------------------------------------------------------
// 테스트 파일용 도우미
// ---------------------------------------------------------------------------

/** 기존 테스트가 쓰던 '국경의 들판' 북쪽 평평한 들판 기준점 */
export const OX = 30;
export const OZ = 140;

/** 부대 배치 (인원 없으면 병과 기본 인원) */
export function unit(type: UnitTypeId, x: number, z: number, facing = 0, extra: Partial<Placement> = {}): Placement {
  return { type, size: UNIT_TYPES[type].unitSize, x, z, facing, ...extra };
}

/** [돌격!]: 아군 부대마다 지정한 적(번호) 또는 가장 가까운 적을 공격 */
export function chargeAll(targets?: number[]) {
  return (c: BattleCtx) => {
    c.player.forEach((u, i) => {
      if (down(u)) return;
      const t = targets ? c.enemy[targets[i] ?? 0] : nearestUnit(c.enemy, u.center);
      if (t && !down(t)) u.orderAttack(t);
    });
  };
}

/**
 * 기병 측정: 돌격 횟수·돌파 횟수·스탠딩 파이트(멈춰 싸움) 전환 횟수.
 * update 와 measure 를 같이 넘겨 씀: { ...cavalryMeter() }
 */
export function cavalryMeter() {
  const units = (c: BattleCtx) => [...c.player, ...c.enemy].filter((u) => u.isCavalry);
  return {
    update: (c: BattleCtx) => {
      const m = (c.mem.cav ??= new Map<Unit, { ch: boolean; st: boolean; charges: number; stands: number }>());
      for (const u of units(c)) {
        const r = m.get(u) ?? { ch: false, st: false, charges: 0, stands: 0 };
        if (u.charging && !r.ch) r.charges++;
        if (u.standFight && !r.st) r.stands++;
        r.ch = u.charging;
        r.st = u.standFight;
        m.set(u, r);
      }
    },
    measure: (c: BattleCtx) => {
      const m: Map<Unit, { charges: number; stands: number }> | undefined = c.mem.cav;
      const us = units(c);
      const sum = (f: (r: { charges: number; stands: number }) => number) => us.reduce((a, u) => a + (m?.get(u) ? f(m.get(u)!) : 0), 0);
      return `돌격 ${sum((r) => r.charges)}회 · 돌파 ${us.reduce((a, u) => a + u.breakthroughs, 0)}회 · 스탠딩 파이트 전환 ${sum((r) => r.stands)}회`;
    },
  };
}

/** 손실 비율 한 줄 */
export const lossText = (o: TestOutcome) => `아군 손실 ${Math.round(o.blueLoss * 100)}% · 적 손실 ${Math.round(o.redLoss * 100)}%`;

