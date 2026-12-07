/**
 * 지형 경로탐색: 지형 칸(2m) 격자 위 A*.
 *  - 비용 = 1 / 이동속도 배율 (보병/기병 따로) × 경사 가산, 너무 가파른 칸은 통과 불가.
 *  - 직선으로 가도 충분하면(느린 지형·이동 불가 칸을 거의 안 지나면) 경로탐색 생략.
 *  - 결과는 시야(LOS) 기준으로 단순화한 웨이포인트 (월드 좌표).
 */
import { CONFIG } from './config';
import { obstacleBlocksCell } from './Obstacles';
import { CELL, cellCenterX, cellCenterZ, cellIndex, cellSlope, cellType, GRID, isImpassable, terrainInfo, terrainVersion } from './Terrain';

const N = GRID * GRID;
let costVersion = -1;
let costFoot = new Float32Array(N);
let costCav = new Float32Array(N);

/** 칸 비용표 (지형이 바뀌면 다시 계산) */
function ensureCosts() {
  if (costVersion === terrainVersion) return;
  costVersion = terrainVersion;
  costFoot = new Float32Array(N);
  costCav = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (isImpassable(i) || obstacleBlocksCell(i)) {
      costFoot[i] = costCav[i] = Infinity;
      continue;
    }
    const info = terrainInfo(cellType(i));
    const sl = 1 + cellSlope(i) * 1.5;
    costFoot[i] = sl / info.speed;
    // 기병은 돌진력이 죽는 지형(숲·습지·여울)을 더 꺼림
    costCav[i] = (sl / (info.cavSpeed ?? info.speed)) * (info.charge < 0.5 ? 1.4 : 1);
  }
}

export function cellCost(idx: number, cavalry: boolean): number {
  ensureCosts();
  return (cavalry ? costCav : costFoot)[idx];
}

/** 직선 (ax,az)→(bx,bz) 위 칸들의 최대 비용 */
function lineMaxCost(ax: number, az: number, bx: number, bz: number, cost: Float32Array): number {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(d / (CELL * 0.5)));
  let m = 0;
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const c = cost[cellIndex(ax + (bx - ax) * t, az + (bz - az) * t)];
    if (c > m) m = c;
    if (m === Infinity) return m;
  }
  return m;
}

/** 직선 경로가 느린 지형/이동 불가 칸을 지나는가 (→ 경로탐색이 필요) */
export function needsPath(ax: number, az: number, bx: number, bz: number, cavalry: boolean, blockedOnly = false): boolean {
  ensureCosts();
  const cost = cavalry ? costCav : costFoot;
  if (blockedOnly) return lineMaxCost(ax, az, bx, bz, cost) === Infinity;
  const start = cost[cellIndex(ax, az)];
  const end = cost[cellIndex(bx, bz)];
  const m = lineMaxCost(ax, az, bx, bz, cost);
  // 출발·도착 칸보다 눈에 띄게 비싼 칸을 지나면 우회 검토
  return m > Math.max(start, end, 1) * CONFIG.pathfind.detourThreshold;
}

// --- A* (이진 힙) ---
const gScore = new Float32Array(N);
const came = new Int32Array(N);
const closed = new Uint8Array(N);
const stamp = new Uint32Array(N);
let curStamp = 0;
let heap = new Int32Array(4096);
let heapF = new Float32Array(4096);
let heapN = 0;

function push(i: number, f: number) {
  if (heapN >= heap.length) {
    const h = new Int32Array(heap.length * 2);
    h.set(heap);
    heap = h;
    const hf = new Float32Array(heapF.length * 2);
    hf.set(heapF);
    heapF = hf;
  }
  let k = heapN++;
  while (k > 0) {
    const p = (k - 1) >> 1;
    if (heapF[p] <= f) break;
    heap[k] = heap[p];
    heapF[k] = heapF[p];
    k = p;
  }
  heap[k] = i;
  heapF[k] = f;
}

function pop(): number {
  const top = heap[0];
  const li = heap[--heapN];
  const lf = heapF[heapN];
  let k = 0;
  for (;;) {
    let c = 2 * k + 1;
    if (c >= heapN) break;
    if (c + 1 < heapN && heapF[c + 1] < heapF[c]) c++;
    if (heapF[c] >= lf) break;
    heap[k] = heap[c];
    heapF[k] = heapF[c];
    k = c;
  }
  heap[k] = li;
  heapF[k] = lf;
  return top;
}

