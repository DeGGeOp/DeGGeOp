import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { Obstacle, obstacles } from '../core/Obstacles';
import {
  CELL,
  cellIndex,
  cellSlope,
  isImpassable,
  getHeight,
  rawHeight,
  getNormal,
  GRID,
  MAP_HALF,
  MAP_SIZE,
  streams,
  bridges,
  currentMap,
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
    const tt = terrainAt(x, z);
    // 다리 아래는 강바닥 색
    typeColor(tt === TT.Bridge ? TT.Ford : tt, x, z, rawHeight(x, z), c);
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
        const y = rawHeight(x, z);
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
/** 물결 애니메이션 시간 (Game 이 매 프레임 더함) */
export const waterTime = { value: 0 };

/**
 * 나무 다리: 판자 상판(틈 있는 판자들) + 양옆 난간(기둥·가로대) + 상판 아래 보·받침 기둥.
 * 위치·폭·길이는 Terrain.bridges() (판정과 같은 데이터).
 */
export function buildBridges(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'bridges';
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x5a3f26, roughness: 0.95, metalness: 0 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pv = new THREE.Vector3();
  const col = new THREE.Color();
  for (const b of bridges()) {
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.z);
    g.rotation.y = Math.atan2(b.ax, b.az);
    const W = b.hw * 2;
    const L = b.hl * 2;
    const rnd = rng(Math.round(b.x * 7 + b.z * 13));
    // 상판: 폭 방향으로 놓인 판자 (길이 방향 0.5m 간격, 0.06m 틈)
    const plankW = 0.5;
    const nPl = Math.floor(L / plankW);
    const planks = new THREE.InstancedMesh(box, wood, nPl);
    for (let i = 0; i < nPl; i++) {
      const lz = -b.hl + plankW * (i + 0.5);
      pv.set((rnd() - 0.5) * 0.08, b.deck - 0.06, lz);
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.03, 0));
      sc.set(W + 0.4, 0.12, plankW - 0.06);
      planks.setMatrixAt(i, m.compose(pv, q, sc));
      col.setHex(0x8a6a45).offsetHSL(0, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.1);
      planks.setColorAt(i, col);
    }
    planks.castShadow = planks.receiveShadow = true;
    g.add(planks);
    // 상판 아래 보 (길이 방향 3줄)
    const beams = new THREE.InstancedMesh(box, dark, 3);
    [-b.hw + 0.4, 0, b.hw - 0.4].forEach((x, i) => {
      beams.setMatrixAt(i, m.compose(pv.set(x, b.deck - 0.32, 0), q.identity(), sc.set(0.3, 0.4, L + 0.6)));
    });
    beams.castShadow = true;
    g.add(beams);
    // 난간: 기둥 2.5m 간격 + 위·가운데 가로대
    const nPost = Math.floor(L / 2.5) + 1;
    const posts = new THREE.InstancedMesh(box, dark, nPost * 2);
    let k = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < nPost; i++) {
        const lz = -b.hl + (L / (nPost - 1)) * i;
        posts.setMatrixAt(k++, m.compose(pv.set(side * (b.hw + 0.1), b.deck + 0.5, lz), q.identity(), sc.set(0.16, 1.1, 0.16)));
      }
    }
    posts.castShadow = true;
    g.add(posts);
    const rails = new THREE.InstancedMesh(box, wood, 4);
    k = 0;
    for (const side of [-1, 1])
      for (const y of [1.0, 0.55]) {
        rails.setMatrixAt(k, m.compose(pv.set(side * (b.hw + 0.1), b.deck + y, 0), q.identity(), sc.set(0.1, 0.1, L)));
        rails.setColorAt(k++, col.setHex(0x7a5a38));
      }
    rails.castShadow = true;
    g.add(rails);
    // 받침 기둥: 강바닥까지 (약 5m 간격, 양옆)
    const nPier = Math.max(2, Math.round(L / 5));
    const piers = new THREE.InstancedMesh(cyl, dark, (nPier - 1) * 2);
    k = 0;
    for (let i = 1; i < nPier; i++) {
      const lz = -b.hl + (L / nPier) * i;
      for (const side of [-1, 1]) {
        const lx = side * (b.hw - 0.4);
        // 월드 좌표로 바꿔 강바닥 높이
        const wx = b.x + lx * b.az + lz * b.ax;
        const wz = b.z - lx * b.ax + lz * b.az;
        const bed = rawHeight(wx, wz) - 0.5;
        const top = b.deck - 0.5;
        piers.setMatrixAt(k++, m.compose(pv.set(lx, (top + bed) / 2, lz), q.identity(), sc.set(0.22, Math.max(0.5, top - bed), 0.22)));
      }
    }
    piers.castShadow = true;
    g.add(piers);
    group.add(g);
  }
  return group;
}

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
  // 잔물결: 월드 좌표 기준 두 방향 사인파로 밝기를 흔듦 (시간 = waterTime)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = waterTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vWorldXZ;')
      .replace(
        '#include <dithering_fragment>',
        `float rip = sin(vWorldXZ.x * 0.9 + uTime * 1.7) * sin(vWorldXZ.y * 1.3 - uTime * 1.1) + 0.6 * sin((vWorldXZ.x + vWorldXZ.y) * 2.1 + uTime * 2.6);
        gl_FragColor.rgb += vec3(0.05, 0.07, 0.08) * rip;
        #include <dithering_fragment>`,
      );
  };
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
      const bed = rawHeight(x, z);
      // 여울: 얕고 맑아서 바닥 자갈이 비침
      let ford = 0;
      for (const f of s.def.fords) ford = Math.max(ford, 1 - THREE.MathUtils.smoothstep(Math.hypot(x - f.x, z - f.z), f.r * 0.6, f.r * 1.5));
      const y = bed + (s.def.level ?? 0.38) - ford * 0.18;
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

  // --- 나무·바위: 충돌 판정과 같은 데이터(core/Obstacles)에서 생성 → 보이는 것과 판정이 일치 ---
  const obs = obstacles();
  const trees = obs.filter((o) => o.kind === 'tree');
  group.add(treeMeshes(trees, rand));

  const rocks = obs.filter((o) => o.kind !== 'tree' && !o.hidden);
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
      e.set(r.rotX, r.rotY, r.rotZ);
      q.setFromEuler(e);
      sv.set(r.sx, r.sy, r.sz);
      pv.set(r.x, r.ground + r.sy * 0.35, r.z);
      m.compose(pv, q, sv);
      im.setMatrixAt(i, m);
      col.setHSL(0.09, 0.06 + r.shade * 0.06, 0.42 + r.shade * 0.16);
      im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  // --- 농가·울타리·밀밭 (MapDef) ---
  group.add(villageMeshes(rand, density));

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

