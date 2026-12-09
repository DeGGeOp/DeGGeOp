/**
 * 기본 배치 (DOM 없음): 앞줄 보병(창·검 교차, 가운데 검방패병), 뒷줄 궁병, 양 날개 기병.
 * 캠페인 배치 화면의 [자동 배치], 커스텀 배틀(양측), 시뮬레이션이 같이 쓴다.
 */
import { CONFIG, UNIT_TYPES, UnitTypeId } from '../core/config';
import { autoCols } from '../units/Formation';
import type { DeploySetup, Placement } from './BattleSetup';

export type Zone = DeploySetup['zone'];

/** 아군(남쪽) 기본 배치 구역 / 적(북쪽)은 z 를 뒤집은 것 */
export const PLAYER_ZONE: Zone = { x0: -55, x1: 55, z0: -62, z1: -14 };
export const mirrorZone = (z: Zone): Zone => ({ x0: -z.x1, x1: -z.x0, z0: -z.z1, z1: -z.z0 });

/**
 * 구역 안에 부대들을 배치. side = 'south' 면 +Z(북쪽)를 바라보고 구역의 북쪽 끝이 앞줄,
 * 'north' 면 -Z 를 바라보고 남쪽 끝이 앞줄. 결과 순서는 입력 순서와 같음.
 */
export function autoPlacements(army: { type: UnitTypeId; size: number }[], zone: Zone, side: 'south' | 'north' = 'south'): Placement[] {
  // 북쪽 진영은 남쪽 구역으로 뒤집어 계산한 뒤 다시 뒤집음
  const z = side === 'south' ? zone : mirrorZone(zone);
  const items = army.map((a, i) => {
    const t = UNIT_TYPES[a.type];
    const cols = autoCols(a.size, t.formAspect);
    const sx = t.spacingX ?? CONFIG.formation.spacingX;
    const sz = t.spacingZ ?? CONFIG.formation.spacingZ;
    return { i, a, t, cols, width: (cols - 1) * sx, depth: (Math.ceil(a.size / cols) - 1) * sz };
  });
  type Item = (typeof items)[0];
  const out: Placement[] = new Array(army.length);
  const put = (it: Item, x: number, zz: number) => {
    out[it.i] = { type: it.a.type, size: it.a.size, x, z: zz, facing: 0, cols: it.cols };
  };
  const W = z.x1 - z.x0 - 4;
  const gap = 3;
  let front = z.z1 - 3;
  const placeRows = (list: Item[]) => {
    let i = 0;
    while (i < list.length) {
      const row: Item[] = [];
      let w = 0;
      while (i < list.length && (row.length === 0 || w + gap + list[i].width <= W)) {
        w += (row.length ? gap : 0) + list[i].width;
        row.push(list[i++]);
      }
      let x = -w / 2 + (z.x0 + z.x1) / 2;
      let d = 0;
      for (const it of row) {
        put(it, x + it.width / 2, front - it.depth / 2);
        x += it.width + gap;
        d = Math.max(d, it.depth);
      }
      front -= d + 5;
    }
  };
  const inf = items.filter((it) => !it.t.ranged && it.t.cls !== 'cavalry');
  const arch = items.filter((it) => it.t.ranged);
  const cav = items.filter((it) => it.t.cls === 'cavalry');
  // 보병 정렬: 창병-검방패병 교차, 가운데에 검방패병
  inf.sort((a, b) => (a.t.cls === b.t.cls ? 0 : a.t.cls === 'sword' ? -1 : 1));
  const order: Item[] = [];
  inf.forEach((u, k) => (k % 2 === 0 ? order.push(u) : order.unshift(u)));
  placeRows(order);
  // 기병: 양 끝 날개, 여러 부대면 뒤로 겹겹이
  const cavFront = z.z1 - 8;
  const lanes = [0, 0];
  cav.forEach((u, k) => {
    const s = k % 2;
    const sign = s === 0 ? -1 : 1;
    const cx = (z.x0 + z.x1) / 2 + sign * ((z.x1 - z.x0) * 0.5 - u.width / 2 - 2);
    put(u, cx, cavFront - u.depth / 2 - lanes[s]);
    lanes[s] += u.depth + 5;
  });
  placeRows(arch);
  if (side === 'north') for (const p of out) Object.assign(p, { x: -p.x, z: -p.z, facing: Math.PI });
  // 구역 밖으로 밀려난 줄은 구역 안으로 (부대가 많을 때)
  for (const p of out) p.z = side === 'south' ? Math.max(p.z, zone.z0 + 2) : Math.min(p.z, zone.z1 - 2);
  return out;
}
