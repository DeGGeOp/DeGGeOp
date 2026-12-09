import { CONFIG } from '../core/config';
import { cellIndex, currentMap, getHeight, isImpassable, MAP_HALF, terrainAt, terrainInfo, TT } from '../core/Terrain';
import { formationCenter, formationFromCenter } from '../units/Formation';
import { Team } from '../units/Materials';
import type { AiDifficulty } from '../battle/BattleSetup';
import { Unit } from '../units/Unit';

/**
 * 적 전술 AI (부대 단위, 1초마다 판단).
 *
 *  방어(초반): 보병은 진형 유지, 궁병은 사거리 안 적을 사격, 기병은 날개에서 대기.
 *    창병은 다가오는 적 기병 쪽으로 돌아서 창벽을 세움.
 *  진격 조건: 적이 가까이 옴 / 화살에 계속 맞음 / 궁병 화살 소진 / 일정 시간 경과.
 *  진격: 보병은 상성이 좋은 적을 골라 공격 (같은 적에 몰리지 않게 분산).
 *  궁병: 적 보병·기병이 붙으면 뒤로 물러나고, 화살이 떨어지면 근접.
 *  기병: 궁병 → 교전 중인 적의 측후방 순으로 노림, 창병은 피함.
 *        오래 붙잡혀 있으면 빠졌다가 다시 돌격 (치고 빠지기).
 *  지형: 초반에 요충지(고지)를 먼저 차지, 궁병은 근처 높은 곳에 자리,
 *        기병은 숲·습지·여울에 있는 적을 피함, 숲에 숨은 적은 보이지 않음.
 *
 *  난이도: 쉬움 = 2.5초마다 판단·상성 무시·창벽 안 세움·기병은 가까운 적부터
 *          보통 = 위 설명 그대로
 *          어려움 = 0.7초마다 판단·기병이 정면을 피해 적의 측면·후방으로 우회해 돌격(쐐기대형),
 *                   창병은 다가오는 기병에 창벽진을 켬
 */

type CavState = 'wait' | 'attack' | 'withdraw';

interface Memo {
  cav: CavState;
  /** 어려움: 정면을 피해 돌아가는 중인 목표 */
  flankOf: Unit | null;
  stuckT: number;
  braceFacing: number | null;
  retreatT: number;
  retreats: number;
}

const dist = (a: Unit, b: Unit) => Math.hypot(a.center.x - b.center.x, a.center.z - b.center.z);

export class EnemyAI {
  private t = 0;
  private thinkT = 0;
  advancing = false;
  private memo = new Map<Unit, Memo>();
  private startAlive = 0;
  /** 전진 방향 (+1: +Z 쪽으로 진격 = 남쪽에 적) */
  private fwd: number;

  constructor(
    private readonly team: Team,
    private readonly units: () => Unit[],
    /** 몇 초 뒤 무조건 진격 */
    private readonly patience = 50,
    private readonly difficulty: AiDifficulty = 'normal',
  ) {
    this.fwd = team === 'red' ? -1 : 1;
  }

  private mine() {
    return this.units().filter((u) => u.team === this.team && u.alive && !u.routing);
  }

  private foes() {
    // 숲에 숨은 적은 모름
    return this.units().filter((u) => u.team !== this.team && u.alive && !u.routing && !u.hidden);
  }

  private terrainDone = false;

