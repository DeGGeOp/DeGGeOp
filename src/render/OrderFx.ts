import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { getHeight } from '../core/Terrain';
import type { Unit } from '../units/Unit';

/**
 * 명령 표시 (바닥):
 *  - 이동: 클릭한 지점에 원 + 가는 방향 화살표. 원이 살짝 퍼졌다가 줄어들고 약 1초 뒤 서서히 사라짐.
 *    달리기로 바뀌면 원이 두 겹, 화살표가 두 개(>>).
 *  - 공격: 대상 적 부대 둘레에 붉은 테두리가 잠깐 깜빡임.
 * 색·시간은 CONFIG.controls.
 */
interface MoveMark {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  ring2: THREE.Mesh;
  arrow2: THREE.Mesh;
  t: number;
  run: boolean;
}

interface Flash {
  unit: Unit;
  line: THREE.LineLoop;
  t: number;
}

const ringGeo = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
/** 화살표 쐐기(>): +Z 쪽을 가리킴, 원 바깥 앞쪽에 놓음 */
const chevronGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.55, 0);
  s.lineTo(0, 0.5);
  s.lineTo(0.55, 0);
  s.lineTo(0.55, -0.22);
  s.lineTo(0, 0.28);
  s.lineTo(-0.55, -0.22);
  s.closePath();
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.PI);
})();

export class OrderFx {
  readonly group = new THREE.Group();
  private marks: MoveMark[] = [];
  private flashes: Flash[] = [];

  /** 이동 표시. dir = 가는 방향(라디안, atan2(dx, dz)) */
  move(x: number, z: number, dir: number, run = false) {
    // 여러 번 연달아 찍으면 이전 표시는 빨리 지움
    for (const m of this.marks) m.t = Math.max(m.t, CONFIG.controls.markerTime - 0.2);
    const c = CONFIG.controls;
    const mat = new THREE.MeshBasicMaterial({ color: run ? c.runMarkerColor : c.moveMarkerColor, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    const g = new THREE.Group();
    g.position.set(x, getHeight(x, z) + 0.2, z);
    g.rotation.y = dir;
    const r = c.markerRadius;
    const ring = new THREE.Mesh(ringGeo, mat);
    ring.scale.setScalar(r);
    const ring2 = new THREE.Mesh(ringGeo, mat);
    ring2.scale.setScalar(r * 0.62);
    const arrow = new THREE.Mesh(chevronGeo, mat);
    arrow.position.z = r + 0.55;
    const arrow2 = new THREE.Mesh(chevronGeo, mat);
    arrow2.position.z = r + 1.15;
    g.add(ring, ring2, arrow, arrow2);
    for (const o of g.children) o.renderOrder = 6;
    this.group.add(g);
    const m: MoveMark = { group: g, mat, ring2, arrow2, t: 0, run };
    this.setRun(m, run);
    this.marks.push(m);
  }

  /** 마지막 이동 표시를 달리기 모양으로 (두 겹 원 + >>) */
  upgradeRun() {
    const m = this.marks[this.marks.length - 1];
    if (!m) return;
    this.setRun(m, true);
    m.t = Math.min(m.t, 0.15); // 다시 퍼지는 연출
  }

  private setRun(m: MoveMark, run: boolean) {
    m.run = run;
    m.ring2.visible = run;
    m.arrow2.visible = run;
    m.mat.color.setHex(run ? CONFIG.controls.runMarkerColor : CONFIG.controls.moveMarkerColor);
  }

  /** 공격 대상 부대 강조: 부대를 두르는 붉은 테두리 깜빡임 */
  flash(u: Unit) {
    for (const f of this.flashes) if (f.unit === u) f.t = 0;
    if (this.flashes.some((f) => f.unit === u)) return;
    const line = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: CONFIG.controls.attackFlashColor, transparent: true, depthTest: false }));
    line.renderOrder = 7;
    this.group.add(line);
    this.flashes.push({ unit: u, line, t: 0 });
  }

  update(dt: number) {
    const c = CONFIG.controls;
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.t += dt;
      const k = m.t / c.markerTime;
      if (k >= 1) {
        this.group.remove(m.group);
        m.mat.dispose();
        this.marks.splice(i, 1);
        continue;
      }
      // 0 → 0.15초: 1.35배로 퍼짐, 0.15 → 0.35: 1배로 줄어듦, 끝 40% 동안 서서히 사라짐
      const s = m.t < 0.15 ? 0.6 + (m.t / 0.15) * 0.75 : m.t < 0.35 ? 1.35 - ((m.t - 0.15) / 0.2) * 0.35 : 1;
      m.group.scale.setScalar(s);
      m.mat.opacity = 0.9 * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t >= c.attackFlashTime || !f.unit.alive) {
        this.group.remove(f.line);
        f.line.geometry.dispose();
        (f.line.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      this.outline(f.unit, f.line);
      const ph = (f.t / c.attackFlashTime) * c.attackFlashBlinks;
      (f.line.material as THREE.LineBasicMaterial).opacity = 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(ph * Math.PI * 2));
    }
  }

  /** 부대 병사들을 두르는 사각 테두리 (부대 방향 기준, 지형을 따라) */
  private outline(u: Unit, line: THREE.LineLoop) {
    const fx = Math.sin(u.facing);
    const fz = Math.cos(u.facing);
    const c = u.center;
    let a0 = Infinity;
    let a1 = -Infinity;
    let l0 = Infinity;
    let l1 = -Infinity;
    for (const s of u.soldiers) {
      if (!s.alive) continue;
      const dx = s.position.x - c.x;
      const dz = s.position.z - c.z;
      const al = dx * fx + dz * fz;
      const lt = dx * fz - dz * fx;
      a0 = Math.min(a0, al);
      a1 = Math.max(a1, al);
      l0 = Math.min(l0, lt);
      l1 = Math.max(l1, lt);
    }
    if (a0 === Infinity) return;
    const pad = u.isCavalry ? 2 : 1.1;
    a0 -= pad;
    a1 += pad;
    l0 -= pad;
    l1 += pad;
    const pts: THREE.Vector3[] = [];
    const corners: [number, number][] = [
      [a0, l0],
      [a1, l0],
      [a1, l1],
      [a0, l1],
    ];
    for (let i = 0; i < 4; i++) {
      const [pa, pl] = corners[i];
      const [qa, ql] = corners[(i + 1) % 4];
      const n = Math.max(1, Math.ceil(Math.hypot(qa - pa, ql - pl) / 1.5));
      for (let k = 0; k < n; k++) {
        const al = pa + ((qa - pa) * k) / n;
        const lt = pl + ((ql - pl) * k) / n;
        const x = c.x + fx * al + fz * lt;
        const z = c.z + fz * al - fx * lt;
        pts.push(new THREE.Vector3(x, getHeight(x, z) + 0.3, z));
      }
    }
    line.geometry.setFromPoints(pts);
  }
}
