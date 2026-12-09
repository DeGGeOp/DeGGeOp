import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { detail, Materials, Team, tinted } from './Materials';
import { emblemMaterial, HERALDRY, mapUvToCell, type EmblemCell } from './Heraldry';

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

/**
 * 대방패병의 큰 탑방패 (키의 약 2/3): 위가 살짝 둥근 직사각형, 가로로 휜 쇠판.
 * 거친 짙은 철 + 두꺼운 테두리 + 리벳 + 가운데 돋을새김 문장(왕국 문장 칸).
 * 로컬 좌표: 앞면 = +Z, 위 = +Y, 원점 = 방패 중심 (렌더러가 몸 기준으로 세워 둠)
 */
export const TOWER = { w: 0.62, h: 1.1, bend: 0.75 };
const TOWER_GEO = (() => {
  const { w, h, bend } = TOWER;
  const R = w / bend; // 휜 반지름
  const top = (u: number) => h / 2 + 0.05 * Math.cos(u * Math.PI * 0.5); // 위 가장자리 아치
  /** u(-1~1 가로), y → 휜 면 위 점 (+off = 앞으로) */
  const at = (u: number, y: number, off = 0) => {
    const a = (u * bend) / 2;
    return new THREE.Vector3(Math.sin(a) * (R + off), y, Math.cos(a) * (R + off) - R);
  };
  // 앞판: 가로 12 × 세로 2 칸, 뒤판은 짙은 면
  const face = new THREE.BufferGeometry();
  const pos: number[] = [];
  const idx: number[] = [];
  const NU = 12;
  for (let i = 0; i <= NU; i++) {
    const u = -1 + (2 * i) / NU;
    for (const yy of [-h / 2, top(u)]) {
      const p = at(u, yy);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < NU; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  face.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  face.setIndex(idx);
  face.computeVertexNormals();
  // 두께: 같은 면을 조금 뒤로 (뒷면)
  const back = face.clone().translate(0, 0, -0.025);
  // 테두리: 가장자리를 따라 굵은 관
  const edge: THREE.Vector3[] = [];
  for (let i = 0; i <= NU; i++) edge.push(at(-1 + (2 * i) / NU, top(-1 + (2 * i) / NU), 0.01));
  for (let i = NU; i >= 0; i--) edge.push(at(-1 + (2 * i) / NU, -h / 2, 0.01));
  edge.push(edge[0].clone());
  const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, false, 'catmullrom', 0.05), 64, 0.022, 5, false);
  // 가로 띠 두 줄 (쇠 보강판)
  const bands = [-0.3, 0.3].map((y) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= NU; i++) pts.push(at(-1 + (2 * i) / NU, y, 0.006));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 4, false);
  });
  // 리벳: 테두리 안쪽 + 띠 위
  const rivets: THREE.BufferGeometry[] = [];
  const riv = (u: number, y: number) => {
    const p = at(u, y, 0.012);
    rivets.push(new THREE.SphereGeometry(0.016, 6, 4).translate(p.x, p.y, p.z));
  };
  for (let i = 0; i <= 6; i++) {
    const u = -0.88 + (1.76 * i) / 6;
    riv(u, -h / 2 + 0.05);
    riv(u, top(u) - 0.05);
    riv(u, -0.3);
    riv(u, 0.3);
  }
  for (const y of [-0.42, -0.15, 0.15, 0.42]) {
    riv(-0.9, y);
    riv(0.9, y);
  }
  // 문장 돋을새김: 가운데 둥근 쇠 바탕 + 문장 데칼
  const plate = new THREE.CylinderGeometry(0.17, 0.17, 0.03, 20).rotateX(Math.PI / 2).translate(0, 0.0, 0.02);
  const plateRim = new THREE.TorusGeometry(0.17, 0.014, 5, 24).translate(0, 0, 0.034);
  const crest = (c: number) => {
    const g = new THREE.PlaneGeometry(0.26, 0.26);
    mapUvToCell(g, c as EmblemCell, 0.02);
    return g.translate(0, 0, 0.037);
  };
  return {
    face,
    back,
    iron: mergeGeometries([rim, ...bands, plateRim, plate]),
    rivets: mergeGeometries(rivets),
    crest: [0, 1, 2, 3].map(crest),
    /** 안쪽 손잡이 (팔에 거는 가죽 끈 두 개) */
    straps: mergeGeometries([0.12, -0.12].map((y) => new THREE.BoxGeometry(0.2, 0.035, 0.03).translate(0, y, -0.05))),
  };
})();

