import * as THREE from 'three';
import { XBOW } from './Weapons';
import { XB_BOLT_U, XB_LATCH_U } from '../animations/crossbow';

/**
 * 쇠뇌 자리 (몸 root 기준): 병사 상태(장전·조준 진행) → 쇠뇌 위치·기울기, 시위 당김, 볼트 표시, 두 손이 잡을 곳.
 * 렌더 때 Stickman 이 쇠뇌를 이 자리에 두고 두 팔을 IK 로 손잡이에 붙인다.
 */
export type XbMode = 'carry' | 'reload' | 'aim';

export interface XbState {
  mode: XbMode;
  /** 클립 진행 0~1 */
  u: number;
  /** 장전돼 있음 (볼트가 홈 위에) */
  loaded: boolean;
  /** 조준 각도 (라디안, 위가 +) */
  pitch: number;
  /** 조준 클립에서 발사 순간 비율 */
  fireU: number;
}

interface Key {
  u: number;
  /** 쇠뇌 원점 (root 로컬) */
  p: [number, number, number];
  /** X축 회전 (+ = 앞이 아래로) */
  rx: number;
  /** 몸 앞뒤축(Z) 기울임 (+ = 위쪽 끝이 오른쪽으로) — 장전 때 머리를 비켜 세움 */
  rz?: number;
  /** 손 자리: 쇠뇌 로컬 좌표, 또는 root 좌표(glRoot/grRoot) */
  gl: [number, number, number];
  gr: [number, number, number];
  glRoot?: boolean;
  grRoot?: boolean;
  draw: number;
}

type V3 = [number, number, number];
const FORE: V3 = [XBOW.gripFore.x, XBOW.gripFore.y, XBOW.gripFore.z];
const REAR: V3 = [XBOW.gripRear.x, XBOW.gripRear.y, XBOW.gripRear.z];

/** 쇠뇌 로컬 z 위치 점이 root 의 at 에 오도록 하는 원점 (rx 만 돌린 경우) */
function originFor(at: V3, z: number, rx: number): V3 {
  return [at[0], at[1] + z * Math.sin(rx), at[2] - z * Math.cos(rx)];
}

/**
 * 들고 다닐 때: 오른 어깨에 멤 — 활채가 어깨 뒤 위로, 개머리는 앞 아래로. 오른손이 개머리를 잡고 왼손은 내림.
 * (중쇠뇌가 길어서 허리에 들면 몸을 뚫음)
 */
const CARRY_RX = -2.45;
const CARRY_P = originFor([-0.27, 1.16, -0.02], 0.12, CARRY_RX);
const CARRY: Omit<Key, 'u'> = { p: CARRY_P, rx: CARRY_RX, gl: [0.26, 0.64, 0.06], glRoot: true, gr: [0, -0.07, -0.3], draw: 1 };

/**
 * 장전: 앞(등자)을 오른발 앞 땅에 대고 세움. 쇠뇌는 오른다리 바깥쪽에 두고 위쪽(개머리)을 오른쪽으로 살짝 눕혀
 * 굽힌 오른무릎과 숙인 머리가 쇠뇌를 뚫지 않게 함 (오른발은 등자 고리 안쪽 칸).
 */
const GROUND_RX = Math.PI / 2 - 0.12;
const GROUND_RZ = 0.14;
const GROUND_X = -0.2;
const GROUND_Z = 0.36;
const GROUND_P: V3 = [
  GROUND_X - XBOW.stirrupTip * Math.sin(GROUND_RX) * Math.sin(GROUND_RZ),
  0.02 + XBOW.stirrupTip * Math.sin(GROUND_RX) * Math.cos(GROUND_RZ),
  GROUND_Z - XBOW.stirrupTip * Math.cos(GROUND_RX),
];
const G = { p: GROUND_P, rx: GROUND_RX, rz: GROUND_RZ };
/** 땅에 세운 쇠뇌에서 높이 h(m) 지점의 로컬 z (손 자리) */
const atH = (h: number) => XBOW.stirrupTip - h / (Math.sin(GROUND_RX) * Math.cos(GROUND_RZ));
/** 손이 쇠뇌 뒤쪽(몸 쪽) 면을 잡음 */
const onStock = (h: number, side: number): V3 => [side * 0.05, -0.07, atH(h)];

/** 볼트 올릴 때: 허리 앞에 거의 눕혀 듦 */
const LOAD_P: V3 = [-0.2, 0.93, 0.52];
const LOAD_RX = 0.1;
/** 볼트 올릴 때 왼손: 걸쇠 바로 뒤 아래 */
const LOAD_GL: V3 = [0, -0.07, -0.12];

