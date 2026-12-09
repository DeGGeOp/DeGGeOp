import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { detail, Materials, Team, tinted } from './Materials';
import { emblemMaterial, HERALDRY, mapUvToCell, type EmblemCell } from './Heraldry';
import { Pose } from './Pose';
import { crossbowPlacement, XbState } from './CrossbowRig';
import { createAxe, createBoltQuiver, createBow, createCrossbow, createShortSword, setCrossbowString, createBroadSword, createTowerShield, createDagger, createLance, createPike, createPitchfork, createQuiver, createSheath, createShield, createSickle, createSpear, createSword, WeaponType } from './Weapons';
import { PIKE, type UnitClass, type UnitLook, type WeaponModel } from '../core/config';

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

// ---------------------------------------------------------------------------
// 정규군 제복 (철 투구 · 팀 색 타바드 + 가슴 문장 · 소매 · 올리브 바지 · 가죽 부츠)
// ---------------------------------------------------------------------------

/** 타바드(소매 없는 튜닉) 단면: [반지름, 높이] — 몸통보다 살짝 크고 엉덩이 아래까지 */
const TABARD: [number, number][] = [
  [0.258, -0.215],
  [0.25, -0.12],
  [0.241, -0.03],
  [0.243, 0.06],
  [0.237, 0.15],
  [0.219, 0.25],
  [0.197, 0.33],
  [0.166, 0.41],
  [0.124, 0.468],
];
const TABARD_Z = 0.88;

function profileR(prof: [number, number][], y: number) {
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1];
    const [r1, y1] = prof[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return prof[prof.length - 1][0];
}

function shell(prof: [number, number][], grow = 0, from = -1, to = 1) {
  const pts = prof.filter(([, y]) => y >= from && y <= to).map(([r, y]) => new THREE.Vector2(r + grow, y));
  return new THREE.LatheGeometry(pts, 22).scale(1, 1, TABARD_Z);
}

/**
 * 가슴 문장 데칼: 타바드 곡면을 따라 휜 원뿔대 조각 (평면이면 가장자리가 옷에 묻힘).
 * y = 문장 중심 높이, size = 한 변, grow = 타바드보다 바깥으로
 */
function emblemGeometry(cell: EmblemCell, y: number, size: number, grow: number) {
  const rTop = profileR(TABARD, y + size / 2) + grow;
  const rBot = profileR(TABARD, y - size / 2) + grow;
  const span = size / ((rTop + rBot) / 2);
  const g = new THREE.CylinderGeometry(rTop, rBot, size, 8, 1, true, -span / 2, span);
  mapUvToCell(g, cell);
  g.translate(0, y, 0).scale(1, 1, TABARD_Z);
  return g;
}

