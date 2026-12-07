/**
 * 지형 높이 함수. 렌더링(render/)과 유닛 이동(units/) 모두 이 함수를 기준으로
 * 지면 높이를 얻는다. 결정적(deterministic)이라 시드만 같으면 항상 같은 지형.
 */

export const MAP_SIZE = 400; // 한 변 길이 (m)
export const MAP_HALF = MAP_SIZE / 2;

/** 정수 격자 좌표 → [0,1) 의사난수 */
function hash2(ix: number, iz: number, seed: number): number {
  let h = ix * 374761393 + iz * 668265263 + seed * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 2D value noise, 결과 범위 [-1, 1] */
function valueNoise(x: number, z: number, seed: number): number {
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

/** 손으로 배치한 완만한 언덕 (x, z, 반경, 높이) */
const HILLS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-70, -40, 35, 7],
  [80, 50, 40, 6],
  [20, -110, 30, 5],
  [-110, 90, 45, 9],
  [130, -100, 40, 8],
];

/** 월드 좌표 (x, z)의 지면 높이 */
export function getHeight(x: number, z: number): number {
  // 넓게 퍼지는 저주파 기복
  let h = valueNoise(x * 0.012, z * 0.012, 1) * 2.2;
  h += valueNoise(x * 0.035, z * 0.035, 2) * 0.6;
  h += valueNoise(x * 0.09, z * 0.09, 3) * 0.12;

  for (const [hx, hz, r, hh] of HILLS) {
    const dx = x - hx;
    const dz = z - hz;
    h += hh * Math.exp(-(dx * dx + dz * dz) / (r * r));
  }

  // 중앙 전장은 조금 더 평평하게
  const dc = Math.sqrt(x * x + z * z);
  const flat = Math.min(1, Math.max(0, (dc - 25) / 60));
  return h * (0.35 + 0.65 * flat);
}

/** 지면 법선 (유한 차분) — 나중에 경사 판정/정렬용 */
export function getNormal(x: number, z: number, out: { x: number; y: number; z: number }) {
  const e = 0.5;
  const hx = getHeight(x + e, z) - getHeight(x - e, z);
  const hz = getHeight(x, z + e) - getHeight(x, z - e);
  const nx = -hx;
  const ny = 2 * e;
  const nz = -hz;
  const len = Math.hypot(nx, ny, nz);
  out.x = nx / len;
  out.y = ny / len;
  out.z = nz / len;
  return out;
}