const RELOAD: Key[] = [
  { u: 0, ...CARRY, draw: 0 },
  // 앞을 땅에 내림: 오른손이 개머리 쪽을 잡고, 왼손은 왼허벅지에 짚음
  { u: 0.1, ...G, gl: [0.13, 0.5, 0.18], glRoot: true, gr: onStock(1.12, -1), draw: 0 },
  // 숙이며 오른손이 개머리를 따라 내려감, 왼손은 무릎으로
  { u: 0.2, ...G, gl: [0.12, 0.42, 0.24], glRoot: true, gr: onStock(1.0, -1), draw: 0 },
  // 갈고리를 시위에 걺 (가장 깊이)
  { u: 0.32, ...G, gl: [0.11, 0.37, 0.27], glRoot: true, gr: onStock(0.92, -1), draw: 0 },
  // 힘주어 당기기 시작 (처음엔 느리게)
  { u: 0.46, ...G, gl: [0.11, 0.39, 0.26], glRoot: true, gr: onStock(0.94, -1), draw: 0.15 },
  // 일어서며 걸쇠까지
  { u: 0.72, ...G, gl: [0.13, 0.48, 0.2], glRoot: true, gr: onStock(1.1, -1), draw: 1 },
  // '딸깍' 뒤 왼손이 쇠뇌로
  { u: 0.77, ...G, gl: onStock(0.98, 1), gr: onStock(1.08, -1), draw: 1 },
  // 들어 올려 허리 앞에 눕힘, 오른손은 허리 볼트 통으로
  { u: 0.85, p: LOAD_P, rx: LOAD_RX, gl: LOAD_GL, gr: [-0.28, 0.78, -0.02], grRoot: true, draw: 1 },
  // 오른손이 볼트를 홈에 올림
  { u: 0.93, p: LOAD_P, rx: LOAD_RX, gl: LOAD_GL, gr: [0, 0.1, 0.12], draw: 1 },
  { u: 1, ...CARRY },
];

const TMP = {
  q: new THREE.Quaternion(),
  e: new THREE.Euler(),
  v: new THREE.Vector3(),
  a: new THREE.Vector3(),
  b: new THREE.Vector3(),
};

export interface XbPlacement {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  /** 두 손 목표 (root 로컬) */
  handL: THREE.Vector3;
  handR: THREE.Vector3;
  draw: number;
  bolt: boolean;
}

const OUT: XbPlacement = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), handL: new THREE.Vector3(), handR: new THREE.Vector3(), draw: 1, bolt: false };

const lerp3 = (o: THREE.Vector3, a: [number, number, number], b: [number, number, number], k: number) => o.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
const smooth = (k: number) => k * k * (3 - 2 * k);

/** 손 목표: 쇠뇌 로컬 → root 로컬 */
function gripToRoot(out: THREE.Vector3, g: [number, number, number], root: boolean, pos: THREE.Vector3, q: THREE.Quaternion) {
  out.set(g[0], g[1], g[2]);
  if (!root) out.applyQuaternion(q).add(pos);
  return out;
}

function fromKeys(keys: Key[], u: number, rxExtra = 0): XbPlacement {
  let i = 1;
  while (i < keys.length - 1 && keys[i].u < u) i++;
  const a = keys[i - 1];
  const b = keys[i];
  const k = smooth(THREE.MathUtils.clamp((u - a.u) / Math.max(1e-6, b.u - a.u), 0, 1));
  lerp3(OUT.pos, a.p, b.p, k);
  OUT.quat.setFromEuler(TMP.e.set(a.rx + (b.rx - a.rx) * k + rxExtra, 0, (a.rz ?? 0) + ((b.rz ?? 0) - (a.rz ?? 0)) * k, 'ZYX'));
  const la = gripToRoot(TMP.a, a.gl, !!a.glRoot, OUT.pos, OUT.quat);
  const lb = gripToRoot(TMP.b, b.gl, !!b.glRoot, OUT.pos, OUT.quat);
  OUT.handL.copy(la).lerp(lb, k);
  const ra = gripToRoot(TMP.a, a.gr, !!a.grRoot, OUT.pos, OUT.quat);
  const rb = gripToRoot(TMP.b, b.gr, !!b.grRoot, OUT.pos, OUT.quat);
  OUT.handR.copy(ra).lerp(rb, k);
  OUT.draw = a.draw + (b.draw - a.draw) * k;
  return OUT;
}

/** 조준 자리: 몸을 옆으로 튼 채 개머리를 오른 어깨 위에 얹고 볼 옆으로 겨눔 (왼손은 걸쇠 아래 받침) */
const AIM_P: V3 = [-0.16, 1.15, 0.4];

export function crossbowPlacement(st: XbState): XbPlacement {
  if (st.mode === 'reload') {
    const p = fromKeys(RELOAD, st.u);
    // 걸쇠에 걸린 뒤엔 시위 고정
    if (st.u >= XB_LATCH_U) p.draw = 1;
    p.bolt = st.u >= XB_BOLT_U;
    return p;
  }
  if (st.mode === 'aim') {
    const fu = st.fireU;
    const pitch = -st.pitch;
    const aim: Key = { u: fu * 0.55, p: AIM_P, rx: pitch, gl: FORE, gr: REAR, draw: 1 };
    const keys: Key[] = [
      { u: 0, ...CARRY },
      aim,
      { ...aim, u: fu },
      // 반동: 뒤로 밀리고 앞이 들림
      { u: fu + (1 - fu) * 0.12, p: [AIM_P[0], AIM_P[1] + 0.03, AIM_P[2] - 0.08], rx: pitch - 0.22, gl: FORE, gr: REAR, draw: 0 },
      { u: fu + (1 - fu) * 0.5, p: AIM_P, rx: pitch - 0.05, gl: FORE, gr: REAR, draw: 0 },
      { u: 1, ...CARRY, draw: 0 },
    ];
    const p = fromKeys(keys, st.u);
    p.draw = st.u < fu ? 1 : 0;
    p.bolt = st.u < fu && st.loaded;
    return p;
  }
  const p = fromKeys([{ u: 0, ...CARRY }, { u: 1, ...CARRY }], 0);
  p.draw = st.loaded ? 1 : 0;
  p.bolt = st.loaded;
  return p;
}