  /** 초반 지형 판단: 요충지 선점, 궁병 고지 배치 (한 번) */
  private thinkTerrain(mine: Unit[], foes: Unit[]) {
    this.terrainDone = true;
    const cx = foes.reduce((a, f) => a + f.center.x, 0) / foes.length;
    const cz = foes.reduce((a, f) => a + f.center.z, 0) / foes.length;
    const taken = new Set<Unit>();
    // 요충지: 우리가 적보다 가까우면 가장 가까운 보병이 올라가 대기
    for (const k of currentMap().keyPoints) {
      const inf = mine.filter((u) => !u.type.ranged && !u.isCavalry && !taken.has(u));
      if (!inf.length) break;
      const best = inf.sort((a, b) => Math.hypot(a.center.x - k.x, a.center.z - k.z) - Math.hypot(b.center.x - k.x, b.center.z - k.z))[0];
      const dMine = Math.hypot(best.center.x - k.x, best.center.z - k.z);
      const dFoe = Math.min(...foes.map((f) => Math.hypot(f.center.x - k.x, f.center.z - k.z)));
      if (dMine > 130 || dMine > dFoe * 1.1) continue;
      taken.add(best);
      best.orderHold(formationFromCenter(k.x, k.z, Math.atan2(cx - k.x, cz - k.z), best.formation.cols, best.aliveCount, best.type.spacingX, best.type.spacingZ));
    }
    // 궁병: 근처(35m) 가장 높은 탁 트인 곳 (숲은 명중률이 떨어지므로 제외)
    for (const u of mine) {
      if (!u.type.ranged) continue;
      const spot = highSpot(u.center.x, u.center.z, 35);
      if (!spot || spot.h - getHeight(u.center.x, u.center.z) < 1) continue;
      u.orderHold(formationFromCenter(spot.x, spot.z, Math.atan2(cx - spot.x, cz - spot.z), u.formation.cols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
    }
  }

  private m(u: Unit): Memo {
    let x = this.memo.get(u);
    if (!x) {
      x = { cav: 'wait', flankOf: null, stuckT: 0, braceFacing: null, retreatT: 0, retreats: 0 };
      this.memo.set(u, x);
    }
    return x;
  }

  update(dt: number) {
    this.t += dt;
    this.thinkT -= dt;
    if (this.thinkT > 0) return;
    const step = this.difficulty === 'easy' ? 2.5 : this.difficulty === 'hard' ? 0.7 : 1;
    this.thinkT = step;
    const mine = this.mine();
    const foes = this.foes();
    if (!mine.length || !foes.length) return;
    if (!this.startAlive) this.startAlive = mine.reduce((a, u) => a + u.aliveCount, 0);
    if (!this.terrainDone && !this.advancing) this.thinkTerrain(mine, foes);

    if (!this.advancing) this.advancing = this.shouldAdvance(mine, foes);

    // 공격 대상 분산용: 이미 노리는 수
    const load = new Map<Unit, number>();
    for (const u of mine) if (u.order === 'attack' && u.attackTarget) load.set(u.attackTarget, (load.get(u.attackTarget) ?? 0) + 1);

    for (const u of mine) {
      if (u.isCavalry) this.thinkCavalry(u, foes, load, step);
      else if (u.type.ranged) this.thinkArcher(u, foes, load);
      else this.thinkInfantry(u, foes, load);
    }
  }

  private shouldAdvance(mine: Unit[], foes: Unit[]) {
    if (this.t > this.patience) return true;
    const infantry = mine.filter((u) => !u.type.ranged && !u.isCavalry);
    // 적 근접 부대가 우리 보병 40m 안
    for (const f of foes) {
      if (f.type.ranged) continue;
      for (const u of infantry) if (dist(f, u) < 40) return true;
    }
    // 화살에 계속 맞음 (교전 없이 15% 이상 손실)
    const alive = mine.reduce((a, u) => a + u.aliveCount, 0);
    if (alive < this.startAlive * 0.85) return true;
    // 우리 궁병 화살 소진
    const archers = mine.filter((u) => u.type.ranged);
    if (archers.length && archers.every((u) => u.ammoLeft === 0)) return true;
    return false;
  }

  /** 보병 상성 점수 (낮을수록 선호) */
  private pick(u: Unit, foes: Unit[], load: Map<Unit, number>, avoidSpears = false): Unit | null {
    let best: Unit | null = null;
    let bestS = Infinity;
    for (const f of foes) {
      let s = dist(u, f);
      // 쉬움: 상성 무시 (가장 가까운 적)
      if (this.difficulty === 'easy') {
        if (s < bestS) {
          bestS = s;
          best = f;
        }
        continue;
      }
      const bonus = u.type.bonusVs[f.type.cls] ?? 1;
      s -= (bonus - 1) * 25; // 상성 좋으면 가산
      const theirs = f.type.bonusVs[u.type.cls] ?? 1;
      s += (theirs - 1) * 25; // 상성 나쁘면 감점
      if (avoidSpears && f.type.cls === 'spear') s += 60;
      // 기병: 돌격이 안 먹히는 지형(숲·습지·여울)의 적은 피함
      if (u.isCavalry && terrainInfo(f.terrainType).charge < CONFIG.terrain.breakthroughMinCharge) s += 70;
      // 고지의 적은 덜 매력적
      if (f.center.y - u.center.y > CONFIG.terrain.slope.highGroundDiff) s += 15;
      s += (load.get(f) ?? 0) * 12;
      // 이미 우리와 싸우는 적 (협공)
      if (f.fightingCount > 0) s -= 6;
      if (s < bestS) {
        bestS = s;
        best = f;
      }
    }
    return best;
  }

  private attack(u: Unit, target: Unit | null, load: Map<Unit, number>) {
    if (!target) return;
    const cur = u.order === 'attack' ? u.attackTarget : null;
    if (cur && cur.alive) {
      if (u.engaged || u.fightingCount > 0) return; // 싸우는 중엔 유지
      if (cur === target || dist(u, cur) < dist(u, target) + 20) return; // 크게 낫지 않으면 유지
      load.set(cur, (load.get(cur) ?? 1) - 1);
    }
    u.orderAttack(target);
    load.set(target, (load.get(target) ?? 0) + 1);
  }

  private holdFacing(u: Unit, facing: number) {
    u.orderHold(formationFromCenter(u.center.x, u.center.z, facing, u.formation.cols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
  }

  private thinkInfantry(u: Unit, foes: Unit[], load: Map<Unit, number>) {
    const memo = this.m(u);
    if (u.fightingCount > 0) return;
    // 창병: 다가오는 적 기병에 창벽 (쉬움은 안 함, 어려움은 창벽진까지)
    if (u.type.cls === 'spear' && this.difficulty !== 'easy' && !(u.order === 'attack' && u.engaged)) {
      const cav = foes.filter((f) => f.isCavalry && dist(f, u) < 38).sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (this.difficulty === 'hard' && (u.ability === 'spearWall' || u.ability === 'pikeSquare')) {
        // 기병이 정면 쪽에서 오면 창벽진, 기병이 없어지면 해제
        const want = !!cav && dist(cav, u) < 30 && !u.engaged;
        if (want !== u.abilityOn && (!want || u.order === 'hold')) u.toggleAbility();
        if (u.abilityOn) return;
      }
      if (cav) {
        const facing = Math.atan2(cav.center.x - u.center.x, cav.center.z - u.center.z);
        if (dist(cav, u) < 14 && !this.advancing) return;
        if (memo.braceFacing === null || Math.abs(angleDiff(memo.braceFacing, facing)) > 0.6 || u.order !== 'hold') {
          memo.braceFacing = facing;
          this.holdFacing(u, facing);
        }
        return;
      }
      memo.braceFacing = null;
    }
    // 대방패병: 궁병 사거리 안에서 다가가는 동안 방패 대형, 맞붙을 만큼 가까워지면 해제 (어려움만)
    if (u.ability === 'testudo' && this.difficulty === 'hard') {
      const archers = foes.some((f) => f.type.ranged && dist(f, u) < 75);
      const near = foes.some((f) => !f.type.ranged && dist(f, u) < 14);
      const want = archers && !near && !u.engaged;
      if (want !== u.abilityOn) u.toggleAbility();
    }
    if (!this.advancing) return;
    if (u.abilityOn && (u.ability === 'spearWall' || u.ability === 'pikeSquare')) u.toggleAbility();
    this.attack(u, this.pick(u, foes, load), load);
    // 마지막 20m 는 달려서 돌격
    const tgt = u.attackTarget;
    u.setRunning(!!tgt && dist(u, tgt) < 22 && u.stamina > 35);
  }

  private thinkArcher(u: Unit, foes: Unit[], load: Map<Unit, number>) {
    const memo = this.m(u);
    if (u.ammoLeft === 0) {
      // 화살 소진: 근접 (궁병·교전 중인 적 우선)
      if (u.fightingCount > 0) return;
      this.attack(u, this.pick(u, foes, load), load);
      return;
    }
    if (u.fightingCount > u.aliveCount * 0.3) return;
    // 근접 적이 붙으면 뒤로 물러남 (쿨다운)
    memo.retreatT -= 1;
    const threat = foes.find((f) => !f.type.ranged && dist(f, u) < (f.isCavalry ? 30 : 20));
    // 물러날 곳(앞을 막아줄 아군 보병)이 있을 때만, 최대 3번
    const screen = this.mine().some((m) => !m.type.ranged && !m.isCavalry);
    if (threat && memo.retreatT <= 0 && memo.retreats < 3 && screen) {
      memo.retreats++;
      const dx = u.center.x - threat.center.x;
      const dz = u.center.z - threat.center.z;
      const d = Math.hypot(dx, dz) || 1;
      const lim = MAP_HALF - 20;
      const x = clamp(u.center.x + (dx / d) * 22, -lim, lim);
      const z = clamp(u.center.z + (dz / d) * 22 - this.fwd * 6, -lim, lim);
      u.orderMove(x, z);
      u.setRunning(true);
      memo.retreatT = 6;
      return;
    }
    if (u.order === 'move' && memo.retreatT <= 0) {
      // 물러난 뒤엔 적을 향해 다시 대기 (사격 재개)
      const near = foes.sort((a, b) => dist(a, u) - dist(b, u))[0];
      u.setRunning(false);
      this.holdFacing(u, Math.atan2(near.center.x - u.center.x, near.center.z - u.center.z));
      return;
    }
    // 진격 중: 사거리 밖이면 가장 가까운 적 쪽으로 접근해 사격
    if (this.advancing && u.order === 'hold' && !u.fireUnit) {
      const near = [...foes].sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (near && dist(near, u) > (u.type.ranged?.range ?? 60)) u.orderAttack(near);
    }
  }

  private thinkCavalry(u: Unit, foes: Unit[], load: Map<Unit, number>, step: number) {
    const memo = this.m(u);
    if (this.difficulty === 'easy') {
      // 쉬움: 진격하면 가장 가까운 적을 공격 (치고 빠지기·궁병 사냥 없음)
      if (this.advancing && u.fightingCount === 0) this.attack(u, this.pick(u, foes, load), load);
      return;
    }
    const archers = foes.filter((f) => f.type.ranged);
    const spears = foes.filter((f) => f.type.cls === 'spear');

    if (memo.cav === 'withdraw') {
      // 물러나는 중: 목적지에 거의 오면 다시 공격
      if (u.order !== 'move' || distToGoal(u) < 64 || u.horseStamina < 20) {
        if (u.horseStamina > 25) memo.cav = 'attack';
        else if (u.order === 'move' && distToGoal(u) < 64) memo.cav = 'wait';
      }
      return;
    }

    // 목표: 궁병 > 교전 중인 적 (측후방) > 진격 시 아무나(창병 회피)
    let target: Unit | null = null;
    // 가는 길에 적 보병(특히 창병)이 막고 있지 않은 궁병만
    const open = archers.filter((a) => !this.blocked(u, a, foes) && terrainInfo(a.terrainType).charge >= CONFIG.terrain.breakthroughMinCharge).sort((a, b) => dist(a, u) - dist(b, u));
    if (open.length) target = open[0];
    else {
      const engaged = foes.filter((f) => f.fightingCount > f.aliveCount * 0.3 && f.type.cls !== 'spear' && terrainInfo(f.terrainType).charge >= CONFIG.terrain.breakthroughMinCharge);
      if (engaged.length) target = engaged.sort((a, b) => dist(a, u) - dist(b, u))[0];
      else if (this.advancing) target = this.pick(u, foes, load, true);
    }

    // 붙잡혀 오래 싸우면(또는 창병에 붙으면) 빠졌다가 재돌격
    if (u.fightingCount > 0) {
      memo.stuckT += step;
      const vsSpear = u.attackTarget?.type.cls === 'spear' || spears.some((s) => dist(s, u) < 8);
      if ((memo.stuckT > 9 || vsSpear) && u.horseStamina > 30 && u.aliveCount > Math.max(2, u.size * 0.3)) {
        memo.stuckT = 0;
        this.withdraw(u, foes);
      }
      return;
    }
    memo.stuckT = 0;

    // 적 창병이 가까우면 거리 벌리기
    const spearNear = spears.find((s) => dist(s, u) < 16 && s !== target);
    if (spearNear && u.order !== 'move') {
      this.withdraw(u, foes);
      return;
    }

    if (target && (memo.cav === 'attack' || open.length || this.advancing || target.fightingCount > 0)) {
      memo.cav = 'attack';
      if (this.difficulty === 'hard') {
        // 쐐기대형 켜고, 목표의 정면에서 들어가게 되면 먼저 측면·후방으로 돌아감
        if (u.ability === 'wedge' && !u.abilityOn) u.toggleAbility();
        if (this.flankAround(u, target, memo)) return;
      }
      this.attack(u, target, load);
    }
  }

  /**
   * 어려움: 기병이 목표의 정면(±60°) 쪽에 있으면 목표 뒤 24m 지점으로 먼저 이동 (true = 이동 중).
   * 궁병은 정면이어도 그냥 돌격.
   */
  private flankAround(u: Unit, target: Unit, memo: Memo): boolean {
    if (target.type.ranged) return false;
    const fx = Math.sin(target.facing);
    const fz = Math.cos(target.facing);
    const dx = u.center.x - target.center.x;
    const dz = u.center.z - target.center.z;
    const d = Math.hypot(dx, dz) || 1;
    const front = (dx * fx + dz * fz) / d; // 1 = 정면, -1 = 등 뒤
    if (memo.flankOf === target) {
      // 등 뒤에 거의 왔거나 충분히 옆으로 돌았으면 돌격
      if (front < -0.2 || distToGoal(u) < 100) {
        memo.flankOf = null;
        return false;
      }
      return true;
    }
    if (front < 0.5 || d < 18) return false;
    memo.flankOf = target;
    // 목표 뒤쪽, 기병이 있는 옆으로 치우친 지점
    const side = dx * fz - dz * fx > 0 ? 1 : -1;
    const lim = MAP_HALF - 25;
    const gx = target.center.x - fx * 24 + fz * side * 14;
    const gz = target.center.z - fz * 24 - fx * side * 14;
    u.orderMove(clamp(gx, -lim, lim), clamp(gz, -lim, lim));
    u.setRunning(true);
    return true;
  }

  /** u → target 직선 경로 근처(12m)에 교전 중이 아닌 적 보병이 있으면 true */
  private blocked(u: Unit, target: Unit, foes: Unit[]) {
    const ax = u.center.x;
    const az = u.center.z;
    const bx = target.center.x - ax;
    const bz = target.center.z - az;
    const L2 = bx * bx + bz * bz || 1;
    for (const f of foes) {
      if (f === target || f.type.ranged || f.isCavalry) continue;
      if (f.fightingCount > f.aliveCount * 0.4 && f.type.cls !== 'spear') continue; // 바쁜 검방패병은 무시
      const t = Math.max(0, Math.min(1, ((f.center.x - ax) * bx + (f.center.z - az) * bz) / L2));
      const px = ax + bx * t - f.center.x;
      const pz = az + bz * t - f.center.z;
      if (px * px + pz * pz < (f.type.cls === 'spear' ? 16 : 12) ** 2) return true;
    }
    return false;
  }

  /** 가장 가까운 적들 반대쪽으로 30m 물러남 */
  private withdraw(u: Unit, foes: Unit[]) {
    let ax = 0;
    let az = 0;
    let n = 0;
    for (const f of foes) {
      if (dist(f, u) > 40) continue;
      ax += f.center.x;
      az += f.center.z;
      n++;
    }
    if (!n) return;
    ax /= n;
    az /= n;
    const dx = u.center.x - ax;
    const dz = u.center.z - az;
    const d = Math.hypot(dx, dz) || 1;
    const lim = MAP_HALF - 25;
    u.orderMove(clamp(u.center.x + (dx / d) * 30, -lim, lim), clamp(u.center.z + (dz / d) * 30, -lim, lim));
    u.setRunning(true);
    this.m(u).cav = 'withdraw';
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function angleDiff(a: number, b: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** 부대 중심 ↔ 목표 대형 중심 거리² */
function distToGoal(u: Unit) {
  const g = formationCenter(u.formation, u.aliveCount);
  return (u.center.x - g.x) ** 2 + (u.center.z - g.z) ** 2;
}


/** (x,z) 반경 r 안에서 가장 높은 탁 트인 곳 (숲·습지·여울·이동불가 제외) */
function highSpot(x: number, z: number, r: number): { x: number; z: number; h: number } | null {
  let best: { x: number; z: number; h: number } | null = null;
  const lim = MAP_HALF - 20;
  for (let dz = -r; dz <= r; dz += 5) {
    for (let dx = -r; dx <= r; dx += 5) {
      if (dx * dx + dz * dz > r * r) continue;
      const px = x + dx;
      const pz = z + dz;
      if (Math.abs(px) > lim || Math.abs(pz) > lim) continue;
      const t = terrainAt(px, pz);
      if (t === TT.Forest || t === TT.Mud || t === TT.Ford || isImpassable(cellIndex(px, pz))) continue;
      const h = getHeight(px, pz) - Math.hypot(dx, dz) * 0.01;
      if (!best || h > best.h) best = { x: px, z: pz, h };
    }
  }
  return best;
}
