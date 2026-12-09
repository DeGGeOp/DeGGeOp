import { sfx } from '../audio/Sound';
import * as THREE from 'three';
import { CONFIG, PIKE, UnitTypeId } from './config';
import { SpatialHash } from './SpatialHash';
import { getHeight } from './Terrain';
import { segmentBlocked } from './Obstacles';
import { resolveMeleeHit } from '../combat/Melee';
import { Arrow, ArrowSystem, boltStats } from '../combat/Projectiles';
import { resolveArrowHit } from '../combat/Ranged';
import { unitSide } from '../combat/SpearWall';
import { lastChargeSide, resolveChargeImpact } from '../combat/Charge';
import { SoldierRenderer } from '../render/SoldierRenderer';
import { Team } from '../units/Materials';
import { LofState, Soldier, SoldierWorld } from '../units/Soldier';
import { Unit, UnitEvent, UnitWorld } from '../units/Unit';
import { LooseHead } from '../units/LooseHead';
import { HEAD_CENTER_HEIGHT } from '../units/Stickman';
import { DustSystem } from '../render/Effects';

/**
 * 전투 상태: 모든 부대/병사, 공간 해시, 매 프레임 시뮬레이션.
 */
export class Battle implements UnitWorld, SoldierWorld {
  readonly units: Unit[] = [];
  readonly soldiers: Soldier[] = [];
  private hash = new SpatialHash<Soldier>(4);
  readonly renderer: SoldierRenderer;
  readonly arrows: ArrowSystem;
  readonly dust: DustSystem;
  /** 떨어져 나간 머리들 */
  readonly heads: LooseHead[] = [];
  /** 사망 순서대로 쌓인 시체 (최대 수 관리) */
  private corpses: Soldier[] = [];
  private corpseSeen = new WeakSet<Soldier>();
  /** 배치 단계 등: 적을 찾지 않음 (사격·교전·돌격 없음) */
  peaceful = false;
  /** 전투 경과 시간 (초) */
  time = 0;
  /** 돌격 충돌 횟수 (통계) */
  chargeHits = 0;
  /** 충돌 연출 훅 (먼지·카메라 흔들림) — Game 이 설정. strength 0~1 */
  onImpact: ((x: number, z: number, strength: number) => void) | null = null;

  /** 패주/재집결/붕괴/전멸 알림 (Game 이 토스트 표시용으로 비움) */
  events: { unit: Unit; kind: UnitEvent }[] = [];

