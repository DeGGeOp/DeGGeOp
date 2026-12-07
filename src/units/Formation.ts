import { CONFIG } from '../core/config';
import { getHeight } from '../core/Terrain';
import { nearestFree } from '../core/Obstacles';

const FREE = { x: 0, z: 0 };

/**
 * 직사각형 대형.
 * frontX/frontZ: 앞줄 중앙, facing: 바라보는 방향(라디안, 0 = +Z), cols: 가로 열 수.
 * 슬롯 i: row = floor(i / cols) (0 = 앞줄), 뒷줄은 facing 반대쪽으로 쌓인다.
 */
export interface Formation {
  frontX: number;
  frontZ: number;
  facing: number;
  cols: number;
  /** 간격 (없으면 CONFIG.formation 기본값, 기병은 넓게) */
  sx?: number;
  sz?: number;
  /** 쐐기대형 진행도 0~1: 가운데가 앞서고 양옆이 뒤로 처짐 */
  wedge?: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * 병력에 맞춘 가로 열 수: 앞줄이 더 넓은 직사각형 (cols ≈ √(n × aspect)).
 * 그 근처(±2)에서 마지막 줄 빈자리가 적은 열 수를 고름 (예: 24명 → 11+11+2 대신 12×2). 항상 열 ≥ 줄.
 */
export function autoCols(n: number, aspect: number) {
  n = Math.max(1, n);
  const base = Math.sqrt(n * aspect);
  let best = Math.max(1, Math.min(n, Math.round(base)));
  let bestScore = Infinity;
  for (let c = Math.max(1, Math.floor(base) - 2); c <= Math.min(n, Math.ceil(base) + 2); c++) {
    const rows = Math.ceil(n / c);
    if (c < rows) continue;
    const score = rows * c - n + Math.abs(c - base) * 0.8;
    if (score < bestScore - 1e-6) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export function formationRows(count: number, cols: number) {
  return Math.max(1, Math.ceil(count / Math.max(1, cols)));
}

/** 대형의 깊이 (앞줄→뒷줄 거리) */
export function formationDepth(count: number, cols: number, sz = CONFIG.formation.spacingZ) {
  return (formationRows(count, cols) - 1) * sz;
}

export function formationWidth(cols: number, sx = CONFIG.formation.spacingX) {
  return (cols - 1) * sx;
}

/** count개의 슬롯 월드 좌표 (y는 지형 높이) */
export function computeSlots(f: Formation, count: number, out: { x: number; y: number; z: number; moved?: boolean }[]) {
  const spacingX = f.sx ?? CONFIG.formation.spacingX;
  const spacingZ = f.sz ?? CONFIG.formation.spacingZ;
  const cols = Math.max(1, Math.min(f.cols, count));
  const fx = Math.sin(f.facing);
  const fz = Math.cos(f.facing);
  // 오른쪽 = forward × up = (-fz, fx)... 좌우 대칭이라 부호는 상관없지만 일관성 유지
  const rx = -fz;
  const rz = fx;
  const rows = formationRows(count, cols);
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const col = i % cols;
    const w = f.wedge ?? 0;
    const off = col - (inRow - 1) / 2;
    const lx = off * spacingX * (1 - (1 - CONFIG.abilities.wedge.spacingMul) * w);
    // 쐐기: 가운데에서 멀수록 뒤로 (V자, 뒷줄은 그 뒤에)
    const lz = -row * spacingZ - Math.abs(off) * spacingX * CONFIG.abilities.wedge.backPerCol * w;
    const x = f.frontX + rx * lx + fx * lz;
    const z = f.frontZ + rz * lx + fz * lz;
    const p = out[i] ?? (out[i] = { x: 0, y: 0, z: 0 });
    // 슬롯이 큰 바위·나무 안이면 가장 가까운 빈자리로 옮김 (moved 표시 → 미리보기에서 경고)
    nearestFree(x, z, CONFIG.obstacles.footRadius + 0.1, FREE);
    p.x = FREE.x;
    p.z = FREE.z;
    p.moved = FREE.x !== x || FREE.z !== z;
    p.y = getHeight(p.x, p.z);
  }
  out.length = count;
  return out;
}

/** 대형 중심 좌표 */
export function formationCenter(f: Formation, count: number): Vec2 {
  const d = formationDepth(count, Math.min(f.cols, count), f.sz) / 2;
  return { x: f.frontX - Math.sin(f.facing) * d, z: f.frontZ - Math.cos(f.facing) * d };
}

/** 중심점 기준으로 대형 생성 */
export function formationFromCenter(
  cx: number,
  cz: number,
  facing: number,
  cols: number,
  count: number,
  sx?: number,
  sz?: number,
): Formation {
  const d = formationDepth(count, Math.min(cols, count), sz) / 2;
  return { frontX: cx + Math.sin(facing) * d, frontZ: cz + Math.cos(facing) * d, facing, cols, sx, sz };
}

/**
 * 병사 → 슬롯 배정. 새 대형의 로컬 좌표로 병사들을 정렬해서
 * (앞에 있는 병사가 앞줄, 왼쪽 병사가 왼쪽 열) 서로 엇갈리는 이동을 줄인다.
 * 반환: 병사 인덱스 순서 (order[k] = k번째 슬롯을 맡는 병사의 인덱스)
 */
export function assignSlots(f: Formation, positions: Vec2[]): number[] {
  const n = positions.length;
  const cols = Math.max(1, Math.min(f.cols, n));
  const fx = Math.sin(f.facing);
  const fz = Math.cos(f.facing);
  const rx = -fz;
  const rz = fx;
  const idx = positions.map((_, i) => i);
  const fwd = positions.map((p) => p.x * fx + p.z * fz);
  const right = positions.map((p) => p.x * rx + p.z * rz);
  idx.sort((a, b) => fwd[b] - fwd[a]);
  const out: number[] = [];
  for (let r = 0; r < n; r += cols) {
    const row = idx.slice(r, r + cols);
    row.sort((a, b) => right[a] - right[b]);
    out.push(...row);
  }
  return out;
}
