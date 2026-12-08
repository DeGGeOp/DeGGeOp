/**
 * 캠페인 맵 (에델 왕국 국경 지방). 아군은 남쪽(-Z), 적은 북쪽(+Z).
 */
import type { MapDef } from '../../core/MapDef';

function base(name: string, seed: number, extra: Partial<MapDef>): MapDef {
  return {
    name,
    seed,
    hills: [],
    flatRadius: 130,
    relief: 0.35,
    forests: [],
    marshes: [],
    rocks: [],
    sands: [],
    streams: [],
    roads: [],
    scatterTrees: 40,
    keyPoints: [],
    ...extra,
  };
}

/** 1. 국경 마을 외곽: 평지, 북쪽에 작은 마을(집 몇 채·울타리), 마을로 들어가는 흙길 */
export const MAP_VILLAGE_EDGE = base('국경 마을 외곽', 21, {
  hills: [
    [-120, 120, 45, 7],
    [130, -110, 40, 6],
  ],
  forests: [
    { x: -95, z: -20, rx: 20, rz: 30 },
    { x: 105, z: 60, rx: 22, rz: 18 },
  ],
  roads: [
    {
      pts: [
        [8, -215],
        [4, -60],
        [-2, 0],
        [2, 60],
        [-6, 110],
        [-10, 215],
      ],
      width: 4,
    },
  ],
  houses: [
    { x: -22, z: 78, w: 8, d: 5.5, rot: 0.1 },
    { x: 20, z: 84, w: 7, d: 5, rot: -0.2 },
    { x: -38, z: 96, w: 6.5, d: 5, rot: 0.4 },
    { x: 14, z: 104, w: 9, d: 6, rot: 0 },
    { x: 40, z: 70, w: 6, d: 4.5, rot: -0.5 },
  ],
  fences: [
    {
      pts: [
        [-50, 66],
        [-12, 62],
      ],
    },
    {
      pts: [
        [10, 64],
        [52, 58],
        [58, 76],
      ],
    },
    {
      pts: [
        [-60, 80],
        [-56, 110],
      ],
    },
  ],
  fields: [{ x: 60, z: 100, rx: 16, rz: 10, rot: 0.3 }],
});

/** 2. 밀밭: 가운데 넓은 밀밭 두 곳, 가장자리에 농가 */
export const MAP_WHEAT = base('밀밭', 22, {
  hills: [
    [-140, 40, 40, 6],
    [140, -60, 45, 7],
  ],
  forests: [{ x: 110, z: 110, rx: 25, rz: 20 }],
  roads: [
    {
      pts: [
        [-215, -10],
        [-80, -6],
        [0, 0],
        [80, 6],
        [215, 2],
      ],
      width: 3.5,
    },
  ],
  fields: [
    { x: -30, z: 14, rx: 34, rz: 28, rot: 0.05 },
    { x: 40, z: 22, rx: 26, rz: 30, rot: -0.1 },
    { x: -10, z: -48, rx: 30, rz: 12, rot: 0.02 },
    { x: -75, z: 55, rx: 20, rz: 14 },
  ],
  houses: [
    { x: -68, z: 20, w: 8, d: 5.5, rot: Math.PI / 2 },
    { x: 78, z: 60, w: 7, d: 5, rot: 0.3 },
    { x: 70, z: -36, w: 9, d: 6, rot: -0.15 },
    { x: -60, z: -70, w: 7, d: 5, rot: 0.2 },
  ],
  fences: [
    {
      pts: [
        [-64, 6],
        [-64, -14],
        [-40, -18],
      ],
    },
    {
      pts: [
        [62, 74],
        [92, 70],
      ],
    },
    {
      pts: [
        [58, -46],
        [86, -50],
        [88, -26],
      ],
    },
  ],
});

/** 3. 개울 다리: 동서로 흐르는 좁은 개울(건널 수 없음) + 가운데 나무다리, 남쪽 뒤로 성읍 */
export const CREEK_BRIDGE = { x: 0, z: 0, length: 16, width: 4.5 };
export const MAP_CREEK = base('개울 다리', 23, {
  relief: 0.3,
  flatRadius: 120,
  hills: [
    [-34, -26, 9, 1.6],
    [34, -26, 9, 1.6],
  ],
  streams: [
    {
      pts: [
        [-215, 4],
        [-120, -1],
        [-40, 1.5],
        [0, 0],
        [40, -1.5],
        [120, 1],
        [215, -3],
      ],
      width: 9,
      depth: 2.2,
      level: 1.6,
      fordDepth: 2.2,
      bank: 2.5,
      fordBank: 2.5,
      fords: [],
    },
  ],
  bridges: [CREEK_BRIDGE],
  forests: [
    { x: -80, z: 60, rx: 18, rz: 14 },
    { x: 85, z: 70, rx: 16, rz: 13 },
    { x: -85, z: -55, rx: 14, rz: 12 },
  ],
  roads: [
    {
      pts: [
        [0, 215],
        [0, 30],
        [0, -30],
        [-4, -90],
        [0, -215],
      ],
      width: 3.5,
    },
  ],
  houses: [
    { x: -18, z: -84, w: 8, d: 5.5 },
    { x: 16, z: -88, w: 9, d: 6, rot: 0.1 },
    { x: -34, z: -98, w: 7, d: 5, rot: -0.3 },
    { x: 34, z: -102, w: 7, d: 5, rot: 0.25 },
    { x: 0, z: -110, w: 10, d: 7 },
  ],
  fences: [
    {
      pts: [
        [-46, -74],
        [-8, -72],
      ],
    },
    {
      pts: [
        [8, -74],
        [48, -76],
      ],
    },
  ],
  fields: [{ x: 60, z: 40, rx: 22, rz: 14 }],
});
