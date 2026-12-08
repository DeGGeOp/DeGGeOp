import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { detail, Materials, Team, tinted } from './Materials';
import { emblemMaterial, HERALDRY, mapUvToCell } from './Heraldry';

/**
 * 무기 모델 (기본 도형 조합).
 * 모든 무기는 "손 그룹" 로컬 좌표 기준으로 만든다.
 *  - 손 로컬 -Y : 팔뚝이 뻗은 방향
 *  - 손 로컬 +Z : 주먹을 쥐었을 때 엄지 쪽 (팔을 늘어뜨리면 정면)
 */

export type WeaponType = 'sword' | 'spear' | 'bow' | 'lance' | 'dagger';

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

/** 검: 손잡이 + 가드 + 칼날. 칼날은 +Z 방향 */
export function createSword(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sword';
  const grip = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6), Materials.leather);
  grip.rotation.x = Math.PI / 2;
  const guard = mesh(new THREE.BoxGeometry(0.2, 0.03, 0.035), Materials.steel);
  guard.position.z = 0.08;
  const blade = mesh(new THREE.BoxGeometry(0.05, 0.012, 0.72), Materials.steel);
  blade.position.z = 0.08 + 0.36;
  const tip = mesh(new THREE.ConeGeometry(0.025, 0.08, 4), Materials.steel);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.08 + 0.72 + 0.04;
  tip.scale.set(1, 1, 0.25);
  const pommel = mesh(new THREE.SphereGeometry(0.03, 8, 6), Materials.steel);
  pommel.position.z = -0.08;
  g.add(grip, guard, blade, tip, pommel);
  return g;
}

/** 단검 (궁병 근접용): 짧은 칼날, +Z 방향 */
export function createDagger(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'dagger';
  const grip = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.11, 6), Materials.leather);
  grip.rotation.x = Math.PI / 2;
  const guard = mesh(new THREE.BoxGeometry(0.1, 0.025, 0.025), Materials.steel);
  guard.position.z = 0.065;
  const blade = mesh(new THREE.BoxGeometry(0.04, 0.01, 0.26), Materials.steel);
  blade.position.z = 0.065 + 0.13;
  const tip = mesh(new THREE.ConeGeometry(0.02, 0.06, 4), Materials.steel);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.065 + 0.26 + 0.03;
  tip.scale.set(1, 1, 0.25);
  g.add(grip, guard, blade, tip);
  return g;
}

/** 연 모양(카이트) 방패 외곽선: 위는 둥근 아치, 아래는 뾰족 (XY 평면, 세로 0.92m) */
function kiteShape(k = 1) {
  const sh = new THREE.Shape();
  sh.moveTo(-0.25 * k, 0.27 * k);
  sh.quadraticCurveTo(0, 0.42 * k, 0.25 * k, 0.27 * k);
  sh.lineTo(0.25 * k, 0.1 * k);
  sh.quadraticCurveTo(0.235 * k, -0.22 * k, 0, -0.5 * k);
  sh.quadraticCurveTo(-0.235 * k, -0.22 * k, -0.25 * k, 0.1 * k);
  sh.closePath();
  return sh;
}

const KITE = (() => {
  const face = new THREE.ExtrudeGeometry(kiteShape(), { depth: 0.03, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.01);
  const rim = new THREE.ExtrudeGeometry(kiteShape(1.07), { depth: 0.032, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.02);
  // 물결무늬 데칼: 방패 모양 그대로, UV 를 아틀라스 3번 칸에 맞춤
  const deco = new THREE.ShapeGeometry(kiteShape(0.97), 8);
  const pos = deco.attributes.position;
  const uv = deco.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 0.25) / 0.5, (pos.getY(i) + 0.5) / 0.92);
  mapUvToCell(deco, 3, 0);
  deco.translate(0, 0, 0.022);
  const boss = new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
  return { face, rim, deco, boss };
})();

/**
 * 연 모양 방패: 팀 색 면(인스턴스 컬러) + 어두운 가죽 테두리 + 흰 물결무늬 + 쇠 돌기.
 * 앞면 법선은 +X (왼팔 바깥), 뾰족한 끝은 팔을 앞으로 들었을 때 아래로.
 */
export function createShield(team: Team): THREE.Group {
  const g = new THREE.Group();
  g.name = 'shield';
  const k = new THREE.Group();
  k.rotation.y = Math.PI / 2; // 방패 앞(+Z) → 팔 바깥(+X)
  g.rotation.x = 1.15; // 긴 축을 팔뚝과 엇갈리게 (앞으로 든 팔에선 거의 세로)
  g.add(k);
  k.add(tinted(mesh(KITE.face, Materials.tint), HERALDRY[team].main));
  k.add(mesh(KITE.rim, Materials.bootRegDark));
  k.add(detail(mesh(KITE.deco, emblemMaterial)));
  const boss = mesh(KITE.boss, Materials.steel);
  boss.position.set(0, 0.06, 0.02);
  k.add(boss);
  return g;
}