function helmGeometry(nasal: boolean) {
  const parts: THREE.BufferGeometry[] = [
    new THREE.SphereGeometry(HEAD_R * 1.08, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.TorusGeometry(HEAD_R * 1.09, 0.02, 4, 18).rotateX(Math.PI / 2),
    new THREE.TorusGeometry(HEAD_R * 1.08, 0.013, 4, 12, Math.PI).rotateY(Math.PI / 2),
  ];
  if (nasal) parts.push(new THREE.BoxGeometry(0.045, 0.16, 0.025).rotateX(0.12).translate(0, -0.06, HEAD_R * 1.08));
  return mergeGeometries(parts);
}

const UG = {
  /** 둥근 철 투구 = 반구 + 테두리 + 앞뒤 솔기 (한 메시로 합침 → 부위 수 절약) */
  helm: helmGeometry(false),
  /** 기병: 코 보호대 달린 투구 */
  helmNasal: helmGeometry(true),
  /** 타바드 = 정규군 몸통 (흰 몸통 대신 그림 → 삼각형 추가 없음). 위는 어깨까지 닫음 */
  tabard: shell([...TABARD, [0.075, 0.5], [0, 0.514]]),
  /** 타바드 아랫단 진한 테두리 */
  hem: new THREE.TorusGeometry(0.255, 0.014, 4, 24).scale(1, 1, TABARD_Z).rotateX(Math.PI / 2),
  /** 궁병 사슬 조끼 (가슴~허리) */
  vest: shell(TABARD, 0.014, -0.04, 0.47),
  belt: new THREE.TorusGeometry(0.247, 0.02, 5, 24).scale(1, 1, TABARD_Z).rotateX(Math.PI / 2),
  buckle: new THREE.BoxGeometry(0.06, 0.05, 0.02),
  emblem: [0, 1, 2, 3].map((c) => emblemGeometry(c as EmblemCell, 0.24, 0.2, 0.006)),
  emblemVest: [0, 1, 2, 3].map((c) => emblemGeometry(c as EmblemCell, 0.24, 0.2, 0.021)),
  /** 소매: 팔보다 조금 굵은 천/사슬 (맨팔 대신 그림) */
  sleeveCap: new THREE.SphereGeometry(ARM_R * 1.25, 10, 8),
  sleeveUpper: limbGeometry(ARM_R * 1.15, ARM_R * 1.08, UPPER_ARM),
  sleeveFore: limbGeometry(ARM_R * 1.06, ARM_R * 1.1, FOREARM),
  /** 팔뚝 토시 위 감은 띠 */
  wrapBands: mergeGeometries([-0.05, -0.12].map((y) => new THREE.TorusGeometry(ARM_R * 1.15, 0.009, 4, 10).rotateX(Math.PI / 2).translate(0, y, 0))),
  /** 바지: 허벅지보다 살짝 굵게 */
  trouser: limbGeometry(LEG_R * 1.1, LEG_R * 1.0, THIGH),
  /** 부츠: 정강이·발 (종아리까지) */
  /** 부츠 (정강이 + 접힌 윗단) */
  boot: mergeGeometries([limbGeometry(LEG_R * 1.02, LEG_R * 1.06, SHIN), new THREE.CylinderGeometry(LEG_R * 1.2, LEG_R * 1.12, 0.07, 10).translate(0, -0.04, 0)]),
  foot: new THREE.SphereGeometry(0.105, 12, 9).scale(0.9, 0.62, 1.35).translate(0, -0.012, 0.045),
};

// ---------------------------------------------------------------------------
// 궁병 (누빈 갬비슨 · 가죽 모자 · 천 두건) / 쇠뇌병 (사슬 갑옷·두건 + 철 투구 + 타바드)
// ---------------------------------------------------------------------------

const AG = {
  /** 누빈 자국: 가로 솔기 여러 줄 (짙은 팀 색) */
  quilt: mergeGeometries(
    [-0.16, -0.08, 0.0, 0.08, 0.16, 0.24, 0.32].map((y) => new THREE.TorusGeometry(profileR(TABARD, y) + 0.004, 0.006, 3, 24).scale(1, 1, TABARD_Z).rotateX(Math.PI / 2).translate(0, y, 0)),
  ),
  /** 세로 솔기 (앞·옆 여러 줄) */
  quiltV: mergeGeometries(
    [-1.1, -0.55, 0.55, 1.1, Math.PI - 0.5, Math.PI + 0.5].map((a) => {
      const r = profileR(TABARD, 0.06) + 0.005;
      return new THREE.BoxGeometry(0.008, 0.5, 0.008).translate(Math.sin(a) * r, 0.06, Math.cos(a) * r * TABARD_Z);
    }),
  ),
  /** 앞여밈 (가운데 세로 띠) */
  placket: new THREE.BoxGeometry(0.035, 0.52, 0.012).translate(0, 0.07, profileR(TABARD, 0.06) * TABARD_Z + 0.006),
  /** 앞 단추 (놋쇠) */
  buttons: mergeGeometries(
    [-0.12, -0.02, 0.1, 0.2, 0.3].map((y) => new THREE.SphereGeometry(0.016, 6, 4).translate(0, y, profileR(TABARD, y) * TABARD_Z + 0.016)),
  ),
  /** 작은 왕국 문장 (왼가슴) */
  crest: [0, 1, 2, 3].map((c) => emblemGeometry(c as EmblemCell, 0.27, 0.1, 0.012).rotateY(0.42)),
  /** 둥근 가죽 모자 + 챙 + 띠 */
  hatCrown: new THREE.SphereGeometry(HEAD_R * 1.04, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.82, 1),
  hatBrim: new THREE.CylinderGeometry(HEAD_R * 1.42, HEAD_R * 1.46, 0.022, 20),
  hatBand: new THREE.CylinderGeometry(HEAD_R * 1.06, HEAD_R * 1.06, 0.035, 16, 1, true).translate(0, 0.025, 0),
  /** 목둘레 천 두건 (어깨 위로 둘린 고리 + 등 뒤로 처진 자락) */
  hood: mergeGeometries([
    new THREE.TorusGeometry(0.15, 0.06, 6, 16).scale(1, 0.75, 0.92).rotateX(Math.PI / 2).translate(0, 0.46, -0.01),
    new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 0.55).rotateX(-1.9).translate(0, 0.43, -0.16),
  ]),
  /** 팔뚝 가죽 토시 */
  bracer: new THREE.CylinderGeometry(ARM_R * 1.32, ARM_R * 1.22, 0.13, 10).translate(0, -FOREARM + 0.08, 0),
  // --- 쇠뇌병 ---
  /** 사슬 두건 (얼굴만 열림): 머리 아래쪽 + 목 */
  coif: new THREE.SphereGeometry(HEAD_R * 1.07, 14, 8, Math.PI / 2 + 0.8, Math.PI * 2 - 1.6, Math.PI * 0.3, Math.PI * 0.62),
  /** 사슬 어깨 망토 (두건 아래로 어깨를 덮음) */
  mantle: new THREE.CylinderGeometry(0.15, 0.27, 0.12, 20, 1, true).scale(1, 1, TABARD_Z + 0.04).translate(0, 0.43, 0),
  /** 사슬 위에 입는 짧은 타바드 (가슴~엉덩이) */
  tabard: shell(TABARD, 0.016, -0.2, 0.36),
  tabardHem: new THREE.TorusGeometry(profileR(TABARD, -0.2) + 0.016, 0.012, 4, 24).scale(1, 1, TABARD_Z).rotateX(Math.PI / 2).translate(0, -0.2, 0),
  emblem: [0, 1, 2, 3].map((c) => emblemGeometry(c as EmblemCell, 0.18, 0.17, 0.024)),
  /** 허리띠 장전 갈고리 */
  hook: mergeGeometries([new THREE.BoxGeometry(0.03, 0.07, 0.02).translate(0, -0.03, 0), new THREE.TorusGeometry(0.022, 0.007, 4, 8, Math.PI).rotateZ(Math.PI).translate(0, -0.07, 0.012)]),
};

// ---------------------------------------------------------------------------
// 파이크병 (판금 흉갑 · 사슬 치마 · 부푼 소매 · 줄무늬 바지 · 챙 달린 철모 + 흰 깃털)
// ---------------------------------------------------------------------------

/**
 * 회전체를 세로 줄무늬로 나눈 두 지오메트리 [팀 색 줄, 짙은 줄] (n 쌍).
 * prof: [반지름, 높이] 아래→위
 */
function stripedLathe(prof: [number, number][], n: number, zScale = 1): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const step = (Math.PI * 2) / (n * 2);
  const a: THREE.BufferGeometry[] = [];
  const b: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n * 2; i++) (i % 2 ? b : a).push(new THREE.LatheGeometry(pts, 3, i * step, step));
  return [mergeGeometries(a).scale(1, 1, zScale), mergeGeometries(b).scale(1, 1, zScale)];
}

/** 팔다리 단면 (limbGeometry 와 같은 모양을 [반지름, 높이] 로) */
function limbProfile(r0: number, r1: number, len: number): [number, number][] {
  const out: [number, number][] = [];
  const seg = 5;
  for (let i = seg; i >= 0; i--) {
    const a = Math.PI / 2 + (i / seg) * (Math.PI / 2);
    out.push([Math.sin(a) * r1, -len + Math.cos(a) * r1]);
  }
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI / 2 - (i / seg) * (Math.PI / 2);
    out.push([Math.sin(a) * r0, Math.cos(a) * r0]);
  }
  return out;
}

