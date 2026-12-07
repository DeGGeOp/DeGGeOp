import * as THREE from 'three';
import { CONFIG } from '../core/config';
import {
  CELL,
  cellIndex,
  cellSlope,
  isImpassable,
  currentMap,
  getHeight,
  getNormal,
  GRID,
  MAP_HALF,
  MAP_SIZE,
  streams,
  terrainAt,
  cellType as cellTypeAt,
  terrainInfo,
  TT,
  valueNoise,
} from '../core/Terrain';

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

/** 잔결 텍스처 (회색 얼룩, 정점 색과 곱해짐) */
function detailTexture(): THREE.Texture {
  const n = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(n, n);
  const rand = rng(99);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      // 저주파(타일링되는) 얼룩 + 고주파 점
      const lo = valueNoise((x / n) * 8, (y / n) * 8, 5) * 0.5 + 0.5;
      const v = 215 + lo * 25 + (rand() - 0.5) * 30;
      const i = (y * n + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v));
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 지형 타입별 기본 색 (+ 위치 노이즈로 얼룩) */
function typeColor(t: number, x: number, z: number, y: number, out: THREE.Color): THREE.Color {
  const n1 = valueNoise(x * 0.07, z * 0.07, 11);
  const n2 = valueNoise(x * 0.31, z * 0.31, 12);
  out.setHex(terrainInfo(t).color);
  switch (t) {
    case TT.Grass: {
      // 높을수록 밝은 풀, 군데군데 마른 풀
      out.lerp(TMP.setHex(0x9bb85c), THREE.MathUtils.clamp(y / 9 + 0.15, 0, 1));
      out.lerp(TMP.setHex(0xa8a467), Math.max(0, n1) * 0.35);
      break;
    }
    case TT.Forest:
      out.lerp(TMP.setHex(0x5b5430), Math.max(0, n2) * 0.5); // 낙엽
      break;
    case TT.Mud:
      out.lerp(TMP.setHex(0x3f3626), Math.max(0, n1) * 0.7); // 물 고인 자리
      out.lerp(TMP.setHex(0x5e6a3a), Math.max(0, n2) * 0.4); // 이끼
      break;
    case TT.Ford:
      out.lerp(TMP.setHex(0x5a5848), 0.3 + n2 * 0.2);
      break;
    case TT.Rock:
      out.lerp(TMP.setHex(0x6f6a62), Math.max(0, n2) * 0.6);
      break;
    case TT.Sand:
      out.lerp(TMP.setHex(0xa99f7c), Math.max(0, n2) * 0.5); // 자갈
      break;
    case TT.Road:
      out.lerp(TMP.setHex(0x9c8560), Math.max(0, n2) * 0.4);
      break;
  }
  const j = n2 * 0.04;
  out.r += j;
  out.g += j;
  out.b += j;
  return out;
}
const TMP = new THREE.Color();
/** 해 방향 (Renderer 의 sunOffset 과 같은 방향) */
const SUN = new THREE.Vector3(60, 90, 40).normalize();

/**
 * 지형 메시: 청크(CONFIG.terrain.chunk)로 나눔. 정점 색 = 주변 지형 칸 색의 거리 가중 평균 → 경계가 부드럽게 섞임.
 * lowRes(모바일·저품질): 정점 간격 2m.
 */
