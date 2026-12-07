import * as THREE from 'three';
import { getHeight } from '../core/Terrain';

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  life: number;
  size: number;
}

/**
 * 흙먼지 (돌격 충돌 등). 반투명 저폴리 구 InstancedMesh 하나.
 * 커지면서 위로 퍼지고, 수명 끝에 작아져 사라진다.
 */
export class DustSystem {
  private puffs: Puff[] = [];
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private readonly max = 600;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.IcosahedronGeometry(0.5, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xc9b48c, transparent: true, opacity: 0.42, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }

  /** (x,z) 에 먼지 뭉치. strength 0~1 */
  emit(x: number, z: number, strength: number) {
    const n = Math.round(3 + strength * 6);
    const g = getHeight(x, z);
    for (let i = 0; i < n && this.puffs.length < this.max; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.6 + Math.random() * 1.6 * (0.5 + strength);
      this.puffs.push({
        x: x + Math.cos(a) * 0.3,
        y: g + 0.2 + Math.random() * 0.3,
        z: z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * sp,
        vy: 0.4 + Math.random() * 0.8,
        vz: Math.sin(a) * sp,
        t: 0,
        life: 0.9 + Math.random() * 0.8,
        size: 0.5 + Math.random() * 0.6 + strength * 0.4,
      });
    }
  }

  clear() {
    this.puffs.length = 0;
    this.mesh.count = 0;
  }

  update(dt: number) {
    let w = 0;
    for (const p of this.puffs) {
      p.t += dt;
      if (p.t >= p.life) continue;
      const damp = Math.exp(-2.5 * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy *= Math.exp(-1.5 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this.puffs[w++] = p;
    }
    this.puffs.length = w;
  }

  render() {
    let n = 0;
    for (const p of this.puffs) {
      const k = p.t / p.life;
      // 빠르게 부풀었다가 끝에서 줄어듦
      const sc = p.size * (0.4 + 1.4 * Math.min(1, k * 3)) * (1 - k * k);
      this.p.set(p.x, p.y, p.z);
      this.s.setScalar(Math.max(0.01, sc));
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