/** 부푼 소매: 어깨에서 부풀었다가 팔꿈치 위에서 오므라듦 */
const PUFF: [number, number][] = [
  [0.0, -UPPER_ARM - 0.01],
  [ARM_R * 1.05, -UPPER_ARM + 0.005],
  [ARM_R * 1.55, -UPPER_ARM * 0.78],
  [ARM_R * 1.75, -UPPER_ARM * 0.5],
  [ARM_R * 1.65, -UPPER_ARM * 0.2],
  [ARM_R * 1.4, 0.02],
  [ARM_R * 0.9, ARM_R * 1.05],
  [0, ARM_R * 1.25],
];

/** 흉갑 단면: 가슴이 둥글게 나온 판금 (가슴~허리) */
const CUIRASS: [number, number][] = [
  [0.262, -0.06],
  [0.256, 0.02],
  [0.258, 0.1],
  [0.256, 0.2],
  [0.236, 0.3],
  [0.205, 0.38],
  [0.16, 0.44],
  [0.11, 0.475],
];

function pikeHelmGeometry() {
  // 둥근 철모 + 앞은 짧고 뒤로 길게 빠진 챙 + 가운데 볏
  const dome = new THREE.SphereGeometry(HEAD_R * 1.1, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1.06);
  const brim = new THREE.CylinderGeometry(HEAD_R * 1.1, HEAD_R * 1.3, 0.025, 20, 1, true);
  // 챙 뒤쪽을 길게: 뒤(-Z) 꼭짓점을 바깥으로 늘리고 아래로 처지게
  const p = brim.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < HEAD_R * 1.2) continue;
    const back = Math.max(0, -z / r);
    const k = 1 + back * 0.4;
    p.setXYZ(i, x * k, p.getY(i) - back * 0.07, z * k);
  }
  brim.computeVertexNormals();
  // 볏: 앞뒤로 둥글게 솟은 얇은 능선 (납작한 구)
  const comb = new THREE.SphereGeometry(HEAD_R * 0.95, 14, 8).scale(0.1, 1.1, 1.05).translate(0, 0.035, -0.01);
  return mergeGeometries([dome, brim.translate(0, -0.005, -0.02), comb]);
}

/** 깃털 장식: 철모 옆에서 뒤로 휘어 올라간 납작한 깃 몇 개 */
function plumeGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.ConeGeometry(0.042, 0.27 - i * 0.03, 5).scale(1, 1, 0.3);
    g.rotateX(-0.75 - i * 0.18).rotateZ(-0.25 + i * 0.12).translate(-0.03 + i * 0.012, 0.08, -0.05 - i * 0.025);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

const PKG = (() => {
  const [puffA, puffB] = stripedLathe(PUFF, 5);
  const [thighA, thighB] = stripedLathe(limbProfile(LEG_R * 1.12, LEG_R * 1.02, THIGH), 4);
  return {
    helm: pikeHelmGeometry(),
    plume: plumeGeometry(),
    /** 흉갑 (몸통 자리에 그림) — 위는 어깨까지 닫음 */
    cuirass: shell([...CUIRASS, [0.06, 0.5], [0, 0.51]], 0.006),
    /** 흉갑 아래 허리 천 (팀 색, 흉갑과 사슬 치마 사이) */
    waist: shell(TABARD, 0.0, -0.25, 0.0),
    /** 짧은 사슬 치마 (흉갑 아래) */
    skirt: (() => {
      const g = new THREE.CylinderGeometry(0.27, 0.29, 0.1, 22, 1, true);
      // 아랫단을 물결 모양으로
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 0) continue;
        const a = Math.atan2(p.getX(i), p.getZ(i));
        p.setY(i, p.getY(i) + Math.abs(Math.sin(a * 11)) * 0.02);
      }
      g.computeVertexNormals();
      return g.scale(1, 1, TABARD_Z).translate(0, -0.1, 0);
    })(),
    /** 가슴 가운데 세로 가죽 끈 + 쇠 고리 */
    strap: mergeGeometries([new THREE.BoxGeometry(0.05, 0.26, 0.012), ...[0.07, -0.02].map((y) => new THREE.BoxGeometry(0.06, 0.016, 0.02).translate(0, y, 0.004))]),
    belt: new THREE.TorusGeometry(0.262, 0.018, 5, 24).scale(1, 1, TABARD_Z).rotateX(Math.PI / 2),
    emblem: [0, 1, 2, 3].map((c) => emblemGeometry(c as EmblemCell, 0.35, 0.1, 0.045)),
    puffA,
    puffB,
    /** 팔뚝: 몸에 붙는 팀 색 소매 */
    fore: limbGeometry(ARM_R * 1.02, ARM_R * 1.06, FOREARM),
    thighA,
    thighB,
    /** 무릎까지 오는 갈색 부츠 (접힌 윗단) */
    boot: mergeGeometries([limbGeometry(LEG_R * 1.05, LEG_R * 1.08, SHIN), new THREE.CylinderGeometry(LEG_R * 1.28, LEG_R * 1.16, 0.08, 10).translate(0, 0.0, 0)]),
  };
})();

// ---------------------------------------------------------------------------
// 대방패병 (짙은 판금 전신 갑옷 · 짧은 팀 색 타바드 · 닫힌 투구 + 짧은 팀 색 깃털)
// ---------------------------------------------------------------------------

/** 짧은 타바드 단면 (흉갑 위에 걸침, 엉덩이까지) */
const HV_TABARD: [number, number][] = [
  [0.292, -0.2],
  [0.276, -0.08],
  [0.27, 0.02],
  [0.272, 0.1],
  [0.27, 0.2],
  [0.252, 0.29],
  [0.232, 0.335],
];

