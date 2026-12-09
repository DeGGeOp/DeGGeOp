import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { ArrowSystem } from '../combat/Projectiles';
import type { Unit } from '../units/Unit';

/** 사선 결과별 색: 열림 = 초록, 언덕 = 갈색, 바위·나무 = 주황, 아군 = 빨강 */
const LOF_COLOR: [number, number, number][] = [
  [0.25, 1, 0.35],
  [0.7, 0.45, 0.2],
  [1, 0.6, 0.15],
  [1, 0.2, 0.2],
];

/**
 * 디버그: 쇠뇌병 병사별 사선 (발사 위치 → 마지막으로 본 적). 열림/막힘 이유를 색으로.
 */
export class LofDebug {
  readonly group = new THREE.Group();
  private pos: Float32Array;
  private col: Float32Array;
  private lines: THREE.LineSegments;
  private static readonly MAX = 1000;

  constructor() {
    this.pos = new Float32Array(LofDebug.MAX * 6);
    this.col = new Float32Array(LofDebug.MAX * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.8 }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 7;
    this.group.add(this.lines);
  }

  update(units: readonly Unit[]) {
    this.group.visible = CONFIG.debug.lof;
    if (!this.group.visible) return;
    let k = 0;
    const P = this.pos;
    const C = this.col;
    for (const u of units) {
      if (!u.type.ranged?.direct || !u.fireUnit) continue;
      for (const s of u.soldiers) {
        const t = s.lofTarget;
        if (!s.alive || s.weapon !== 'bow' || !t || !t.alive || k >= LofDebug.MAX) continue;
        const o = ArrowSystem.boltOrigin(s);
        const i = k * 6;
        P[i] = o.x;
        P[i + 1] = o.y;
        P[i + 2] = o.z;
        P[i + 3] = t.position.x;
        P[i + 4] = t.position.y + 1.15 * t.scaleH;
        P[i + 5] = t.position.z;
        const c = LOF_COLOR[s.lof];
        C[i] = C[i + 3] = c[0];
        C[i + 1] = C[i + 4] = c[1];
        C[i + 2] = C[i + 5] = c[2];
        k++;
      }
    }
    const g = this.lines.geometry;
    g.setDrawRange(0, k * 2);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}