export function createTowerShield(team: Team): THREE.Group {
  const g = new THREE.Group();
  g.name = 'towerShield';
  g.add(mesh(TOWER_GEO.face, Materials.darkIron));
  g.add(mesh(TOWER_GEO.back, Materials.bootRegDark));
  g.add(mesh(TOWER_GEO.iron, Materials.darkPlate));
  g.add(detail(mesh(TOWER_GEO.rivets, Materials.darkPlate)));
  g.add(detail(mesh(TOWER_GEO.crest[HERALDRY[team].emblem], emblemMaterial)));
  g.add(mesh(TOWER_GEO.straps, Materials.leather));
  return g;
}

/** 대방패병 검: 일반 검보다 조금 길고 넓은 칼날 */
export function createBroadSword(): THREE.Group {
  const g = createSword();
  g.name = 'broadsword';
  g.scale.set(1.35, 1.1, 1.12);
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

// ---------------------------------------------------------------------------
// 쇠뇌 (쇠뇌병)
// ---------------------------------------------------------------------------

/**
 * 쇠뇌 치수 (쇠뇌 로컬: +Z = 앞(활채·등자 쪽), +Y = 위, 원점 = 방아쇠 근처 손잡이).
 * 렌더러가 몸(root) 기준으로 자리·각도를 정하고 두 손을 IK 로 grip 에 붙인다.
 */
export const XBOW = {
  /** 개머리 끝(뒤) · 앞 끝 z — 중쇠뇌(아바레스트): 개머리 길이 ≈ 키(1.66)의 0.6배 */
  butt: -0.44,
  front: 0.56,
  /** 활채 중심 z · 반폭(폭 ≈ 키의 0.55배) · 끝이 뒤로 휜 정도 · 굵기 */
  prodZ: 0.52,
  prodHalf: 0.455,
  prodBack: 0.11,
  prodR: 0.026,
  /** 등자 끝 z (장전 때 땅에 닿는 곳) · 고리 반지름 (발이 들어갈 만큼) */
  stirrupTip: 0.8,
  stirrupR: 0.13,
  /** 걸쇠(시위가 걸리는 곳) z · 시위 높이 */
  nutZ: 0.0,
  stringY: 0.055,
  /** 손 위치 (쇠뇌 로컬) */
  gripFore: new THREE.Vector3(0, -0.07, 0.04),
  gripRear: new THREE.Vector3(0, -0.08, -0.17),
};

/** 길이 1 원기둥(+Y) — 시위 조각 (렌더 때 두 점 사이로 늘임) */
const XB_STRING = new THREE.CylinderGeometry(0.0075, 0.0075, 1, 3).translate(0, 0.5, 0);

/**
 * 쇠뇌: 나무 개머리 + 앞쪽 쇠 활채 + 앞 끝 등자 + 시위(왼·오른 두 조각) + 걸쇠·방아쇠 + 홈 위 볼트.
 * 이름 붙은 자식: strL / strR (시위), bolt (장전된 볼트)
 */
export function createCrossbow(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'crossbow';
  const X = XBOW;
  const len = X.front - X.butt;
  const stock = mesh(new THREE.BoxGeometry(0.085, 0.09, len), Materials.wood);
  stock.position.z = (X.front + X.butt) / 2;
  // 개머리: 뒤쪽이 아래로 넓어짐
  const buttG = mesh(new THREE.BoxGeometry(0.095, 0.16, 0.26), Materials.darkWood);
  buttG.position.set(0, -0.035, X.butt + 0.13);
  // 볼트 홈 (위쪽 짙은 줄)
  const groove = detail(mesh(new THREE.BoxGeometry(0.02, 0.008, X.prodZ - X.nutZ), Materials.darkWood));
  groove.position.set(0, 0.046, (X.prodZ + X.nutZ) / 2);
  // 쇠 활채: 가운데에서 양쪽으로 뒤로 휨, 가운데가 더 굵음 (두 겹)
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = (i / 12) * 2 - 1;
    pts.push(new THREE.Vector3(t * X.prodHalf, 0.02, X.prodZ - X.prodBack * t * t));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const prod = mesh(new THREE.TubeGeometry(curve, 16, X.prodR, 6, false), Materials.steel);
  const inner = new THREE.CatmullRomCurve3(pts.slice(3, 10).map((v) => v.clone().setZ(v.z + 0.022)));
  const prod2 = mesh(new THREE.TubeGeometry(inner, 8, X.prodR * 0.8, 6, false), Materials.steel);
  // 활채 끝 시위 고리
  const tipL = detail(mesh(new THREE.SphereGeometry(X.prodR * 1.3, 6, 4), Materials.darkIron));
  tipL.position.copy(pts[12]);
  const tipR = detail(mesh(new THREE.SphereGeometry(X.prodR * 1.3, 6, 4), Materials.darkIron));
  tipR.position.copy(pts[0]);
  // 활채를 묶은 쇠띠·가죽 끈
  const bind = detail(mesh(new THREE.BoxGeometry(0.12, 0.11, 0.08), Materials.leather));
  bind.position.set(0, 0.008, X.prodZ);
  const band = detail(mesh(new THREE.BoxGeometry(0.1, 0.1, 0.025), Materials.darkIron));
  band.position.set(0, 0, X.prodZ - 0.07);
  // 등자 (앞 끝 쇠고리, 장전 때 발을 넣음)
  const stirrup = mesh(new THREE.TorusGeometry(X.stirrupR, 0.016, 4, 12, Math.PI).rotateX(Math.PI / 2), Materials.darkIron);
  stirrup.position.set(0, 0, X.stirrupTip - X.stirrupR);
  // 걸쇠 (시위 걸리는 곳) + 방아쇠 (긴 지렛대)
  const nut = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 8).rotateZ(Math.PI / 2), Materials.darkIron);
  nut.position.set(0, 0.048, X.nutZ);
  const trigger = mesh(new THREE.BoxGeometry(0.018, 0.2, 0.028), Materials.darkIron);
  trigger.position.set(0, -0.11, X.nutZ - 0.16);
  trigger.rotation.x = 0.45;
  const strL = new THREE.Mesh(XB_STRING, Materials.string);
  strL.name = 'strL';
  const strR = new THREE.Mesh(XB_STRING, Materials.string);
  strR.name = 'strR';
  // 장전된 볼트 (홈 위)
  const bolt = new THREE.Group();
  bolt.name = 'bolt';
  const shaft = mesh(new THREE.CylinderGeometry(0.016, 0.016, X.prodZ + 0.02, 5).rotateX(Math.PI / 2), Materials.darkWood);
  shaft.position.z = (X.prodZ + 0.02) / 2;
  const head = mesh(new THREE.ConeGeometry(0.028, 0.08, 4).rotateX(Math.PI / 2), Materials.iron);
  head.position.z = X.prodZ + 0.06;
  const fl = mesh(new THREE.BoxGeometry(0.065, 0.005, 0.08), Materials.leather);
  fl.position.z = 0.04;
  bolt.add(shaft, head, fl);
  bolt.position.set(0, 0.066, X.nutZ);
  g.add(stock, buttG, groove, prod, prod2, tipL, tipR, bind, band, stirrup, nut, trigger, strL, strR, bolt);
  setCrossbowString(g, 1);
  return g;
}

