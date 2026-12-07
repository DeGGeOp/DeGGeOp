import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { ignoreHits } from '../combat/Melee';

const MAX = 128;
const LIFE = 1.2;

/** 디버그: 방어 무시로 들어간 근접 타격 위치에 작은 빨간 표시 (LIFE 초 동안 작아지며 사라짐) */
export class DefenseIgnoreDebug {
  readonly mesh: THREE.InstancedMesh;
  private marks: { x: number; y: number; z: number; t: number }[] = [];
  private m = new THREE.Matrix4();

  constructor() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2020, depthTest: false, transparent: true, opacity: 0.9 });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 8, 6), mat, MAX);
    this.mesh.renderOrder = 999;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(dt: number) {
    for (const h of ignoreHits) this.marks.push({ ...h, t: 0 });
    ignoreHits.length = 0;
    if (!CONFIG.debug.defenseIgnore) {
      this.marks.length = 0;
      this.mesh.count = 0;
      return;
    }
    for (const k of this.marks) k.t += dt;
    this.marks = this.marks.filter((k) => k.t < LIFE).slice(-MAX);
    this.marks.forEach((k, i) => {
      const s = 1 - (k.t / LIFE) * 0.7;
      this.m.makeScale(s, s, s).setPosition(k.x, k.y, k.z);
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.count = this.marks.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
