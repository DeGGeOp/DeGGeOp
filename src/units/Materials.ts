import * as THREE from 'three';

/** 공유 재질 — 병사마다 새로 만들지 않는다 */
export const Materials = {
  body: new THREE.MeshStandardMaterial({ color: 0xf3f2ef, roughness: 0.82, metalness: 0.0 }),
  joint: new THREE.MeshStandardMaterial({ color: 0xdcdcda, roughness: 0.45, metalness: 0.0 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xd5dae2, roughness: 0.3, metalness: 0.7 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.8 }),
  darkWood: new THREE.MeshStandardMaterial({ color: 0x5c3f27, roughness: 0.8 }),
  leather: new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.9 }),
  string: new THREE.MeshBasicMaterial({ color: 0xeeeeee }),
  /** 농민군: 밀짚모자, 조끼 천 (갈색 / 바랜 파랑), 덧댄 천 조각, 녹슨 쇠 */
  straw: new THREE.MeshStandardMaterial({ color: 0xb08d58, roughness: 0.95, side: THREE.DoubleSide }),
  strawDark: new THREE.MeshStandardMaterial({ color: 0x9a774a, roughness: 0.95 }),
  clothBrown: new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.95, side: THREE.DoubleSide }),
  clothBlue: new THREE.MeshStandardMaterial({ color: 0x2f62b0, roughness: 0.9, side: THREE.DoubleSide }),
  rope: new THREE.MeshStandardMaterial({ color: 0xa47e52, roughness: 0.95 }),
  trousers: new THREE.MeshStandardMaterial({ color: 0x8e8d88, roughness: 0.95 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x8a5634, roughness: 0.85 }),
  bootDark: new THREE.MeshStandardMaterial({ color: 0x6e4126, roughness: 0.85 }),
  patch: new THREE.MeshStandardMaterial({ color: 0xb59a6e, roughness: 0.95, side: THREE.DoubleSide }),
  iron: new THREE.MeshStandardMaterial({ color: 0x8c8a86, roughness: 0.55, metalness: 0.5 }),
  /**
   * 팀 색 천 (흰 바탕 + 인스턴스 컬러): 튜닉·안장 천·깃발 천·방패 면 등.
   * 메시의 userData.color 에 색을 넣으면 렌더러가 인스턴스 컬러로 칠함 → 팀마다 재질을 만들지 않음
   */
  tint: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, side: THREE.DoubleSide }),
  /** 정규군 제복: 철 투구, 사슬 갑옷, 흰 아마천 소매, 올리브 바지, 갈색 가죽 부츠 */
  helmet: new THREE.MeshStandardMaterial({ color: 0x9a9ea4, roughness: 0.32, metalness: 0.7 }),
  mail: new THREE.MeshStandardMaterial({ color: 0x7e8289, roughness: 0.62, metalness: 0.45 }),
  linen: new THREE.MeshStandardMaterial({ color: 0xebe5d6, roughness: 0.92 }),
  wrap: new THREE.MeshStandardMaterial({ color: 0xd9d2c1, roughness: 0.95 }),
  olive: new THREE.MeshStandardMaterial({ color: 0x4d5034, roughness: 0.92 }),
  bootReg: new THREE.MeshStandardMaterial({ color: 0x74482a, roughness: 0.8 }),
  bootRegDark: new THREE.MeshStandardMaterial({ color: 0x55331c, roughness: 0.8 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.4, metalness: 0.7 }),
  /** 파이크병: 판금 흉갑·철모 (밝은 강철), 깃털 장식 (흰색), 짙은 천 (줄무늬 바지·소매 트임) */
  /** 대방패병: 살짝 광택 있는 짙은 판금 · 거친 짙은 철 (탑방패) */
  darkPlate: new THREE.MeshStandardMaterial({ color: 0x7c828c, roughness: 0.3, metalness: 0.72 }),
  darkIron: new THREE.MeshStandardMaterial({ color: 0x5d5f63, roughness: 0.8, metalness: 0.45, side: THREE.DoubleSide }),
  plate: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.28, metalness: 0.78 }),
  feather: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9, side: THREE.DoubleSide }),
  clothDark: new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.9 }),
};

/** 인스턴스 컬러로 칠할 메시 표시 (Materials.tint 와 함께) */
export function tinted<T extends THREE.Object3D>(o: T, color: number): T {
  o.userData.color = color;
  return o;
}
/** 멀리서 생략하는 작은 장식 표시 (문장·버클·토시 띠 등) */
export function detail<T extends THREE.Object3D>(o: T): T {
  o.userData.lod = true;
  return o;
}

export type Team = 'blue' | 'red';

export const TEAM_COLORS: Record<Team, number> = {
  blue: 0x2f6fd6,
  red: 0xd23a32,
};

const teamMats = new Map<Team, THREE.MeshStandardMaterial>();
export function teamMaterial(team: Team): THREE.MeshStandardMaterial {
  let m = teamMats.get(team);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: TEAM_COLORS[team], roughness: 0.6 });
    teamMats.set(team, m);
  }
  return m;
}
