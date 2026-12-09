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
  /** 손 자리: 쇠뇌 로컬 좌표, 또는 root 좌표(gRoot) */
  gl: [number, number, number];
  gr: [number, number, number];
  grRoot?: boolean;
  draw: number;
}

const FORE: [number, number, number] = [XBOW.gripFore.x, XBOW.gripFore.y, XBOW.gripFore.z];
const REAR: [number, number, number] = [XBOW.gripRear.x, XBOW.gripRear.y, XBOW.gripRear.z];
/** 들고 있을 때: 허리 높이에 앞을 조금 들어 비스듬히 */
const CARRY: Omit<Key, 'u'> = { p: [-0.03, 0.84, 0.24], rx: -0.35, gl: FORE, gr: REAR, draw: 1 };
/** 장전: 앞(등자)을 땅에 대고 세움 */
const GROUND_RX = Math.PI / 2 - 0.2;
const GROUND_P: [number, number, number] = [0, 0.03 + XBOW.stirrupTip * Math.sin(GROUND_RX), 0.42 - XBOW.stirrupTip * Math.cos(GROUND_RX)];

const RELOAD: Key[] = [
  { u: 0, ...CARRY, draw: 0 },
  { u: 0.12, p: GROUND_P, rx: GROUND_RX, gl: [0.05, 0.02, -0.2], gr: [-0.05, 0.02, -0.2], draw: 0 },
  { u: 0.24, p: GROUND_P, rx: GROUND_RX, gl: [0.05, 0.03, -0.12], gr: [-0.05, 0.03, -0.12], draw: 0 },
  { u: 0.42, p: GROUND_P, rx: GROUND_RX, gl: [0.05, 0.03, -0.05], gr: [-0.05, 0.03, -0.05], draw: 0 },
  { u: 0.68, p: GROUND_P, rx: GROUND_RX, gl: [0.05, 0.02, -0.22], gr: [-0.05, 0.02, -0.22], draw: 1 },
  { u: 0.76, p: GROUND_P, rx: GROUND_RX, gl: [0.05, 0.02, -0.22], gr: [-0.05, 0.02, -0.22], draw: 1 },
  // 들어 올려 허리 높이로 눕힘, 오른손은 허리 볼트 통으로
  { u: 0.85, p: [0, 0.8, 0.26], rx: -0.05, gl: FORE, gr: [-0.27, 0.66, -0.02], grRoot: true, draw: 1 },
  // 오른손이 볼트를 홈에 올림
  { u: 0.93, p: [0, 0.8, 0.26], rx: -0.05, gl: FORE, gr: [0, 0.07, 0.06], draw: 1 },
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
  OUT.quat.setFromEuler(TMP.e.set(a.rx + (b.rx - a.rx) * k + rxExtra, 0, 0));
  const la = gripToRoot(TMP.a, a.gl, false, OUT.pos, OUT.quat);
  const lb = gripToRoot(TMP.b, b.gl, false, OUT.pos, OUT.quat);
  OUT.handL.copy(la).lerp(lb, k);
  const ra = gripToRoot(TMP.a, a.gr, !!a.grRoot, OUT.pos, OUT.quat);
  const rb = gripToRoot(TMP.b, b.gr, !!b.grRoot, OUT.pos, OUT.quat);
  OUT.handR.copy(ra).lerp(rb, k);
  OUT.draw = a.draw + (b.draw - a.draw) * k;
  return OUT;
}

/** 조준 자리: 오른 어깨에 개머리, 턱 아래로 겨눔 */
const AIM_P: [number, number, number] = [-0.07, 1.06, 0.18];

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
