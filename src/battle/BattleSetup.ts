/**
 * 전투 설정 데이터 (BattleSetup) — 테스트 시나리오·전술 교본·커스텀 배틀이 모두 같은 형식을 쓴다.
 * 맵, 양측 부대 목록·배치 위치, AI 설정, 옵션, 특수 스크립트를 담는다.
 * 여기 있는 것은 DOM 없이 돌아가야 함 (npm run sim:tactics / sim:tests 에서도 그대로 사용).
 */
import type { UnitTypeId } from '../core/config';
import type { MapDef } from '../core/MapDef';
import type { StatBonus, TeamTech } from '../tech/StatModifier';
import type { Unit } from '../units/Unit';

/** 부대 하나의 배치 */
export interface Placement {
  type: UnitTypeId;
  size: number;
  x: number;
  z: number;
  /** 바라보는 방향 (라디안, 0 = +Z) */
  facing: number;
  /** 배치도·안내에 쓰는 이름 (예: '본대', '별동대') */
  label?: string;
  /** 가로 열 수 (없으면 인원에 맞춰 자동) */
  cols?: number;
  /** 특수능력(창벽진·쐐기대형)을 켠 채로 시작 */
  ability?: boolean;
  /** 이 부대만의 추가 보정 (캠페인 베테랑 등급) — 테크 보정과 더해짐 */
  bonus?: StatBonus;
  /** 캠페인 보유 부대 번호 (결과 반영용) */
  uid?: number;
}

/** 스크립트·힌트·AI 가 보는 전투 상황 */
export interface BattleCtx {
  /** 전투 경과 시간 (초) */
  time: number;
  /** 배치 순서 그대로 (전멸해도 빠지지 않음) */
  player: Unit[];
  enemy: Unit[];
  /** 스크립트 메모 (자유롭게 사용) */
  mem: Record<string, any>;
  /** 지면 높이 */
  height(x: number, z: number): number;
}

export type AiDifficulty = 'easy' | 'normal' | 'hard';
export const AI_DIFFICULTY: Record<AiDifficulty, { label: string; desc: string }> = {
  easy: { label: '쉬움', desc: '반응이 느리고 상성을 무시' },
  normal: { label: '보통', desc: '상성에 맞춰 공격, 기병은 궁병·교전 중인 적을 노림' },
  hard: { label: '어려움', desc: '기병이 측면·후방으로 우회, 창벽진·쐐기대형 사용' },
};

/** 전투 AI (EnemyAI) 설정. 없으면 AI 없음 (스크립트만) */
export interface AiSetup {
  difficulty?: AiDifficulty;
  /** 몇 초 뒤 무조건 진격 (기본 35) */
  patience?: number;
  /** 아군도 AI 가 지휘 (AI 대 AI) */
  player?: boolean;
  /** AI 시작 시점: 전투 시작 즉시(기본) / 테스트의 [돌격!] 버튼 */
  startOn?: 'start' | 'charge';
}

export interface BattleOptions {
  /** 스태미나 (기본 켬). 끄면 기력이 줄지 않음 */
  stamina?: boolean;
  /** 숲 은폐 (기본 켬) */
  conceal?: boolean;
  /** 제한 시간 (초, 0/없음 = 무제한) — 끝나면 남은 병력 비율이 높은 쪽 승리 */
  timeLimit?: number;
  /** 이 전투에서만 쓰는 스태미나 배율 */
  staminaDrain?: number;
  staminaRecover?: number;
}

/** 배치 단계 (있으면 전투 전에 아군을 이 구역 안에서 옮김) */
export interface DeploySetup {
  zone: { x0: number; x1: number; z0: number; z1: number };
}

export interface BattleSetup {
  id: string;
  title: string;
  map: MapDef;
  /** 시작 카메라 */
  camera: { x: number; z: number; distance: number; yaw: number };
  player: Placement[];
  enemy: Placement[];
  ai?: AiSetup;
  options?: BattleOptions;
  deploy?: DeploySetup;
  /** 테크 적용 (진영별 찍은 노드 id). 없으면 미적용 — 튜토리얼·전술 교본은 항상 없음 */
  tech?: TeamTech;

  // --- 특수 스크립트 ---
  /** 매 스텝 (적 스크립트 등) */
  update?: (c: BattleCtx, dt: number) => void;
  /** 테스트의 [돌격!] 버튼 (시뮬레이션은 1초에 자동) */
  charge?: (c: BattleCtx) => void;
  /** 패배 조건 (기본: 아군 전원 패주·전멸) */
  lost?: (c: BattleCtx) => boolean;
  /** 승리 조건 (기본: 적 전원 패주·전멸) */
  won?: (c: BattleCtx) => boolean;
  /** 측정값 한 줄 (테스트 패널·sim:tests 에 표시) */
  measure?: (c: BattleCtx) => string;
  /** 궁병 자동 조준 규칙 (사거리 안 후보 중 고름, null = 가장 가까운 적) */
  rangedPick?: (archer: Unit, inRange: Unit[], c: BattleCtx) => Unit | null;
  /** 땅 위 표시 지점 (예: 후퇴 지점) */
  marker?: (c: BattleCtx) => { x: number; z: number; r: number; label?: string } | null;
  /** 목표창 아래 상태 줄 */
  status?: (c: BattleCtx) => string | null;
  /** 시작 배속 (기본 1) */
  speed?: number;
  /** 시뮬레이션 최대 시간 (초) */
  simLimit?: number;
}

/** 부대가 싸울 수 없음 (전멸·패주) */
export const down = (u: Unit) => !u.alive || u.routing;

/** 두 점 사이 거리 */
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * 부대가 지금 실제로 맞붙어 싸우는 중 (병사 2명 이상이 3m 안의 패주하지 않은 적과 붙음).
 * Unit.fightingCount 는 멀리 도망간 적을 아직 노리는 병사도 세므로 여기선 쓰지 않음.
 */
export function inMelee(u: Unit): boolean {
  if (!u.alive) return false;
  let n = 0;
  for (const s of u.soldiers) {
    const t = s.target;
    if (!s.alive || !t || !t.alive || t.unit.routing) continue;
    const dx = t.position.x - s.position.x;
    const dz = t.position.z - s.position.z;
    if (dx * dx + dz * dz < 9 && ++n >= 2) return true;
  }
  return false;
}

/** 살아서 싸울 수 있는 부대 중 기준점에서 가장 가까운 것 */
export function nearestUnit(units: Unit[], p: { x: number; z: number }, filter: (u: Unit) => boolean = (u) => !down(u)): Unit | null {
  let best: Unit | null = null;
  let bd = Infinity;
  for (const u of units) {
    if (!filter(u)) continue;
    const d = dist(u.center, p);
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}

/** 병력 합계 */
export const headcount = (us: Unit[]) => us.reduce((a, u) => a + u.aliveCount, 0);