  constructor(scene: THREE.Scene) {
    Unit.onEvent = (u, kind) => this.onUnitEvent(u, kind);
    this.renderer = new SoldierRenderer(scene);
    this.arrows = new ArrowSystem(scene);
    this.dust = new DustSystem(scene);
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

  /** 부대 패주/전멸 → 근처 아군 사기 하락, 근처 적 사기 상승 */
  private onUnitEvent(u: Unit, kind: UnitEvent) {
    this.events.push({ unit: u, kind });
    if (kind === 'rally') return;
    const m = CONFIG.morale;
    const r2 = m.nearbyRadius * m.nearbyRadius;
    for (const o of this.units) {
      if (o === u || !o.alive) continue;
      const dx = o.center.x - u.center.x;
      const dz = o.center.z - u.center.z;
      if (dx * dx + dz * dz > r2) continue;
      if (o.team === u.team) o.loseMorale(kind === 'destroyed' ? m.allyDestroyed : m.allyRout);
      else if (kind !== 'destroyed') o.gainMorale(m.enemyRout);
    }
  }

  countNear(x: number, z: number, r: number, team: Team) {
    let ally = 0;
    let enemy = 0;
    if (!this.peaceful)
      this.hash.query(x, z, r, (o) => {
        if (!o.alive) return;
        if (o.team === team) ally++;
        else if (!o.unit.routing) enemy++;
      });
    return { ally, enemy };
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

  addUnit(team: Team, type: UnitTypeId, x: number, z: number, facing: number, size?: number): Unit {
    const u = new Unit(team, type, x, z, facing, size);
    this.units.push(u);
    this.soldiers.push(...u.soldiers);
    return u;
  }

  /** 부대를 전장에서 없앰 (튜토리얼 단계 전환용) */
  removeUnit(u: Unit) {
    const keep = <T>(arr: T[], ok: (x: T) => boolean) => {
      const k = arr.filter(ok);
      arr.length = 0;
      arr.push(...k);
    };
    const gone = new Set(u.soldiers);
    // 남은 병사들이 사라진 병사를 계속 노리지 않게
    for (const s of u.soldiers) s.alive = false;
    u.aliveCount = 0;
    for (const s of this.soldiers) if (s.target && gone.has(s.target)) s.target = null;
    keep(this.units, (x) => x !== u);
    keep(this.soldiers, (s) => !gone.has(s));
    this.corpses = this.corpses.filter((s) => !gone.has(s));
    keep(this.heads, (h) => !gone.has(h.owner));
  }

  unitsOf(team: Team) {
    return this.units.filter((u) => u.team === team);
  }

  /** 모든 부대·시체·화살 제거 (새 전투 준비) */
  clear() {
    this.units.length = 0;
    this.soldiers.length = 0;
    this.heads.length = 0;
    this.corpses = [];
    this.corpseSeen = new WeakSet();
    this.arrows.clear();
    this.dust.clear();
    this.time = 0;
    this.chargeHits = 0;
    this.peaceful = false;
    this.events.length = 0;
  }

  enemyUnits(team: Team): Unit[] {
    if (this.peaceful) return [];
    return this.units.filter((u) => u.team !== team && u.alive);
  }

  pickArrowTarget(s: Soldier, unit: Unit): Soldier | null {
    const clear = CONFIG.projectiles.friendlyClearance;
    const list = unit.soldiers;
    for (let tries = 0; tries < 5; tries++) {
      const t = list[Math.floor(Math.random() * list.length)];
      if (!t.alive || t.execRole === 'victim') continue;
      let ally = false;
      this.hash.query(t.position.x, t.position.z, clear, (o) => {
        if (o.alive && o.team === s.team) {
          ally = true;
          return true;
        }
      });
      if (!ally) return t;
    }
    return null;
  }

  fireArrow(s: Soldier, target: Soldier, accuracy: number) {
    this.arrows.fire(s, target, accuracy);
    sfx.arrowFired(s);
  }

  /**
   * 쇠뇌 사선 판정: s 의 발사 위치 → t 가슴. 0 = 열림, 1 = 언덕(지형), 2 = 바위·나무, 3 = 다른 아군 부대 병사.
   * 같은 쇠뇌 부대 병사는 막지 않음 (앞줄은 장전 때 몸을 숙임).
   */
  lineOfFire(s: Soldier, t: Soldier): LofState {
    const o = ArrowSystem.boltOrigin(s);
    return this.lofBetween(o.x, o.y, o.z, t.position.x, t.position.y + 1.15 * t.scaleH, t.position.z, s.team, s.unit, t);
  }

  /** 부대 중심 → 부대 중심 사선 (자동 목표 고르기용) */
  unitLineOfFire(from: Unit, to: Unit): LofState {
    const c = from.center;
    const e = to.center;
    // 자기 부대 병사는 사선을 막지 않으므로 부대 중심에서 출발
    const ox = c.x;
    const oz = c.z;
    return this.lofBetween(ox, getHeight(ox, oz) + 1.36, oz, e.x, getHeight(e.x, e.z) + 1.15, e.z, from.team, from, null);
  }

  /**
   * 사거리 표시용: 부대 중심에서 (sx,sz) 방향으로 나아갈 때 사선이 처음 막히는 거리 (안 막히면 Infinity).
   * 언덕(지평선 기울기) · 바위·나무 · 다른 아군 부대 병사
   */
  rayBlockedAt(u: Unit, sx: number, sz: number, far: number): number {
    const c = u.center;
    const y0 = getHeight(c.x, c.z) + 1.36;
    const clr = CONFIG.crossbow.allyClearance;
    let maxSlope = -Infinity;
    let px = c.x;
    let py = y0;
    let pz = c.z;
    for (let d = 1.5; d <= far; d += 1.5) {
      const x = c.x + sx * d;
      const z = c.z + sz * d;
      const yt = getHeight(x, z) + 1.15;
      if ((yt - y0) / d < maxSlope) return d;
      maxSlope = Math.max(maxSlope, (getHeight(x, z) - y0 + 0.25) / d);
      // 바위·나무 (가슴 높이 직선을 조금씩 이어 감)
      const ly = yt;
      if (segmentBlocked(px, py, pz, x, ly, z)) return d;
      px = x;
      py = ly;
      pz = z;
      let ally = false;
      this.hash.query(x, z, clr + 0.4, (o) => {
        if (o.alive && o.team === u.team && o.unit !== u) {
          ally = true;
          return true;
        }
      });
      if (ally) return d;
    }
    return Infinity;
  }

  private lofBetween(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, team: Team, own: Unit, target: Soldier | null): LofState {
    const d = Math.hypot(x1 - x0, z1 - z0);
    if (d < 0.5) return 0;
    // 1) 언덕: 1m 간격으로 지면이 사선보다 높으면 막힘
    const n = Math.ceil(d);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const x = x0 + (x1 - x0) * k;
      const z = z0 + (z1 - z0) * k;
      if (getHeight(x, z) > y0 + (y1 - y0) * k - 0.25) return 1;
    }
    // 2) 큰 바위·나무
    if (segmentBlocked(x0, y0, z0, x1, y1, z1)) return 2;
    // 3) 다른 아군 부대 병사가 사선 가까이 (목표 바로 옆에서 싸우는 아군 포함)
    const clr = CONFIG.crossbow.allyClearance;
    const ux = (x1 - x0) / d;
    const uz = (z1 - z0) / d;
    let blocked = false;
    const step = 3;
    for (let a = 0; a <= d && !blocked; a += step) {
      const cx = x0 + ux * Math.min(d, a + step / 2);
      const cz = z0 + uz * Math.min(d, a + step / 2);
      this.hash.query(cx, cz, step / 2 + clr + 0.5, (o) => {
        if (!o.alive || o.team !== team || o.unit === own || o === target) return;
        const px = o.position.x - x0;
        const pz = o.position.z - z0;
        const along = px * ux + pz * uz;
        if (along < 0.3 || along > d + 0.2) return;
        const perp = Math.abs(px * uz - pz * ux);
        if (perp > clr + o.radius * 0.5) return;
        // 사선 높이가 머리 위로 지나가면 괜찮음 (말 탄 기병은 키가 큼)
        const ly = y0 + (y1 - y0) * (along / d);
        if (ly > o.position.y + o.bodyHeight + 0.1) return;
        blocked = true;
        return true;
      });
    }
    return blocked ? 3 : 0;
  }

  /**
   * 쇠뇌병이 unit 중 쏠 병사 고르기: 사선이 열린 적 우선, 아군과 붙어 싸우는 적은 마지막.
   * 고른 결과(막힘 이유)는 s.lof 에 남김 (깃발 '사선 막힘'·디버그 선)
   */
  pickBoltTarget(s: Soldier, unit: Unit): Soldier | null {
    const list = unit.soldiers;
    let engagedPick: Soldier | null = null;
    let worst: LofState = 0;
    for (let tries = 0; tries < 6; tries++) {
      const t = list[Math.floor(Math.random() * list.length)];
      if (!t.alive || t.execRole === 'victim') continue;
      const l = this.lineOfFire(s, t);
      s.lofTarget = t;
      if (l !== 0) {
        if (l > worst || worst === 0) worst = l;
        continue;
      }
      let ally = false;
      this.hash.query(t.position.x, t.position.z, 1.6, (o) => {
        if (o.alive && o.team === s.team && o.unit !== s.unit) {
          ally = true;
          return true;
        }
      });
      if (!ally) {
        s.lof = 0;
        return t;
      }
      engagedPick ??= t;
    }
    if (engagedPick) {
      s.lof = 0;
      s.lofTarget = engagedPick;
      return engagedPick;
    }
    s.lof = worst || 3;
    return null;
  }

  fireBolt(s: Soldier, target: Soldier, accuracy: number) {
    this.arrows.fireBolt(s, target, accuracy);
    sfx.arrowFired(s, true);
  }

  /** 화살이 지나는 위치에 몸이 있는 병사를 찾아 명중 처리 */
  private arrowHit = (a: Arrow): boolean => {
    const c = CONFIG.projectiles;
    let hit: Soldier | null = null;
    this.hash.query(a.x, a.z, c.hitRadius + 0.6, (o) => {
      if (!o.alive || o === a.shooter || o.execRole === 'victim') return;
      // 볼트: 같은 쇠뇌 부대 병사는 지나감 (그 외 사선 위 병사는 아군이어도 맞음)
      if (a.bolt && o.unit === a.shooter.unit) return;
      const rel = a.y - o.position.y;
      if (rel < 0.15 || rel > o.bodyHeight) return;
      const r = c.hitRadius + o.radius - 0.35;
      const dx = a.x - o.position.x;
      const dz = a.z - o.position.z;
      if (dx * dx + dz * dz > r * r) return;
      hit = o;
      return true;
    });
    if (!hit) return false;
    if (a.bolt && (hit as Soldier).team === a.shooter.team) {
      this.arrows.friendlyHits++;
      boltStats.friendly++;
    }
    resolveArrowHit(a, hit);
    return true;
  };

  nearestEnemy(x: number, z: number, r: number, team: Team): Soldier | null {
    if (this.peaceful) return null;
    return this.hash.nearest(x, z, r, (s) => s.alive && s.team !== team);
  }

  private capFor(s: Soldier) {
    const c = CONFIG.combat;
    // 파이크: 앞 3열이 함께 찌르므로 한 명에게 여러 자루가 닿음
    return c.maxAttackers + (s.stance === 'spear' ? (s.unit.isPike ? PIKE.extraAttackers : c.spearExtraAttackers) : 0);
  }

  targetScore(s: Soldier, t: Soldier): number {
    const others = t.attackerCount - (s.target === t ? 1 : 0);
    return Math.hypot(t.position.x - s.position.x, t.position.z - s.position.z) + others * CONFIG.combat.crowdPenalty;
  }

  findTarget(s: Soldier, x: number, z: number, r: number, only?: Unit): Soldier | null {
    if (this.peaceful) return null;
    const cap = this.capFor(s);
    // 파이크 뒷열(thrustRanks 열 뒤): 찌를 수 없음 → 바로 붙은 적만 (밀어내기)
    const pikeRear = s.unit.isPike && s.rank >= PIKE.thrustRanks;
    const near2 = (PIKE.closeRange + 0.6) ** 2;
    let best: Soldier | null = null;
    let bestScore = Infinity;
    this.hash.query(x, z, r, (t) => {
      if (!t.alive || t.team === s.team || t.execRole === 'victim') return;
      if (only && t.unit !== only) return;
      if (pikeRear && (t.position.x - s.position.x) ** 2 + (t.position.z - s.position.z) ** 2 > near2) return;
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

  scanPath(s: Soldier, lockUnit: Unit) {
    s.blocker = null;
    s.avoidX = s.avoidZ = 0;
    if (this.peaceful) return;
    // 진행 방향: 목표 병사 → 이동 목표 → 바라보는 방향
    let fx: number;
    let fz: number;
    // (차단자를 목표로 잡은 상태에서도 '원래 목표' 방향으로 다시 검사해야 복귀함)
    const t =
      s.target && s.target.alive && s.target.unit === lockUnit
        ? s.target.position
        : lockUnit.alive
          ? lockUnit.center
          : s.goal;
    if (t) {
      fx = t.x - s.position.x;
      fz = t.z - s.position.z;
    } else {
      fx = Math.sin(s.heading);
      fz = Math.cos(s.heading);
    }
    const fl = Math.hypot(fx, fz);
    if (fl < 0.3) return;
    fx /= fl;
    fz /= fl;
    const corridorLen = 2 + s.radius;
    let blockD = Infinity;
    let avoidW = 0;
    let avoidSide = 0;
    this.hash.query(s.position.x + fx * 1.6, s.position.z + fz * 1.6, 3.2, (o) => {
      if (!o.alive || o.team === s.team || o.unit === lockUnit || o.execRole === 'victim') return;
      const rx = o.position.x - s.position.x;
      const rz = o.position.z - s.position.z;
      const ahead = rx * fx + rz * fz;
      if (ahead <= 0 || ahead > Math.min(3.5, fl)) return;
      const lat = rx * -fz + rz * fx; // + = 왼쪽
      const halfW = 0.75 + (o.radius - 0.35);
      if (ahead < corridorLen && Math.abs(lat) < halfW) {
        if (ahead < blockD) {
          blockD = ahead;
          s.blocker = o;
        }
        return;
      }
      // 막지는 않았지만 가까움 → 반대쪽으로 비켜감
      const w = (1 - Math.abs(lat) / 2.2) * (1 - ahead / 3.6);
      if (w > avoidW) {
        avoidW = w;
        avoidSide = lat >= 0 ? -1 : 1;
      }
    });
    if (!s.blocker && avoidW > 0) {
      // 진행 방향의 수직(왼쪽 = (-fz, fx))
      s.avoidX = -fz * avoidSide * avoidW * 0.9;
      s.avoidZ = fx * avoidSide * avoidW * 0.9;
    }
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

  private concealT = 0;

  /**
   * 숲 은폐 판정 (interval 마다): 숲 밖·노출 중·패주 중이면 보임.
   * 숲 안이면 상대 병사가 한 명이라도 시야 거리(달리는 부대는 ×1.5) 안에 들어왔을 때만 부대 전체가 드러남.
   */
  private updateConcealment(dt: number) {
    this.concealT -= dt;
    if (this.concealT > 0) return;
    const c = CONFIG.conceal;
    this.concealT = c.interval;
    for (const u of this.units) {
      if (!u.alive || u.routing || !u.inForest || u.exposeT > 0) {
        if (u.hidden || u.alive) u.setHidden(false);
        continue;
      }
      const r = c.sightRange * (u.running ? c.runSightMul : 1);
      // 대략 거르기: 부대 중심끼리 멀면 병사 검사 생략
      let near = false;
      for (const e of this.units) {
        if (e.team === u.team || !e.alive) continue;
        const dx = e.center.x - u.center.x;
        const dz = e.center.z - u.center.z;
        if (dx * dx + dz * dz < (r + 40) * (r + 40)) {
          near = true;
          break;
        }
      }
      let seen = false;
      if (near)
        for (const s of u.soldiers) {
          if (!s.alive) continue;
          this.hash.query(s.position.x, s.position.z, r, (o) => {
            if (!o.alive || o.team === u.team) return;
            const dx = o.position.x - s.position.x;
            const dz = o.position.z - s.position.z;
            if (dx * dx + dz * dz > r * r) return;
            seen = true;
            return true;
          });
          if (seen) break;
        }
      u.setHidden(!seen);
    }
  }

  /** 한 스텝 시뮬레이션 + 렌더 데이터 갱신 */
  update(dt: number, camera: THREE.Camera) {
    this.step(dt, camera);
    this.draw(camera);
  }

  /** 화면을 보는 진영 (은폐한 상대 부대는 그리지 않고, 은폐한 자기 부대는 반투명) */
  viewTeam: Team = 'blue';

  /** 렌더 데이터만 갱신 (일시정지 중) */
  draw(camera: THREE.Camera) {
    this.renderer.update(this.soldiers, camera, this.heads, this.viewTeam);
    this.arrows.render();
    this.dust.render();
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

    // 2) 숲 은폐 판정 → 부대 AI/명령 → 병사 목표 설정
    Unit.now = this.time;
    this.updateConcealment(dt);
    for (const u of this.units) u.update(dt, this);
    if (!this.peaceful) this.pikeSquareFront(dt);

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

    // 4) 기병 돌격 충돌
    this.time += dt;
    if (!this.peaceful) this.resolveCharges();

    // 5) 화살, 겹침 분리, 떨어진 머리 물리, 시체 정리
    this.arrows.update(dt, this.arrowHit);
    this.dust.update(dt);
    this.separate();
    // 밀치기·돌파로 밀려난 병사도 바위·나무를 뚫지 않게
    for (const x of this.soldiers) if (x.alive && !x.exec) x.resolveObstacles();
    for (const h of this.heads) h.update(dt);
    this.manageCorpses();
  }

  /**
   * 파이크 방진 정면: 파이크 거리 안으로 들어온 적 보병은 계속 찔리며 전진이 크게 느려지고,
   * 확률적으로 뒤로 밀려남 → 정면으로는 보병도 쉽게 붙지 못함 (기병은 돌격 충돌 규칙으로 막힘)
   */
  private pikeSquareFront(dt: number) {
    for (const u of this.units) {
      const wp = u.wallP;
      if (!u.isPike || wp <= 0 || !u.alive || u.routing) continue;
      const a = u.wallCfg;
      const f = u.formation;
      const fx = Math.sin(f.facing);
      const fz = Math.cos(f.facing);
      const halfW = ((Math.max(1, Math.min(f.cols, u.aliveCount)) - 1) * (f.sx ?? 1)) / 2;
      const reach = u.type.reach + 0.6;
      const cx = f.frontX + fx * reach * 0.5;
      const cz = f.frontZ + fz * reach * 0.5;
      this.hash.query(cx, cz, halfW + reach + 2, (o) => {
        if (!o.alive || o.team === u.team || o.execRole === 'victim') return;
        const rx = o.position.x - f.frontX;
        const rz = o.position.z - f.frontZ;
        const along = rx * fx + rz * fz;
        const lat = Math.abs(rx * fz - rz * fx);
        if (o.mounted) {
          // 기병: 앞줄에 닿기 전에 파이크 끝에 먼저 걸림 → 가장 가까운 앞줄 파이크병과의 창벽 충돌로 처리 (쐐기 포함 돌파 불가)
          if (o.speed < CONFIG.cavalry.chargeMinSpeed || along < 0 || along > reach + o.radius || lat > halfW + 1.2) return;
          let best: Soldier | null = null;
          let bd = Infinity;
          for (const p of u.soldiers) {
            if (!p.alive || p.downed || p.rank !== 0) continue;
            const d = (p.position.x - o.position.x) ** 2 + (p.position.z - o.position.z) ** 2;
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
          if (!best) return;
          const res = resolveChargeImpact(o, best, this.time);
          if (res) {
            this.chargeHits++;
            this.dust.emit(o.position.x, o.position.z, 0.9);
            this.onImpact?.(o.position.x, o.position.z, 0.9);
          }
          return;
        }
        if (along < -0.6 || along > reach || lat > halfW + 0.8) return;
        if (unitSide(u, o.position.x, o.position.z) !== 'front') return;
        o.pikeSlow = Math.max(o.pikeSlow, a.infantrySlow * wp);
        if (Math.random() < a.infantryPushChance * wp * dt) o.push(fx * a.infantryPush, fz * a.infantryPush);
      });
    }
  }

  private resolveCharges() {
    const c = CONFIG.cavalry;
    for (const s of this.soldiers) {
      if (!s.alive || !s.mounted || s.speed < c.chargeMinSpeed) continue;
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      const cx = s.position.x + fx * 0.9;
      const cz = s.position.z + fz * 0.9;
      this.hash.query(cx, cz, c.chargeRadius + 0.4, (o) => {
        if (!o.alive || o.team === s.team || o.mounted || o.execRole === 'victim') return;
        const dx = o.position.x - s.position.x;
        const dz = o.position.z - s.position.z;
        const d = Math.hypot(dx, dz) || 1;
        if ((dx * fx + dz * fz) / d < 0.35) return; // 정면만
        const ex = o.position.x - cx;
        const ez = o.position.z - cz;
        const rr = c.chargeRadius + o.radius;
        if (ex * ex + ez * ez > rr * rr) return;
        // 최대 속도의 70% 이상으로 공격 중 부딪히면 돌파 시작
        const fast = s.speed >= s.maxSpeed * CONFIG.breakthrough.speedRatio;
        // 창벽진 정면으로 들어온 돌격은 돌파가 시작되지 않음 (부딪히기 전 상태로 판정)
        // (창벽진 진행도만큼 확률 → 다 세우면 쐐기대형을 포함한 어떤 기병도 못 뚫음, 일반 대기 창벽은 뚫릴 수 있음)
        const wallFront =
          (o.unit.wallP > 0 && Math.random() < o.unit.wallP && unitSide(o.unit, s.position.x, s.position.z) === 'front') ||
          // 방패 대형 정면: 맞댄 방패 벽이 돌파를 일부 막음
          (o.unit.testudoP > 0 && Math.random() < CONFIG.abilities.testudo.breakResist * o.unit.testudoP && unitSide(o.unit, s.position.x, s.position.z) === 'front');
        const res = resolveChargeImpact(s, o, this.time);
        // 최대 속도의 70% 이상으로 공격 중 부딪혀 창벽에 막히지 않았으면 돌파 시작
        if (res === 'hit' && fast && !wallFront && !s.unit.breaking && s.unit.order === 'attack' && o.unit.alive) {
          s.unit.beginBreakthrough(o.unit);
          if (s.unit.breaking) o.unit.brokenFrom[lastChargeSide]++;
          // 후방 돌파: 적 부대 사기 크게 하락
          if (s.unit.breaking && lastChargeSide === 'rear') o.unit.loseMorale(CONFIG.spearWall.rearBreakShock);
        }
        if (res) {
          this.chargeHits++;
          const st = res === 'braced' ? 0.9 : Math.min(1, s.speed / s.maxSpeed);
          this.dust.emit(o.position.x, o.position.z, st);
          this.onImpact?.(o.position.x, o.position.z, st);
        }
        if (!s.alive || s.speed < c.chargeMinSpeed) return true;
      });
    }
  }

  private separate() {
    const base = CONFIG.movement.separationRadius;
    for (const a of this.soldiers) {
      if (!a.alive || a.exec) continue; // 처형 중인 둘은 위치가 연출로 고정됨
      const qr = Math.max(base, (a.radius + 0.75) * 1.03);
      this.hash.query(a.position.x, a.position.z, qr, (b) => {
        if (b === a || !b.alive) return;
        // 말은 몸이 커서 쌍마다 반경 계산
        const r = Math.max(base, (a.radius + b.radius) * 1.03);
        const dx = a.position.x - b.position.x;
        const dz = a.position.z - b.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        if (d2 < 1e-6) {
          a.position.x += (Math.random() - 0.5) * 0.05;
          return;
        }
        const d = Math.sqrt(d2);
        // 적끼리는 조금 더 단단하게 밀어냄 (서로 파고들지 않게)
        const k = ((r - d) / d) * (a.team !== b.team ? 0.5 : 0.35);
        // 무거운 말은 보병에게 덜 밀림
        const heavy = (x: Soldier) => (x.unit.breaking ? 0.12 : 0.35);
        // 창벽진·파이크 방진 병사는 대열을 지키며 버팀 → 적 보병에게 덜 밀림 (기병은 기존 규칙)
        const wall = (x: Soldier) => x.unit.immobile && !x.mounted;
        const wa =
          a.mounted && !b.mounted
            ? heavy(a)
            : !a.mounted && b.mounted
              ? 2 - heavy(b)
              : a.team !== b.team && wall(a) && !wall(b)
                ? CONFIG.abilities.spearWall.bodyHold
                : a.team !== b.team && wall(b) && !wall(a)
                  ? 2 - CONFIG.abilities.spearWall.bodyHold
                  : 1;
        const wb = 2 - wa;
        a.position.x += dx * k * wa;
        a.position.z += dz * k * wa;
        if (b.exec) {
          a.position.x += dx * k;
          a.position.z += dz * k;
          return;
        }
        b.position.x -= dx * k * wb;
        b.position.z -= dz * k * wb;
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
      // 숲에 은폐한 상대 부대는 선택·공격 지정 불가
      if (s.unit.hidden && s.team !== this.viewTeam) continue;
      p.set(s.position.x, s.position.y + (s.mounted ? 1.5 : 0.8), s.position.z);
      const t = ray.closestPointToPoint(p, closest).distanceTo(ray.origin);
      // 멀수록 판정 반경을 조금 키워서 탭하기 쉽게
      const radius = (s.mounted ? 1.0 : 0.55) + t * 0.006;
      if (closest.distanceToSquared(p) <= radius * radius && t < bestT) {
        bestT = t;
        best = s.unit;
      }
    }
    return best;
  }
}
