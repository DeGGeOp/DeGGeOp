import * as THREE from 'three';
import { Materials, Team, teamMaterial } from './Materials';
import { Pose } from './Pose';
import { createAxe, createBow, createDagger, createLance, createPitchfork, createShield, createSickle, createSpear, createSword, WeaponType } from './Weapons';
import type { UnitLook, WeaponModel } from '../core/config';

/**
 * 졸라맨 리그 (Group 계층 기반) — 둥글통통한 마네킹 스타일.
 *
 * root (월드 위치 + 바라보는 방향 yaw)
 *  └ body (발 기준 전신 기울기: 쓰러짐)
 *     └ pelvis (골반 높이 + 상하 흔들림)
 *        ├ torso ─ head (목 없음)
 *        │   ├ shoulderL ─ elbowL ─ handL
 *        │   └ shoulderR ─ elbowR ─ handR
 *        ├ hipL ─ kneeL
 *        └ hipR ─ kneeR
 *
 * 캐릭터 정면 = 로컬 +Z, 왼쪽 = +X.
 */

// ---------------------------------------------------------------------------
// 신체 치수 — 둥글통통한 마네킹 비율 (키 ≈ 1.66m, 머리 지름 ≈ 키의 28%)
// ---------------------------------------------------------------------------
const THIGH = 0.3;
const SHIN = 0.28;
const LEG_R = 0.09;
const FOOT_H = 0.085;
export const PELVIS_HEIGHT = THIGH + SHIN + FOOT_H + 0.02; // ≈ 0.585

const TORSO_TOP = 0.5; // 골반 기준 몸통 꼭대기 높이
export const HEAD_R = 0.23;
const HEAD_Y = TORSO_TOP + HEAD_R * 0.78; // 목 없이 몸통에 바로 붙음
const UPPER_ARM = 0.235;
const FOREARM = 0.215;
const ARM_R = 0.072;
const HAND_R = 0.088;
const SHOULDER_W = 0.205;
const SHOULDER_Y = 0.36;
const HIP_W = 0.1;

/** 서양배 모양 몸통: 아래가 넓고 위로 갈수록 좁아지는 회전체 */
function torsoGeometry() {
  const prof: [number, number][] = [
    [0.0, -0.13],
    [0.1, -0.125],
    [0.165, -0.095],
    [0.205, -0.04],
    [0.222, 0.04],
    [0.218, 0.13],
    [0.2, 0.23],
    [0.178, 0.32],
    [0.155, 0.4],
    [0.115, 0.47],
    [0.05, 0.505],
    [0.0, 0.51],
  ];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 20);
  g.scale(1, 1, 0.86); // 앞뒤로 살짝 납작하게
  return g;
}

/** 끝으로 갈수록 살짝 굵어지는 팔다리 (반경 r0 → r1, 길이 len, 아래로 뻗음) */
function limbGeometry(r0: number, r1: number, len: number) {
  const pts: THREE.Vector2[] = [];
  const seg = 6;
  // 위쪽 반구 (반경 r0, 관절 중심 y=0)
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * r0, Math.cos(a) * r0));
  }
  // 아래쪽 반구 (반경 r1, 중심 y=-len)
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI / 2 + (i / seg) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * r1, -len + Math.cos(a) * r1));
  }
  pts.reverse(); // Lathe는 아래→위 순서
  return new THREE.LatheGeometry(pts, 12);
}

// 공유 지오메트리 (모든 병사가 재사용)
const G = {
  torso: torsoGeometry(),
  head: new THREE.SphereGeometry(HEAD_R, 22, 16),
  shoulderBall: new THREE.SphereGeometry(ARM_R * 1.12, 10, 8),
  upperArm: limbGeometry(ARM_R, ARM_R * 0.95, UPPER_ARM),
  forearm: limbGeometry(ARM_R * 0.93, ARM_R * 1.02, FOREARM),
  hand: new THREE.SphereGeometry(HAND_R, 12, 9).scale(0.95, 1.05, 1),
  thigh: limbGeometry(LEG_R * 1.05, LEG_R * 0.95, THIGH),
  shin: limbGeometry(LEG_R * 0.92, LEG_R * 0.98, SHIN),
  // 뭉툭한 둥근 발: 앞으로 길쭉하고 바닥이 평평한 덩어리
  foot: new THREE.SphereGeometry(0.1, 12, 9).scale(0.9, 0.62, 1.35).translate(0, -0.012, 0.045),
  belt: new THREE.TorusGeometry(0.218, 0.018, 6, 24).scale(1, 1, 0.86).rotateX(Math.PI / 2),
  band: new THREE.TorusGeometry(HEAD_R * 0.99, 0.014, 5, 24).rotateX(Math.PI / 2),
};

