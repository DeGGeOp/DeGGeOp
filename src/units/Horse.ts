import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Team, Materials, tinted, detail } from './Materials';
import { HERALDRY } from './Heraldry';

/**
 * 말 리그 — 졸라맨과 같은 둥근 마네킹 스타일.
 *
 * root (월드 위치 + 방향)
 *  └ body (몸통 높이/기울기: 걸음 들썩임, 쓰러짐)
 *     ├ 몸통(캡슐) · 가슴 · 엉덩이 · 안장 천(팀 색) · 안장
 *     ├ neck ─ head (귀)
 *     ├ tail
 *     └ 다리 4개: hip ─ knee ─ 발굽
 *
 * 정면 = 로컬 +Z. 기수는 SADDLE_LIFT 높이에 앉는다.
 */

export const HORSE_BODY_Y = 1.12;
/** 기수 root 를 들어 올릴 높이 (골반이 안장 위에 오도록) */
export const SADDLE_LIFT = 0.97;

export const HorseMaterials = {
  /** 갈색 털 · 짙은 갈기/꼬리 · 발굽 */
  coat: new THREE.MeshStandardMaterial({ color: 0x6e4529, roughness: 0.72 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.9 }),
  hoof: new THREE.MeshStandardMaterial({ color: 0x3a332d, roughness: 0.7 }),
};

/** 말 포즈 (라디안, 다리 +가 앞으로) */
export interface HorsePose {
  bob: number;
  lift: number; // 쓰러졌을 때 몸통 높이 보정 (음수 = 낮춤)
  pitch: number;
  roll: number;
  neck: number; // 수직 기준 앞으로 기울기
  head: number;
  tail: number;
  hipFL: number;
  kneeFL: number;
  hipFR: number;
  kneeFR: number;
  hipBL: number;
  kneeBL: number;
  hipBR: number;
  kneeBR: number;
}

export function createHorsePose(): HorsePose {
  return {
    bob: 0, lift: 0, pitch: 0, roll: 0, neck: 0.55, head: 0.2, tail: 0.35,
    hipFL: 0, kneeFL: 0, hipFR: 0, kneeFR: 0, hipBL: -0.1, kneeBL: 0.15, hipBR: -0.1, kneeBR: 0.15,
  };
}

const sstep = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// 다리별 위상 (주기 비율): 속보(대각선 쌍) → 질주(뒷다리 먼저, 앞다리 나중)
const TROT = { FL: 0, BR: 0, FR: 0.5, BL: 0.5 };
const GALLOP = { BL: 0, BR: 0.12, FL: 0.48, FR: 0.6 };

/** 걸음 1주기당 이동 거리 */
export function horseStride(speed: number) {
  return 2.2 + sstep(speed, 2.5, 5.5) * 2.4;
}

/** 이동 속도·위상으로 걸음 포즈 계산 (멈춰 있으면 꼬리/고개 잔동작) */
export function horseGait(out: HorsePose, phase: number, speed: number, time: number, seed: number): HorsePose {
  const gal = sstep(speed, 3.0, 5.0);
  const mv = sstep(speed, 0.05, 0.9);
  const amp = mv * (0.32 + gal * 0.3);
  const kneeAmp = mv * (0.65 + gal * 0.5);
  const legs: [keyof typeof TROT, boolean][] = [
    ['FL', true],
    ['FR', true],
    ['BL', false],
    ['BR', false],
  ];
  for (const [leg, front] of legs) {
    const off = TROT[leg] + (GALLOP[leg] - TROT[leg]) * gal;
    const a = phase + off * Math.PI * 2;
    const hip = Math.sin(a) * amp;
    const swing = Math.max(0, Math.cos(a)); // 다리가 앞으로 나가는 구간에 무릎을 굽힘
    if (front) {
      out[`hip${leg}` as 'hipFL'] = hip + gal * 0.08;
      out[`knee${leg}` as 'kneeFL'] = swing * kneeAmp;
    } else {
      out[`hip${leg}` as 'hipBL'] = hip - 0.1 - gal * 0.05;
      out[`knee${leg}` as 'kneeBL'] = 0.15 + swing * kneeAmp * 0.8;
    }
  }
  // 속보는 한 주기에 두 번, 질주는 한 번 크게 들썩임
  out.bob = mv * ((1 - gal) * 0.03 * Math.sin(phase * 2) + gal * 0.07 * Math.sin(phase + 0.6));
  out.pitch = gal * 0.07 * Math.sin(phase + 1.4);
  out.roll = 0;
  out.lift = 0;
  const idle = 1 - mv;
  out.neck = 0.55 + gal * 0.35 + gal * 0.08 * Math.sin(phase + 2) + idle * 0.06 * Math.sin(time * 0.4 + seed * 7);
  out.head = 0.2 - gal * 0.1 + idle * 0.15 * Math.max(0, Math.sin(time * 0.23 + seed * 3)); // 가끔 고개를 숙임
  out.tail = 0.35 + gal * 0.55 + Math.sin(time * 1.7 + seed * 6) * (0.08 + idle * 0.06);
  return out;
}

