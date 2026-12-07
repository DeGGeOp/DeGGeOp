import { sfx } from '../audio/Sound';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../core/config';
import { getHeight } from '../core/Terrain';
import { segmentBlocked } from '../core/Obstacles';
import type { Soldier } from '../units/Soldier';

/**
 * 화살 (포물선 탄도).
 *  - 발사: 목표의 예상 위치(이동 방향 보정) + 거리·피로에 비례한 오차 → 비행 시간 T로 초기 속도 계산
 *  - 비행: 중력만 적용. 내려오는 중 병사 몸통 높이에 들어오면 명중 판정
 *  - 땅에 맞으면 잠시 꽂혀 있다가 사라짐
 *  - 렌더: InstancedMesh 하나 (화살대 + 촉 + 깃, 정점 색)
 */

export interface Arrow {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  shooter: Soldier;
  /** 비행 중 / 꽂힘 */
  stuck: boolean;
  t: number;
  /** 꽂힌 화살 방향 (렌더용) */
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/** 명중 판정 콜백: 화살이 지나는 위치에서 맞을 병사를 찾고 처리. 맞았으면 true (화살 소멸) */
export type ArrowHitTest = (a: Arrow) => boolean;

const UP = new THREE.Vector3(0, 1, 0);

function arrowGeometry(): THREE.BufferGeometry {
  const L = 0.9;
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  // +Y 가 화살촉 방향, 원점 = 화살 중심
  const shaft = paint(new THREE.CylinderGeometry(0.02, 0.02, L, 5), 0x6e4f2e);
  const head = paint(new THREE.ConeGeometry(0.045, 0.16, 4).translate(0, L / 2 + 0.08, 0), 0x9aa3ad);
  const f1 = paint(new THREE.BoxGeometry(0.11, 0.18, 0.006).translate(0, -L / 2 + 0.1, 0), 0xf4f1ea);
  const f2 = paint(new THREE.BoxGeometry(0.006, 0.18, 0.11).translate(0, -L / 2 + 0.1, 0), 0xf4f1ea);
  const g = mergeGeometries([shaft, head, f1, f2].map((x) => x.toNonIndexed()));
  g.computeVertexNormals();
  return g;
}

export class ArrowSystem {
  readonly arrows: Arrow[] = [];
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  /** 발사한 총 화살 수 (통계) */
  fired = 0;
  hits = 0;
  /** 바위·나무에 막힌 화살 수 */
  blocked = 0;

