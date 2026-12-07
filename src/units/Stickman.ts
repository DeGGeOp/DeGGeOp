import * as THREE from 'three';
import { Materials, Team, teamMaterial } from './Materials';
import { Pose } from './Pose';
import { createBow, createLance, createShield, createSpear, createSword, WeaponType } from './Weapons';

/**
 * 졸라맨 리그 (Group 계층 기반).
 *
 * root (월드 위치 + 바라보는 방향 yaw)
 *  └ body (발 기준 전신 기울기: 쓰러짐)
 *     └ pelvis (골반 높이 + 상하 흔들림)
 *        ├ torso ─ neck/head
 *        │   ├ shoulderL ─ elbowL ─ handL
 *        │   └ shoulderR ─ elbowR ─ handR
 *        ├ hipL ─ kneeL
 *        └ hipR ─ kneeR
 *
 * 캐릭터 정면 = 로컬 +Z, 왼쪽 = +X.
 */

export const PELVIS_HEIGHT = 0.95;

// 신체 치수
const TORSO_LEN = 0.5;
const TORSO_R = 0.13;
const HEAD_R = 0.135;
const UPPER_ARM = 0.29;
const FOREARM = 0.27;
const ARM_R = 0.048;
const THIGH = 0.45;
const SHIN = 0.45;
const LEG_R = 0.062;
const SHOULDER_W = 0.2;
const HIP_W = 0.095;

// 공유 지오메트리 (모든 병사가 재사용)
const G = {
  torso: new THREE.CapsuleGeometry(TORSO_R, TORSO_LEN - TORSO_R, 6, 12).translate(0, TORSO_LEN / 2, 0),
  pelvis: new THREE.SphereGeometry(0.115, 12, 8).scale(1.15, 0.8, 0.9),
  head: new THREE.SphereGeometry(HEAD_R, 18, 14),
  neck: new THREE.CylinderGeometry(0.04, 0.05, 0.1, 8),
  upperArm: new THREE.CapsuleGeometry(ARM_R, UPPER_ARM, 4, 8).translate(0, -UPPER_ARM / 2, 0),
  forearm: new THREE.CapsuleGeometry(ARM_R * 0.9, FOREARM, 4, 8).translate(0, -FOREARM / 2, 0),
  hand: new THREE.SphereGeometry(ARM_R * 1.15, 8, 6),
  thigh: new THREE.CapsuleGeometry(LEG_R, THIGH, 4, 8).translate(0, -THIGH / 2, 0),
  shin: new THREE.CapsuleGeometry(LEG_R * 0.88, SHIN, 4, 8).translate(0, -SHIN / 2, 0),
  foot: new THREE.CapsuleGeometry(0.045, 0.1, 4, 8).rotateX(Math.PI / 2).translate(0, 0, 0.04),
  belt: new THREE.TorusGeometry(TORSO_R + 0.005, 0.028, 6, 16).rotateX(Math.PI / 2),
  band: new THREE.TorusGeometry(HEAD_R * 0.98, 0.018, 5, 16).rotateX(Math.PI / 2),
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

  constructor(readonly team: Team) {
    const body = Materials.body;
    const tm = teamMaterial(team);

    this.body = joint('body', this.root);
    this.pelvis = joint('pelvis', this.body, 0, PELVIS_HEIGHT, 0);
    part(G.pelvis, body, this.pelvis);

    // 몸통 + 팀 색 허리띠
    this.torso = joint('torso', this.pelvis, 0, 0.04, 0);
    part(G.torso, body, this.torso);
    part(G.belt, tm, this.torso).position.y = 0.06;

    // 목 + 머리 + 팀 색 머리띠
    const neck = joint('neck', this.torso, 0, TORSO_LEN + 0.02, 0);
    part(G.neck, Materials.joint, neck);
    this.head = joint('head', neck, 0, 0.05 + HEAD_R * 0.9, 0);
    part(G.head, body, this.head);
    const band = part(G.band, tm, this.head);
    band.position.y = HEAD_R * 0.25;
    band.rotation.x = -0.12;

    // 팔
    const shY = TORSO_LEN - 0.06;
    this.shoulderL = joint('shoulderL', this.torso, SHOULDER_W, shY, 0);
    this.shoulderR = joint('shoulderR', this.torso, -SHOULDER_W, shY, 0);
    part(G.upperArm, body, this.shoulderL);
    part(G.upperArm, body, this.shoulderR);
    this.elbowL = joint('elbowL', this.shoulderL, 0, -UPPER_ARM, 0);
    this.elbowR = joint('elbowR', this.shoulderR, 0, -UPPER_ARM, 0);
    part(G.forearm, body, this.elbowL);
    part(G.forearm, body, this.elbowR);
    this.handL = joint('handL', this.elbowL, 0, -FOREARM - 0.02, 0);
    this.handR = joint('handR', this.elbowR, 0, -FOREARM - 0.02, 0);
    part(G.hand, Materials.joint, this.handL);
    part(G.hand, Materials.joint, this.handR);

    // 다리
    this.hipL = joint('hipL', this.pelvis, HIP_W, -0.02, 0);
    this.hipR = joint('hipR', this.pelvis, -HIP_W, -0.02, 0);
    part(G.thigh, body, this.hipL);
    part(G.thigh, body, this.hipR);
    this.kneeL = joint('kneeL', this.hipL, 0, -THIGH, 0);
    this.kneeR = joint('kneeR', this.hipR, 0, -THIGH, 0);
    part(G.shin, body, this.kneeL);
    part(G.shin, body, this.kneeR);
    // 발: 정강이 끝, 발목은 지면과 평행하게 보이도록 applyPose에서 보정
    const footL = joint('footL', this.kneeL, 0, -SHIN - 0.02, 0);
    const footR = joint('footR', this.kneeR, 0, -SHIN - 0.02, 0);
    part(G.foot, Materials.joint, footL);
    part(G.foot, Materials.joint, footR);
    this.footL = footL;
    this.footR = footR;
  }

  private footL: THREE.Group;
  private footR: THREE.Group;

  /** 무기 장착 (기존 무기 제거) */
  setWeapon(type: WeaponType | null) {
    for (const o of this.weaponObjs) o.removeFromParent();
    this.weaponObjs = [];
    this.weapon = type;
    switch (type) {
      case 'sword': {
        const sword = createSword();
        sword.rotation.x = -0.25;
        this.handR.add(sword);
        const shield = createShield(this.team);
        // 왼팔 바깥쪽에 붙임
        shield.position.set(0.07, 0.12, 0);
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
    }
  }

  /** 포즈(관절 각도)를 리그에 적용 */
  applyPose(p: Pose) {
    this.body.rotation.set(p.bodyPitch, 0, p.bodyRoll);
    this.body.position.y = p.bodyLift;
    this.pelvis.position.y = PELVIS_HEIGHT + p.pelvisY;

    this.torso.rotation.set(p.torsoPitch, p.torsoYaw, p.torsoRoll, 'YXZ');
    this.head.rotation.x = p.headPitch - p.torsoPitch * 0.5;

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
  }
}
