import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { getHeight } from '../core/Terrain';
import { unitWallMul } from '../combat/SpearWall';
import type { Unit } from '../units/Unit';

/**
 * 디버그: 창병 부대마다 창벽이 유효한 방향 범위(부대 정면 ±unitAngle)를 바닥에 부채꼴로 표시.
 * 초록 = 대기 진형(100%), 노랑 = 근접전 중(절반), 회색 = 창벽 없음(이동·패주 등).
 * 점: 창을 다 내려 창벽을 세운 병사 비율 (부채꼴 안쪽 진하기)
 */
export class SpearWallDebug {
  readonly group = new THREE.Group();
  private fans = new Map<Unit, THREE.Mesh>();
  private geo: THREE.BufferGeometry | null = null;
  private angle = -1;
  private edge: THREE.BufferGeometry | null = null;

  private geometry() {
    const a = (CONFIG.spearWall.unitAngle * Math.PI) / 180;
    if (this.geo && a === this.angle) return this.geo;
    this.geo?.dispose();
    // 반지름 1 부채꼴, +Z 방향 중심 (rotation.y = 부대 facing 으로 돌림)
    const g = new THREE.CircleGeometry(1, 32, -Math.PI / 2 - a, 2 * a);
    g.rotateX(-Math.PI / 2);
    this.geo = g;
    this.edge?.dispose();
    this.edge = new THREE.EdgesGeometry(g);
    this.angle = a;
    return g;
  }

  update(units: readonly Unit[]) {
    this.group.visible = CONFIG.debug.spearWall;
    if (!this.group.visible) return;
    const seen = new Set<Unit>();
    for (const u of units) {
      if (!u.alive || u.type.weapon !== 'spear') continue;
      seen.add(u);
      let m = this.fans.get(u);
      if (!m || m.geometry !== this.geometry()) {
        if (m) this.group.remove(m);
        m = new THREE.Mesh(this.geometry(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
        m.renderOrder = 5;
        const line = new THREE.LineSegments(this.edge!, new THREE.LineBasicMaterial({ transparent: true, depthTest: false }));
        line.renderOrder = 6;
        m.add(line);
        this.group.add(m);
        this.fans.set(u, m);
      }
      const mul = unitWallMul(u);
      let ready = 0;
      for (const s of u.soldiers) if (s.alive && s.braceReady) ready++;
      const mat = m.material as THREE.MeshBasicMaterial;
      const col = mul >= 1 ? 0x3dff6a : mul > 0 ? 0xffd23a : 0xbbbbbb;
      mat.color.setHex(col);
      mat.opacity = mul > 0 ? 0.25 + 0.35 * (ready / Math.max(1, u.aliveCount)) : 0.18;
      const lm = (m.children[0] as THREE.LineSegments).material as THREE.LineBasicMaterial;
      lm.color.setHex(col);
      lm.opacity = 0.9;
      const r = Math.max(14, u.formation.cols * (u.formation.sx ?? 1.2) * 0.5 + 10);
      m.scale.set(r, 1, r);
      m.position.set(u.center.x, getHeight(u.center.x, u.center.z) + 0.6, u.center.z);
      m.rotation.y = u.facing;
    }
    for (const [u, m] of this.fans) {
      if (seen.has(u)) continue;
      this.group.remove(m);
      (m.material as THREE.Material).dispose();
      ((m.children[0] as THREE.LineSegments).material as THREE.Material).dispose();
      this.fans.delete(u);
    }
  }
}
