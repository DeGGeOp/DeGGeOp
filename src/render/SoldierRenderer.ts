import * as THREE from 'three';
import { Soldier } from '../units/Soldier';
import { Stickman } from '../units/Stickman';
import { Team } from '../units/Materials';
import { WeaponType } from '../units/Weapons';
import { LooseHead } from '../units/LooseHead';
import { HorseRig } from '../units/Horse';
import { createPose } from '../units/Pose';
import { idlePose, seatPose } from '../animations/locomotion';
import { CONFIG, UnitLook, WeaponModel } from '../core/config';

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

const Y_AXIS = new THREE.Vector3(0, 1, 0);

interface Template {
  rig: Stickman;
  parts: { mesh: THREE.Mesh; batch: Batch }[];
  /** 머리 그룹 안의 부위들 (떨어진 머리 렌더링용, 머리 그룹 기준 로컬 행렬) */
  headParts: { local: THREE.Matrix4; batch: Batch }[];
  /** 기병창: 기본 로컬 회전 + 안장 위 카우치 자세에서의 몸(root) 기준 회전 */
  lance?: { obj: THREE.Object3D; local: THREE.Quaternion; rest: THREE.Quaternion };
}

export class SoldierRenderer {
  private batches = new Map<string, Batch>();
  private templates = new Map<string, Template>();
  private horses = new Map<string, { rig: HorseRig; parts: { mesh: THREE.Mesh; batch: Batch }[] }>();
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

  /** 반투명 재질 (숲에 은폐한 아군) — 원본 재질마다 하나 */
  private ghostMats = new Map<string, THREE.Material>();
  private ghostify(root: THREE.Object3D) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.Material;
      let g = this.ghostMats.get(m.uuid);
      if (!g) {
        g = m.clone();
        g.transparent = true;
        g.opacity = CONFIG.conceal.allyOpacity;
        g.depthWrite = false;
        this.ghostMats.set(m.uuid, g);
      }
      mesh.material = g;
    });
  }

  /**
   * 템플릿 = 팀 × 무기 × (무기 모양) × (외형·변형). 농민군처럼 외형이 다른 병과는 따로 만든다.
   */
  private getTemplate(team: Team, weapon: WeaponType, ghost = false, look?: UnitLook, variant = 0, model?: WeaponModel): Template {
    const key = team + '|' + weapon + '|' + (model ?? '') + '|' + (look ?? '') + (look ? variant : '') + (ghost ? '|ghost' : '');
    let t = this.templates.get(key);
    if (!t) {
      const rig = new Stickman(team, look, variant);
      rig.setWeapon(weapon, model);
      if (ghost) this.ghostify(rig.root);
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
      const lo = rig.lanceObj;
      if (lo) {
        // 기준 자세(안장 위 카우치드 랜스)에서 창이 몸 기준으로 향하는 방향을 기록
        const p = createPose();
        idlePose(p, 0, 'lance');
        seatPose(p, 0, 0, 0);
        rig.root.position.set(0, 0, 0);
        rig.root.rotation.set(0, 0, 0);
        rig.root.scale.set(1, 1, 1);
        rig.applyPose(p);
        rig.root.updateMatrixWorld(true);
        t.lance = { obj: lo, local: lo.quaternion.clone(), rest: lo.getWorldQuaternion(new THREE.Quaternion()) };
      }
      this.templates.set(key, t);
    }
    return t;
  }

  private getHorse(team: Team, ghost = false) {
    const key = team + (ghost ? '|ghost' : '');
    let h = this.horses.get(key);
    if (!h) {
      const rig = new HorseRig(team);
      if (ghost) this.ghostify(rig.root);
      const parts: { mesh: THREE.Mesh; batch: Batch }[] = [];
      rig.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) parts.push({ mesh, batch: this.getBatch(mesh.geometry, mesh.material as THREE.Material) });
      });
      h = { rig, parts };
      this.horses.set(key, h);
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

  private qa = new THREE.Quaternion();
  private qb = new THREE.Quaternion();
  private hm = new THREE.Matrix4();
  private hm2 = new THREE.Matrix4();
  private hs = new THREE.Vector3();

  update(soldiers: Soldier[], camera: THREE.Camera, heads: LooseHead[] = [], view: Team = 'blue') {
    for (const b of this.batches.values()) b.count = 0;
    this.projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projView);
    this.drawn = 0;

    for (const s of soldiers) {
      if (!s.visible) continue;
      // 숲 은폐: 상대 부대는 그리지 않음, 자기 부대는 반투명
      const ghost = s.alive && s.unit.hidden;
      if (ghost && s.team !== view) continue;
      this.sphere.center.set(s.position.x, s.position.y + 1, s.position.z);
      this.sphere.radius = s.mounted ? 3.2 : 2.2;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      this.drawn++;

      if (s.mounted) {
        const h = this.getHorse(s.team, ghost);
        const hp = s.alive ? s.position : s.horsePos;
        h.rig.root.position.copy(hp);
        h.rig.root.rotation.set(0, s.alive ? s.heading : s.horseHeading, 0);
        h.rig.applyPose(s.horsePose);
        h.rig.root.updateMatrixWorld(true);
        this.pushParts(h.parts);
      }

      const ty = s.type;
      // 궁병 단검 전환 등 기본 무기가 아닐 때는 무기 모양을 쓰지 않음
      const t = this.getTemplate(s.team, s.weapon, ghost, ty.look, ty.look ? s.variant : 0, s.weapon === ty.weapon ? ty.model : undefined);
      const root = t.rig.root;
      root.position.copy(s.position);
      root.position.y += s.riderLift;
      root.rotation.set(0, s.heading, 0);
      root.scale.set(s.scaleW, s.scaleH, s.scaleW);
      t.rig.applyPose(s.pose, s.alive);
      root.updateMatrixWorld(true);
      const ln = t.lance;
      const lock = ln && s.mounted && s.alive ? s.lanceLock : 0;
      if (ln && lock > 0.01) {
        // 창대 각도를 말의 진행 방향에 고정: 손이 흔들려도 창은 (방향 + 카우치 기준 각도) 유지
        this.qa.setFromAxisAngle(Y_AXIS, s.heading).multiply(ln.rest);
        ln.obj.parent!.getWorldQuaternion(this.qb);
        this.qb.invert().multiply(this.qa);
        ln.obj.quaternion.copy(ln.local).slerp(this.qb, lock);
        ln.obj.updateMatrixWorld(true);
      }
      this.pushParts(t.parts);
      if (ln && lock > 0.01) ln.obj.quaternion.copy(ln.local);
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
