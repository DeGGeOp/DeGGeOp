/**
 * 전술 교본 공통 타입. 장마다 파일 하나(ch1.ts …)에 배치·지형·적 AI 스크립트·문구를 담는다.
 * 여기 있는 것은 DOM 없이 돌아가야 함 (npm run sim:tactics 에서도 그대로 사용).
 */
import type { UnitTypeId } from '../../core/config';
import type { MapDef } from '../../core/MapDef';
import type { Unit } from '../../units/Unit';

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
}

/** 스크립트·힌트가 보는 전투 상황 */
export interface TacCtx {
  /** 전투 경과 시간 (초) */
  time: number;
  /** 배치 순서 그대로 (전멸해도 빠지지 않음) */
  player: Unit[];
  enemy: Unit[];
  /** 장별 스크립트 메모 (자유롭게 사용) */
  mem: Record<string, any>;
  /** 지면 높이 */
  height(x: number, z: number): number;
}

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

export interface TacticsChapter {
  id: string;
  num: number;
  title: string;
  /** 시작 화면 설명 (2~3줄, \n 으로 줄바꿈) */
  desc: string;
  /** 핵심 학습 (한 줄) */
  lesson: string;
  /** 상단 목표 */
  goal: string;
  /** 패배 시 핵심 힌트 (한 줄) */
  loseHint: string;
  map: MapDef;
  /** 시작 카메라 */
  camera: { x: number; z: number; distance: number; yaw: number };
  player: Placement[];
  enemy: Placement[];
  /** 배치도 범위 [x0, z0, x1, z1] 와 화살표 */
  diagram: { view: [number, number, number, number]; arrows: DiagramArrow[] };
  hints: TacHint[];
  /** 적 AI 스크립트 (매 스텝) */
  enemyAI: (c: TacCtx, dt: number) => void;
  /** 패배 조건 (기본: 아군 전원 패주·전멸) */
  lost?: (c: TacCtx) => boolean;
  /** 시뮬레이션 최대 시간 (초, 기본 600) */
  simLimit?: number;
  /** 이 장에서만 쓰는 스태미나 배율 (일반 게임 CONFIG 는 그대로, 장이 끝나면 1로 복구) */
  mods?: { staminaDrain?: number; staminaRecover?: number };
  /** 시작 배속 (기본 1) */
  speed?: number;
  /** 목표창 아래 상태 줄 (예: '다음 적까지 10초'), 없으면 null */
  status?: (c: TacCtx) => string | null;
  /** 궁병 자동 조준 규칙 (사거리 안 후보 중 고름, null = 가장 가까운 적) — 이 장에서만 */
  rangedPick?: (archer: Unit, inRange: Unit[], c: TacCtx) => Unit | null;
  /** 땅 위 표시 지점 (예: 후퇴 지점) — 화면에 원형 마커, 없으면 null */
  marker?: (c: TacCtx) => { x: number; z: number; r: number; label?: string } | null;
}

/** 목록에 보이는 장 (준비 중인 장은 chapter 없음) */
export interface TacticsEntry {
  num: number;
  title: string;
  chapter?: TacticsChapter;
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