/** 창: 긴 자루 + 창날. 팔뚝 방향(-Y)으로 뻗는다 */
export function createSpear(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'spear';
  const len = SPEAR_LENGTH;
  const shaft = mesh(new THREE.CylinderGeometry(0.02, 0.022, len, 6), Materials.wood);
  // 손에서 앞쪽으로 2/3, 뒤쪽으로 1/3
  shaft.position.y = -len * 0.18;
  const head = mesh(new THREE.ConeGeometry(0.045, 0.28, 4), Materials.steel);
  head.rotation.x = Math.PI; // 끝이 -Y를 향하게
  head.position.y = -len * 0.18 - len / 2 - 0.14;
  g.add(shaft, head);
  return g;
}

/**
 * 파이크: 일반 창의 PIKE.reachMul 배 길이 (눈에 보이는 길이도 사거리와 같은 배율).
 * 오른손이 뒤끝에서 18% 지점을 쥐고, 나머지가 팔뚝 방향(-Y)으로 길게 뻗는다. 작은 잎 모양 촉 + 쇠 띠(랑겟)
 */
export const SPEAR_LENGTH = 2.6;
export function createPike(lengthMul: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'pike';
  const len = SPEAR_LENGTH * lengthMul;
  const butt = len * 0.18;
  const shaft = mesh(new THREE.CylinderGeometry(0.019, 0.025, len, 6), Materials.wood);
  shaft.position.y = -(len / 2 - butt);
  const tipY = -(len - butt);
  const head = mesh(new THREE.ConeGeometry(0.032, 0.24, 4), Materials.steel);
  head.rotation.x = Math.PI;
  head.position.y = tipY - 0.12;
  // 촉 아래 쇠 띠 두 줄 (자루를 감싸 보호)
  const langet = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 6), Materials.iron);
  langet.position.y = tipY + 0.17;
  // 뒤끝 쇠 마개
  const cap = mesh(new THREE.CylinderGeometry(0.027, 0.022, 0.06, 6), Materials.iron);
  cap.position.y = butt - 0.03;
  g.add(shaft, head, langet, cap);
  return g;
}

/** 기병창: 창보다 굵고 길며 손 보호대(vamplate)가 있다 */
export function createLance(team: Team): THREE.Group {
  const g = new THREE.Group();
  g.name = 'lance';
  const len = 3.4;
  const shaft = mesh(new THREE.CylinderGeometry(0.022, 0.04, len, 8), Materials.darkWood);
  shaft.position.y = -len * 0.3;
  const tip = mesh(new THREE.ConeGeometry(0.035, 0.3, 6), Materials.steel);
  tip.rotation.x = Math.PI;
  tip.position.y = -len * 0.3 - len / 2 - 0.15;
  const vamplate = mesh(new THREE.ConeGeometry(0.11, 0.2, 10, 1, true), Materials.steel);
  vamplate.rotation.x = Math.PI;
  vamplate.position.y = -0.12;
  const pennant = tinted(mesh(new THREE.PlaneGeometry(0.22, 0.32), Materials.tint), HERALDRY[team].main);
  pennant.position.set(0, -len * 0.3 - len / 2 + 0.25, 0.16);
  pennant.rotation.y = Math.PI / 2;
  g.add(shaft, tip, vamplate, pennant);
  return g;
}

/** 활: 곡선 튜브 + 시위. 활대는 손 로컬 Y축을 따라 세워지고 볼록한 쪽이 +Z, 손잡이가 손 위치 */
export function createBow(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bow';
  const halfLen = 0.6; // 활 끝까지 세로 길이의 절반
  const depth = 0.26; // 손잡이 대비 활 끝이 뒤로 휘는 정도
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12 * 2 - 1; // -1..1
    // 리커브: 끝으로 갈수록 뒤로(-Z) 휘다가 끝부분은 앞으로 젖혀져 평평해짐
    const z = -depth * t * t + 0.12 * Math.pow(t, 4);
    pts.push(new THREE.Vector3(0, t * halfLen, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const arc = mesh(new THREE.TubeGeometry(curve, 16, 0.017, 5, false), Materials.darkWood);
  const endZ = pts[0].z;
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, halfLen * 2, 3), Materials.string);
  str.position.z = endZ;
  // 손잡이·활대에 감은 흰 천
  const grip = mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.14, 6), Materials.wrap);
  g.add(arc, str, grip);
  for (const t of [-0.55, 0.55]) {
    const w = detail(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 5), Materials.wrap));
    const p = curve.getPoint((t + 1) / 2);
    w.position.copy(p);
    g.add(w);
  }
  return g;
}

