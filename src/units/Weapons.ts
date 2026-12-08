import * as THREE from 'three';
import { Materials, Team, teamMaterial } from './Materials';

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

/** 둥근 방패: 팀 색 앞면 + 쇠 테두리 + 중앙 돌기. 앞면 법선은 +X */
export function createShield(team: Team): THREE.Group {
  const g = new THREE.Group();
  g.name = 'shield';
  const face = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 20), teamMaterial(team));
  face.rotation.z = Math.PI / 2;
  const rim = mesh(new THREE.TorusGeometry(0.34, 0.022, 6, 24), Materials.steel);
  rim.rotation.y = Math.PI / 2;
  const boss = mesh(new THREE.SphereGeometry(0.07, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), Materials.steel);
  boss.rotation.z = -Math.PI / 2;
  boss.position.x = 0.02;
  g.add(face, rim, boss);
  return g;
}

/** 창: 긴 자루 + 창날. 팔뚝 방향(-Y)으로 뻗는다 */
export function createSpear(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'spear';
  const len = 2.6;
  const shaft = mesh(new THREE.CylinderGeometry(0.02, 0.022, len, 6), Materials.wood);
  // 손에서 앞쪽으로 2/3, 뒤쪽으로 1/3
  shaft.position.y = -len * 0.18;
  const head = mesh(new THREE.ConeGeometry(0.045, 0.28, 4), Materials.steel);
  head.rotation.x = Math.PI; // 끝이 -Y를 향하게
  head.position.y = -len * 0.18 - len / 2 - 0.14;
  g.add(shaft, head);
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
  const pennant = mesh(new THREE.PlaneGeometry(0.22, 0.32), teamMaterial(team));
  (pennant.material as THREE.Material).side = THREE.DoubleSide;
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
  const depth = 0.22; // 손잡이 대비 활 끝이 뒤로 휘는 정도
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12 * 2 - 1; // -1..1
    // 끝으로 갈수록 뒤로(-Z) 휘고, 끝부분은 살짝 앞으로 젖힘(리커브 느낌)
    const z = -depth * t * t + 0.05 * Math.pow(Math.abs(t), 6);
    pts.push(new THREE.Vector3(0, t * halfLen, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const arc = mesh(new THREE.TubeGeometry(curve, 16, 0.017, 5, false), Materials.darkWood);
  const endZ = pts[0].z;
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, halfLen * 2, 3), Materials.string);
  str.position.z = endZ;
  const grip = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.12, 6), Materials.leather);
  g.add(arc, str, grip);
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