/** 닫힌 투구: 원통형 + 둥근 정수리, 가로로 좁은 눈구멍(검은 띠) + 눈썹 능선 + 숨구멍 */
function closedHelmGeometry() {
  const r = HEAD_R * 1.12;
  const prof: [number, number][] = [
    [r * 0.92, -HEAD_R * 0.95],
    [r * 1.0, -HEAD_R * 0.7],
    [r * 1.02, -HEAD_R * 0.1],
    [r * 1.0, HEAD_R * 0.35],
    [r * 0.86, HEAD_R * 0.72],
    [r * 0.55, HEAD_R * 0.95],
    [0, HEAD_R * 1.02],
  ];
  const shellG = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 18);
  // 가운데 세로 능선 (앞~정수리)
  const ridge = new THREE.TorusGeometry(r * 0.98, 0.016, 4, 14, Math.PI * 0.75).rotateY(Math.PI / 2).rotateX(-0.05);
  // 눈구멍 위 눈썹 능선 (앞쪽 반원)
  const brow = new THREE.TorusGeometry(r * 1.03, 0.016, 4, 14, Math.PI * 0.7).rotateX(Math.PI / 2).rotateY(Math.PI * 0.15).translate(0, HEAD_R * 0.18, 0);
  return mergeGeometries([shellG, ridge, brow]);
}

const HVG = (() => {
  const r = HEAD_R * 1.12;
  return {
    helm: closedHelmGeometry(),
    /** 눈구멍: 앞쪽에 휘어 붙은 검은 좁은 띠 */
    slit: new THREE.CylinderGeometry(r * 1.035, r * 1.035, 0.03, 12, 1, true, -0.62, 1.24).translate(0, HEAD_R * 0.08, 0),
    /** 숨구멍 (오른뺨 쪽 작은 구멍 6개) */
    breaths: mergeGeometries(
      [0, 1, 2, 3, 4, 5].map((i) => new THREE.SphereGeometry(0.012, 4, 3).translate(-0.07 - (i % 3) * 0.035, -HEAD_R * 0.32 - Math.floor(i / 3) * 0.05, r * 0.96)),
    ),
    /** 정수리 짧은 깃털 (팀 색) */
    plume: mergeGeometries(
      [0, 1, 2].map((i) => new THREE.ConeGeometry(0.04, 0.17 - i * 0.02, 5).scale(0.5, 1, 1).rotateX(-0.55 - i * 0.25).translate(0, HEAD_R * 1.05 + 0.05, -0.02 - i * 0.03)),
    ),
    tabard: shell(HV_TABARD),
    tabardHem: new THREE.TorusGeometry(0.29, 0.012, 4, 24).scale(1, 1, TABARD_Z).rotateX(Math.PI / 2).translate(0, -0.195, 0),
    emblem: [0, 1, 2, 3].map((c) => {
      const y = 0.16;
      const sz = 0.15;
      const rr = profileR(HV_TABARD, y) + 0.004;
      const span = sz / rr;
      const g = new THREE.CylinderGeometry(rr, rr, sz, 8, 1, true, -span / 2, span);
      mapUvToCell(g, c as EmblemCell);
      return g.translate(0, y, 0).scale(1, 1, TABARD_Z);
    }),
    /** 목가리개 */
    gorget: new THREE.CylinderGeometry(0.13, 0.17, 0.08, 16).translate(0, 0.47, 0),
    /** 어깨 갑옷: 큰 반구 + 아래로 겹친 판 두 장 */
    pauldron: mergeGeometries([
      new THREE.SphereGeometry(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1.05, 0.9, 1.1).translate(0, 0.02, 0),
      new THREE.CylinderGeometry(0.13, 0.15, 0.05, 14, 1, true).translate(0, -0.035, 0),
      new THREE.CylinderGeometry(0.12, 0.14, 0.05, 14, 1, true).translate(0, -0.08, 0),
    ]),
    upper: limbGeometry(ARM_R * 1.22, ARM_R * 1.12, UPPER_ARM),
    couter: new THREE.SphereGeometry(ARM_R * 1.35, 10, 7),
    fore: limbGeometry(ARM_R * 1.12, ARM_R * 1.22, FOREARM),
    /** 쇠 장갑 손목 */
    cuff: new THREE.CylinderGeometry(ARM_R * 1.45, ARM_R * 1.25, 0.07, 10).translate(0, -FOREARM + 0.02, 0),
    thigh: limbGeometry(LEG_R * 1.22, LEG_R * 1.08, THIGH),
    knee: new THREE.SphereGeometry(LEG_R * 1.3, 10, 7).scale(1, 0.85, 1.1).translate(0, 0, 0.02),
    greave: limbGeometry(LEG_R * 1.12, LEG_R * 1.1, SHIN),
    foot: new THREE.SphereGeometry(0.11, 12, 9).scale(0.92, 0.62, 1.4).translate(0, -0.012, 0.05),
  };
})();