/** 방향 전환 때의 짧은 말 동작 */
export type HorseTurnMotion = 'rear' | 'toss' | 'stamp' | 'shake';
export const HORSE_TURN_MOTIONS: HorseTurnMotion[] = ['rear', 'toss', 'stamp', 'shake'];
/** 동작 길이 (초) */
export const HORSE_TURN_DURATION: Record<HorseTurnMotion, number> = { rear: 1.0, toss: 0.75, stamp: 0.7, shake: 0.8 };

/**
 * horseGait 결과 위에 회전 동작을 덧입힘. t = 경과 시간(초).
 *  rear: 앞발을 살짝 들며 상체를 세움 / toss: 고개를 위아래로 크게 흔듦
 *  stamp: 앞발 한쪽으로 땅을 구름 / shake: 몸을 좌우로 흔들며 고개 털기
 */
export function horseTurnOverlay(out: HorsePose, kind: HorseTurnMotion, t: number, seed: number) {
  const T = HORSE_TURN_DURATION[kind];
  if (t < 0 || t >= T) return;
  const k = t / T;
  const env = Math.sin(Math.PI * k); // 0 → 1 → 0
  const side = seed < 0.5 ? 1 : -1;
  switch (kind) {
    case 'rear': {
      const p = 0.42 * env * env;
      out.pitch += p;
      out.lift += 0.5 * Math.sin(p) + 0.05 * env;
      out.hipFL += 0.75 * env;
      out.kneeFL += 1.5 * env;
      out.hipFR += 0.6 * env;
      out.kneeFR += 1.3 * Math.sin(Math.PI * Math.min(1, k * 1.15));
      // 뒷다리는 몸이 기운 만큼 앞으로 → 땅을 디딘 채 유지
      out.hipBL += p;
      out.hipBR += p;
      out.neck -= 0.35 * env;
      out.head -= 0.25 * env;
      out.tail += 0.3 * env;
      break;
    }
    case 'toss': {
      out.neck += -0.45 * env * Math.sin(k * Math.PI * 3);
      out.head += 0.35 * env * Math.sin(k * Math.PI * 3 + 0.8);
      out.tail += 0.25 * env;
      break;
    }
    case 'stamp': {
      const hit = Math.max(0, Math.sin(k * Math.PI * 2));
      if (side > 0) {
        out.hipFL += 0.55 * hit;
        out.kneeFL += 1.2 * hit;
      } else {
        out.hipFR += 0.55 * hit;
        out.kneeFR += 1.2 * hit;
      }
      out.neck += 0.2 * env;
      out.head += 0.2 * env;
      break;
    }
    case 'shake': {
      out.roll += 0.08 * env * Math.sin(k * Math.PI * 4) * side;
      out.neck += 0.3 * env * Math.sin(k * Math.PI * 5);
      out.head -= 0.2 * env;
      out.tail += 0.35 * env * Math.sin(k * Math.PI * 6);
      break;
    }
  }
}

