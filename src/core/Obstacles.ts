/**
 * 지형지물 (바위·나무) 데이터. 메시(MapBuilder)와 충돌 판정이 모두 이 데이터에서 나온다.
 *
 *  - 작은 바위 (높이 < CONFIG.obstacles.smallMaxHeight): 밟고 넘어감. groundHeight 에 바위 높이가 더해짐
 *  - 큰 바위: 원형 충돌체. 아무도 통과 못 함, 경로탐색에서 이동 불가 칸, 화살을 막음
 *  - 나무: 줄기를 작은 원형 충돌체로 (병사는 나무 사이로 비켜 지나감, 화살도 줄기에 막힘)
 */
import { CONFIG } from './config';
import { bridges, CELL, cellCenterX, cellCenterZ, cellType, currentMap, getHeight, GRID, MAP_HALF, streams, terrainAt, terrainVersion, TT } from './Terrain';

export type ObstacleKind = 'small' | 'large' | 'tree';

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  z: number;
  /** 충돌 반경 (바위: 바닥 둘레, 나무: 줄기) */
  r: number;
  /** 지면 위 높이 (바위 꼭대기 / 나무 키) */
  h: number;
  /** 바닥 지면 높이 */
  ground: number;
  /** 메시용: 회전·축별 크기·색 */
  rotX: number;
  rotY: number;
  rotZ: number;
  sx: number;
  sy: number;
  sz: number;
  shade: number;
  /** 메시 없이 충돌만 (농가 벽을 원 여러 개로 덮음 — 집 메시는 MapBuilder 가 따로 그림) */
  hidden?: boolean;
}

/** 시드 난수 (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- 공간 격자 (4m) ---
const GC = 4;
const GN = Math.ceil((MAP_HALF * 2) / GC);
let list: Obstacle[] = [];
let grid: number[][] = [];
/** 경로탐색용: 큰 바위가 차지하는 지형 칸 */
let pathBlocked = new Uint8Array(GRID * GRID);
let builtVersion = -1;

function gIndex(x: number, z: number) {
  let gx = Math.floor((x + MAP_HALF) / GC);
  let gz = Math.floor((z + MAP_HALF) / GC);
  gx = gx < 0 ? 0 : gx >= GN ? GN - 1 : gx;
  gz = gz < 0 ? 0 : gz >= GN ? GN - 1 : gz;
  return gz * GN + gx;
}

function nearFord(x: number, z: number) {
  for (const s of streams()) for (const f of s.def.fords) if (Math.hypot(x - f.x, z - f.z) < f.r) return true;
  return false;
}

