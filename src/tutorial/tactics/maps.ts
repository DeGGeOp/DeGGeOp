import type { MapDef } from '../../core/MapDef';

/** 전술 교본용 빈 들판 (도로·개울·흩어진 나무 없음). extra 로 언덕·숲 등을 더함 */
export function fieldMap(name: string, seed: number, extra: Partial<MapDef> = {}): MapDef {
  return {
    name,
    seed,
    hills: [],
    flatRadius: 150,
    relief: 0.15,
    forests: [],
    marshes: [],
    rocks: [],
    sands: [],
    streams: [],
    roads: [],
    scatterTrees: 0,
    keyPoints: [],
    ...extra,
  };
}