/** 농가(벽·초가지붕·문), 울타리(기둥·가로대), 밀밭(이삭 다발) */
function villageMeshes(rand: () => number, density: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'village';
  const def = currentMap();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe4d6b4, roughness: 0.95 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xb08a4e, roughness: 1, flatShading: true });
  for (const h of def.houses ?? []) {
    const rot = h.rot ?? 0;
    const y = getHeight(h.x, h.z);
    const wallH = 2.4;
    const house = new THREE.Group();
    house.position.set(h.x, y, h.z);
    house.rotation.y = rot;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(h.w, wallH + 0.6, h.d), wallMat);
    wall.position.y = (wallH - 0.6) / 2;
    // 지붕: 삼각 기둥 (용마루가 긴 쪽 방향), 처마가 벽 밖으로 나옴
    const rh = h.d * 0.55;
    const shape = new THREE.Shape([new THREE.Vector2(-h.d / 2 - 0.5, 0), new THREE.Vector2(h.d / 2 + 0.5, 0), new THREE.Vector2(0, rh)]);
    const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: h.w + 0.8, bevelEnabled: false });
    roofGeo.translate(0, 0, -(h.w + 0.8) / 2);
    roofGeo.rotateY(Math.PI / 2);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = wallH;
    // 문·창문·모서리 기둥
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.08), beamMat);
    door.position.set(h.w * 0.15, 0.85, h.d / 2 + 0.02);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.06), beamMat);
    win.position.set(-h.w * 0.25, 1.5, h.d / 2 + 0.02);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.05, 0.14, h.d + 0.05), beamMat);
    beam.position.y = wallH - 0.05;
    house.add(wall, roof, door, win, beam);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH + 0.6, 0.16), beamMat);
        post.position.set((sx * h.w) / 2, (wallH - 0.6) / 2, (sz * h.d) / 2);
        house.add(post);
      }
    house.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    g.add(house);
  }

  // 울타리: 2m 간격 기둥 + 가로대 2줄
  const posts: THREE.Matrix4[] = [];
  const rails: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const f of def.fences ?? []) {
    for (let i = 0; i + 1 < f.pts.length; i++) {
      const [x0, z0] = f.pts[i];
      const [x1, z1] = f.pts[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 2));
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      for (let k = 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n;
        const z = z0 + ((z1 - z0) * k) / n;
        q.setFromAxisAngle(up, rand() * 0.3);
        posts.push(new THREE.Matrix4().compose(new THREE.Vector3(x, getHeight(x, z) + 0.5, z), q, new THREE.Vector3(1, 0.9 + rand() * 0.2, 1)));
        if (k === n) continue;
        const mx = x + (x1 - x0) / n / 2;
        const mz = z + (z1 - z0) / n / 2;
        q.setFromAxisAngle(up, yaw);
        for (const hy of [0.4, 0.8]) rails.push(new THREE.Matrix4().compose(new THREE.Vector3(mx, getHeight(mx, mz) + hy, mz), q, new THREE.Vector3(1, 1, len / n)));
      }
    }
  }
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[]) => {
    if (!ms.length) return;
    const im = new THREE.InstancedMesh(geo, mat, ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = im.receiveShadow = true;
    g.add(im);
  };
  inst(new THREE.BoxGeometry(0.12, 1.0, 0.12), beamMat, posts);
  inst(new THREE.BoxGeometry(0.06, 0.08, 1.02), beamMat, rails);

  // 밀밭: 이삭 다발 (밭 안에 촘촘히, 가장자리는 듬성듬성) + 금빛 흙
  const wheat: THREE.Matrix4[] = [];
  const ground: THREE.Matrix4[] = [];
  const e = new THREE.Euler();
  for (const b of def.fields ?? []) {
    const c = Math.cos(b.rot ?? 0);
    const sn = Math.sin(b.rot ?? 0);
    const step = density < 1 ? 1.5 : 1.15;
    for (let lz = -b.rz; lz <= b.rz; lz += step)
      for (let lx = -b.rx; lx <= b.rx; lx += step) {
        const k = (lx / b.rx) ** 2 + (lz / b.rz) ** 2;
        if (k > 1 || rand() < k * k * 0.6) continue;
        const jx = lx + (rand() - 0.5) * step * 0.8;
        const jz = lz + (rand() - 0.5) * step * 0.8;
        const x = b.x + jx * c + jz * sn;
        const z = b.z - jx * sn + jz * c;
        e.set((rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.25);
        q.setFromEuler(e);
        const s = 0.85 + rand() * 0.35;
        wheat.push(new THREE.Matrix4().compose(new THREE.Vector3(x, getHeight(x, z) - 0.05, z), q, new THREE.Vector3(s, s, s)));
      }
    q.setFromAxisAngle(up, b.rot ?? 0);
    ground.push(new THREE.Matrix4().compose(new THREE.Vector3(b.x, getHeight(b.x, b.z) + 0.06, b.z), q, new THREE.Vector3(b.rx, 1, b.rz)));
  }
  if (wheat.length) {
    // 다발 하나 = 가는 원뿔 여러 개를 합친 지오메트리
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const cg = new THREE.ConeGeometry(0.06, 1.05, 4);
      cg.translate(0, 0.52, 0);
      cg.rotateZ((i - 2) * 0.12);
      cg.translate((i - 2) * 0.09, 0, ((i * 37) % 5) * 0.05 - 0.1);
      parts.push(cg.toNonIndexed());
    }
    const merged = new THREE.BufferGeometry();
    const arr: number[] = [];
    for (const p of parts) arr.push(...(p.attributes.position.array as Float32Array));
    merged.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    merged.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xd9b54a, roughness: 0.9, flatShading: true });
    const im = new THREE.InstancedMesh(merged, mat, wheat.length);
    wheat.forEach((m, i) => im.setMatrixAt(i, m));
    im.receiveShadow = true;
    g.add(im);
    const gm = new THREE.MeshStandardMaterial({ color: 0xb8a052, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false });
    const disc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
    const gi = new THREE.InstancedMesh(disc, gm, ground.length);
    ground.forEach((m, i) => gi.setMatrixAt(i, m));
    gi.receiveShadow = true;
    g.add(gi);
  }
  return g;
}

