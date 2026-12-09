import * as THREE from 'three';
import { Soldier } from '../units/Soldier';
import { Stickman } from '../units/Stickman';
import { Team } from '../units/Materials';
import { WeaponType } from '../units/Weapons';
import { LooseHead } from '../units/LooseHead';
import { HorseRig } from '../units/Horse';
import { copyPose, createPose, Pose } from '../units/Pose';
import { SHIELD_ROLES, shieldArmPose } from './TowerShield';
import { idlePose, seatPose } from '../animations/locomotion';
import { CONFIG, UnitClass, UnitLook, WeaponModel } from '../core/config';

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
  /** 인스턴스 컬러 사용 (팀 색 천) */
  tinted: boolean;
}

/** 템플릿 부위: 메시 + 배치 + (인스턴스 컬러) + 먼 거리 생략 여부 */
interface Part {
  mesh: THREE.Mesh;
  batch: Batch;
  color: THREE.Color | null;
  lod: boolean;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

interface Template {
  rig: Stickman;
  parts: Part[];
  /** 머리 그룹 안의 부위들 (떨어진 머리 렌더링용, 머리 그룹 기준 로컬 행렬) */
  headParts: { local: THREE.Matrix4; batch: Batch; color: THREE.Color | null }[];
  /** 기병창: 기본 로컬 회전 + 안장 위 카우치 자세에서의 몸(root) 기준 회전 */
  lance?: { obj: THREE.Object3D; local: THREE.Quaternion; rest: THREE.Quaternion };
  /** 대방패병 탑방패: 기본 자세에서 팔(elbowL) 기준 위치 */
  tower?: { obj: THREE.Object3D; localPos: THREE.Vector3 };
}

export class SoldierRenderer {
  private batches = new Map<string, Batch>();
  private templates = new Map<string, Template>();
  private horses = new Map<string, { rig: HorseRig; parts: Part[] }>();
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

  private getBatch(geo: THREE.BufferGeometry, mat: THREE.Material, tinted = false): Batch {
    const key = geo.uuid + '|' + (mat as THREE.Material).uuid;
    let b = this.batches.get(key);
    if (!b) {
      b = { mesh: this.makeMesh(geo, mat, 64, tinted), capacity: 64, count: 0, tinted };
      this.batches.set(key, b);
    }
    return b;
  }

  /** 메시 → 부위 (userData.color = 인스턴스 컬러, userData.lod = 먼 거리 생략) */
  private toPart(mesh: THREE.Mesh): Part {
    const c = mesh.userData.color as number | undefined;
    return {
      mesh,
      batch: this.getBatch(mesh.geometry, mesh.material as THREE.Material, c !== undefined),
      color: c !== undefined ? new THREE.Color(c) : null,
      lod: !!mesh.userData.lod,
    };
  }

