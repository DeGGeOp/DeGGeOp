/**
 * 맵 정의 (데이터). Terrain.ts 가 이걸로 높이맵과 지형 타입 그리드를 굽는다.
 * 좌표는 월드 (x, z) m. 아군 배치 구역은 남쪽(z < 0), 적은 북쪽(z > 0).
 */

/** 타원 영역 (가장자리는 노이즈로 들쭉날쭉) */
export interface Blob {
  x: number;
  z: number;
  rx: number;
  rz: number;
  /** 회전 (라디안) */
  rot?: number;
}

export interface StreamDef {
  /** 제어점 (부드럽게 보간됨) */
  pts: [number, number][];
  /** 물길 폭 (m) */
  width: number;
  /** 깊이 (m): 일반 / 여울 */
  depth: number;
  /** 수면 높이: 바닥에서 (m, 기본 0.38 — 깊은 강은 크게) */
  level?: number;
  fordDepth: number;
  /** 둑 폭 (m): 일반(가파름) / 여울(완만) */
  bank: number;
  fordBank: number;
  /** 여울 위치와 반경 */
  fords: { x: number; z: number; r: number }[];
}

export interface RoadDef {
  pts: [number, number][];
  width: number;
}

/** 나무 다리: 중심 (x, z), 길이 방향 rot (0 = +Z 방향으로 놓임), 폭·길이 (m) */
export interface BridgeDef {
  x: number;
  z: number;
  length: number;
  width: number;
  rot?: number;
}

/** 농가 (벽 + 초가지붕). 중심 (x, z), 폭 w(긴 쪽, 로컬 X)·깊이 d, rot = Y 회전 (라디안). 병사·화살이 통과 못 함 */
export interface HouseDef {
  x: number;
  z: number;
  w: number;
  d: number;
  rot?: number;
}

/** 나무 울타리 (장식, 통과 가능): 꺾은선 */
export interface FenceDef {
  pts: [number, number][];
}

export interface MapDef {
  name: string;
  seed: number;
  /** 완만한 언덕 (x, z, 반경, 높이) */
  hills: [number, number, number, number][];
  /** 이 반경 안은 기본 기복을 줄여 평평하게 (전장) */
  flatRadius: number;
  /** 기본 잔기복 배율 (기본 1, 전술 교본 평지는 작게) */
  relief?: number;
  forests: Blob[];
  marshes: Blob[];
  rocks: Blob[];
  sands: Blob[];
  streams: StreamDef[];
  roads: RoadDef[];
  /** 나무 다리 (강 위로 걸어서 건넘, 난간 밖으로는 못 나감) */
  bridges?: BridgeDef[];
  /** 농가 (충돌 있음) */
  houses?: HouseDef[];
  /** 울타리 (장식) */
  fences?: FenceDef[];
  /** 밀밭 (장식: 이삭이 자란 땅, 통과 가능) */
  fields?: Blob[];
  /** 지형과 상관없이 흩어 심는 나무 수 (전장 밖) */
  scatterTrees: number;
  /** AI 가 차지하려는 요충지 (고지) */
  keyPoints: { x: number; z: number; r: number }[];
}

/** 1장 · 국경의 들판 */
export const MAP_BORDER_FIELD: MapDef = {
  name: '국경의 들판',
  seed: 1,
  hills: [
    // 중앙 언덕 (고지 쟁탈 포인트)
    [0, 4, 30, 7.5],
    // 바깥 기복
    [-110, 110, 45, 9],
    [140, -120, 40, 8],
    [20, -140, 30, 5],
    [-150, -60, 40, 6],
  ],
  flatRadius: 60,
  forests: [
    { x: -88, z: 5, rx: 28, rz: 52, rot: 0.15 },
    { x: -125, z: 70, rx: 25, rz: 22 },
    { x: 150, z: 120, rx: 30, rz: 25 },
  ],
  marshes: [{ x: 66, z: 14, rx: 20, rz: 15, rot: -0.3 }],
  rocks: [
    { x: 38, z: -24, rx: 9, rz: 6, rot: 0.6 },
    { x: -62, z: -104, rx: 14, rz: 10 },
  ],
  sands: [{ x: 128, z: 24, rx: 12, rz: 18 }],
  streams: [
    {
      pts: [
        [104, -215],
        [100, -150],
        [112, -95],
        [104, -50],
        [92, -5],
        [90, 35],
        [100, 80],
        [94, 140],
        [106, 215],
      ],
      width: 6,
      depth: 1.5,
      fordDepth: 0.55,
      bank: 2.5,
      fordBank: 10,
      fords: [
        { x: 106, z: -60, r: 9 },
        { x: 98, z: 72, r: 8 },
      ],
    },
  ],
  roads: [
    // 양 진영 배치 구역을 잇는 길: 언덕 서쪽으로 돌아감
    {
      pts: [
        [-4, -215],
        [-8, -110],
        [-18, -62],
        [-36, -18],
        [-34, 26],
        [-16, 68],
        [-6, 120],
        [2, 215],
      ],
      width: 5,
    },
    // 동쪽 갈림길 → 남쪽 여울
    {
      pts: [
        [-18, -62],
        [40, -66],
        [106, -60],
        [160, -46],
        [215, -40],
      ],
      width: 4,
    },
  ],
  scatterTrees: 50,
  keyPoints: [{ x: 0, z: 4, r: 14 }],
};
