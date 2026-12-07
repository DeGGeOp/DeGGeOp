import * as THREE from 'three';
import { CONFIG, UnitTypeId } from './config';
import { SpatialHash } from './SpatialHash';
import { resolveMeleeHit } from '../combat/Melee';
import { SoldierRenderer } from '../render/SoldierRenderer';
import { Team } from '../units/Materials';
import { Soldier, SoldierWorld } from '../units/Soldier';
import { Unit, UnitWorld } from '../units/Unit';
import { LooseHead } from '../units/LooseHead';
import { HEAD_CENTER_HEIGHT } from '../units/Stickman';

/**
 * 전투 상태: 모든 부대/병사, 공간 해시, 매 프레임 시뮬레이션.
 */
export class Battle implements UnitWorld, SoldierWorld {
  readonly units: Unit[] = [];
  readonly soldiers: Soldier[] = [];
  private hash = new SpatialHash<Soldier>(4);
  readonly renderer: SoldierRenderer;
  /** 떨어져 나간 머리들 */
  readonly heads: LooseHead[] = [];
  /** 사망 순서대로 쌓인 시체 (최대 수 관리) */
  private corpses: Soldier[] = [];
  private corpseSeen = new WeakSet<Soldier>();

  constructor(scene: THREE.Scene) {
    this.renderer = new SoldierRenderer(scene);
    Soldier.onDecapitate = (s, px, pz) => {
      const pos = new THREE.Vector3(s.position.x, s.position.y + HEAD_CENTER_HEIGHT * s.scaleH, s.position.z);
      const vel = new THREE.Vector3(
        px * (2 + Math.random() * 1.5) + (Math.random() - 0.5) * 1.5,
        3 + Math.random() * 2,
        pz * (2 + Math.random() * 1.5) + (Math.random() - 0.5) * 1.5,
      );
      this.heads.push(new LooseHead(s, pos, vel, s.heading));
    };
  }

  /** 시체 수 제한: 넘치면 오래된 시체부터 가라앉힘 */
  private manageCorpses() {
    for (const s of this.soldiers) {
      if (!s.alive && !this.corpseSeen.has(s)) {
        this.corpseSeen.add(s);
        this.corpses.push(s);
      }
    }
    let lying = 0;
    for (const c of this.corpses) if (c.visible && c.sinkT < 0) lying++;
    const max = CONFIG.effects.maxCorpses;
    for (let i = 0; lying > max && i < this.corpses.length; i++) {
      const c = this.corpses[i];
      if (c.visible && c.sinkT < 0) {
        c.startSinking();
        lying--;
      }
    }
    // 완전히 사라진 시체/머리 정리
    if (this.corpses.length > 64 && !this.corpses[0].visible) this.corpses = this.corpses.filter((c) => c.visible);
    for (let i = this.heads.length - 1; i >= 0; i--) if (!this.heads[i].owner.visible) this.heads.splice(i, 1);
  }

  addUnit(team: Team, type: UnitTypeId, x: number, z: number, facing: number): Unit {
    const u = new Unit(team, type, x, z, facing);
    this.units.push(u);
    this.soldiers.push(...u.soldiers);
    return u;
  }

  unitsOf(team: Team) {
    return this.units.filter((u) => u.team === team);
  }

  nearestEnemy(x: number, z: number, r: number, team: Team): Soldier | null {
    return this.hash.nearest(x, z, r, (s) => s.alive && s.team !== team);
  }

  private capFor(s: Soldier) {
    const c = CONFIG.combat;
    return c.maxAttackers + (s.stance === 'spear' ? c.spearExtraAttackers : 0);
  }

  targetScore(s: Soldier, t: Soldier): number {
    const others = t.attackerCount - (s.target === t ? 1 : 0);
    return Math.hypot(t.position.x - s.position.x, t.position.z - s.position.z) + others * CONFIG.combat.crowdPenalty;
  }

  findTarget(s: Soldier, x: number, z: number, r: number): Soldier | null {
    const cap = this.capFor(s);
    let best: Soldier | null = null;
    let bestScore = Infinity;
    this.hash.query(x, z, r, (t) => {
      if (!t.alive || t.team === s.team || t.execRole === 'victim') return;
      const others = t.attackerCount - (s.target === t ? 1 : 0);
      if (others >= cap) return;
      const sc = this.targetScore(s, t);
      if (sc < bestScore) {
        bestScore = sc;
        best = t;
      }
    });
    return best;
  }