/** 쓰러진 말 (옆으로 누움): k = 0→1 진행도 */
export function horseFallen(out: HorsePose, k: number, side: number, seed: number) {
  const e = k * k; // 처음엔 천천히, 점점 빠르게
  out.roll = side * (Math.PI / 2 - 0.12) * e;
  out.lift = -(HORSE_BODY_Y - 0.36) * e;
  out.pitch = 0;
  out.bob = 0;
  out.neck = 0.55 + 0.9 * e;
  out.head = 0.2 - 0.4 * e;
  out.tail = 0.3 + 0.6 * e;
  const j = (n: number) => Math.sin(seed * 31 + n * 7.3) * 0.25;
  out.hipFL = (0.35 + j(1)) * e;
  out.hipFR = (0.15 + j(2)) * e;
  out.hipBL = (-0.35 + j(3)) * e;
  out.hipBR = (-0.15 + j(4)) * e;
  out.kneeFL = (0.3 + j(5)) * e;
  out.kneeFR = (0.6 + j(6)) * e;
  out.kneeBL = 0.15 + (0.3 + j(7)) * e;
  out.kneeBR = 0.15 + (0.1 + j(8)) * e;
}

// ---------------------------------------------------------------------------
// 지오메트리
// ---------------------------------------------------------------------------

function limb(r0: number, r1: number, len: number) {
  const pts: THREE.Vector2[] = [];
  const seg = 5;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * r0, Math.cos(a) * r0));
  }
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI / 2 + (i / seg) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.sin(a) * r1, -len + Math.cos(a) * r1));
  }
  pts.reverse();
  return new THREE.LatheGeometry(pts, 10);
}

const UPPER = 0.42;
const LOWER = 0.4;