const XB_TMP = { a: new THREE.Vector3(), b: new THREE.Vector3(), d: new THREE.Vector3(), UP: new THREE.Vector3(0, 1, 0) };

/** 시위 당김 정도 0(풀림: 활채 끝 사이 일직선) ~ 1(걸쇠에 걸림) 와 볼트 표시 */
export function setCrossbowString(g: THREE.Object3D, draw: number, bolt = false) {
  const X = XBOW;
  const tipZ = X.prodZ - X.prodBack;
  const cz = tipZ + (X.nutZ - tipZ) * draw;
  const { a, b, d, UP } = XB_TMP;
  for (const c of g.children) {
    if (c.name === 'strL' || c.name === 'strR') {
      a.set(c.name === 'strL' ? X.prodHalf : -X.prodHalf, 0.02, tipZ);
      b.set(0, X.stringY, cz);
      d.subVectors(b, a);
      const l = d.length();
      c.position.copy(a);
      c.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
      c.scale.set(1, l, 1);
    } else if (c.name === 'bolt') c.scale.setScalar(bolt ? 1 : 1e-4);
  }
}

/** 쇠뇌병 짧은 검: 검보다 짧고 방패 없음 */
export function createShortSword(): THREE.Group {
  const g = createSword();
  g.name = 'shortSword';
  g.scale.set(1, 1, 0.72);
  return g;
}

/** 볼트 통 (허리): 짧은 가죽 통 + 위로 나온 볼트 끝 */
export function createBoltQuiver(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'boltQuiver';
  g.add(mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.24, 8), Materials.leather));
  const tips = detail(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 6), Materials.leather));
  tips.position.y = 0.14;
  const fl = detail(mesh(new THREE.ConeGeometry(0.045, 0.07, 6), Materials.darkWood));
  fl.position.y = 0.19;
  g.add(tips, fl);
  return g;
}