/**
 * 농민 튜닉 (소매 없는 웃옷): 몸통보다 조금 큰 서양배 껍데기, 엉덩이 아래까지 내려오고
 * 아랫단은 들쭉날쭉 해진 모양.
 */
function tunicGeometry() {
  const prof: [number, number][] = [
    [0.262, -0.2],
    [0.25, -0.12],
    [0.24, -0.03],
    [0.242, 0.06],
    [0.236, 0.15],
    [0.218, 0.25],
    [0.196, 0.33],
    [0.165, 0.41],
    [0.12, 0.465],
  ];
  const g = new THREE.LatheGeometry(
    prof.map(([r, y]) => new THREE.Vector2(r, y)),
    20,
  );
  // 해진 아랫단: 맨 아래 줄 꼭짓점을 번갈아 올림
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > -0.19) continue;
    const ang = Math.atan2(pos.getX(i), pos.getZ(i));
    const k = Math.abs(Math.sin(ang * 5.5)) * 0.045 + (Math.sin(ang * 13) > 0.3 ? 0.02 : 0);
    pos.setY(i, pos.getY(i) + k);
  }
  g.computeVertexNormals();
  g.scale(1, 1, 0.88);
  return g;
}

/** 농민군 외형용 공유 지오메트리 */
const PG = {
  // 엮은 밀짚모자: 둥근 모자 머리 + 아래로 처진 넓은 챙
  hatBrim: new THREE.CylinderGeometry(HEAD_R * 0.98, HEAD_R * 1.78, 0.075, 22, 1, true),
  hatCrown: new THREE.SphereGeometry(HEAD_R * 0.9, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1),
  hatBand: new THREE.CylinderGeometry(HEAD_R * 0.92, HEAD_R * 0.94, 0.035, 16, 1, true),
  tunic: tunicGeometry(),
  /** 목둘레 가죽 테두리 */
  collar: new THREE.TorusGeometry(0.125, 0.018, 5, 16).scale(1, 1, 0.88).rotateX(Math.PI / 2),
  /** 가슴 끈 (앞여밈) */
  lacing: new THREE.BoxGeometry(0.035, 0.15, 0.02),
  /** 허리 밧줄 띠 + 늘어진 끈 */
  rope: new THREE.TorusGeometry(0.248, 0.016, 5, 22).scale(1, 1, 0.88).rotateX(Math.PI / 2),
  cord: new THREE.CylinderGeometry(0.009, 0.009, 0.2, 4),
  /** 등에 덧댄 천 조각 */
  patch: new THREE.PlaneGeometry(0.12, 0.1),
  /** 손목 가죽 토시 */
  cuff: new THREE.CylinderGeometry(ARM_R * 1.1, ARM_R * 1.12, 0.08, 10),
  /** 장화 윗단 (접힌 가죽) */
  bootTop: new THREE.CylinderGeometry(LEG_R * 1.2, LEG_R * 1.12, 0.09, 10),
};