  constructor(scene: THREE.Scene) {
    const max = CONFIG.projectiles.maxArrows;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    this.mesh = new THREE.InstancedMesh(arrowGeometry(), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /**
   * shooter → target 발사.
   * @param accuracy 1 = 기본, 낮을수록 오차 큼 (스태미나 효율 등)
   */
  fire(shooter: Soldier, target: Soldier, accuracy: number) {
    const c = CONFIG.projectiles;
    const sx = shooter.position.x + Math.sin(shooter.heading) * 0.35;
    const sz = shooter.position.z + Math.cos(shooter.heading) * 0.35;
    const sy = shooter.position.y + 1.45 * shooter.scaleH;
    const dist = Math.hypot(target.position.x - sx, target.position.z - sz);
    const T = c.flightTimeBase + dist * c.flightTimePerMeter;
    // 목표 예상 위치 (현재 이동 방향 × 비행 시간)
    let tx = target.position.x + Math.sin(target.heading) * target.speed * T * c.leadFactor;
    let tz = target.position.z + Math.cos(target.heading) * target.speed * T * c.leadFactor;
    // 오차: 거리에 비례, 지치면 커짐 (원형 정규분포 근사)
    const err = (c.spreadBase + dist * c.spreadPerMeter) / Math.max(0.3, accuracy);
    const r = err * Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * 0.5;
    const ang = Math.random() * Math.PI * 2;
    tx += Math.cos(ang) * r;
    tz += Math.sin(ang) * r * 1.4; // 앞뒤(거리) 오차가 좌우보다 큼 — 대략적인 근사
    const ty = getHeight(tx, tz) + c.aimHeight;
    const a: Arrow = this.alloc();
    a.x = sx;
    a.y = sy;
    a.z = sz;
    a.vx = (tx - sx) / T;
    a.vz = (tz - sz) / T;
    a.vy = (ty - sy + 0.5 * c.gravity * T * T) / T;
    a.shooter = shooter;
    a.stuck = false;
    a.t = 0;
    this.fired++;
  }

  clear() {
    this.arrows.length = 0;
    this.mesh.count = 0;
  }

  /** 발사 각도 (라디안, 애니메이션 조준용) */
  static launchPitch(dist: number) {
    const c = CONFIG.projectiles;
    const T = c.flightTimeBase + dist * c.flightTimePerMeter;
    return Math.atan2(0.5 * c.gravity * T, dist / T);
  }

  private alloc(): Arrow {
    const max = CONFIG.projectiles.maxArrows;
    if (this.arrows.length >= max) {
      // 가장 오래 꽂혀 있던 화살 재사용
      let idx = this.arrows.findIndex((x) => x.stuck);
      if (idx < 0) idx = 0;
      const [a] = this.arrows.splice(idx, 1);
      this.arrows.push(a);
      return a;
    }
    const a = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stuck: false, t: 0, qx: 0, qy: 0, qz: 0, qw: 1 } as Arrow;
    this.arrows.push(a);
    return a;
  }

  update(dt: number, hitTest: ArrowHitTest) {
    const c = CONFIG.projectiles;
    let w = 0;
    for (let i = 0; i < this.arrows.length; i++) {
      const a = this.arrows[i];
      a.t += dt;
      if (a.stuck) {
        if (a.t > c.stuckTime) continue; // 제거 대상
      } else {
        // 빠른 화살이 몸을 건너뛰지 않게 작은 단계로 나눔
        const steps = Math.max(1, Math.ceil((Math.hypot(a.vx, a.vy, a.vz) * dt) / 0.35));
        const h = dt / steps;
        let removed = false;
        for (let k = 0; k < steps; k++) {
          a.vy -= c.gravity * h;
          const px = a.x;
          const py = a.y;
          const pz = a.z;
          a.x += a.vx * h;
          a.y += a.vy * h;
          a.z += a.vz * h;
          const g = getHeight(a.x, a.z);
          // 큰 바위·나무 줄기에 맞으면 거기 박혀 멈춤 → 바위 뒤는 엄폐
          if (a.y - g < 6 && segmentBlocked(px, py, pz, a.x, a.y, a.z)) {
            this.orient(a);
            a.x = px + (a.x - px) * 0.5;
            a.y = py + (a.y - py) * 0.5;
            a.z = pz + (a.z - pz) * 0.5;
            a.stuck = true;
            a.t = 0;
            this.blocked++;
            sfx.arrowHit(a.x, a.y, a.z);
            break;
          }
          if (a.vy < 0 && a.y - g < 2.8 && hitTest(a)) {
            this.hits++;
            removed = true;
            break;
          }
          if (a.y <= g + 0.05) {
            // 땅에 꽂힘: 진행 방향 그대로 조금 박힘
            this.orient(a);
            const sp = Math.hypot(a.vx, a.vy, a.vz) || 1;
            a.x += (a.vx / sp) * 0.22;
            a.y = g + 0.05 + (a.vy / sp) * 0.22;
            a.z += (a.vz / sp) * 0.22;
            a.stuck = true;
            sfx.arrowHit(a.x, a.y, a.z);
            a.t = 0;
            break;
          }
        }
        if (removed) {
          a.t = 1e9;
          a.stuck = true;
          continue;
        }
        if (!a.stuck) this.orient(a);
      }
      this.arrows[w++] = a;
    }
    this.arrows.length = w;
  }

  private orient(a: Arrow) {
    this.v.set(a.vx, a.vy, a.vz).normalize();
    this.q.setFromUnitVectors(UP, this.v);
    a.qx = this.q.x;
    a.qy = this.q.y;
    a.qz = this.q.z;
    a.qw = this.q.w;
  }

  render() {
    const n = this.arrows.length;
    for (let i = 0; i < n; i++) {
      const a = this.arrows[i];
      this.q.set(a.qx, a.qy, a.qz, a.qw);
      // 화살 중심이 위치보다 0.4 뒤 (위치 = 촉 근처)
      this.p.set(a.x, a.y, a.z);
      this.v.set(0, -0.4, 0).applyQuaternion(this.q);
      this.p.add(this.v);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
