/**
 * 지형: 높이맵(1m 격자, 쌍선형 보간) + 지형 타입 그리드(CONFIG.terrain.cell, 기본 2m).
 * 렌더링(render/)과 유닛 이동(units/)·투사체·시체 모두 getHeight 를 기준으로 지면 높이를 얻는다.
 * 맵 정의(MapDef)에서 결정적으로 생성 → 같은 맵이면 항상 같은 지형.
 */
import { CONFIG, TerrainTypeConfig } from './config';
import { MAP_BORDER_FIELD, MapDef, StreamDef } from './MapDef';

export const MAP_SIZE = 400; // 한 변 길이 (m)
export const MAP_HALF = MAP_SIZE / 2;

/** 지형 타입 (그리드 값) */
export const TT = {
  Grass: 0,
  Road: 1,
  Forest: 2,
  Mud: 3,
  Ford: 4,
  Rock: 5,
  Sand: 6,
  Bridge: 7,
} as const;
export const TERRAIN_KEYS = ['grass', 'road', 'forest', 'mud', 'ford', 'rock', 'sand', 'bridge'] as const;
export type TerrainKey = (typeof TERRAIN_KEYS)[number];
export const TERRAIN_COUNT = TERRAIN_KEYS.length;

export function terrainInfo(t: number): TerrainTypeConfig {
  return CONFIG.terrain.types[TERRAIN_KEYS[t] ?? 'grass'];
}

// ---------------------------------------------------------------------------
// 노이즈
// ---------------------------------------------------------------------------

/** 정수 격자 좌표 → [0,1) 의사난수 */
export function hash2(ix: number, iz: number, seed: number): number {
  let h = ix * 374761393 + iz * 668265263 + seed * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 2D value noise, 결과 범위 [-1, 1] */
export function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return (top + (bot - top) * fz) * 2 - 1;
}

const sstep = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------
// 폴리라인 (개울·도로)
// ---------------------------------------------------------------------------

/** Catmull-Rom 으로 제어점을 step(m) 간격 정도로 촘촘하게 */
function resample(pts: [number, number][], step = 3): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      for (let c = 0; c < 2; c++) {
        out.push(
          0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3),
        );
      }
    }
  }
  const last = pts[pts.length - 1];
  out.push(last[0], last[1]);
  return out;
}

