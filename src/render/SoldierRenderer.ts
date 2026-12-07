import * as THREE from 'three';
import { Soldier } from '../units/Soldier';
import { Stickman } from '../units/Stickman';
import { Team } from '../units/Materials';
import { WeaponType } from '../units/Weapons';
import { LooseHead } from '../units/LooseHead';
import { HorseRig } from '../units/Horse';

/**
 * 병사 렌더러 (InstancedMesh).
 *
 * 핵심 아이디어: 팀×무기 조합마다 "템플릿 졸라맨"(Group 리그)을 하나만 만들어 두고,
 * 매 프레임 병사마다 템플릿에 포즈를 적용 → 각 신체 부위 메시의 matrixWorld를
 * 해당 부위의 InstancedMesh 슬롯에 복사한다.
 * → 병사 수와 무관하게 드로우콜은 (부위 종류 수) 개로 고정.
 */

interface Batch {
  mesh: THREE.InstancedMesh;
  capacity: number;
  count: number;
}

interface Template {
  rig: Stickman;
  parts: { mesh: THREE.Mesh; batch: Batch }[];
  /** 머리 그룹 안의 부위들 (떨어진 머리 렌더링용, 머리 그룹 기준 로컬 행렬) */
  headParts: { local: THREE.Matrix4; batch: Batch }[];
}

export class SoldierRenderer {
  private batches = new Map<string, Batch>();
  private templates = new Map<string, Template>();
  private horses = new Map<Team, { rig: HorseRig; parts: { mesh: THREE.Mesh; batch: Batch }[] }>();
  private group = new THREE.Group();
  private frustum = new THREE.Frustum();
  private projView = new THREE.Matrix4();
  private sphere = new THREE.Sphere(new THREE.Vector3(), 2.2);
  /** 이번 프레임에 그린 병사 수 (디버그) */
  drawn = 0;

  constructor(scene: THREE.Scene) {
    this.group.name = 'soldiers';
    scene.add(this.group);
  }

  private getBatch(geo: THREE.BufferGeometry, mat: THREE.Material): Batch {
    const key = geo.uuid + '|' + (mat as THREE.Material).uuid;
    let b = this.batches.get(key);
    if (!b) {
      b = { mesh: this.makeMesh(geo, mat, 64), capacity: 64, count: 0 };
      this.batches.set(key, b);
    }
    return b;
  }

  private makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number) {
    const m = new THREE.InstancedMesh(geo, mat, capacity);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false; // 인스턴스가 맵 전체에 흩어져 있으므로 직접 컬링
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    this.group.add(m);
    return m;
  }

  private ensure(b: Batch, needed: number) {
    if (needed <= b.capacity) return;
    let cap = b.capacity;
    while (cap < needed) cap *= 2;
    const old = b.mesh;
    const m = this.makeMesh(old.geometry, old.material as THREE.Material, cap);
    // 기존 행렬 복사
    (m.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
    old.removeFromParent();
    old.dispose();
    b.mesh = m;
    b.capacity = cap;
  }

  private getTemplate(team: Team, weapon: WeaponType): Template {
    const key = team + '|' + weapon;
    let t = this.templates.get(key);
    if (!t) {
      const rig = new Stickman(team);
      rig.setWeapon(weapon);
      const parts: Template['parts'] = [];
      rig.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) parts.push({ mesh, batch: this.getBatch(mesh.geometry, mesh.material as THREE.Material) });
      });
      const headParts: Template['headParts'] = [];
      rig.head.updateMatrix();
      rig.head.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.updateMatrix();
        headParts.push({ local: mesh.matrix.clone(), batch: this.getBatch(mesh.geometry, mesh.material as THREE.Material) });
      });
      t = { rig, parts, headParts };
      this.templates.set(key, t);
    }
    return t;
  }

  private getHorse(team: Team) {
    let h = this.horses.get(team);
    if (!h) {
      const rig = new HorseRig(team);
      const parts: { mesh: THREE.Mesh; batch: Batch }[] = [];
      rig.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) parts.push({ mesh, batch: this.getBatch(mesh.geometry, mesh.material as THREE.Material) });
      });
      h = { rig, parts };
      this.horses.set(team, h);
    }
    return h;
  }

  private pushParts(parts: { mesh: THREE.Mesh; batch: Batch }[]) {
    for (const part of parts) {
      const b = part.batch;
      this.ensure(b, b.count + 1);
      b.mesh.setMatrixAt(b.count++, part.mesh.matrixWorld);
    }
  }

  private hm = new THREE.Matrix4();
  private hm2 = new THREE.Matrix4();
  private hs = new THREE.Vector3();

  update(soldiers: Soldier[], camera: THREE.Camera, heads: LooseHead[] = []) {
    for (const b of this.batches.values()) b.count = 0;
    this.projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projView);
    this.drawn = 0;

    for (const s of soldiers) {
      if (!s.visible) continue;
      this.sphere.center.set(s.position.x, s.position.y + 1, s.position.z);
      this.sphere.radius = s.mounted ? 3.2 : 2.2;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      this.drawn++;

      if (s.mounted) {
        const h = this.getHorse(s.team);
        const hp = s.alive ? s.position : s.horsePos;
        h.rig.root.position.copy(hp);
        h.rig.root.rotation.set(0, s.alive ? s.heading : s.horseHeading, 0);
        h.rig.applyPose(s.horsePose);
        h.rig.root.updateMatrixWorld(true);
        this.pushParts(h.parts);
      }

      const t = this.getTemplate(s.team, s.type.weapon);
      const root = t.rig.root;
      root.position.copy(s.position);
      root.position.y += s.riderLift;
      root.rotation.set(0, s.heading, 0);
      root.scale.set(s.scaleW, s.scaleH, s.scaleW);
      t.rig.applyPose(s.pose, s.alive);
      root.updateMatrixWorld(true);
      this.pushParts(t.parts);
    }
    this.sphere.radius = 2.2;

    // 떨어진 머리
    for (const h of heads) {
      if (!h.visible) continue;
      this.sphere.center.copy(h.position);
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      const t = this.getTemplate(h.team, 'sword');
      this.hs.setScalar(h.scale);
      this.hm.compose(h.position, h.quaternion, this.hs);
      for (const part of t.headParts) {
        const b = part.batch;
        this.ensure(b, b.count + 1);
        this.hm2.multiplyMatrices(this.hm, part.local);
        b.mesh.setMatrixAt(b.count++, this.hm2);
      }
    }

    for (const b of this.batches.values()) {
      b.mesh.count = b.count;
      if (b.count > 0) b.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