/** 지형이 바뀌었으면 다시 생성 */
function ensure() {
  if (builtVersion === terrainVersion) return;
  builtVersion = terrainVersion;
  const oc = CONFIG.obstacles;
  const def = currentMap();
  const rand = rng(def.seed * 7919 + 1234);
  list = [];

  // 바위: 바위지대 칸(작은·큰 바위 섞임), 모래(자갈), 여울(징검돌)
  for (let i = 0; i < GRID * GRID; i++) {
    const t = cellType(i);
    const x0 = cellCenterX(i);
    const z0 = cellCenterZ(i);
    const p = t === TT.Rock ? CONFIG.obstacles.rockDensity : t === TT.Sand ? 0.05 : t === TT.Ford && nearFord(x0, z0) ? 0.5 : 0;
    if (!p || rand() > p) continue;
    const big = t === TT.Rock && rand() < oc.bigChance;
    const s = big ? 1.4 + rand() * 0.9 : t === TT.Rock ? 0.25 + rand() * 0.55 : 0.15 + rand() * 0.2;
    const x = x0 + (rand() - 0.5) * CELL;
    const z = z0 + (rand() - 0.5) * CELL;
    const sx = s * (0.9 + rand() * 0.5);
    const sy = s * (0.55 + rand() * 0.35);
    const sz = s * (0.9 + rand() * 0.4);
    // 메시: 반지름 1 십이면체를 (sx,sy,sz)로 늘리고 중심을 지면 + sy*0.35 에 둠 → 꼭대기 = sy*1.35
    const h = sy * 1.35;
    list.push({
      kind: h < oc.smallMaxHeight ? 'small' : 'large',
      x,
      z,
      // 바닥 둘레: 지면 높이에서 자른 타원의 평균 반경 (살짝 작게 → 모서리에 걸려 보이지 않게)
      // 큰 바위는 긴 축 기준(늘어난 쪽으로도 파고들지 않게), 작은 바위는 평균 (밟는 둥근 언덕)
      r: (h < oc.smallMaxHeight ? ((sx + sz) / 2) * 0.94 : Math.max(sx, sz) * 0.88) * oc.rockRadiusMul,
      h,
      ground: getHeight(x, z),
      rotX: (rand() - 0.5) * 0.6,
      rotY: rand() * Math.PI * 2,
      rotZ: (rand() - 0.5) * 0.6,
      sx,
      sy,
      sz,
      shade: rand(),
    });
  }

  // 나무: 숲 칸 + 전장 밖에 흩어 심은 나무
  for (let i = 0; i < GRID * GRID; i++) {
    if (cellType(i) !== TT.Forest || rand() > 0.2) continue;
    const x = cellCenterX(i) + (rand() - 0.5) * CELL;
    const z = cellCenterZ(i) + (rand() - 0.5) * CELL;
    addTree(x, z, 0.75 + rand() * 0.6, rand);
  }
  let guard = 0;
  let scattered = 0;
  while (scattered < def.scatterTrees && guard++ < 5000) {
    const x = (rand() * 2 - 1) * (MAP_HALF - 10);
    const z = (rand() * 2 - 1) * (MAP_HALF - 10);
    if (Math.hypot(x, z) < def.flatRadius * 1.4 || terrainAt(x, z) !== TT.Grass) continue;
    addTree(x, z, 0.8 + rand() * 0.7, rand);
    scattered++;
  }

  // 농가: 벽 바닥을 원 여러 개로 덮은 큰 장애물 (메시는 따로)
  for (const hd of def.houses ?? []) {
    const r = hd.d / 2;
    const n = Math.max(1, Math.round(hd.w / r) - 1);
    const c = Math.cos(hd.rot ?? 0);
    const sn = Math.sin(hd.rot ?? 0);
    for (let k = 0; k < n; k++) {
      const lx = n === 1 ? 0 : -hd.w / 2 + r + ((hd.w - 2 * r) * k) / (n - 1);
      // 로컬 X (폭 방향) → 월드: rot 만큼 Y 회전
      const x = hd.x + lx * c;
      const z = hd.z - lx * sn;
      list.push({ kind: 'large', x, z, r: r * 1.02, h: 3.5, ground: getHeight(x, z), rotX: 0, rotY: 0, rotZ: 0, sx: 1, sy: 1, sz: 1, shade: 0, hidden: true });
    }
  }

  // 격자 등록 (원을 덮는 칸 모두)
  grid = Array.from({ length: GN * GN }, () => []);
  list.forEach((o, k) => {
    const r = o.r + 0.5;
    const gx0 = Math.max(0, Math.floor((o.x - r + MAP_HALF) / GC));
    const gx1 = Math.min(GN - 1, Math.floor((o.x + r + MAP_HALF) / GC));
    const gz0 = Math.max(0, Math.floor((o.z - r + MAP_HALF) / GC));
    const gz1 = Math.min(GN - 1, Math.floor((o.z + r + MAP_HALF) / GC));
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) grid[gz * GN + gx].push(k);
  });
  // 경로탐색: 칸 중심이 큰 바위(+여유) 안이면 이동 불가
  pathBlocked = new Uint8Array(GRID * GRID);
  for (const o of list) {
    if (o.kind !== 'large') continue;
    const rr = o.r + oc.pathMargin;
    const cx0 = Math.max(0, Math.floor((o.x - rr + MAP_HALF) / CELL));
    const cx1 = Math.min(GRID - 1, Math.floor((o.x + rr + MAP_HALF) / CELL));
    const cz0 = Math.max(0, Math.floor((o.z - rr + MAP_HALF) / CELL));
    const cz1 = Math.min(GRID - 1, Math.floor((o.z + rr + MAP_HALF) / CELL));
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const idx = cz * GRID + cx;
        if (Math.hypot(cellCenterX(idx) - o.x, cellCenterZ(idx) - o.z) < rr) pathBlocked[idx] = 1;
      }
    }
  }
}

