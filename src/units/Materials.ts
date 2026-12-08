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
};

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