const HG = {
  barrel: new THREE.CapsuleGeometry(0.34, 0.78, 6, 16).rotateX(Math.PI / 2).scale(0.86, 1, 1),
  chest: new THREE.SphereGeometry(0.31, 14, 10).scale(0.9, 1, 1),
  rump: new THREE.SphereGeometry(0.33, 14, 10).scale(0.95, 1, 1),
  neck: new THREE.CapsuleGeometry(0.15, 0.5, 4, 10).translate(0, 0.38, 0),
  mane: new THREE.BoxGeometry(0.07, 0.66, 0.13).translate(0, 0.4, -0.13),
  head: new THREE.CapsuleGeometry(0.12, 0.34, 4, 10).rotateX(Math.PI / 2).translate(0, 0, 0.2),
  ear: new THREE.ConeGeometry(0.035, 0.12, 5),
  tail: new THREE.CapsuleGeometry(0.075, 0.5, 3, 8).scale(1, 1, 0.7).translate(0, -0.3, 0),
  upper: limb(0.1, 0.075, UPPER),
  lower: limb(0.058, 0.062, LOWER),
  hoof: new THREE.CylinderGeometry(0.07, 0.08, 0.09, 10),
  cloth: new THREE.BoxGeometry(0.74, 0.035, 0.66),
  clothSide: new THREE.BoxGeometry(0.03, 0.34, 0.62),
  /** 안장 천 가장자리 진한 테두리 (옆판보다 조금 크게, 바깥쪽 얇은 판) */
  clothTrim: new THREE.BoxGeometry(0.024, 0.39, 0.68),
  /** 가죽 마구 한 메시: 안장(앞뒤 턱) + 배띠 + 가슴 가죽끈 */
  tack: mergeGeometries([
    new THREE.BoxGeometry(0.4, 0.1, 0.46).translate(0, 0.385, -0.04),
    new THREE.BoxGeometry(0.22, 0.12, 0.07).translate(0, 0.45, 0.17),
    new THREE.BoxGeometry(0.3, 0.1, 0.06).translate(0, 0.44, -0.25),
    new THREE.TorusGeometry(0.36, 0.022, 4, 18, Math.PI).rotateZ(Math.PI).translate(0, 0, 0.12),
    new THREE.TorusGeometry(0.34, 0.022, 4, 16, Math.PI).rotateX(Math.PI / 2).translate(0, 0.02, 0.5),
  ]),
  /** 가슴끈 쇠 장식 3개 */
  studs: mergeGeometries([-0.5, 0, 0.5].map((a) => new THREE.SphereGeometry(0.025, 6, 4).translate(Math.sin(a) * 0.35, 0.02, 0.5 + Math.cos(a) * 0.35))),
};

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export class HorseRig {
  readonly root = new THREE.Group();
  private body: THREE.Group;
  private neck: THREE.Group;
  private head: THREE.Group;
  private tail: THREE.Group;
  private hips: Record<'FL' | 'FR' | 'BL' | 'BR', THREE.Group>;
  private knees: Record<'FL' | 'FR' | 'BL' | 'BR', THREE.Group>;

  constructor(team: Team) {
    const coat = HorseMaterials.coat;
    const dark = HorseMaterials.dark;
    const her = HERALDRY[team];
    const tint = Materials.tint;
    this.body = joint(this.root, 0, HORSE_BODY_Y, 0);
    mesh(HG.barrel, coat, this.body);
    mesh(HG.chest, coat, this.body, 0, 0.04, 0.5);
    mesh(HG.rump, coat, this.body, 0, 0.03, -0.46);
    // 안장 아래 팀 색 천 (가장자리 진한 테두리) + 갈색 가죽 안장
    tinted(mesh(HG.cloth, tint, this.body, 0, 0.33, -0.02), her.main);
    for (const s of [1, -1]) {
      tinted(mesh(HG.clothSide, tint, this.body, s * 0.275, 0.17, -0.02), her.main).rotation.z = s * 0.3;
      tinted(mesh(HG.clothTrim, tint, this.body, s * 0.265, 0.165, -0.02), her.dark).rotation.z = s * 0.3;
    }
    // 안장·배띠·가슴 가죽끈 (쇠 장식)
    mesh(HG.tack, Materials.leather, this.body);
    detail(mesh(HG.studs, Materials.steel, this.body));
    // 목/머리
    this.neck = joint(this.body, 0, 0.16, 0.62);
    mesh(HG.neck, coat, this.neck);
    mesh(HG.mane, dark, this.neck);
    this.head = joint(this.neck, 0, 0.8, 0);
    mesh(HG.head, coat, this.head);
    mesh(HG.ear, coat, this.head, 0.06, 0.13, 0.02);
    mesh(HG.ear, coat, this.head, -0.06, 0.13, 0.02);
    // 꼬리
    this.tail = joint(this.body, 0, 0.14, -0.8);
    mesh(HG.tail, dark, this.tail);
    // 다리
    const legPos: Record<'FL' | 'FR' | 'BL' | 'BR', [number, number, number]> = {
      FL: [0.17, -0.14, 0.5],
      FR: [-0.17, -0.14, 0.5],
      BL: [0.17, -0.1, -0.5],
      BR: [-0.17, -0.1, -0.5],
    };
    this.hips = {} as HorseRig['hips'];
    this.knees = {} as HorseRig['knees'];
    for (const k of ['FL', 'FR', 'BL', 'BR'] as const) {
      const [x, y, z] = legPos[k];
      const hip = joint(this.body, x, y, z);
      mesh(HG.upper, coat, hip);
      const knee = joint(hip, 0, -UPPER, 0);
      mesh(HG.lower, coat, knee);
      mesh(HG.hoof, HorseMaterials.hoof, knee, 0, -LOWER - 0.03, 0);
      this.hips[k] = hip;
      this.knees[k] = knee;
    }
  }

  applyPose(p: HorsePose) {
    this.body.position.y = HORSE_BODY_Y + p.bob + p.lift;
    this.body.rotation.set(-p.pitch, 0, p.roll);
    this.neck.rotation.x = p.neck;
    this.head.rotation.x = p.head;
    this.tail.rotation.x = p.tail;
    // 다리 +가 앞으로: X축 회전 음수. 앞무릎은 뒤로(+), 뒷무릎(비절)은 앞으로(-) 굽음
    this.hips.FL.rotation.x = -p.hipFL;
    this.hips.FR.rotation.x = -p.hipFR;
    this.hips.BL.rotation.x = -p.hipBL;
    this.hips.BR.rotation.x = -p.hipBR;
    this.knees.FL.rotation.x = p.kneeFL;
    this.knees.FR.rotation.x = p.kneeFR;
    this.knees.BL.rotation.x = -p.kneeBL;
    this.knees.BR.rotation.x = -p.kneeBR;
  }
}
