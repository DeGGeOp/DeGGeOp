import * as THREE from 'three';
import { cellIndex, cellType, isImpassable, TT, getHeight } from '../core/Terrain';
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
  /** 디버그: 병사 → 목표 선 */
  private lines: THREE.LineSegments;
  private linePos: Float32Array;
  private lineCol: Float32Array;
  private static readonly MAX_LINES = 1024;
  private pathBuf: number[] = [];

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

    const ml = Markers.MAX_LINES;
    this.linePos = new Float32Array(ml * 6);
    this.lineCol = new Float32Array(ml * 6);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(this.lineCol, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setDrawRange(0, 0);
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 10;
    scene.add(this.lines);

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

  /**
   * 디버그: 선택 부대 병사 → 현재 목표 선.
   * 초록 = 공격 명령 지정 부대, 노랑 = 길을 막은 적, 빨강 = 그 외(새는 병사), 파랑 = 공격 명령 없음
   */
  updateTargetLines(units: Unit[], pathUnits: Unit[] = []) {
    let n = 0;
    const P = this.linePos;
    const C = this.lineCol;
    for (const u of units) {
      for (const s of u.soldiers) {
        const t = s.target;
        if (!s.alive || !t || !t.alive || n >= Markers.MAX_LINES) continue;
        const i = n * 6;
        P[i] = s.position.x;
        P[i + 1] = s.position.y + 1.2;
        P[i + 2] = s.position.z;
        P[i + 3] = t.position.x;
        P[i + 4] = t.position.y + 1.0;
        P[i + 5] = t.position.z;
        let r = 0.3, g = 0.6, b = 1;
        if (u.order === 'attack' && u.attackTarget) {
          if (t.unit === u.attackTarget) [r, g, b] = [0.2, 1, 0.3];
          else if (t === s.blocker) [r, g, b] = [1, 0.85, 0.1];
          else [r, g, b] = [1, 0.15, 0.15];
        }
        C[i] = C[i + 3] = r;
        C[i + 1] = C[i + 4] = g;
        C[i + 2] = C[i + 5] = b;
        n++;
      }
    }
    // 디버그: 기병 앵커의 예정 기동 경로 (주황→노랑으로 갈수록 먼 미래)
    const path = this.pathBuf;
    for (const u of pathUnits) {
      if (!u.alive || !u.isCavalry) continue;
      u.predictNavPath(path);
      const cnt = path.length / 2;
      for (let k = 0; k + 1 < cnt && n < Markers.MAX_LINES; k++) {
        const i = n * 6;
        const x0 = path[k * 2], z0 = path[k * 2 + 1], x1 = path[k * 2 + 2], z1 = path[k * 2 + 3];
        P[i] = x0;
        P[i + 1] = getHeight(x0, z0) + 0.3;
        P[i + 2] = z0;
        P[i + 3] = x1;
        P[i + 4] = getHeight(x1, z1) + 0.3;
        P[i + 5] = z1;
        const f = k / cnt;
        C[i] = C[i + 3] = 1;
        C[i + 1] = C[i + 4] = 0.35 + 0.6 * f;
        C[i + 2] = C[i + 5] = 0.05 + 0.25 * f;
        n++;
      }
    }
    const geo = this.lines.geometry;
    geo.setDrawRange(0, n * 2);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  /** 미리보기 슬롯 표시. front: 앞줄 여부 배열 (밝게) */
  showPreview(points: { x: number; z: number; front: boolean; blocked?: boolean }[]) {
    const c = new THREE.Color();
    let n = 0;
    for (const pt of points) {
      if (n >= 1024) break;
      this.p.set(pt.x, getHeight(pt.x, pt.z) + 0.06, pt.z);
      this.m.compose(this.p, this.q, this.s);
      this.preview.setMatrixAt(n, this.m);
      // 지형 경고: 이동 불가 = 빨강, 바위에 막혀 옮긴 자리 = 주황, 습지 = 갈색, 여울 = 청록, 숲 = 짙은 녹색, 바위 = 회색
      const ci = cellIndex(pt.x, pt.z);
      const tt = cellType(ci);
      if (isImpassable(ci)) c.set(0xff3030);
      // 큰 바위·나무에 막혀 옆으로 옮겨진 슬롯: 주황
      else if (pt.blocked) c.set(0xff9a1a);
      else if (tt === TT.Mud) c.set(pt.front ? 0xc89050 : 0x8a5a2a);
      else if (tt === TT.Ford) c.set(pt.front ? 0x80e0e0 : 0x30a0b0);
      else if (tt === TT.Forest) c.set(pt.front ? 0x80c070 : 0x2f6a2a);
      else if (tt === TT.Rock) c.set(pt.front ? 0xc0c0c0 : 0x808080);
      else c.set(pt.front ? 0x9fd0ff : 0x3a7fe0);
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
