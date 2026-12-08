import * as THREE from 'three';
import { CONFIG, PIKE } from '../core/config';
import type { Unit } from '../units/Unit';

/**
 * 디버그: 파이크병 사거리.
 * 병사마다 바닥에 원 두 개 — 초록 = 파이크 찌르기 사거리, 빨강 = 근접 한계(이 안의 적은 밀치기만).
 * 찌를 수 있는 앞 열(thrustRanks) 병사만 초록 원을 그림.
 */
export class PikeRangeDebug {
  readonly group = new THREE.Group();
  private reach: THREE.InstancedMesh;
  private close: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private static readonly MAX = 2000;

  constructor() {
    const ring = new THREE.RingGeometry(0.97, 1, 48).rotateX(-Math.PI / 2);
    const mat = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.reach = new THREE.InstancedMesh(ring, mat(0x3dff6a, 0.35), PikeRangeDebug.MAX);
    this.close = new THREE.InstancedMesh(ring, mat(0xff4a3a, 0.7), PikeRangeDebug.MAX);
    for (const im of [this.reach, this.close]) {
      im.renderOrder = 6;
      im.frustumCulled = false;
      this.group.add(im);
    }
  }

  update(units: readonly Unit[]) {
    this.group.visible = CONFIG.debug.pikeRange;
    if (!this.group.visible) return;
    let nr = 0;
    let nc = 0;
    for (const u of units) {
      if (!u.alive || !u.isPike) continue;
      for (const s of u.soldiers) {
        if (!s.alive) continue;
        const { x, y, z } = s.position;
        if (nc < PikeRangeDebug.MAX) {
          this.m.makeScale(PIKE.closeRange, 1, PIKE.closeRange).setPosition(x, y + 0.08, z);
          this.close.setMatrixAt(nc++, this.m);
        }
        if (s.rank < PIKE.thrustRanks && nr < PikeRangeDebug.MAX) {
          const r = s.reachTo(null);
          this.m.makeScale(r, 1, r).setPosition(x, y + 0.06, z);
          this.reach.setMatrixAt(nr++, this.m);
        }
      }
    }
    this.reach.count = nr;
    this.close.count = nc;
    this.reach.instanceMatrix.needsUpdate = true;
    this.close.instanceMatrix.needsUpdate = true;
  }
}
