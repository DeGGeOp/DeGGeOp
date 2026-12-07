import * as THREE from 'three';
import { getHeight, MAP_SIZE, MAP_HALF } from '../core/Terrain';

/** 간단한 시드 난수 (mulberry32) */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 지형 메시: 높이에 따라 정점 색을 섞은 잔디 평원 */
export function buildTerrain(): THREE.Mesh {
  const seg = 220;
  const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color(0x6f9a45);
  const high = new THREE.Color(0x9bb85c);
  const dry = new THREE.Color(0xa8a467);
  const c = new THREE.Color();
  const rand = rng(7);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getHeight(x, z);
    pos.setY(i, y);
    const t = THREE.MathUtils.clamp(y / 8, 0, 1);
    c.copy(low).lerp(high, t);
    c.lerp(dry, rand() * 0.18);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/**
 * 나무: 줄기(원기둥) + 잎(이코사헤드론 2~3덩이). InstancedMesh로 한 번에 그린다.
 * 중앙 전장(반경 ~60m)은 비워둔다.
 */
export function buildTrees(count = 70): THREE.Group {
  const group = new THREE.Group();
  group.name = 'trees';
  const rand = rng(1234);

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 3.2, 7);
  trunkGeo.translate(0, 1.6, 0);
  const leafGeo = new THREE.IcosahedronGeometry(1.6, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.85, flatShading: true });

  const LEAVES_PER_TREE = 3;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, count * LEAVES_PER_TREE);
  trunks.castShadow = leaves.castShadow = true;
  trunks.receiveShadow = leaves.receiveShadow = true;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const leafColor = new THREE.Color();

  let placed = 0;
  let guard = 0;
  while (placed < count && guard++ < count * 50) {
    // 군집 느낌을 주려고 몇 개의 숲 중심 주변에 몰아서 배치
    const x = (rand() * 2 - 1) * (MAP_HALF - 15);
    const z = (rand() * 2 - 1) * (MAP_HALF - 15);
    if (Math.hypot(x, z) < 60) continue;
    if (rand() > 0.55 && Math.abs(x) < 120 && Math.abs(z) < 120) continue;

    const y = getHeight(x, z);
    const scale = 0.8 + rand() * 0.7;
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    s.set(scale, scale * (0.9 + rand() * 0.3), scale);
    p.set(x, y - 0.1, z);
    m.compose(p, q, s);
    trunks.setMatrixAt(placed, m);

    for (let k = 0; k < LEAVES_PER_TREE; k++) {
      const ls = scale * (0.75 + rand() * 0.5) * (k === 0 ? 1.15 : 0.85);
      p.set(
        x + (rand() - 0.5) * 1.4 * scale,
        y + (3.4 + k * 0.9 + rand() * 0.4) * scale,
        z + (rand() - 0.5) * 1.4 * scale,
      );
      s.set(ls, ls * 0.9, ls);
      m.compose(p, q, s);
      const li = placed * LEAVES_PER_TREE + k;
      leaves.setMatrixAt(li, m);
      leafColor.setHSL(0.27 + rand() * 0.06, 0.45, 0.32 + rand() * 0.1);
      leaves.setColorAt(li, leafColor);
    }
    placed++;
  }
  trunks.count = placed;
  leaves.count = placed * LEAVES_PER_TREE;
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;

  group.add(trunks, leaves);
  return group;
}