function addTree(x: number, z: number, s: number, rand: () => number) {
  list.push({
    kind: 'tree',
    x,
    z,
    r: 0.3 * s * CONFIG.obstacles.treeRadiusMul,
    h: 3.2 * s,
    ground: getHeight(x, z),
    rotX: 0,
    rotY: rand() * Math.PI * 2,
    rotZ: 0,
    sx: s,
    sy: s * (0.9 + rand() * 0.3),
    sz: s,
    shade: rand(),
  });
}

export function obstacles(): readonly Obstacle[] {
  ensure();
  return list;
}

/** 경로탐색: 큰 바위가 차지한 칸 */
export function obstacleBlocksCell(idx: number): boolean {
  ensure();
  return pathBlocked[idx] === 1;
}

/** 작은 바위 위 높이 (둥근 언덕 모양: 가운데 h, 가장자리 0) */
export function smallRockHeight(x: number, z: number): number {
  ensure();
  let best = 0;
  for (const k of grid[gIndex(x, z)]) {
    const o = list[k];
    if (o.kind !== 'small') continue;
    const d2 = ((x - o.x) ** 2 + (z - o.z) ** 2) / (o.r * o.r);
    if (d2 >= 1) continue;
    const h = o.h * (1 - d2) * (1 - d2 * 0.3);
    if (h > best) best = h;
  }
  return best;
}

/** 병사·말이 딛는 높이: 지형 + 작은 바위 */
export function groundHeight(x: number, z: number): number {
  return getHeight(x, z) + smallRockHeight(x, z);
}

/** 충돌 결과 (밀려난 방향 = 바위 바깥 법선) */
export const hitInfo = { hit: false, nx: 0, nz: 0, depth: 0, kind: 'large' as ObstacleKind };

/**
 * 반경 r 원을 큰 바위·나무 밖으로 밀어냄 (표면을 따라 미끄러짐). 위치를 고쳐 out 에 넣고,
 * 부딪혔으면 hitInfo 에 가장 깊이 파고든 충돌체 법선을 남김.
 */
export function resolveCircle(x: number, z: number, r: number, out: { x: number; z: number }): boolean {
  ensure();
  hitInfo.hit = false;
  hitInfo.depth = 0;
  for (let iter = 0; iter < 2; iter++) {
    let moved = false;
    for (const k of grid[gIndex(x, z)]) {
      const o = list[k];
      if (o.kind === 'small') continue;
      const dx = x - o.x;
      const dz = z - o.z;
      const rr = o.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1e-3;
      const nx = d2 > 1e-6 ? dx / d : 1;
      const nz = d2 > 1e-6 ? dz / d : 0;
      const pen = rr - d;
      x = o.x + nx * rr;
      z = o.z + nz * rr;
      moved = true;
      if (pen > hitInfo.depth) {
        hitInfo.hit = true;
        hitInfo.depth = pen;
        hitInfo.nx = nx;
        hitInfo.nz = nz;
        hitInfo.kind = o.kind;
      }
    }
    if (!moved) break;
  }
  // 다리 난간: 다리 구간 안에서는 상판 폭 밖으로 못 나감 (옆으로 미끄러짐)
  for (const b of bridges()) {
    const dx = x - b.x;
    const dz = z - b.z;
    const lz = dx * b.ax + dz * b.az;
    if (Math.abs(lz) > b.hl - 0.3) continue;
    const lx = dx * b.az - dz * b.ax;
    const lim = b.hw - r;
    if (Math.abs(lx) <= lim || Math.abs(lx) > b.hw + 3) continue;
    const sgn = lx > 0 ? 1 : -1;
    const pen = Math.abs(lx) - lim;
    const nlx = sgn * lim;
    x = b.x + nlx * b.az + lz * b.ax;
    z = b.z - nlx * b.ax + lz * b.az;
    if (pen > hitInfo.depth) {
      hitInfo.hit = true;
      hitInfo.depth = pen;
      // 바깥 법선 = 다리 안쪽 방향
      hitInfo.nx = -sgn * b.az;
      hitInfo.nz = sgn * b.ax;
      hitInfo.kind = 'tree';
    }
  }
  out.x = x;
  out.z = z;
  return hitInfo.hit;
}