interface Line {
  p: number[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function makeLine(pts: [number, number][]): Line {
  const p = resample(pts);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    minX = Math.min(minX, p[i]);
    maxX = Math.max(maxX, p[i]);
    minZ = Math.min(minZ, p[i + 1]);
    maxZ = Math.max(maxZ, p[i + 1]);
  }
  return { p, minX, maxX, minZ, maxZ };
}

/** 점과 폴리라인 사이 거리 (max 보다 멀면 대충 Infinity) */
function lineDist(l: Line, x: number, z: number, max: number): number {
  if (x < l.minX - max || x > l.maxX + max || z < l.minZ - max || z > l.maxZ + max) return Infinity;
  const p = l.p;
  let best = Infinity;
  for (let i = 0; i < p.length - 2; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    const d2 = ex * ex + ez * ez;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

// ---------------------------------------------------------------------------
// 생성
// ---------------------------------------------------------------------------

/** 높이맵 격자 (1m) */
const HSTEP = 1;
const HN = MAP_SIZE / HSTEP + 1;
let heights = new Float32Array(HN * HN);

/** 지형 타입 격자 */
export const CELL = CONFIG.terrain.cell;
export const GRID = Math.round(MAP_SIZE / CELL);
let types = new Uint8Array(GRID * GRID);
/** 칸 경사 (높이/거리, 최대 경사 방향) */
let slopes = new Float32Array(GRID * GRID);
/** 칸 높이 기울기 (dh/dx, dh/dz) */
let gradX = new Float32Array(GRID * GRID);
let gradZ = new Float32Array(GRID * GRID);
let blocked = new Uint8Array(GRID * GRID);
/** 지형이 바뀔 때마다 증가 (경로탐색 비용표 캐시 무효화용) */
export let terrainVersion = 0;

let current: MapDef = MAP_BORDER_FIELD;
/** 렌더용: 개울 중심선(촘촘)과 정의 */
export interface StreamInfo {
  def: StreamDef;
  line: number[];
}
let streamInfos: StreamInfo[] = [];

/** 다리 (판정용: 중심·방향·반폭·반길이·상판 높이) */
export interface BridgeInfo {
  x: number;
  z: number;
  /** 길이 방향 단위 벡터 */
  ax: number;
  az: number;
  hw: number;
  hl: number;
  deck: number;
}
let bridgeInfos: BridgeInfo[] = [];
export function bridges(): BridgeInfo[] {
  return bridgeInfos;
}
/** (x,z) 의 다리 좌표계 (lx: 폭 방향, lz: 길이 방향) */
export function bridgeLocal(b: BridgeInfo, x: number, z: number) {
  const dx = x - b.x;
  const dz = z - b.z;
  return { lx: dx * b.az - dz * b.ax, lz: dx * b.ax + dz * b.az };
}

/** 타원 영역 소속도 (<1 이면 안쪽), 가장자리는 노이즈로 흔듦 */
function blobDist(b: { x: number; z: number; rx: number; rz: number; rot?: number }, x: number, z: number, seed: number): number {
  const c = Math.cos(b.rot ?? 0);
  const s = Math.sin(b.rot ?? 0);
  const dx = x - b.x;
  const dz = z - b.z;
  const u = (dx * c - dz * s) / b.rx;
  const v = (dx * s + dz * c) / b.rz;
  return Math.sqrt(u * u + v * v) + valueNoise(x * 0.08, z * 0.08, seed) * 0.18 + valueNoise(x * 0.25, z * 0.25, seed + 1) * 0.06;
}

/** 기본 기복 + 언덕 (개울·습지 가공 전) */
function baseHeight(def: MapDef, x: number, z: number): number {
  let h = valueNoise(x * 0.012, z * 0.012, 1) * 2.2;
  h += valueNoise(x * 0.035, z * 0.035, 2) * 0.6;
  h += valueNoise(x * 0.09, z * 0.09, 3) * 0.12;
  const dc = Math.sqrt(x * x + z * z);
  h *= def.relief ?? 1;
  h *= 0.35 + 0.65 * Math.min(1, Math.max(0, (dc - def.flatRadius * 0.4) / def.flatRadius));
  for (const [hx, hz, r, hh] of def.hills) {
    const dx = x - hx;
    const dz = z - hz;
    h += hh * Math.exp(-(dx * dx + dz * dz) / (r * r));
  }
  return h;
}

/** 개울: 거리 → (깎을 깊이, 여울 정도) */
function streamCarve(si: { def: StreamDef; l: Line }, x: number, z: number): { cut: number; ford: number; d: number } {
  const s = si.def;
  const maxB = s.width / 2 + Math.max(s.bank, s.fordBank) + 1;
  const d = lineDist(si.l, x, z, maxB);
  if (d === Infinity || d > maxB) return { cut: 0, ford: 0, d };
  let ford = 0;
  for (const f of s.fords) ford = Math.max(ford, sstep(Math.hypot(x - f.x, z - f.z), f.r * 1.6, f.r * 0.6));
  const depth = s.depth + (s.fordDepth - s.depth) * ford;
  const bank = s.bank + (s.fordBank - s.bank) * ford;
  const hw = s.width / 2;
  const k = d <= hw ? 1 : 1 - sstep(d, hw, hw + bank);
  return { cut: depth * k, ford, d };
}

/** 맵을 굽는다 (높이맵 + 타입 + 경사) */
export function generateTerrain(def: MapDef) {
  current = def;
  heights = new Float32Array(HN * HN);
  types = new Uint8Array(GRID * GRID);
  slopes = new Float32Array(GRID * GRID);
  gradX = new Float32Array(GRID * GRID);
  gradZ = new Float32Array(GRID * GRID);
  blocked = new Uint8Array(GRID * GRID);
  bridgeInfos = [];
  terrainVersion++;
  const strs = def.streams.map((s) => ({ def: s, l: makeLine(s.pts) }));
  const roads = def.roads.map((r) => ({ def: r, l: makeLine(r.pts) }));
  streamInfos = strs.map((s) => ({ def: s.def, line: s.l.p }));
  const seed = def.seed * 17;

  // 높이
  for (let iz = 0; iz < HN; iz++) {
    for (let ix = 0; ix < HN; ix++) {
      const x = -MAP_HALF + ix * HSTEP;
      const z = -MAP_HALF + iz * HSTEP;
      let h = baseHeight(def, x, z);
      // 습지: 낮고 평평하게
      for (const m of def.marshes) {
        const w = 1 - sstep(blobDist(m, x, z, seed + 3), 0.75, 1.25);
        if (w > 0) h = h * (1 - 0.8 * w) - 0.35 * w;
      }
      // 도로: 잔기복을 줄여 살짝 다진 길
      for (const r of roads) {
        const d = lineDist(r.l, x, z, r.def.width + 2);
        if (d < r.def.width + 2) h -= 0.06 * (1 - sstep(d, r.def.width * 0.4, r.def.width + 2));
      }
      // 개울
      for (const s of strs) {
        const c = streamCarve(s, x, z);
        h -= c.cut;
      }
      heights[iz * HN + ix] = h;
    }
  }

  // 다리: 상판 높이 = 양끝 지면 중 높은 쪽 + 0.3
  bridgeInfos = (def.bridges ?? []).map((b) => {
    const ax = Math.sin(b.rot ?? 0);
    const az = Math.cos(b.rot ?? 0);
    const hl = b.length / 2;
    const deck = Math.max(rawHeight(b.x + ax * hl, b.z + az * hl), rawHeight(b.x - ax * hl, b.z - az * hl)) + 0.3;
    return { x: b.x, z: b.z, ax, az, hw: b.width / 2, hl, deck };
  });

  // 타입: 우선순위 다리 > 여울 > 도로 > 습지 > 바위 > 숲 > 모래 > 평지
  for (let cz = 0; cz < GRID; cz++) {
    for (let cx = 0; cx < GRID; cx++) {
      const x = -MAP_HALF + (cx + 0.5) * CELL;
      const z = -MAP_HALF + (cz + 0.5) * CELL;
      let t: number = TT.Grass;
      let inStream = false;
      let nearStream = false;
      for (const s of strs) {
        const c = streamCarve(s, x, z);
        if (c.d <= s.def.width / 2 + 0.6) {
          inStream = true;
          // 여울이 아닌 물길은 깊어서 건널 수 없음
          if (c.ford < 0.35) blocked[cz * GRID + cx] = 1;
        }
        else if (c.d <= s.def.width / 2 + 2.5 + c.ford * 3) nearStream = true;
      }
      let onRoad = false;
      for (const r of roads) if (lineDist(r.l, x, z, r.def.width) <= r.def.width / 2) onRoad = true;
      // 다리 상판 아래 칸: 물 위라도 걸어서 지나감
      let onBridge = false;
      for (const b of bridgeInfos) {
        const l = bridgeLocal(b, x, z);
        if (Math.abs(l.lx) <= b.hw + 0.6 && Math.abs(l.lz) <= b.hl) onBridge = true;
      }
      if (onBridge) {
        t = TT.Bridge;
        blocked[cz * GRID + cx] = 0;
      } else if (inStream) t = TT.Ford;
      else if (onRoad) t = TT.Road;
      else if (def.marshes.some((m) => blobDist(m, x, z, seed + 3) < 1)) t = TT.Mud;
      else if (def.rocks.some((m) => blobDist(m, x, z, seed + 5) < 1)) t = TT.Rock;
      else if (def.forests.some((m) => blobDist(m, x, z, seed + 7) < 1)) t = TT.Forest;
      else if (nearStream || def.sands.some((m) => blobDist(m, x, z, seed + 9) < 1)) t = TT.Sand;
      types[cz * GRID + cx] = t;
      // 경사: 칸 중심 기준 중앙 차분
      const e = CELL * 0.5;
      const gx = (getHeight(x + e, z) - getHeight(x - e, z)) / (2 * e);
      const gz = (getHeight(x, z + e) - getHeight(x, z - e)) / (2 * e);
      slopes[cz * GRID + cx] = Math.hypot(gx, gz);
      gradX[cz * GRID + cx] = gx;
      gradZ[cz * GRID + cx] = gz;
    }
  }
}

// ---------------------------------------------------------------------------
// 조회 (빠름: 격자 인덱스)
// ---------------------------------------------------------------------------

/** 월드 좌표 (x, z)의 지면 높이 — 다리 위면 상판 높이 */
export function getHeight(x: number, z: number): number {
  const h = rawHeight(x, z);
  for (let i = 0; i < bridgeInfos.length; i++) {
    const b = bridgeInfos[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const lx = dx * b.az - dz * b.ax;
    const lz = dx * b.ax + dz * b.az;
    if (Math.abs(lx) <= b.hw + 1 && Math.abs(lz) <= b.hl + 0.5) return Math.max(h, b.deck);
  }
  return h;
}

/** 지형 자체 높이 (다리 무시, 1m 높이맵 쌍선형 보간) — 지형·물 메시용 */
export function rawHeight(x: number, z: number): number {
  let gx = (x + MAP_HALF) / HSTEP;
  let gz = (z + MAP_HALF) / HSTEP;
  gx = gx < 0 ? 0 : gx > HN - 1.001 ? HN - 1.001 : gx;
  gz = gz < 0 ? 0 : gz > HN - 1.001 ? HN - 1.001 : gz;
  const ix = gx | 0;
  const iz = gz | 0;
  const fx = gx - ix;
  const fz = gz - iz;
  const i = iz * HN + ix;
  const a = heights[i];
  const b = heights[i + 1];
  const c = heights[i + HN];
  const d = heights[i + HN + 1];
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

/** 월드 좌표 → 지형 칸 인덱스 */
export function cellIndex(x: number, z: number): number {
  let cx = Math.floor((x + MAP_HALF) / CELL);
  let cz = Math.floor((z + MAP_HALF) / CELL);
  cx = cx < 0 ? 0 : cx >= GRID ? GRID - 1 : cx;
  cz = cz < 0 ? 0 : cz >= GRID ? GRID - 1 : cz;
  return cz * GRID + cx;
}

export function cellType(idx: number): number {
  return types[idx];
}

export function cellSlope(idx: number): number {
  return slopes[idx];
}

/** 칸 기울기: 방향 (dx, dz) 으로의 경사 (+ 오르막) */
export function cellSlopeAlong(idx: number, dx: number, dz: number): number {
  return gradX[idx] * dx + gradZ[idx] * dz;
}

/** 너무 가팔라서 지나갈 수 없는 칸 */
export function isImpassable(idx: number): boolean {
  return blocked[idx] === 1 || slopes[idx] >= CONFIG.terrain.slope.impassable;
}

/** 칸 중심 월드 좌표 */
export function cellCenterX(idx: number): number {
  return -MAP_HALF + ((idx % GRID) + 0.5) * CELL;
}
export function cellCenterZ(idx: number): number {
  return -MAP_HALF + (((idx / GRID) | 0) + 0.5) * CELL;
}

/** (x, z) 의 지형 타입 */
export function terrainAt(x: number, z: number): number {
  return types[cellIndex(x, z)];
}

/** (x, z) 의 경사 (높이/거리) */
export function slopeAt(x: number, z: number): number {
  return slopes[cellIndex(x, z)];
}

/** 방향 (dx, dz)(단위 벡터) 으로의 경사: + 오르막 / - 내리막 */
export function slopeAlong(x: number, z: number, dx: number, dz: number): number {
  const e = 1;
  return (getHeight(x + dx * e, z + dz * e) - getHeight(x - dx * e, z - dz * e)) / (2 * e);
}

/** 반경 안 지형 타입 비율을 out[타입] 에 누적 (칸 단위 샘플) */
export function terrainMix(x: number, z: number, r: number, out: Float32Array): Float32Array {
  out.fill(0);
  let n = 0;
  for (let dz = -r; dz <= r; dz += CELL) {
    for (let dx = -r; dx <= r; dx += CELL) {
      if (dx * dx + dz * dz > r * r) continue;
      out[terrainAt(x + dx, z + dz)]++;
      n++;
    }
  }
  if (n) for (let i = 0; i < out.length; i++) out[i] /= n;
  return out;
}

export function currentMap(): MapDef {
  return current;
}

export function streams(): StreamInfo[] {
  return streamInfos;
}

/** 지면 법선 (유한 차분) */
export function getNormal(x: number, z: number, out: { x: number; y: number; z: number }) {
  const e = 0.5;
  const hx = rawHeight(x + e, z) - rawHeight(x - e, z);
  const hz = rawHeight(x, z + e) - rawHeight(x, z - e);
  const nx = -hx;
  const ny = 2 * e;
  const nz = -hz;
  const len = Math.hypot(nx, ny, nz);
  out.x = nx / len;
  out.y = ny / len;
  out.z = nz / len;
  return out;
}

generateTerrain(MAP_BORDER_FIELD);