/** 이동 불가 칸이면 가장 가까운 통과 가능 칸 */
function nearestPassable(idx: number, cost: Float32Array): number {
  if (cost[idx] !== Infinity) return idx;
  const cx = idx % GRID;
  const cz = (idx / GRID) | 0;
  for (let r = 1; r < 12; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = cx + dx;
        const z = cz + dz;
        if (x < 0 || z < 0 || x >= GRID || z >= GRID) continue;
        const j = z * GRID + x;
        if (cost[j] !== Infinity) return j;
      }
    }
  }
  return idx;
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const DC = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

/**
 * (ax,az) → (bx,bz) 경로. 반환: 웨이포인트 [x0,z0,x1,z1,...] (출발점 제외, 마지막은 도착점).
 * 경로가 없으면 null.
 */
export function findPath(ax: number, az: number, bx: number, bz: number, cavalry: boolean): number[] | null {
  ensureCosts();
  const cost = cavalry ? costCav : costFoot;
  const s = cellIndex(ax, az);
  const goal = nearestPassable(cellIndex(bx, bz), cost);
  if (s === goal) return [bx, bz];
  curStamp++;
  heapN = 0;
  const gx = goal % GRID;
  const gz = (goal / GRID) | 0;
  // 휴리스틱: 가장 싼 지형(도로) 비용 기준 → 허용적
  const hk = CONFIG.pathfind.heuristic;
  const h = (i: number) => {
    const dx = Math.abs((i % GRID) - gx);
    const dz = Math.abs(((i / GRID) | 0) - gz);
    return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * hk;
  };
  stamp[s] = curStamp;
  gScore[s] = 0;
  came[s] = -1;
  closed[s] = 0;
  push(s, h(s));
  let found = false;
  let expanded = 0;
  const maxNodes = CONFIG.pathfind.maxNodes;
  while (heapN > 0) {
    const cur = pop();
    if (stamp[cur] === curStamp && closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) {
      found = true;
      break;
    }
    if (++expanded > maxNodes) break;
    const cx = cur % GRID;
    const cz = (cur / GRID) | 0;
    const g0 = gScore[cur];
    for (let k = 0; k < 8; k++) {
      const x = cx + DX[k];
      const z = cz + DZ[k];
      if (x < 0 || z < 0 || x >= GRID || z >= GRID) continue;
      const j = z * GRID + x;
      const c = cost[j];
      if (c === Infinity) continue;
      // 대각선은 양옆 칸이 막혀 있으면 못 감 (모서리 끼기 방지)
      if (k >= 4 && (cost[cz * GRID + x] === Infinity || cost[z * GRID + cx] === Infinity)) continue;
      const ng = g0 + DC[k] * c;
      if (stamp[j] !== curStamp) {
        stamp[j] = curStamp;
        closed[j] = 0;
        gScore[j] = Infinity;
      }
      if (closed[j] || ng >= gScore[j]) continue;
      gScore[j] = ng;
      came[j] = cur;
      push(j, ng + h(j));
    }
  }
  if (!found) return null;
  // 칸 경로 → 시야 기준 단순화
  const cells: number[] = [];
  for (let i = goal; i !== -1; i = came[i]) cells.push(i);
  cells.reverse();
  const pts: number[] = [];
  let anchor = 0;
  let ax0 = ax;
  let az0 = az;
  while (anchor < cells.length - 1) {
    // anchor 에서 직선으로 갈 수 있는 가장 먼 칸 (그 사이 A* 경로보다 비싼 칸을 지나지 않게)
    let best = anchor + 1;
    let segMax = cost[cells[anchor + 1]];
    for (let j = anchor + 2; j < cells.length; j++) {
      segMax = Math.max(segMax, cost[cells[j - 1]]);
      const jx = cellCenterX(cells[j]);
      const jz = cellCenterZ(cells[j]);
      if (lineMaxCost(ax0, az0, jx, jz, cost) <= segMax * 1.02 + 1e-3) best = j;
      else if (j - best > 6) break;
    }
    anchor = best;
    ax0 = cellCenterX(cells[anchor]);
    az0 = cellCenterZ(cells[anchor]);
    if (anchor < cells.length - 1) pts.push(ax0, az0);
  }
  // 도착점: 지나갈 수 있으면 원래 지점, 아니면 가장 가까운 통과 칸
  if (cost[cellIndex(bx, bz)] !== Infinity) pts.push(bx, bz);
  else pts.push(cellCenterX(goal), cellCenterZ(goal));
  return pts;
}