function nearType(x: number, z: number, t: number) {
  for (let dz = -CELL; dz <= CELL; dz += CELL) for (let dx = -CELL; dx <= CELL; dx += CELL) if (terrainAt(x + dx, z + dz) === t) return true;
  return false;
}

/** 나무: 줄기(원기둥) + 잎(이코사헤드론 3덩이). InstancedMesh 로 한 번에 그린다 */
function treeMeshes(list: Obstacle[], rand: () => number): THREE.Group {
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
    const y = t.ground;
    const scale = t.sx;
    q.setFromAxisAngle(up, t.rotY);
    s.set(scale, t.sy, scale);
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

/** 디버그: 충돌체 원 (큰 바위 빨강, 나무 주황, 작은 바위 하늘색) */
export function buildColliderDebug(): THREE.LineSegments {
  const pos: number[] = [];
  const col: number[] = [];
  const C = { large: [1, 0.2, 0.2], tree: [1, 0.6, 0.1], small: [0.3, 0.85, 1] } as const;
  const SEG = 16;
  for (const o of obstacles()) {
    const c = C[o.kind];
    for (let i = 0; i < SEG; i++) {
      for (const k of [i, i + 1]) {
        const a = (k / SEG) * Math.PI * 2;
        const x = o.x + Math.sin(a) * o.r;
        const z = o.z + Math.cos(a) * o.r;
        pos.push(x, getHeight(x, z) + 0.15, z);
        col.push(c[0], c[1], c[2]);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true });
  const lines = new THREE.LineSegments(geo, mat);
  lines.renderOrder = 5;
  lines.visible = false;
  lines.name = 'collider-debug';
  return lines;
}
