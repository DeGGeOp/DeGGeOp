import * as THREE from 'three';
import { getHeight } from '../core/Terrain';
import { Unit } from '../units/Unit';
import { TEAM_COLORS } from '../units/Materials';

/**
 * 지면 마커:
 *  - 선택된 부대 병사 발밑 링
 *  - 진형 드래그 미리보기 (반투명 원판)
 */
export class Markers {
  private rings: THREE.InstancedMesh;
  private preview: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const ringGeo = new THREE.RingGeometry(0.33, 0.42, 20).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.rings = new THREE.InstancedMesh(ringGeo, ringMat, 1024);
    this.rings.frustumCulled = false;
    this.rings.count = 0;
    this.rings.renderOrder = 2;
    scene.add(this.rings);

    const discGeo = new THREE.CircleGeometry(0.38, 16).rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshBasicMaterial({
      color: TEAM_COLORS.blue,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.preview = new THREE.InstancedMesh(discGeo, discMat, 1024);
    this.preview.frustumCulled = false;
    this.preview.count = 0;
    this.preview.renderOrder = 3;
    scene.add(this.preview);

    // 앞쪽 방향 화살표 대신 앞줄은 더 밝게 → 인스턴스 색 사용
    this.preview.setColorAt(0, new THREE.Color(1, 1, 1));
  }

  updateSelection(units: Unit[]) {
    let n = 0;
    for (const u of units) {
      if (!u.selected) continue;
      for (const s of u.soldiers) {
        if (!s.alive || n >= 1024) continue;
        this.p.set(s.position.x, s.position.y + 0.04, s.position.z);
        this.m.compose(this.p, this.q, this.s);
        this.rings.setMatrixAt(n++, this.m);
      }
    }
    this.rings.count = n;
    this.rings.instanceMatrix.needsUpdate = true;
  }

  /** 미리보기 슬롯 표시. front: 앞줄 여부 배열 (밝게) */
  showPreview(points: { x: number; z: number; front: boolean }[]) {
    const c = new THREE.Color();
    let n = 0;
    for (const pt of points) {
      if (n >= 1024) break;
      this.p.set(pt.x, getHeight(pt.x, pt.z) + 0.06, pt.z);
      this.m.compose(this.p, this.q, this.s);
      this.preview.setMatrixAt(n, this.m);
      c.set(pt.front ? 0x9fd0ff : 0x3a7fe0);
      this.preview.setColorAt(n, c);
      n++;
    }
    this.preview.count = n;
    this.preview.instanceMatrix.needsUpdate = true;
    if (this.preview.instanceColor) this.preview.instanceColor.needsUpdate = true;
  }

  hidePreview() {
    this.preview.count = 0;
  }
}
