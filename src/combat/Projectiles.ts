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
  /** 쇠뇌 볼트 (직사·거의 직선·내려오지 않아도 명중 판정) */
  bolt: boolean;
  /** 볼트: 날아간 거리 (사거리 넘으면 사라짐) · 최대 비행 거리 */
  flown: number;
  maxFlight: number;
}

/** 쇠뇌 볼트 통계 (테스트 측정용, 전투마다 누적 — 측정 쪽에서 시작 값을 빼서 씀) */
export const boltStats = { fired: 0, hits: 0, friendly: 0, blocked: 0 };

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

/** 쇠뇌 볼트 (중쇠뇌): 화살보다 짧고 굵음, 깃이 작은 가죽 날개 */
function boltGeometry(): THREE.BufferGeometry {
  const L = 0.56;
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const shaft = paint(new THREE.CylinderGeometry(0.034, 0.034, L, 6), 0x5a4026);
  const head = paint(new THREE.ConeGeometry(0.055, 0.14, 4).translate(0, L / 2 + 0.07, 0), 0x7f8790);
  const f1 = paint(new THREE.BoxGeometry(0.1, 0.12, 0.009).translate(0, -L / 2 + 0.07, 0), 0x8a6a45);
  const f2 = paint(new THREE.BoxGeometry(0.009, 0.12, 0.1).translate(0, -L / 2 + 0.07, 0), 0x8a6a45);
  const g = mergeGeometries([shaft, head, f1, f2].map((x) => x.toNonIndexed()));
  g.computeVertexNormals();
  return g;
}

export class ArrowSystem {
  readonly arrows: Arrow[] = [];
  private mesh: THREE.InstancedMesh;
  private boltMesh: THREE.InstancedMesh;
  /** 쏜 볼트 수 · 명중 수 · 아군 명중 수 (테스트 측정용) */
  boltsFired = 0;
  boltHits = 0;
  friendlyHits = 0;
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
    this.boltMesh = new THREE.InstancedMesh(boltGeometry(), mat, max);
    this.boltMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boltMesh.castShadow = true;
    this.boltMesh.frustumCulled = false;
    this.boltMesh.count = 0;
    scene.add(this.boltMesh);
  }

  /** 볼트 발사 위치 (쇠뇌를 어깨에 대고 조준할 때 활채 앞 끝) */
  static boltOrigin(shooter: Soldier) {
    const fx = Math.sin(shooter.heading);
    const fz = Math.cos(shooter.heading);
    return { x: shooter.position.x + fx * 0.95 - fz * 0.16, y: shooter.position.y + 1.22 * shooter.scaleH, z: shooter.position.z + fz * 0.95 + fx * 0.16 };
  }

  /**
   * 쇠뇌 볼트 발사: 목표 가슴 높이로 거의 곧게 (작은 중력만 보정). 사선 위 다른 병사도 맞을 수 있음(아군 오사).
   * @param accuracy 1 = 기본, 낮을수록 오차 큼
   */
  fireBolt(shooter: Soldier, target: Soldier, accuracy: number) {
    const xb = CONFIG.crossbow;
    const o = ArrowSystem.boltOrigin(shooter);
    const dist = Math.hypot(target.position.x - o.x, target.position.z - o.z);
    const T = dist / xb.boltSpeed;
    let tx = target.position.x + Math.sin(target.heading) * target.speed * T * CONFIG.projectiles.leadFactor;
    let tz = target.position.z + Math.cos(target.heading) * target.speed * T * CONFIG.projectiles.leadFactor;
    let ty = target.position.y + 1.15 * target.scaleH;
    const err = (dist * xb.spreadPerMeter) / Math.max(0.3, accuracy);
    const r = err * Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * 0.5;
    const ang = Math.random() * Math.PI * 2;
    tx += Math.cos(ang) * r;
    tz += Math.sin(ang) * r;
    ty += (Math.random() - 0.5) * err * 0.6;
    const a = this.alloc();
    a.x = o.x;
    a.y = o.y;
    a.z = o.z;
    const T2 = Math.max(0.05, Math.hypot(tx - o.x, tz - o.z) / xb.boltSpeed);
    a.vx = (tx - o.x) / T2;
    a.vz = (tz - o.z) / T2;
    a.vy = (ty - o.y + 0.5 * xb.boltGravity * T2 * T2) / T2;
    a.shooter = shooter;
    a.stuck = false;
    a.t = 0;
    a.bolt = true;
    a.flown = 0;
    a.maxFlight = (shooter.type.ranged?.range ?? 46) * xb.maxFlightMul;
    this.boltsFired++;
    boltStats.fired++;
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
    a.bolt = false;
    this.fired++;
  }

  clear() {
    this.arrows.length = 0;
    this.mesh.count = 0;
    this.boltMesh.count = 0;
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
    const a = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stuck: false, t: 0, qx: 0, qy: 0, qz: 0, qw: 1, bolt: false, flown: 0, maxFlight: 0 } as Arrow;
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
        const grav = a.bolt ? CONFIG.crossbow.boltGravity : c.gravity;
        for (let k = 0; k < steps; k++) {
          a.vy -= grav * h;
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
            if (a.bolt) boltStats.blocked++;
            break;
          }
          // 화살은 내려오는 중에만, 볼트는 곧게 날아가므로 언제든 몸 높이면 판정
          if ((a.bolt || a.vy < 0) && a.y - g < 2.8 && hitTest(a)) {
            this.hits++;
            if (a.bolt) {
              this.boltHits++;
              boltStats.hits++;
            }
            removed = true;
            break;
          }
          if (a.bolt) {
            a.flown += Math.hypot(a.x - px, a.z - pz);
            if (a.flown > a.maxFlight) {
              removed = true;
              break;
            }
          }
          if (a.y <= g + 0.05) {
            // 땅에 꽂힘: 진행 방향 그대로 조금 박힘
            this.orient(a);
            const sp = Math.hypot(a.vx, a.vy, a.vz) || 1;
            a.x += (a.vx / sp) * 0.22;
            a.y = g + 0.05 + (a.vy / sp) * 0.22;
            a.z += (a.vz / sp) * 0.22;
            a.stuck = true;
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
    let na = 0;
    let nb = 0;
    for (let i = 0; i < n; i++) {
      const a = this.arrows[i];
      this.q.set(a.qx, a.qy, a.qz, a.qw);
      // 화살 중심이 위치보다 0.4 뒤 (위치 = 촉 근처), 볼트는 0.18 뒤
      this.p.set(a.x, a.y, a.z);
      this.v.set(0, a.bolt ? -0.18 : -0.4, 0).applyQuaternion(this.q);
      this.p.add(this.v);
      this.m.compose(this.p, this.q, this.s);
      if (a.bolt) this.boltMesh.setMatrixAt(nb++, this.m);
      else this.mesh.setMatrixAt(na++, this.m);
    }
    this.mesh.count = na;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.boltMesh.count = nb;
    this.boltMesh.instanceMatrix.needsUpdate = true;
  }
}