function part(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function joint(name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export class Stickman {
  readonly root = new THREE.Group();
  readonly body: THREE.Group;
  readonly pelvis: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly shoulderL: THREE.Group;
  readonly shoulderR: THREE.Group;
  readonly elbowL: THREE.Group;
  readonly elbowR: THREE.Group;
  readonly handL: THREE.Group;
  readonly handR: THREE.Group;
  readonly hipL: THREE.Group;
  readonly hipR: THREE.Group;
  readonly kneeL: THREE.Group;
  readonly kneeR: THREE.Group;

  weapon: WeaponType | null = null;
  private weaponObjs: THREE.Object3D[] = [];

  /**
   * look: 외형 (없으면 정규군), variant: 같은 외형 안에서 조금씩 다른 모양 (조끼 색 등, 0 또는 1)
   */
  constructor(
    readonly team: Team,
    readonly look?: UnitLook,
    readonly variant = 0,
  ) {
    const body = Materials.body;
    // (torsoMesh 는 아래에서 할당)
    const tm = teamMaterial(team);

    this.body = joint('body', this.root);
    this.pelvis = joint('pelvis', this.body, 0, PELVIS_HEIGHT, 0);

    // 몸통 (squash & stretch 대상) + 팀 색 허리띠
    this.torso = joint('torso', this.pelvis, 0, 0, 0);
    this.torsoMesh = part(G.torso, body, this.torso);
    part(G.belt, tm, this.torsoMesh).position.y = 0.04;
    const peasant = look === 'peasant';
    if (peasant) {
      // 소매 없는 튜닉 (파랑 / 갈색) + 목 테두리 + 앞여밈 끈 + 밧줄 허리띠 + 등에 덧댄 천
      part(PG.tunic, variant ? Materials.clothBrown : Materials.clothBlue, this.torsoMesh);
      part(PG.collar, Materials.leather, this.torsoMesh).position.y = 0.455;
      const lace = part(PG.lacing, Materials.leather, this.torsoMesh);
      lace.position.set(0, 0.37, 0.165);
      lace.rotation.x = -0.45;
      part(PG.rope, Materials.rope, this.torsoMesh).position.y = 0.02;
      const cord = part(PG.cord, Materials.rope, this.torsoMesh);
      cord.position.set(0.12, -0.08, 0.2);
      cord.rotation.z = 0.15;
      const p = part(PG.patch, Materials.patch, this.torsoMesh);
      p.position.set(variant ? 0.06 : -0.06, variant ? 0.22 : 0.12, -0.222);
      p.rotation.set(0, Math.PI, variant ? 0.3 : -0.2);
    }

    // 머리: 목 없이 몸통 위에 바로 + 팀 색 머리띠
    this.head = joint('head', this.torso, 0, HEAD_Y, 0);
    part(G.head, body, this.head);
    if (look === 'peasant') {
      // 밀짚모자 (팀 색 띠로 진영 구분) — 머리 위에 살짝 기울여 씀
      const hat = joint('hat', this.head, 0, HEAD_R * 0.5, -0.01);
      hat.rotation.x = -0.1 + (variant ? 0.07 : 0);
      hat.rotation.z = variant ? 0.06 : -0.05;
      part(PG.hatBrim, Materials.straw, hat).position.y = -0.005;
      part(PG.hatCrown, Materials.strawDark, hat).position.y = 0.03;
      part(PG.hatBand, tm, hat).position.y = 0.045;
    } else {
      const band = part(G.band, tm, this.head);
      band.position.y = HEAD_R * 0.3;
      band.rotation.x = -0.15;
    }

    // 팔: 어깨 구체로 몸통과 이음매를 메움
    this.shoulderL = joint('shoulderL', this.torso, SHOULDER_W, SHOULDER_Y, 0);
    this.shoulderR = joint('shoulderR', this.torso, -SHOULDER_W, SHOULDER_Y, 0);
    part(G.shoulderBall, body, this.shoulderL);
    part(G.shoulderBall, body, this.shoulderR);
    part(G.upperArm, body, this.shoulderL);
    part(G.upperArm, body, this.shoulderR);
    this.elbowL = joint('elbowL', this.shoulderL, 0, -UPPER_ARM, 0);
    this.elbowR = joint('elbowR', this.shoulderR, 0, -UPPER_ARM, 0);
    part(G.forearm, body, this.elbowL);
    part(G.forearm, body, this.elbowR);
    if (peasant) {
      // 손목 가죽 토시
      for (const e of [this.elbowL, this.elbowR]) part(PG.cuff, Materials.leather, e).position.y = -FOREARM + 0.03;
    }
    this.handL = joint('handL', this.elbowL, 0, -FOREARM - 0.03, 0);
    this.handR = joint('handR', this.elbowR, 0, -FOREARM - 0.03, 0);
    part(G.hand, body, this.handL);
    part(G.hand, body, this.handR);

    // 다리: 짧고 굵게 (엉덩이 관절은 몸통 아랫부분 안쪽에 숨겨짐)
    this.hipL = joint('hipL', this.pelvis, HIP_W, -0.02, 0);
    this.hipR = joint('hipR', this.pelvis, -HIP_W, -0.02, 0);
    // 농민: 회색 바지 + 무릎 아래 갈색 장화
    const legMat = peasant ? Materials.trousers : body;
    const bootMat = peasant ? Materials.boot : body;
    part(G.thigh, legMat, this.hipL);
    part(G.thigh, legMat, this.hipR);
    this.kneeL = joint('kneeL', this.hipL, 0, -THIGH, 0);
    this.kneeR = joint('kneeR', this.hipR, 0, -THIGH, 0);
    part(G.shin, bootMat, this.kneeL);
    part(G.shin, bootMat, this.kneeR);
    if (peasant) for (const k of [this.kneeL, this.kneeR]) part(PG.bootTop, Materials.bootDark, k).position.y = -0.05;
    const footL = joint('footL', this.kneeL, 0, -SHIN - 0.03, 0);
    const footR = joint('footR', this.kneeR, 0, -SHIN - 0.03, 0);
    part(G.foot, bootMat, footL);
    part(G.foot, bootMat, footR);
    this.footL = footL;
    this.footR = footR;
  }

  readonly torsoMesh: THREE.Mesh;
  private footL: THREE.Group;
  private footR: THREE.Group;

  /** 무기 장착 (기존 무기 제거) */
  /** 기병창 오브젝트 (렌더러가 진행 방향으로 고정할 때 사용) */
  get lanceObj(): THREE.Object3D | null {
    return this.weapon === 'lance' ? (this.weaponObjs[0] ?? null) : null;
  }

  setWeapon(type: WeaponType | null, model?: WeaponModel) {
    for (const o of this.weaponObjs) o.removeFromParent();
    this.weaponObjs = [];
    this.weapon = type;
    if (type === 'spear' && model === 'pitchfork') {
      const fork = createPitchfork();
      fork.rotation.x = -0.15;
      this.handR.add(fork);
      this.weaponObjs.push(fork);
      return;
    }
    if (type === 'sword' && model === 'farmTool') {
      // 방패 없이 낫 또는 도끼 (variant)
      const tool = this.variant ? createAxe() : createSickle();
      tool.rotation.x = -0.25;
      this.handR.add(tool);
      this.weaponObjs.push(tool);
      return;
    }
    switch (type) {
      case 'sword': {
        const sword = createSword();
        sword.rotation.x = -0.25;
        this.handR.add(sword);
        const shield = createShield(this.team);
        // 왼팔 바깥쪽에 붙임
        shield.position.set(0.1, -0.1, 0.02);
        this.elbowL.add(shield);
        this.weaponObjs.push(sword, shield);
        break;
      }
      case 'spear': {
        const spear = createSpear();
        spear.rotation.x = -0.15;
        this.handR.add(spear);
        this.weaponObjs.push(spear);
        break;
      }
      case 'lance': {
        const lance = createLance(this.team);
        this.handR.add(lance);
        this.weaponObjs.push(lance);
        break;
      }
      case 'bow': {
        const bow = createBow();
        bow.rotation.x = 0.6; // 팔뚝 기울기를 상쇄해 활을 세움
        this.handL.add(bow);
        this.weaponObjs.push(bow);
        break;
      }
      case 'dagger': {
        const dagger = createDagger();
        dagger.rotation.x = -0.25;
        this.handR.add(dagger);
        // 활은 등에 비스듬히 멤 (몸통 뒤 = -Z)
        const bow = createBow();
        bow.position.set(0, 0.28, -0.2);
        bow.rotation.set(Math.PI, 0, 0.75);
        this.torso.add(bow);
        this.weaponObjs.push(dagger, bow);
        break;
      }
    }
  }

  /** 창 자루 위 왼손이 잡을 지점 (창 로컬 좌표) */
  private static readonly SPEAR_GRIP = new THREE.Vector3(0, -0.42, 0);

  /**
   * 포즈(관절 각도)를 리그에 적용.
   * ik=true 이고 창을 든 경우, 왼팔은 2본 IK로 창 자루를 잡도록 보정한다.
   */
  applyPose(p: Pose, ik = true) {
    this.body.rotation.set(p.bodyPitch, 0, p.bodyRoll);
    this.body.position.y = p.bodyLift;
    // 몸통 출렁임: 세로로 늘면 가로로 줄어 부피 유지
    const sq = p.squash;
    this.torsoMesh.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    this.pelvis.position.y = PELVIS_HEIGHT + p.pelvisY;

    this.torso.rotation.set(p.torsoPitch, p.torsoYaw, p.torsoRoll, 'YXZ');
    this.head.rotation.set(p.headPitch - p.torsoPitch * 0.5, p.headYaw, 0, 'YXZ');
    this.head.position.y = HEAD_Y * (1 + sq * 0.8);
    this.head.scale.setScalar(p.headScale);

    // 어깨: X = 앞뒤(앞이 음수), Z = 벌리기(왼쪽 +), Y = 비틀기(안쪽 +)
    this.shoulderL.rotation.set(-p.shoulderL, -p.shoulderTwistL, p.shoulderAbdL, 'ZYX');
    this.shoulderR.rotation.set(-p.shoulderR, p.shoulderTwistR, -p.shoulderAbdR, 'ZYX');
    this.elbowL.rotation.x = -p.elbowL;
    this.elbowR.rotation.x = -p.elbowR;

    // 다리: 몸통 기울기 보정은 하지 않음 (골반 기준)
    this.hipL.rotation.set(-p.hipL, 0, p.hipAbdL, 'ZYX');
    this.hipR.rotation.set(-p.hipR, 0, -p.hipAbdR, 'ZYX');
    this.kneeL.rotation.x = p.kneeL;
    this.kneeR.rotation.x = p.kneeR;
    // 발은 대략 수평 유지
    this.footL.rotation.x = p.hipL - p.kneeL;
    this.footR.rotation.x = p.hipR - p.kneeR;

    if (ik && this.weapon === 'spear' && this.weaponObjs[0]) this.solveLeftArmTo(this.weaponObjs[0], Stickman.SPEAR_GRIP);
    // 활: 팔을 내리면 세워 들고, 앞으로 뻗으면 팔과 수직(조준) → 팔 각도에 맞춰 손목 회전
    if (this.weapon === 'bow' && this.weaponObjs[0]) {
      const arm = p.shoulderL + p.elbowL - p.torsoPitch;
      this.weaponObjs[0].rotation.x = Math.min(Math.PI / 2, Math.max(0.6, arm));
    }
  }

  /** 왼팔 2본 IK: 왼손이 obj 로컬 좌표 point에 닿도록 어깨/팔꿈치 회전 설정 */
  private solveLeftArmTo(obj: THREE.Object3D, point: THREE.Vector3) {
    const v = IK.v;
    this.torso.updateMatrixWorld(true);
    IK.inv.copy(this.torso.matrixWorld).invert();
    v.copy(point).applyMatrix4(obj.matrixWorld).applyMatrix4(IK.inv).sub(this.shoulderL.position);
    const a = UPPER_ARM;
    const b = FOREARM + 0.03;
    const d = THREE.MathUtils.clamp(v.length(), Math.abs(a - b) + 0.02, a + b - 0.002);
    v.normalize();
    // 팔꿈치 굽힘 (0 = 일자)
    const cosInner = (a * a + b * b - d * d) / (2 * a * b);
    const e = Math.PI - Math.acos(THREE.MathUtils.clamp(cosInner, -1, 1));
    this.elbowL.rotation.set(-e, 0, 0);
    // 어깨 기준 손 위치 방향 (팔꿈치 굽힘 반영) → 목표 방향으로 회전
    IK.hand.set(0, -a - b * Math.cos(e), b * Math.sin(e)).normalize();
    IK.q1.setFromUnitVectors(IK.hand, v);
    // 팔꿈치가 아래·바깥을 향하도록 목표축 기준으로 비틀기
    IK.elbow.set(0, -a, 0).applyQuaternion(IK.q1);
    IK.elbow.addScaledVector(v, -IK.elbow.dot(v));
    IK.pole.copy(IK.POLE).addScaledVector(v, -IK.POLE.dot(v));
    const ang = Math.atan2(IK.cross.crossVectors(IK.elbow, IK.pole).dot(v), IK.elbow.dot(IK.pole));
    IK.q2.setFromAxisAngle(v, ang);
    this.shoulderL.quaternion.copy(IK.q2.multiply(IK.q1));
  }
}

/** IK 계산용 임시 객체 (할당 방지) */
const IK = {
  v: new THREE.Vector3(),
  hand: new THREE.Vector3(),
  elbow: new THREE.Vector3(),
  pole: new THREE.Vector3(),
  cross: new THREE.Vector3(),
  POLE: new THREE.Vector3(0.7, -1, -0.4).normalize(),
  inv: new THREE.Matrix4(),
  q1: new THREE.Quaternion(),
  q2: new THREE.Quaternion(),
};

/** 서 있을 때 지면 기준 머리 중심 높이 (머리 분리 연출용) */
export const HEAD_CENTER_HEIGHT = PELVIS_HEIGHT + HEAD_Y;
