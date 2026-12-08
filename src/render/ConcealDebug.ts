import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { getHeight } from '../core/Terrain';
import type { Unit } from '../units/Unit';

const SEG = 48;
const COLORS = { hidden: 0x34d058, exposed: 0xff9f1a, open: 0x9aa0a6 };

/**
 * 디버그: 숲 은폐 상태·발견 범위.
 * 부대마다 원 하나 — 반지름 = (부대 반경 + 상대 시야 거리, 달리면 ×1.5) = 상대 병사가 이 안에 들면 발견.
 * 초록: 은폐 중 / 주황: 숲 안이지만 발견됨·공격으로 노출 / 회색: 숲 밖 (항상 보임)
 */
export class ConcealDebug {
  readonly group = new THREE.Group();
  private rings: THREE.LineLoop[] = [];
  private geo: THREE.BufferGeometry;

  constructor() {
    const pts: number[] = [];
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      pts.push(Math.cos(a), 0, Math.sin(a));
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.group.renderOrder = 998;
  }

  private ring(i: number) {
    let r = this.rings[i];
    if (!r) {
      r = new THREE.LineLoop(this.geo, new THREE.LineBasicMaterial({ color: COLORS.open, depthTest: false, transparent: true, opacity: 0.9 }));
      r.renderOrder = 998;
      r.frustumCulled = false;
      this.rings[i] = r;
      this.group.add(r);
    }
    return r;
  }

  update(units: readonly Unit[]) {
    this.group.visible = CONFIG.debug.conceal;
    if (!this.group.visible) return;
    const c = CONFIG.conceal;
    let n = 0;
    for (const u of units) {
      if (!u.alive) continue;
      // 부대 반경: 중심에서 가장 먼 병사
      let rad = 0;
      for (const s of u.soldiers) if (s.alive) rad = Math.max(rad, Math.hypot(s.position.x - u.center.x, s.position.z - u.center.z));
      const r = rad + c.sightRange * (u.running ? c.runSightMul : 1);
      const ring = this.ring(n++);
      ring.visible = true;
      ring.position.set(u.center.x, getHeight(u.center.x, u.center.z) + 0.4, u.center.z);
      ring.scale.set(r, 1, r);
      (ring.material as THREE.LineBasicMaterial).color.setHex(u.hidden ? COLORS.hidden : u.inForest ? COLORS.exposed : COLORS.open);
    }
    for (let i = n; i < this.rings.length; i++) this.rings[i].visible = false;
  }
}
