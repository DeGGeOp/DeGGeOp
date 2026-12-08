import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { getHeight } from '../core/Terrain';
import type { Unit } from '../units/Unit';

/**
 * 선택한 부대의 사거리를 지면에 표시 (잉크 선 테두리 + 아주 옅은 안쪽).
 *  - 궁병: 부대 중심 기준 원 (사방으로 쏨). 방향마다 지형 높이를 따라가며 실제 사거리
 *    (테크 보정 × 고지 +20% / 저지 -15%)가 닿는 가장 먼 곳까지 → 언덕 위에선 넓어지고 지형을 따라 휨.
 *    남은 화살이 0이면 표시 안 함.
 *  - 창병·파이크병 (설정 '창 사거리 표시'): 앞줄에서 창이 닿는 띠를 작게.
 */
const RAYS = 120;
const STEP = 1.5;
const LIFT = 0.25;

interface Shape {
  line: THREE.LineLoop;
  fill: THREE.Mesh;
  key: string;
  t: number;
}

export class RangeDisplay {
  readonly group = new THREE.Group();
  private shapes = new Map<Unit, Shape>();
  private lineMat = new THREE.LineBasicMaterial({ color: 0x2b2219, transparent: true, opacity: 0.8, depthWrite: false });
  private fillMat = new THREE.MeshBasicMaterial({ color: 0x2b2219, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide });
  private reachLineMat = new THREE.LineBasicMaterial({ color: 0x2b2219, transparent: true, opacity: 0.6, depthWrite: false });
  private reachFillMat = new THREE.MeshBasicMaterial({ color: 0x2b2219, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide });
  private time = 0;

  constructor() {
    this.group.renderOrder = 3;
  }

  update(dt: number, selected: readonly Unit[]) {
    this.time += dt;
    const want = new Set<Unit>();
    for (const u of selected) {
      if (!u.alive || u.routing) continue;
      if (u.type.ranged) {
        if (u.ammoLeft <= 0 || !CONFIG.controls.showArcherRange) continue;
      } else if (!(CONFIG.controls.showSpearReach && u.type.weapon === 'spear')) continue;
      want.add(u);
      const c = u.center;
      // 다시 계산: 부대가 1m 이상 움직였거나 방향·사거리·인원이 바뀌었을 때 (최대 초당 4번)
      const key = u.type.ranged
        ? `${Math.round(c.x)}|${Math.round(c.z)}|${u.baseRange.toFixed(1)}`
        : `${c.x.toFixed(1)}|${c.z.toFixed(1)}|${u.formation.facing.toFixed(2)}|${u.aliveCount}|${u.wallP.toFixed(1)}`;
      const old = this.shapes.get(u);
      if (old && (old.key === key || this.time - old.t < 0.25)) continue;
      if (old) this.drop(u, old);
      const pts = u.type.ranged ? this.archerOutline(u) : this.reachOutline(u);
      this.shapes.set(u, this.build(pts, key, !u.type.ranged));
    }
    for (const [u, s] of this.shapes) if (!want.has(u)) this.drop(u, s);
  }

  /** 궁병 원: 방향마다 바깥으로 걸어가며 '그 높이에서의 사거리' 안인 가장 먼 점 */
  private archerOutline(u: Unit): THREE.Vector3[] {
    const c = u.center;
    const far = u.baseRange * (1 + CONFIG.terrain.slope.archerHighRange) + STEP;
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2;
      const sx = Math.sin(a);
      const sz = Math.cos(a);
      let best = 0;
      for (let d = STEP; d <= far; d += STEP) {
        const y = getHeight(c.x + sx * d, c.z + sz * d);
        if (d <= u.rangeAt(y)) best = d;
      }
      out.push(new THREE.Vector3(c.x + sx * best, 0, c.z + sz * best));
    }
    return out;
  }

  /** 창 띠: 앞줄 폭(+양 끝 사거리)만큼, 앞줄에서 창이 닿는 거리까지 둥근 끝 사각형 */
  private reachOutline(u: Unit): THREE.Vector3[] {
    const f = u.formation;
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const halfW = ((Math.max(1, Math.min(f.cols, u.aliveCount)) - 1) * (f.sx ?? 1.2)) / 2;
    const front = u.soldiers.find((s) => s.alive);
    const r = front ? front.reachTo(null) : u.type.reach;
    const out: THREE.Vector3[] = [];
    const at = (lat: number, along: number) => out.push(new THREE.Vector3(f.frontX + fz * lat + fx * along, 0, f.frontZ - fx * lat + fz * along));
    // 오른쪽 끝 반원 → 앞 직선 → 왼쪽 끝 반원 (앞줄 뒤쪽은 직선으로 닫음)
    const n = 10;
    at(halfW, 0);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2);
      at(halfW + Math.cos(a) * r * 0.35, Math.sin(a) * r);
    }
    for (let i = 0; i <= n; i++) {
      const a = Math.PI / 2 + (i / n) * (Math.PI / 2);
      at(-halfW + Math.cos(a) * r * 0.35, Math.sin(a) * r);
    }
    at(-halfW, 0);
    return out;
  }

  /** 테두리를 지형에 붙이고(사이를 잘게 나눔), 안쪽은 중심에서 부채꼴로 채움 (역시 지형을 따라) */
  private build(pts: THREE.Vector3[], key: string, reach: boolean): Shape {
    const edge: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / 1.2));
      for (let k = 0; k < n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n;
        const z = a.z + ((b.z - a.z) * k) / n;
        edge.push(new THREE.Vector3(x, getHeight(x, z) + LIFT, z));
      }
    }
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(edge), reach ? this.reachLineMat : this.lineMat);
    // 안쪽: 중심 → 테두리 점들, 반지름 방향으로 몇 단계 나눠 지형을 따라감
    let cx = 0;
    let cz = 0;
    for (const p of pts) {
      cx += p.x;
      cz += p.z;
    }
    cx /= pts.length;
    cz /= pts.length;
    const RING = reach ? 3 : 8;
    const pos: number[] = [];
    const idx: number[] = [];
    const vert = (x: number, z: number) => {
      pos.push(x, getHeight(x, z) + LIFT * 0.8, z);
      return pos.length / 3 - 1;
    };
    const center = vert(cx, cz);
    const grid: number[][] = [];
    for (const p of pts) {
      const col: number[] = [];
      for (let k = 1; k <= RING; k++) col.push(vert(cx + ((p.x - cx) * k) / RING, cz + ((p.z - cz) * k) / RING));
      grid.push(col);
    }
    for (let i = 0; i < pts.length; i++) {
      const A = grid[i];
      const B = grid[(i + 1) % pts.length];
      idx.push(center, A[0], B[0]);
      for (let k = 0; k < RING - 1; k++) idx.push(A[k], A[k + 1], B[k + 1], A[k], B[k + 1], B[k]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const fill = new THREE.Mesh(g, reach ? this.reachFillMat : this.fillMat);
    line.renderOrder = 4;
    fill.renderOrder = 3;
    this.group.add(fill, line);
    return { line, fill, key, t: this.time };
  }

  private drop(u: Unit, s: Shape) {
    this.group.remove(s.line, s.fill);
    s.line.geometry.dispose();
    s.fill.geometry.dispose();
    this.shapes.delete(u);
  }
}
