import * as THREE from 'three';
import { CONFIG } from '../core/config';
import type { Unit } from '../units/Unit';
import { SHIELD_ROLES, ShieldRole } from './TowerShield';

/** 역할별 색: 정면 = 노랑, 왼쪽 = 하늘, 오른쪽 = 분홍, 지붕 = 초록, 평소 = 회색 */
const ROLE_COLOR: Record<ShieldRole, [number, number, number]> = {
  hold: [0.7, 0.7, 0.7],
  front: [1, 0.85, 0.15],
  left: [0.3, 0.8, 1],
  right: [1, 0.4, 0.75],
  roof: [0.3, 1, 0.35],
};

/**
 * 디버그: 대방패병 방패 방향.
 * 병사마다 방패 가운데에서 방패 앞면이 향하는 쪽으로 선 하나 (방패 대형 역할별 색).
 */
export class ShieldDebug {
  readonly group = new THREE.Group();
  private pos: Float32Array;
  private col: Float32Array;
  private lines: THREE.LineSegments;
  private static readonly MAX = 1500;
  private v = new THREE.Vector3();
  private n = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private Y = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.pos = new Float32Array(ShieldDebug.MAX * 6);
    this.col = new Float32Array(ShieldDebug.MAX * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 7;
    this.group.add(this.lines);
  }

  update(units: readonly Unit[]) {
    this.group.visible = CONFIG.debug.shieldDir;
    if (!this.group.visible) return;
    let k = 0;
    const P = this.pos;
    const C = this.col;
    for (const u of units) {
      if (u.type.model !== 'heavyShield') continue;
      const tp = u.testudoP;
      for (const s of u.soldiers) {
        if (!s.alive || k >= ShieldDebug.MAX) continue;
        const role: ShieldRole = tp > 0.5 ? s.testudoRole : 'hold';
        const r = SHIELD_ROLES[role];
        this.q.setFromAxisAngle(this.Y, s.heading);
        this.v.copy(r.pos).applyQuaternion(this.q).add(s.position);
        this.q2.copy(this.q).multiply(r.quat);
        this.n.set(0, 0, 1).applyQuaternion(this.q2);
        const i = k * 6;
        P[i] = this.v.x;
        P[i + 1] = this.v.y;
        P[i + 2] = this.v.z;
        P[i + 3] = this.v.x + this.n.x * 1.1;
        P[i + 4] = this.v.y + this.n.y * 1.1;
        P[i + 5] = this.v.z + this.n.z * 1.1;
        const c = ROLE_COLOR[role];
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