// ---------------------------------------------------------------------------
// 농민군 농기구
// ---------------------------------------------------------------------------

/** 쇠스랑: 창과 같은 자세 (팔뚝 방향 -Y 로 뻗음). 자루 + 가로대 + 갈퀴 3개 */
export function createPitchfork(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'pitchfork';
  const len = 2.35;
  const base = -len * 0.18;
  const shaft = mesh(new THREE.CylinderGeometry(0.021, 0.024, len, 6), Materials.wood);
  shaft.position.y = base;
  const end = base - len / 2;
  // 자루 끝 쇠 목 → 휘어진 갈퀴 3개 (바깥 두 개는 벌어졌다 다시 앞으로)
  const neck = mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.12, 5), Materials.iron);
  neck.position.y = end - 0.05;
  g.add(shaft, neck);
  const y0 = end - 0.1;
  for (const side of [-1, 0, 1]) {
    const pts = [
      new THREE.Vector3(0, y0, 0),
      new THREE.Vector3(side * 0.07, y0 - 0.06, 0),
      new THREE.Vector3(side * 0.1, y0 - 0.2, 0),
      new THREE.Vector3(side * 0.085, y0 - 0.38, 0),
    ];
    const tine = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.011, 4, false), Materials.iron);
    g.add(tine);
  }
  return g;
}

/** 낫: 짧은 나무 손잡이 + 끝에서 바깥(+X)으로 휘는 날. 검처럼 +Z 방향 */
export function createSickle(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sickle';
  const grip = mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.42, 6), Materials.wood);
  grip.rotation.x = Math.PI / 2;
  grip.position.z = 0.1;
  // 날: 반원 고리 일부 (XZ 평면), 손잡이 끝에서 시작해 앞·바깥으로 굽음
  const blade = mesh(new THREE.TorusGeometry(0.2, 0.022, 4, 14, Math.PI * 1.05), Materials.iron);
  blade.rotation.x = Math.PI / 2;
  blade.scale.set(1, 1, 0.35);
  blade.position.set(0.2, 0, 0.31);
  g.add(grip, blade);
  return g;
}

/** 도끼: 나무 자루 + 쐐기 모양 쇠 머리 (날이 +X). 검처럼 +Z 방향 */
export function createAxe(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'axe';
  const handle = mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.72, 6), Materials.wood);
  handle.rotation.x = Math.PI / 2;
  handle.position.z = 0.22;
  const head = mesh(new THREE.BoxGeometry(0.2, 0.04, 0.12), Materials.iron);
  head.position.set(0.08, 0, 0.52);
  const edge = mesh(new THREE.BoxGeometry(0.03, 0.025, 0.2), Materials.iron);
  edge.position.set(0.18, 0, 0.52);
  g.add(handle, head, edge);
  return g;
}

// ---------------------------------------------------------------------------
// 허리에 차는 장비 (궁병)
// ---------------------------------------------------------------------------

/** 화살통 지오메트리: 가죽 통 + 테두리 (한 메시) / 삐져나온 깃 4개 (한 메시) */
const QUIVER = {
  tube: mergeGeometries([
    new THREE.CylinderGeometry(0.06, 0.05, 0.44, 8),
    new THREE.TorusGeometry(0.06, 0.012, 4, 10).rotateX(Math.PI / 2).translate(0, 0.2, 0),
  ]),
  fletch: mergeGeometries(
    [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2;
      return new THREE.BoxGeometry(0.008, 0.11, 0.035).rotateY(a).translate(Math.cos(a) * 0.025, 0.27, Math.sin(a) * 0.025);
    }),
  ),
  sheath: mergeGeometries([new THREE.BoxGeometry(0.045, 0.22, 0.026), new THREE.CylinderGeometry(0.016, 0.016, 0.09, 5).translate(0, 0.15, 0)]),
};

/** 화살통: 가죽 통 + 위로 삐져나온 깃 (통 축 = 로컬 Y) */
export function createQuiver(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'quiver';
  g.add(mesh(QUIVER.tube, Materials.leather));
  g.add(detail(mesh(QUIVER.fletch, Materials.linen)));
  return g;
}

/** 단검 칼집 (허리 왼쪽): 가죽 칼집 + 손잡이 */
export function createSheath(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sheath';
  g.add(mesh(QUIVER.sheath, Materials.leather));
  return g;
}
