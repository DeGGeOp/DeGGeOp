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