export function buildTerrain(lowRes = false): THREE.Group {
  const group = new THREE.Group();
  group.name = 'terrain';
  const tc = CONFIG.terrain;
  const step = lowRes ? tc.lowResStep : tc.step;
  const chunk = tc.chunk;
  const nChunk = Math.ceil(MAP_SIZE / chunk);
  const seg = Math.round(chunk / step);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: detailTexture() });
  if (mat.map) mat.map.repeat.set(chunk / 4, chunk / 4);

  const c = new THREE.Color();
  const acc = new THREE.Color();
  const nrm = { x: 0, y: 1, z: 0 };
  const blend = 3.2; // 경계 블렌딩 반경 (m)
  // 칸별 색을 한 번만 계산 (정점은 주변 칸 색을 섞기만)
  const cellCol = new Float32Array(GRID * GRID * 3);
  for (let i = 0; i < GRID * GRID; i++) {
    const { x, z } = cellCenter(i);
    typeColor(terrainAt(x, z), x, z, getHeight(x, z), c);
    cellCol[i * 3] = c.r;
    cellCol[i * 3 + 1] = c.g;
    cellCol[i * 3 + 2] = c.b;
  }

  for (let cz = 0; cz < nChunk; cz++) {
    for (let cx = 0; cx < nChunk; cx++) {
      const ox = -MAP_HALF + (cx + 0.5) * chunk;
      const oz = -MAP_HALF + (cz + 0.5) * chunk;
      const geo = new THREE.PlaneGeometry(chunk, chunk, seg, seg);
      geo.rotateX(-Math.PI / 2);
      geo.translate(ox, 0, oz);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const nor = geo.attributes.normal as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y = getHeight(x, z);
        pos.setY(i, y);
        getNormal(x, z, nrm);
        nor.setXYZ(i, nrm.x, nrm.y, nrm.z);
        // 주변 칸 색을 거리 가중 평균
        acc.setRGB(0, 0, 0);
        let wsum = 0;
        for (let dz = -blend; dz <= blend + 0.01; dz += CELL) {
          for (let dx = -blend; dx <= blend + 0.01; dx += CELL) {
            const w = Math.max(0, 1 - Math.hypot(dx, dz) / (blend + 0.8));
            if (w <= 0) continue;
            const ci = cellIndex(x + dx, z + dz) * 3;
            acc.r += cellCol[ci] * w;
            acc.g += cellCol[ci + 1] * w;
            acc.b += cellCol[ci + 2] * w;
            wsum += w;
          }
        }
        // 정점 단위 잔얼룩 + 지형 음영(해 반대쪽 사면을 조금 어둡게 → 위에서 봐도 언덕이 보임)
        const j = valueNoise(x * 0.45, z * 0.45, 13) * 0.025;
        const shade = 0.82 + 0.18 * THREE.MathUtils.clamp((nrm.x * SUN.x + nrm.y * SUN.y + nrm.z * SUN.z - 0.55) * 4 + 0.5, 0, 1.4);
        colors[i * 3] = (acc.r / wsum + j) * shade;
        colors[i * 3 + 1] = (acc.g / wsum + j) * shade;
        colors[i * 3 + 2] = (acc.b / wsum + j) * shade;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

/** 개울 물: 중심선을 따라가는 리본 (수면 = 바닥 + 일정 깊이) */
export function buildWater(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'water';
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    roughness: 0.15,
    metalness: 0.1,
    depthWrite: false,
  });
  for (const s of streams()) {
    const p = s.line;
    const n = p.length / 2;
    const half = s.def.width / 2 + 1.2;
    const pos = new Float32Array(n * 2 * 3);
    const col = new Float32Array(n * 2 * 4);
    const deep = new THREE.Color(0x4f86a8);
    const shallow = new THREE.Color(0x8fb8bf);
    const wc = new THREE.Color();
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = p[i * 2];
      const z = p[i * 2 + 1];
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      let tx = p[b * 2] - p[a * 2];
      let tz = p[b * 2 + 1] - p[a * 2 + 1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      // 수면: 물길 중심 바닥보다 조금 위 (여울에선 얕음)
      const bed = getHeight(x, z);
      // 여울: 얕고 맑아서 바닥 자갈이 비침
      let ford = 0;
      for (const f of s.def.fords) ford = Math.max(ford, 1 - THREE.MathUtils.smoothstep(Math.hypot(x - f.x, z - f.z), f.r * 0.6, f.r * 1.5));
      const y = bed + 0.38 - ford * 0.18;
      pos.set([x - tz * half, y, z + tx * half, x + tz * half, y, z - tx * half], i * 6);
      wc.copy(deep).lerp(shallow, ford);
      const alpha = 0.78 - ford * 0.45;
      col.set([wc.r, wc.g, wc.b, alpha, wc.r, wc.g, wc.b, alpha], i * 8);
      if (i < n - 1) {
        const k = i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // 아래를 향한 법선 → 위로
    const nr = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < nr.count; i++) if (nr.getY(i) < 0) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** 칸 중심 좌표 */
function cellCenter(i: number) {
  const cx = i % GRID;
  const cz = (i / GRID) | 0;
  return { x: -MAP_HALF + (cx + 0.5) * CELL, z: -MAP_HALF + (cz + 0.5) * CELL };
}

/**
 * 지형 소품: 숲(나무 InstancedMesh), 바위지대(바위), 습지(갈대), 전장 밖에 흩어진 나무.
 * lowRes 면 밀도를 낮춤.
 */
export function buildMapProps(lowRes = false): THREE.Group {
  const group = new THREE.Group();
  group.name = 'props';
  const rand = rng(1234);
  const density = lowRes ? 0.6 : 1;
  const def = currentMap();

  // --- 나무 위치 ---
  const trees: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < GRID * GRID; i++) {
    const { x, z } = cellCenter(i);
    if (terrainAt(x, z) !== TT.Forest) continue;
    if (rand() > 0.2 * density) continue;
    trees.push({ x: x + (rand() - 0.5) * CELL, z: z + (rand() - 0.5) * CELL, s: 0.75 + rand() * 0.6 });
  }
  let guard = 0;
  let scattered = 0;
  while (scattered < def.scatterTrees * density && guard++ < 5000) {
    const x = (rand() * 2 - 1) * (MAP_HALF - 10);
    const z = (rand() * 2 - 1) * (MAP_HALF - 10);
    if (Math.hypot(x, z) < def.flatRadius * 1.4) continue;
    const t = terrainAt(x, z);
    if (t !== TT.Grass) continue;
    trees.push({ x, z, s: 0.8 + rand() * 0.7 });
    scattered++;
  }
  group.add(treeMeshes(trees, rand));

  // --- 바위 ---
  const rocks: { x: number; z: number; s: number; big: boolean }[] = [];
  for (let i = 0; i < GRID * GRID; i++) {
    const { x, z } = cellCenter(i);
    const t = terrainAt(x, z);
    const p = t === TT.Rock ? 0.45 : t === TT.Sand ? 0.05 : t === TT.Ford && nearFord(x, z) ? 0.5 : 0;
    if (!p || rand() > p * density) continue;
    const big = t === TT.Rock && rand() < 0.12;
    rocks.push({ x: x + (rand() - 0.5) * CELL, z: z + (rand() - 0.5) * CELL, s: big ? 1.4 + rand() * 0.9 : t === TT.Rock ? 0.35 + rand() * 0.7 : 0.15 + rand() * 0.2, big });
  }
  if (rocks.length) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    const im = new THREE.InstancedMesh(geo, mat, rocks.length);
    im.castShadow = im.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sv = new THREE.Vector3();
    const pv = new THREE.Vector3();
    const col = new THREE.Color();
    rocks.forEach((r, i) => {
      e.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.6);
      q.setFromEuler(e);
      sv.set(r.s * (0.9 + rand() * 0.5), r.s * (0.55 + rand() * 0.35), r.s * (0.9 + rand() * 0.4));
      pv.set(r.x, getHeight(r.x, r.z) + sv.y * 0.35, r.z);
      m.compose(pv, q, sv);
      im.setMatrixAt(i, m);
      col.setHSL(0.09, 0.06 + rand() * 0.06, 0.42 + rand() * 0.16);
      im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  // --- 물웅덩이 (습지) ---
  const puddles: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < GRID * GRID; i++) {
    const { x, z } = cellCenter(i);
    if (terrainAt(x, z) !== TT.Mud || rand() > 0.07) continue;
    puddles.push({ x: x + (rand() - 0.5) * CELL, z: z + (rand() - 0.5) * CELL, s: 0.8 + rand() * 1.6 });
  }
  if (puddles.length) {
    const geo = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x55707a, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.8, depthWrite: false });
    const im = new THREE.InstancedMesh(geo, mat, puddles.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sv = new THREE.Vector3();
    const pv = new THREE.Vector3();
    puddles.forEach((d, i) => {
      sv.set(d.s, 1, d.s * (0.6 + rand() * 0.4));
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
      pv.set(d.x, getHeight(d.x, d.z) + 0.04, d.z);
      m.compose(pv, q, sv);
      im.setMatrixAt(i, m);
    });
    im.receiveShadow = true;
    group.add(im);
  }

  // --- 갈대 (습지, 개울가) ---
  const reeds: { x: number; z: number; s: number; lean: number; yaw: number }[] = [];
  for (let i = 0; i < GRID * GRID; i++) {
    const { x, z } = cellCenter(i);
    const t = terrainAt(x, z);
    const p = t === TT.Mud ? 0.4 : t === TT.Sand && nearType(x, z, TT.Ford) ? 0.12 : 0;
    if (!p || rand() > p * density) continue;
    const k = 3 + Math.floor(rand() * 4);
    for (let j = 0; j < k; j++)
      reeds.push({ x: x + (rand() - 0.5) * 1.6, z: z + (rand() - 0.5) * 1.6, s: 0.7 + rand() * 0.6, lean: (rand() - 0.5) * 0.4, yaw: rand() * Math.PI * 2 });
  }
  if (reeds.length) {
    const geo = new THREE.ConeGeometry(0.035, 1.3, 4);
    geo.translate(0, 0.65, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const im = new THREE.InstancedMesh(geo, mat, reeds.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sv = new THREE.Vector3();
    const pv = new THREE.Vector3();
    const col = new THREE.Color();
    reeds.forEach((r, i) => {
      e.set(r.lean, r.yaw, 0, 'YXZ');
      q.setFromEuler(e);
      sv.set(1, r.s, 1);
      pv.set(r.x, getHeight(r.x, r.z) - 0.05, r.z);
      m.compose(pv, q, sv);
      im.setMatrixAt(i, m);
      col.setHSL(0.17 + rand() * 0.06, 0.35, 0.33 + rand() * 0.12);
      im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }
  return group;
}

/** 여울 근처 (자갈·징검돌) */
function nearFord(x: number, z: number) {
  for (const s of streams()) for (const f of s.def.fords) if (Math.hypot(x - f.x, z - f.z) < f.r) return true;
  return false;
}

function nearType(x: number, z: number, t: number) {
  for (let dz = -CELL; dz <= CELL; dz += CELL) for (let dx = -CELL; dx <= CELL; dx += CELL) if (terrainAt(x + dx, z + dz) === t) return true;
  return false;
}

/** 나무: 줄기(원기둥) + 잎(이코사헤드론 3덩이). InstancedMesh 로 한 번에 그린다 */
function treeMeshes(list: { x: number; z: number; s: number }[], rand: () => number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'trees';
  const count = list.length;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 3.2, 7);
  trunkGeo.translate(0, 1.6, 0);
  const leafGeo = new THREE.IcosahedronGeometry(1.6, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.85, flatShading: true });

  const LEAVES = 3;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, count));
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, Math.max(1, count * LEAVES));
  trunks.castShadow = leaves.castShadow = true;
  trunks.receiveShadow = leaves.receiveShadow = true;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const leafColor = new THREE.Color();
  list.forEach((t, i) => {
    const y = getHeight(t.x, t.z);
    const scale = t.s;
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    s.set(scale, scale * (0.9 + rand() * 0.3), scale);
    p.set(t.x, y - 0.1, t.z);
    m.compose(p, q, s);
    trunks.setMatrixAt(i, m);
    for (let k = 0; k < LEAVES; k++) {
      const ls = scale * (0.75 + rand() * 0.5) * (k === 0 ? 1.15 : 0.85);
      p.set(t.x + (rand() - 0.5) * 1.4 * scale, y + (3.4 + k * 0.9 + rand() * 0.4) * scale, t.z + (rand() - 0.5) * 1.4 * scale);
      s.set(ls, ls * 0.9, ls);
      m.compose(p, q, s);
      leaves.setMatrixAt(i * LEAVES + k, m);
      leafColor.setHSL(0.24 + rand() * 0.08, 0.45, 0.3 + rand() * 0.12);
      leaves.setColorAt(i * LEAVES + k, leafColor);
    }
  });
  trunks.count = count;
  leaves.count = count * LEAVES;
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  group.add(trunks, leaves);
  return group;
}