  private makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number, tinted = false) {
    const m = new THREE.InstancedMesh(geo, mat, capacity);
    if (tinted) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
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
    const m = this.makeMesh(old.geometry, old.material as THREE.Material, cap, b.tinted);
    // 기존 행렬·색 복사
    (m.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
    if (old.instanceColor && m.instanceColor) (m.instanceColor.array as Float32Array).set(old.instanceColor.array as Float32Array);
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
  private getTemplate(team: Team, weapon: WeaponType, ghost = false, look?: UnitLook, variant = 0, model?: WeaponModel, kit: UnitClass = 'sword'): Template {
    const key = team + '|' + weapon + '|' + (model ?? '') + '|' + (look ? look + variant : kit) + (ghost ? '|ghost' : '');
    let t = this.templates.get(key);
    if (!t) {
      const rig = new Stickman(team, look, variant, kit);
      rig.setWeapon(weapon, model);
      if (ghost) this.ghostify(rig.root);
      const parts: Template['parts'] = [];
      rig.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) parts.push(this.toPart(mesh));
      });
      // 떨어진 머리: 머리 그룹 기준 로컬 행렬 (투구처럼 한 단계 더 들어간 부위도)
      const headParts: Template['headParts'] = [];
      rig.root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(rig.head.matrixWorld).invert();
      rig.head.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const p = this.toPart(mesh);
        headParts.push({ local: new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld), batch: p.batch, color: p.color });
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
      const ts = rig.towerShieldObj;
      if (ts) {
        // 기본 검 자세에서 방패가 몸 기준 'hold' 자리에 오도록 팔 기준 위치·회전을 정함 (죽으면 팔을 따라 이대로)
        const p = createPose();
        idlePose(p, 0, 'sword');
        rig.root.position.set(0, 0, 0);
        rig.root.rotation.set(0, 0, 0);
        rig.root.scale.set(1, 1, 1);
        rig.applyPose(p);
        rig.root.updateMatrixWorld(true);
        const el = ts.parent!;
        const inv = new THREE.Matrix4().copy(el.matrixWorld).invert();
        const h = SHIELD_ROLES.hold;
        const localPos = h.pos.clone().applyMatrix4(inv);
        const qe = el.getWorldQuaternion(new THREE.Quaternion()).invert();
        ts.position.copy(localPos);
        ts.quaternion.copy(qe.multiply(h.quat));
        ts.updateMatrixWorld(true);
        t.tower = { obj: ts, localPos };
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
      const parts: Part[] = [];
      rig.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) parts.push(this.toPart(mesh));
      });
      h = { rig, parts };
      this.horses.set(key, h);
    }
    return h;
  }

  /** far = 카메라에서 멀어 작은 장식을 생략 */
  private pushParts(parts: Part[], far = false) {
    for (const part of parts) {
      if (far && part.lod) continue;
      const b = part.batch;
      this.ensure(b, b.count + 1);
      if (part.color) b.mesh.setColorAt(b.count, part.color);
      b.mesh.setMatrixAt(b.count++, part.mesh.matrixWorld);
    }
  }
  private camPos = new THREE.Vector3();
  private tPose = createPose();
  private sv = new THREE.Vector3();
  private sv2 = new THREE.Vector3();
  private sq = new THREE.Quaternion();
  private sq2 = new THREE.Quaternion();
  private sm = new THREE.Matrix4();
  private ss = new THREE.Vector3();

  /**
   * 탑방패 자리: 평소엔 팔을 따라 움직이되 늘 똑바로 세움(몸 기준 hold 회전),
   * 방패 대형 진행도 tp 만큼 역할 자리(정면·옆·지붕)로 옮김. 부위 행렬을 직접 써 넣음
   */
  private placeShield(obj: THREE.Object3D, root: THREE.Object3D, scale: number, role: 'front' | 'left' | 'right' | 'roof' | null, tp: number) {
    // 팔을 따라가는 위치 (템플릿 로컬 그대로)
    this.sv.setFromMatrixPosition(obj.matrixWorld);
    this.sq.copy(root.quaternion).multiply(SHIELD_ROLES.hold.quat);
    if (role) {
      const r = SHIELD_ROLES[role];
      this.sv2.copy(r.pos).applyMatrix4(root.matrixWorld);
      this.sv.lerp(this.sv2, tp);
      this.sq2.copy(root.quaternion).multiply(r.quat);
      this.sq.slerp(this.sq2, tp);
    }
    this.ss.setScalar(scale);
    this.sm.compose(this.sv, this.sq, this.ss);
    obj.matrixWorld.copy(this.sm);
    for (const c of obj.children) c.matrixWorld.multiplyMatrices(this.sm, c.matrix);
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
    this.camPos.setFromMatrixPosition(camera.matrixWorld);
    const dd = CONFIG.render.detailDist * CONFIG.render.lodScale;
    const detail2 = dd * dd;

    for (const s of soldiers) {
      if (!s.visible) continue;
      // 숲 은폐: 상대 부대는 그리지 않음, 자기 부대는 반투명
      const ghost = s.alive && s.unit.hidden;
      if (ghost && s.team !== view) continue;
      this.sphere.center.set(s.position.x, s.position.y + 1, s.position.z);
      this.sphere.radius = s.mounted ? 3.2 : 2.2;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      this.drawn++;
      const far = this.camPos.distanceToSquared(s.position) > detail2;

      if (s.mounted) {
        const h = this.getHorse(s.team, ghost);
        const hp = s.alive ? s.position : s.horsePos;
        h.rig.root.position.copy(hp);
        h.rig.root.rotation.set(0, s.alive ? s.heading : s.horseHeading, 0);
        h.rig.applyPose(s.horsePose);
        h.rig.root.updateMatrixWorld(true);
        this.pushParts(h.parts, far);
      }

      const ty = s.type;
      // 궁병 단검 전환 등 기본 무기가 아닐 때는 무기 모양을 쓰지 않음
      // 쇠뇌병은 짧은 검을 들어도 쇠뇌 모양(등에 멘 쇠뇌)을 씀
      const t = this.getTemplate(s.team, s.weapon, ghost, ty.look, ty.look ? s.variant : 0, s.weapon === ty.weapon || ty.model === 'crossbow' ? ty.model : undefined, ty.cls);
      t.rig.xbState = s.direct ? s.xb : null;
      const root = t.rig.root;
      root.position.copy(s.position);
      root.position.y += s.riderLift;
      root.rotation.set(0, s.heading, 0);
      root.scale.set(s.scaleW, s.scaleH, s.scaleW);
      t.rig.pikeAngle = s.pikeAngle;
      // 대방패병 방패 대형: 왼팔을 역할 자세로
      const tw = t.tower;
      const tp = tw && s.alive ? s.unit.testudoP : 0;
      const role = tp > 0.001 ? s.testudoRole : null;
      let pose: Pose = s.pose;
      if (role) {
        pose = copyPose(s.pose, this.tPose);
        shieldArmPose(pose, role, tp);
      }
      t.rig.applyPose(pose, s.alive);
      root.updateMatrixWorld(true);
      if (tw && s.alive) this.placeShield(tw.obj, root, s.scaleH, role, tp);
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
      this.pushParts(t.parts, far);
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
        if (part.color) b.mesh.setColorAt(b.count, part.color);
        b.mesh.setMatrixAt(b.count++, this.hm2);
      }
    }

    for (const b of this.batches.values()) {
      b.mesh.count = b.count;
      if (b.count > 0) {
        b.mesh.instanceMatrix.needsUpdate = true;
        if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