/** (x,z) 반경 r 이 큰 바위·나무와 겹치는가 */
export function blockedAt(x: number, z: number, r: number): boolean {
  ensure();
  for (const k of grid[gIndex(x, z)]) {
    const o = list[k];
    if (o.kind === 'small') continue;
    if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + r) ** 2) return true;
  }
  return false;
}

/** 가장 가까운 빈자리 (나선형 탐색). 없으면 원래 자리 */
export function nearestFree(x: number, z: number, r: number, out: { x: number; z: number }): void {
  out.x = x;
  out.z = z;
  if (!blockedAt(x, z, r)) return;
  for (let rad = 0.6; rad < 8; rad += 0.5) {
    const n = Math.max(8, Math.round(rad * 6));
    const a0 = Math.atan2(x, z); // 매번 같은 방향부터 시작하지 않도록
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      const px = x + Math.sin(a) * rad;
      const pz = z + Math.cos(a) * rad;
      if (!blockedAt(px, pz, r)) {
        out.x = px;
        out.z = pz;
        return;
      }
    }
  }
}

/** 회피 조향 결과 (단위 벡터 쪽으로 보정된 이동 방향) */
export const steerOut = { x: 0, z: 0 };

/**
 * 근거리 회피: 진행 방향 (dx,dz) 앞 look m 안에 큰 바위·나무가 있으면 옆으로 비켜 가는 방향을 steerOut 에.
 * 앞이 비었으면 false.
 */
export function avoidSteer(x: number, z: number, dx: number, dz: number, r: number, look: number): boolean {
  ensure();
  const l = Math.hypot(dx, dz);
  if (l < 1e-4) return false;
  const fx = dx / l;
  const fz = dz / l;
  let best: Obstacle | null = null;
  let bestT = Infinity;
  let bestSide = 0;
  // 앞쪽 몇 지점의 격자 칸만 확인
  for (let s = 0; s <= look + GC * 0.5; s += GC * 0.5) {
    for (const k of grid[gIndex(x + fx * s, z + fz * s)]) {
      const o = list[k];
      if (o.kind === 'small') continue;
      const ox = o.x - x;
      const oz = o.z - z;
      const t = ox * fx + oz * fz; // 진행 방향 거리
      if (t <= 0 || t > look + o.r) continue;
      const side = ox * fz - oz * fx; // 옆 거리 (+ = 오른쪽)
      const clear = o.r + r + 0.15;
      if (Math.abs(side) >= clear) continue;
      if (t < bestT) {
        bestT = t;
        best = o;
        bestSide = side;
      }
    }
  }
  if (!best) return false;
  // 바위 중심 반대쪽 옆으로 (가까울수록 강하게)
  const clear = best.r + r + 0.15;
  const w = Math.min(1.6, (1 - Math.abs(bestSide) / clear) * (1.2 + look / Math.max(0.3, bestT - best.r)) * 0.5);
  const sgn = bestSide >= 0 ? -1 : 1; // 바위가 오른쪽이면 왼쪽으로
  // 오른쪽 벡터 = (fz, -fx)
  let sx = fx + fz * sgn * w;
  let sz = fz - fx * sgn * w;
  const sl = Math.hypot(sx, sz) || 1;
  sx /= sl;
  sz /= sl;
  steerOut.x = sx;
  steerOut.z = sz;
  return true;
}

/** 화살 등: 선분 (x0,y0,z0)→(x1,y1,z1) 이 큰 바위·나무 줄기에 맞는가 (원기둥 근사) */
export function segmentBlocked(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  ensure();
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    const y = y0 + (y1 - y0) * t;
    for (const k of grid[gIndex(x, z)]) {
      const o = list[k];
      if (o.kind === 'small') continue;
      const rr = o.kind === 'tree' ? o.r : o.r * 0.85;
      if ((x - o.x) ** 2 + (z - o.z) ** 2 >= rr * rr) continue;
      if (y < o.ground + o.h) return true;
    }
  }
  return false;
}