  allyBetween(s: Soldier, t: Soldier): boolean {
    const dx = t.position.x - s.position.x;
    const dz = t.position.z - s.position.z;
    const d = Math.hypot(dx, dz) || 1;
    // 나와 목표 사이 중간쯤에 아군이 있는지
    const mx = s.position.x + (dx / d) * Math.min(0.9, d * 0.5);
    const mz = s.position.z + (dz / d) * Math.min(0.9, d * 0.5);
    let found = false;
    this.hash.query(mx, mz, 0.65, (o) => {
      if (o !== s && o.alive && o.team === s.team) {
        found = true;
        return true;
      }
    });
    return found;
  }

  /** 한 스텝 시뮬레이션 + 렌더 데이터 갱신 */
  update(dt: number, camera: THREE.Camera) {
    this.step(dt, camera);
    this.draw(camera);
  }

  /** 렌더 데이터만 갱신 (일시정지 중) */
  draw(camera: THREE.Camera) {
    this.renderer.update(this.soldiers, camera, this.heads);
  }

  /** 시뮬레이션 한 스텝 (렌더 없음). camera 는 애니메이션 LOD 거리 계산용 */
  step(dt: number, camera: THREE.Camera) {
    // 1) 공간 해시 재구성 + 공격자 수 재집계 (누적 오차 방지)
    this.hash.clear();
    for (const s of this.soldiers) {
      s.attackerCount = 0;
      if (s.alive) this.hash.insert(s);
    }
    for (const s of this.soldiers) {
      const t = s.target;
      if (s.alive && t && t.alive) t.attackerCount++;
    }

    // 2) 부대 AI/명령 → 병사 목표 설정
    for (const u of this.units) u.update(dt, this);

    // 3) 병사 이동/공격 (+ 거리 LOD: 먼 병사는 포즈를 덜 자주 계산)
    const cam = camera.position;
    const l1 = 60 * CONFIG.render.lodScale;
    const l2 = 110 * CONFIG.render.lodScale;
    for (const s of this.soldiers) {
      if (!s.visible) continue;
      const dx = s.position.x - cam.x;
      const dz = s.position.z - cam.z;
      const d2 = dx * dx + dz * dz;
      s.lodStride = d2 < l1 * l1 ? 1 : d2 < l2 * l2 ? 2 : 4;
      s.update(dt, resolveMeleeHit, this);
    }

    // 4) 겹침 분리, 떨어진 머리 물리, 시체 정리
    this.separate();
    for (const h of this.heads) h.update(dt);
    this.manageCorpses();
  }

  private separate() {
    const r = CONFIG.movement.separationRadius;
    const r2 = r * r;
    for (const a of this.soldiers) {
      if (!a.alive || a.exec) continue; // 처형 중인 둘은 위치가 연출로 고정됨
      this.hash.query(a.position.x, a.position.z, r, (b) => {
        if (b === a || !b.alive) return;
        const dx = a.position.x - b.position.x;
        const dz = a.position.z - b.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) return;
        if (d2 < 1e-6) {
          a.position.x += (Math.random() - 0.5) * 0.05;
          return;
        }
        const d = Math.sqrt(d2);
        // 적끼리는 조금 더 단단하게 밀어냄 (서로 파고들지 않게)
        const k = ((r - d) / d) * (a.team !== b.team ? 0.5 : 0.35);
        a.position.x += dx * k;
        a.position.z += dz * k;
        if (b.exec) {
          a.position.x += dx * k;
          a.position.z += dz * k;
          return;
        }
        b.position.x -= dx * k;
        b.position.z -= dz * k;
      });
    }
  }

  /**
   * 화면 광선으로 병사 선택. 광선과 병사 몸통 중심(지면+1m) 사이 거리가
   * 반경 이내인 것 중 카메라에 가장 가까운 병사의 부대를 반환.
   */
  pickUnit(ray: THREE.Ray): Unit | null {
    let best: Unit | null = null;
    let bestT = Infinity;
    const p = new THREE.Vector3();
    const closest = new THREE.Vector3();
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      p.set(s.position.x, s.position.y + 0.8, s.position.z);
      const t = ray.closestPointToPoint(p, closest).distanceTo(ray.origin);
      // 멀수록 판정 반경을 조금 키워서 탭하기 쉽게
      const radius = 0.55 + t * 0.006;
      if (closest.distanceToSquared(p) <= radius * radius && t < bestT) {
        bestT = t;
        best = s.unit;
      }
    }
    return best;
  }
}
