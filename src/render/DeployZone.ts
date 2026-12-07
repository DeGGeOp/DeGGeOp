import * as THREE from 'three';
import { getHeight } from '../core/Terrain';

/** 배치 구역 표시: 지형을 따라가는 반투명 사각형 + 테두리 */
export class DeployZone {
  private group = new THREE.Group();

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    this.group.renderOrder = 1;
    scene.add(this.group);
  }

  show(z: { x0: number; x1: number; z0: number; z1: number }) {
    this.hide();
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      const m = c as THREE.Mesh;
      m.geometry.dispose();
    }
    const w = z.x1 - z.x0;
    const d = z.z1 - z.z0;
    const geo = new THREE.PlaneGeometry(w, d, Math.ceil(w / 2), Math.ceil(d / 2)).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (z.x0 + z.x1) / 2;
      const zz = pos.getZ(i) + (z.z0 + z.z1) / 2;
      pos.setXYZ(i, x, getHeight(x, zz) + 0.08, zz);
    }
    const fill = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0x3a8cff, transparent: true, opacity: 0.2, depthWrite: false }),
    );
    this.group.add(fill);
    // 테두리
    const pts: THREE.Vector3[] = [];
    const edge = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
      for (let i = 0; i < n; i++) {
        const x = ax + ((bx - ax) * i) / n;
        const zz = az + ((bz - az) * i) / n;
        pts.push(new THREE.Vector3(x, getHeight(x, zz) + 0.15, zz));
      }
    };
    edge(z.x0, z.z0, z.x1, z.z0);
    edge(z.x1, z.z0, z.x1, z.z1);
    edge(z.x1, z.z1, z.x0, z.z1);
    edge(z.x0, z.z1, z.x0, z.z0);
    pts.push(pts[0].clone());
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.9 }),
    );
    this.group.add(line);
    this.group.visible = true;
  }

  hide() {
    this.group.visible = false;
  }
}