/** 병과별 소매 (bow = 궁병: 파란 소매 + 흰 토시, mail = 기병: 사슬, blue = 검방패병, linen = 창병: 흰 소매) */
type SleeveKit = 'archer' | 'mail' | 'blue' | 'linen' | 'gambeson';
const SLEEVE: Record<UnitClass, SleeveKit> = { archer: 'archer', cavalry: 'mail', sword: 'blue', spear: 'linen' };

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
    /** 정규군 병과 (제복 차이: 소매·투구·허리 장비) */
    readonly kit: UnitClass = 'sword',
  ) {
    const body = Materials.body;
    const her = HERALDRY[team];
    const peasant = look === 'peasant';
    const pikeman = look === 'pike';
    const heavy = look === 'heavyShield';
    const regular = !peasant && !pikeman && !heavy;
    /** 쇠뇌병 (사슬 갑옷 + 철 투구) / 궁병 (누빈 갬비슨 + 가죽 모자) */
    const xbow = look === 'crossbow';
    const gamb = regular && kit === 'archer' && !xbow;
    const sleeve: SleeveKit = xbow ? 'mail' : gamb ? 'gambeson' : SLEEVE[kit];

    this.body = joint('body', this.root);
    this.pelvis = joint('pelvis', this.body, 0, PELVIS_HEIGHT, 0);

    // 몸통 (squash & stretch 대상) + 팀 색 허리띠
    this.torso = joint('torso', this.pelvis, 0, 0, 0);
    // 정규군: 몸통 자리에 팀 색 타바드를 바로 그림 (옷 밑 몸통은 그리지 않음)
    this.torsoMesh = xbow
      ? part(UG.tabard, Materials.mail, this.torso)
      : regular
      ? tinted(part(UG.tabard, Materials.tint, this.torso), her.main)
      : pikeman || heavy
        ? part(PKG.cuirass, pikeman ? Materials.plate : Materials.darkPlate, this.torso)
        : part(G.torso, body, this.torso);
    if (pikeman) {
      // 판금 흉갑 + 가슴 가죽 끈 + 가죽 허리띠 + 허리 천(팀 색) + 짧은 사슬 치마 + 가슴에 작은 문장
      tinted(part(PKG.waist, Materials.tint, this.torsoMesh), her.dark);
      part(PKG.skirt, Materials.mail, this.torsoMesh);
      part(PKG.belt, Materials.leather, this.torsoMesh).position.y = -0.045;
      detail(part(UG.buckle, Materials.brass, this.torsoMesh)).position.set(0, -0.045, 0.262 * TABARD_Z + 0.02);
      const st = detail(part(PKG.strap, Materials.leather, this.torsoMesh));
      st.position.set(0.09, 0.16, 0.255 * TABARD_Z);
      st.rotation.x = -0.12;
      detail(part(PKG.emblem[her.emblem], emblemMaterial, this.torsoMesh)).rotation.y = -0.38;
    }
    if (heavy) {
      // 짙은 판금 흉갑 위 짧은 팀 색 타바드 + 가슴 문장 + 판금 허리 치마 + 목가리개 + 가죽 허리띠
      tinted(part(HVG.tabard, Materials.tint, this.torsoMesh), her.main);
      tinted(detail(part(HVG.tabardHem, Materials.tint, this.torsoMesh)), her.dark);
      detail(part(HVG.emblem[her.emblem], emblemMaterial, this.torsoMesh));
      part(PKG.skirt, Materials.darkPlate, this.torsoMesh).position.y = -0.11;
      part(HVG.gorget, Materials.darkPlate, this.torsoMesh);
      part(PKG.belt, Materials.leather, this.torsoMesh).position.y = -0.03;
      detail(part(UG.buckle, Materials.brass, this.torsoMesh)).position.set(0, -0.03, 0.274 * TABARD_Z + 0.02);
    }
    if (peasant) tinted(part(G.belt, Materials.tint, this.torsoMesh), her.main).position.y = 0.04;
    if (xbow) {
      // 쇠뇌병: 사슬 갑옷 위 짧은 팀 색 타바드 + 가슴 문장 + 가죽 허리띠·장전 갈고리
      tinted(part(AG.tabard, Materials.tint, this.torsoMesh), her.main);
      tinted(detail(part(AG.tabardHem, Materials.tint, this.torsoMesh)), her.dark);
      detail(part(AG.emblem[her.emblem], emblemMaterial, this.torsoMesh));
      const belt = part(UG.belt, Materials.leather, this.torsoMesh);
      belt.scale.set(1.07, 1, 1.07);
      belt.position.y = 0.035;
      detail(part(UG.buckle, Materials.brass, this.torsoMesh)).position.set(0, 0.035, 0.262 * TABARD_Z + 0.02);
      const hk = detail(part(AG.hook, Materials.darkIron, this.torsoMesh));
      hk.position.set(-0.07, 0.035, 0.262 * TABARD_Z + 0.02);
    } else if (gamb) {
      // 궁병: 누빈 갬비슨 (팀 색 + 짙은 솔기) · 앞여밈·놋쇠 단추 · 가죽 허리띠 · 왼가슴 작은 문장
      tinted(detail(part(UG.hem, Materials.tint, this.torsoMesh)), her.dark).position.y = -0.205;
      tinted(detail(part(AG.quilt, Materials.tint, this.torsoMesh)), her.dark);
      tinted(detail(part(AG.quiltV, Materials.tint, this.torsoMesh)), her.dark);
      tinted(part(AG.placket, Materials.tint, this.torsoMesh), her.dark);
      detail(part(AG.buttons, Materials.brass, this.torsoMesh));
      part(UG.belt, Materials.leather, this.torsoMesh).position.y = 0.035;
      detail(part(UG.buckle, Materials.brass, this.torsoMesh)).position.set(0, 0.035, 0.245 * TABARD_Z + 0.022);
      detail(part(AG.crest[her.emblem], emblemMaterial, this.torsoMesh));
      // 목둘레 천 두건
      part(AG.hood, Materials.patch, this.torsoMesh);
    } else if (regular) {
      // 진한 아랫단 + 가죽 허리띠·버클 + 가슴 문장
      tinted(detail(part(UG.hem, Materials.tint, this.torsoMesh)), her.dark).position.y = -0.205;
      part(UG.belt, Materials.leather, this.torsoMesh).position.y = 0.035;
      detail(part(UG.buckle, Materials.brass, this.torsoMesh)).position.set(0, 0.035, 0.245 * TABARD_Z + 0.02);
      detail(part(UG.emblem[her.emblem], emblemMaterial, this.torsoMesh));
    }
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
      tinted(part(PG.hatBand, Materials.tint, hat), her.main).position.y = 0.045;
    } else if (heavy) {
      // 닫힌 투구: 눈구멍만 가로로 좁게 + 정수리에 짧은 팀 색 깃털
      const helm = joint('helm', this.head, 0, 0, 0);
      part(HVG.helm, Materials.darkPlate, helm);
      part(HVG.slit, Materials.clothDark, helm);
      detail(part(HVG.breaths, Materials.clothDark, helm));
      tinted(part(HVG.plume, Materials.tint, helm), her.main);
    } else if (pikeman) {
      // 챙이 뒤로 길게 빠진 철모 + 옆에 작은 흰 깃털
      const helm = joint('helm', this.head, 0, HEAD_R * 0.08, -0.01);
      helm.rotation.x = -0.1;
      part(PKG.helm, Materials.plate, helm);
      const pl = detail(part(PKG.plume, Materials.feather, helm));
      pl.position.set(HEAD_R * 0.85, HEAD_R * 0.55, -0.02);
    } else if (gamb) {
      // 둥근 가죽 모자 + 챙 + 띠
      const hat = joint('hat', this.head, 0, HEAD_R * 0.18, -0.005);
      hat.rotation.x = -0.1;
      part(AG.hatCrown, Materials.leather, hat);
      part(AG.hatBrim, Materials.leather, hat);
      part(AG.hatBand, Materials.bootRegDark, hat);
    } else if (xbow) {
      // 사슬 두건 (얼굴만 열림) + 어깨 사슬 + 둥근 철 투구
      part(AG.coif, Materials.mail, this.head).position.y = -0.01;
      part(AG.mantle, Materials.mail, this.torsoMesh);
      const helm = joint('helm', this.head, 0, HEAD_R * 0.05, -0.005);
      helm.rotation.x = -0.12;
      part(UG.helm, Materials.helmet, helm);
    } else {
      // 둥근 철 투구 (이마 위까지 덮음) + 테두리 + 솔기, 기병은 코 보호대
      const helm = joint('helm', this.head, 0, HEAD_R * 0.05, -0.005);
      helm.rotation.x = -0.12;
      part(kit === 'cavalry' ? UG.helmNasal : UG.helm, Materials.helmet, helm);
    }

    // 팔: 어깨 구체로 몸통과 이음매를 메움
    this.shoulderL = joint('shoulderL', this.torso, SHOULDER_W, SHOULDER_Y, 0);
    this.shoulderR = joint('shoulderR', this.torso, -SHOULDER_W, SHOULDER_Y, 0);
    this.elbowL = joint('elbowL', this.shoulderL, 0, -UPPER_ARM, 0);
    this.elbowR = joint('elbowR', this.shoulderR, 0, -UPPER_ARM, 0);
    if (peasant) {
      part(G.shoulderBall, body, this.shoulderL);
      part(G.shoulderBall, body, this.shoulderR);
      part(G.upperArm, body, this.shoulderL);
      part(G.upperArm, body, this.shoulderR);
      part(G.forearm, body, this.elbowL);
      part(G.forearm, body, this.elbowR);
    }
    if (regular) {
      // 소매 (맨팔 대신): 궁병 = 파란 소매 + 팔뚝 흰 토시, 기병 = 사슬, 검방패병 = 파란 천, 창병 = 흰 아마천 + 가죽 토시
      const upMat = sleeve === 'mail' ? Materials.mail : sleeve === 'linen' ? Materials.linen : sleeve === 'gambeson' ? Materials.clothDark : Materials.tint;
      const foreMat = sleeve === 'mail' ? Materials.mail : sleeve === 'linen' ? Materials.linen : sleeve === 'archer' ? Materials.wrap : sleeve === 'gambeson' ? Materials.clothDark : Materials.tint;
      for (const [sh, el] of [[this.shoulderL, this.elbowL], [this.shoulderR, this.elbowR]] as const) {
        const cap = part(UG.sleeveCap, upMat, sh);
        const up = part(UG.sleeveUpper, upMat, sh);
        if (upMat === Materials.tint) {
          tinted(cap, her.main);
          tinted(up, her.main);
        }
        const fo = part(UG.sleeveFore, foreMat, el);
        if (foreMat === Materials.tint) tinted(fo, her.main);
        if (sleeve === 'archer') {
          detail(part(UG.wrapBands, Materials.bootRegDark, el));
        }
        if (sleeve === 'linen') detail(part(PG.cuff, Materials.leather, el)).position.y = -FOREARM + 0.04;
        // 궁병: 팔뚝 가죽 토시
        if (sleeve === 'gambeson') part(AG.bracer, Materials.leather, el);
      }
    }
    if (pikeman) {
      // 부푼 소매 (팀 색 + 짙은 트임 줄) · 팔뚝은 몸에 붙는 팀 색 소매 + 가죽 토시
      for (const [sh, el] of [[this.shoulderL, this.elbowL], [this.shoulderR, this.elbowR]] as const) {
        tinted(part(PKG.puffA, Materials.tint, sh), her.main);
        part(PKG.puffB, Materials.clothDark, sh);
        tinted(part(PKG.fore, Materials.tint, el), her.main);
        detail(part(PG.cuff, Materials.leather, el)).position.y = -FOREARM + 0.04;
      }
    }
    if (heavy) {
      // 큰 어깨 갑옷 · 위팔 · 팔꿈치 · 아래팔 판금 + 쇠 장갑 손목
      for (const [sh, el, sx] of [[this.shoulderL, this.elbowL, 1], [this.shoulderR, this.elbowR, -1]] as const) {
        const pd = part(HVG.pauldron, Materials.darkPlate, sh);
        pd.position.set(sx * 0.02, 0.01, 0);
        pd.rotation.z = sx * -0.25;
        part(HVG.upper, Materials.darkPlate, sh);
        part(HVG.couter, Materials.darkPlate, el);
        part(HVG.fore, Materials.darkPlate, el);
        part(HVG.cuff, Materials.darkPlate, el);
      }
    }
    if (peasant) {
      // 손목 가죽 토시
      for (const e of [this.elbowL, this.elbowR]) part(PG.cuff, Materials.leather, e).position.y = -FOREARM + 0.03;
    }
    this.handL = joint('handL', this.elbowL, 0, -FOREARM - 0.03, 0);
    this.handR = joint('handR', this.elbowR, 0, -FOREARM - 0.03, 0);
    // 쇠뇌병: 가죽 장갑
    part(G.hand, xbow ? Materials.leather : body, this.handL);
    part(G.hand, xbow ? Materials.leather : body, this.handR);

    // 다리: 짧고 굵게 (엉덩이 관절은 몸통 아랫부분 안쪽에 숨겨짐)
    this.hipL = joint('hipL', this.pelvis, HIP_W, -0.02, 0);
    this.hipR = joint('hipR', this.pelvis, -HIP_W, -0.02, 0);
    // 농민: 회색 바지 + 무릎 아래 갈색 장화 / 정규군: 올리브 바지 + 종아리까지 가죽 부츠
    const legMat = peasant ? Materials.trousers : Materials.olive;
    const bootMat = peasant ? Materials.boot : pikeman ? Materials.boot : Materials.bootReg;
    const thighG = regular ? UG.trouser : G.thigh;
    const shinG = regular ? UG.boot : pikeman ? PKG.boot : G.shin;
    const footG = regular || pikeman ? UG.foot : G.foot;
    if (heavy) {
      for (const h of [this.hipL, this.hipR]) part(HVG.thigh, Materials.darkPlate, h);
    } else if (pikeman) {
      // 팀 색 / 짙은 색 세로 줄무늬 바지
      for (const h of [this.hipL, this.hipR]) {
        tinted(part(PKG.thighA, Materials.tint, h), her.main);
        part(PKG.thighB, Materials.clothDark, h);
      }
    } else {
      part(thighG, legMat, this.hipL);
      part(thighG, legMat, this.hipR);
    }
    this.kneeL = joint('kneeL', this.hipL, 0, -THIGH, 0);
    this.kneeR = joint('kneeR', this.hipR, 0, -THIGH, 0);
    if (heavy) {
      for (const k of [this.kneeL, this.kneeR]) {
        part(HVG.greave, Materials.darkPlate, k);
        part(HVG.knee, Materials.darkPlate, k);
      }
    } else {
      part(shinG, bootMat, this.kneeL);
      part(shinG, bootMat, this.kneeR);
    }
    for (const k of [this.kneeL, this.kneeR]) {
      if (peasant) part(PG.bootTop, Materials.bootDark, k).position.y = -0.05;
    }
    const footL = joint('footL', this.kneeL, 0, -SHIN - 0.03, 0);
    const footR = joint('footR', this.kneeR, 0, -SHIN - 0.03, 0);
    part(heavy ? HVG.foot : footG, heavy ? Materials.darkPlate : bootMat, footL);
    part(heavy ? HVG.foot : footG, heavy ? Materials.darkPlate : bootMat, footR);

    // 궁병: 오른쪽 엉덩이 뒤 화살통 + 왼쪽 허리 단검 칼집
    if (xbow) {
      // 쇠뇌병: 오른 허리 볼트 통 + 왼 허리 짧은 검 칼집
      const q = createBoltQuiver();
      q.position.set(-0.24, -0.04, -0.02);
      q.rotation.set(-0.15, 0, 0.12);
      this.torso.add(q);
      const sh = createSheath();
      sh.position.set(0.24, -0.08, 0.04);
      sh.rotation.set(0.4, 0, 0.14);
      sh.scale.set(1.1, 1.5, 1.1);
      this.torso.add(sh);
    } else if (regular && kit === 'archer') {
      const q = createQuiver();
      q.position.set(-0.2, 0.08, -0.14);
      q.rotation.set(-0.25, 0, 0.3);
      this.torso.add(q);
      const sh = createSheath();
      sh.position.set(0.235, -0.07, 0.06);
      sh.rotation.set(0.35, 0, 0.12);
      this.torso.add(sh);
    }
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

  /** 대방패병 탑방패 오브젝트 (렌더러가 세우거나 방패 대형 역할 위치로 옮김) */
  get towerShieldObj(): THREE.Object3D | null {
    return this.weaponObjs[1]?.name === 'towerShield' ? this.weaponObjs[1] : null;
  }

  /** 파이크 각도 (라디안, 위가 +) — 렌더러가 병사마다 넣어 줌. 파이크는 손이 아니라 이 각도로 고정 */
  pikeAngle = 0;
  private pikeRest: THREE.Quaternion | null = null;

  /** 쇠뇌 (들고 있을 때만, root 기준) + 이번 프레임 상태 (렌더러가 넣음) */
  private xbowObj: THREE.Object3D | null = null;
  xbState: XbState | null = null;

  setWeapon(type: WeaponType | null, model?: WeaponModel) {
    for (const o of this.weaponObjs) o.removeFromParent();
    this.weaponObjs = [];
    this.xbowObj = null;
    this.weapon = type;
    this.pikeRest = null;
    if (type === 'spear' && model === 'pike') {
      const pk = createPike(PIKE.reachMul);
      pk.rotation.x = -0.15;
      this.handR.add(pk);
      this.weaponObjs.push(pk);
      this.pikeRest = pk.quaternion.clone();
      return;
    }
    if (type === 'spear' && model === 'pitchfork') {
      const fork = createPitchfork();
      fork.rotation.x = -0.15;
      this.handR.add(fork);
      this.weaponObjs.push(fork);
      return;
    }
    if (type === 'sword' && model === 'heavyShield') {
      // 넓은 검 + 큰 탑방패 (방패는 왼팔뚝에 걸고, 렌더러가 몸 기준으로 똑바로 세움)
      const sword = createBroadSword();
      sword.rotation.x = -0.25;
      this.handR.add(sword);
      const shield = createTowerShield(this.team);
      this.elbowL.add(shield);
      this.weaponObjs.push(sword, shield);
      return;
    }
    if (model === 'crossbow' && (type === 'bow' || type === 'dagger')) {
      const xb = createCrossbow();
      if (type === 'bow') {
        // 쇠뇌는 몸(root) 기준 자리에 두고 렌더 때 xbState 로 옮김 (손은 IK 로 붙음)
        this.root.add(xb);
        this.weaponObjs.push(xb);
        this.xbowObj = xb;
      } else {
        // 짧은 검 + 쇠뇌는 등에 멤
        const sw = createShortSword();
        sw.rotation.x = -0.25;
        this.handR.add(sw);
        xb.position.set(0, 0.22, -0.26);
        xb.rotation.set(-Math.PI / 2 + 0.25, 0, 0.5);
        setCrossbowString(xb, 1, false);
        this.torso.add(xb);
        this.weaponObjs.push(sw, xb);
      }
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
  private static readonly PIKE_GRIP = new THREE.Vector3(0, -0.55, 0);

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

    // 파이크: 몸 방향 기준 pikeAngle 로 고정 (손 동작과 무관하게 긴 창대가 곧게), 왼손은 조금 더 앞을 잡음
    const pk = this.pikeRest ? this.weaponObjs[0] : null;
    if (pk) {
      if (ik) {
        this.root.updateMatrixWorld(true);
        const h = this.root.rotation.y;
        const a = this.pikeAngle;
        IK.v.set(Math.sin(h) * Math.cos(a), Math.sin(a), Math.cos(h) * Math.cos(a));
        IK.q1.setFromUnitVectors(IK.DOWN, IK.v);
        pk.parent!.getWorldQuaternion(IK.q2);
        pk.quaternion.copy(IK.q2.invert().multiply(IK.q1));
      } else pk.quaternion.copy(this.pikeRest!);
    }
    if (ik && this.weapon === 'spear' && this.weaponObjs[0]) this.solveLeftArmTo(this.weaponObjs[0], pk ? Stickman.PIKE_GRIP : Stickman.SPEAR_GRIP);
    // 쇠뇌: 상태별 자리(root 기준)에 두고 두 손을 손잡이에 IK
    const xb = this.xbowObj;
    if (xb) {
      const pl = crossbowPlacement(this.xbState ?? XB_IDLE);
      if (ik) {
        xb.position.copy(pl.pos);
        xb.quaternion.copy(pl.quat);
        setCrossbowString(xb, pl.draw, pl.bolt);
        this.root.updateMatrixWorld(true);
        IK.t.copy(pl.handL).applyMatrix4(this.root.matrixWorld);
        this.solveArmTo(true, IK.t);
        IK.t.copy(pl.handR).applyMatrix4(this.root.matrixWorld);
        this.solveArmTo(false, IK.t);
      } else {
        // 쓰러짐: 땅에 떨어뜨림 (몸 옆에 눕힘)
        xb.position.set(0.45, 0.05, 0.25);
        xb.quaternion.setFromEuler(IK.e.set(0, 0.6, Math.PI / 2 - 0.1));
        setCrossbowString(xb, pl.draw, false);
      }
    }
    // 활: 팔을 내리면 세워 들고, 앞으로 뻗으면 팔과 수직(조준) → 팔 각도에 맞춰 손목 회전
    if (this.weapon === 'bow' && this.weaponObjs[0] && !xb) {
      const arm = p.shoulderL + p.elbowL - p.torsoPitch;
      this.weaponObjs[0].rotation.x = Math.min(Math.PI / 2, Math.max(0.6, arm));
    }
  }

  /** 왼팔 2본 IK: 왼손이 obj 로컬 좌표 point에 닿도록 어깨/팔꿈치 회전 설정 */
  private solveLeftArmTo(obj: THREE.Object3D, point: THREE.Vector3) {
    IK.t.copy(point).applyMatrix4(obj.matrixWorld);
    this.solveArmTo(true, IK.t);
  }

  /** 팔 2본 IK: 손이 월드 좌표 target 에 닿도록 (left = 왼팔) */
  private solveArmTo(left: boolean, target: THREE.Vector3) {
    const v = IK.v;
    const sh = left ? this.shoulderL : this.shoulderR;
    const el = left ? this.elbowL : this.elbowR;
    this.torso.updateMatrixWorld(true);
    IK.inv.copy(this.torso.matrixWorld).invert();
    v.copy(target).applyMatrix4(IK.inv).sub(sh.position);
    // 몸 크기(root 스케일) 보정: 팔 길이는 로컬 단위
    const a = UPPER_ARM;
    const b = FOREARM + 0.03;
    const d = THREE.MathUtils.clamp(v.length(), Math.abs(a - b) + 0.02, a + b - 0.002);
    v.normalize();
    // 팔꿈치 굽힘 (0 = 일자)
    const cosInner = (a * a + b * b - d * d) / (2 * a * b);
    const e = Math.PI - Math.acos(THREE.MathUtils.clamp(cosInner, -1, 1));
    el.rotation.set(-e, 0, 0);
    // 어깨 기준 손 위치 방향 (팔꿈치 굽힘 반영) → 목표 방향으로 회전
    IK.hand.set(0, -a - b * Math.cos(e), b * Math.sin(e)).normalize();
    IK.q1.setFromUnitVectors(IK.hand, v);
    // 팔꿈치가 아래·바깥을 향하도록 목표축 기준으로 비틀기
    IK.elbow.set(0, -a, 0).applyQuaternion(IK.q1);
    IK.elbow.addScaledVector(v, -IK.elbow.dot(v));
    const P = left ? IK.POLE : IK.POLE_R;
    IK.pole.copy(P).addScaledVector(v, -P.dot(v));
    const ang = Math.atan2(IK.cross.crossVectors(IK.elbow, IK.pole).dot(v), IK.elbow.dot(IK.pole));
    IK.q2.setFromAxisAngle(v, ang);
    sh.quaternion.copy(IK.q2.multiply(IK.q1));
  }
}

/** 쇠뇌 상태가 없을 때 (미리보기 등): 장전된 채 들고 있음 */
const XB_IDLE: XbState = { mode: 'carry', u: 0, loaded: true, pitch: 0, fireU: 0.6 };

/** IK 계산용 임시 객체 (할당 방지) */
const IK = {
  v: new THREE.Vector3(),
  hand: new THREE.Vector3(),
  elbow: new THREE.Vector3(),
  pole: new THREE.Vector3(),
  cross: new THREE.Vector3(),
  POLE: new THREE.Vector3(0.7, -1, -0.4).normalize(),
  POLE_R: new THREE.Vector3(-0.7, -1, -0.4).normalize(),
  t: new THREE.Vector3(),
  e: new THREE.Euler(),
  DOWN: new THREE.Vector3(0, -1, 0),
  inv: new THREE.Matrix4(),
  q1: new THREE.Quaternion(),
  q2: new THREE.Quaternion(),
};

/** 서 있을 때 지면 기준 머리 중심 높이 (머리 분리 연출용) */
export const HEAD_CENTER_HEIGHT = PELVIS_HEIGHT + HEAD_Y;