/**
 * 지형 오버레이 (T 키 / 버튼): 지형 종류를 진한 색으로, 이동 불가 칸은 빨강, 경사는 어둡게.
 * 지면을 따라가는 저해상도 메쉬 + 칸 단위 DataTexture.
 */
export function buildTerrainOverlay(): THREE.Mesh {
  const OV: Record<number, [number, number, number, number]> = {
    [TT.Grass]: [120, 200, 90, 40],
    [TT.Road]: [255, 220, 120, 170],
    [TT.Forest]: [20, 120, 30, 190],
    [TT.Mud]: [140, 80, 30, 200],
    [TT.Ford]: [60, 200, 230, 210],
    [TT.Rock]: [170, 170, 170, 200],
    [TT.Sand]: [240, 210, 120, 170],
  };
  const data = new Uint8Array(GRID * GRID * 4);
  for (let i = 0; i < GRID * GRID; i++) {
    let c = OV[cellTypeAt(i)] ?? OV[TT.Grass];
    if (isImpassable(i)) c = [230, 30, 30, 220];
    // 경사: 어둡게 + 불투명하게 (가파를수록 오르기 힘듦)
    const sl = Math.min(1, cellSlope(i) / 0.5);
    const dark = 1 - sl * 0.45;
    data[i * 4] = c[0] * dark;
    data[i * 4 + 1] = c[1] * dark;
    data[i * 4 + 2] = c[2] * dark;
    data[i * 4 + 3] = Math.min(235, c[3] + sl * 90);
  }
  const tex = new THREE.DataTexture(data, GRID, GRID, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const seg = 200;
  const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getHeight(x, z) + 0.12);
    // 텍스처 행 = z 칸 (cz * GRID + cx)
    uv.setXY(i, (x + MAP_HALF) / MAP_SIZE, (z + MAP_HALF) / MAP_SIZE);
  }
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.visible = false;
  mesh.name = 'terrain-overlay';
  return mesh;
}
