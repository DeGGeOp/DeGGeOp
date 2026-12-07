import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';
import type { Unit } from '../units/Unit';

const DEG = Math.PI / 180;

/**
 * 부대 상태에 따른 창벽 세기 (0~1).
 *  - 창벽진(특수능력): 진행도만큼 (다 세우면 1 → 정면 돌파 불가)
 *  - 일반 대기 진형: holdMul (창벽진을 써야 확실히 막음)
 *  - 근접전이 freshMelee 초 넘게 이어짐(진형 깨짐): engagedMul
 */
export function unitWallMul(u: Unit): number {
  if (u.type.weapon !== 'spear' || u.routing || !u.alive) return 0;
  const sw = CONFIG.spearWall;
  const fighting = u.engaged || u.fightingCount > 0;
  const hold = u.order === 'hold' && u.formed && (!fighting || u.meleeT < sw.freshMelee) ? sw.holdMul : fighting ? sw.engagedMul : 0;
  return Math.max(hold, u.wallP);
}

/**
 * (ax,az) 에서 오는 공격이 부대 정면 / 측면 / 후방 중 어디인지 (부대가 바라보는 방향 기준).
 * 횡대는 폭이 넓으므로 부대 중심의 각도가 아니라 "앞줄 폭만큼의 띠 + 양 끝에서 unitAngle 부채꼴"을 정면으로 봄.
 * 후방도 뒷줄 기준으로 같은 모양, 나머지가 측면.
 */
export function unitSide(u: Unit, ax: number, az: number): 'front' | 'flank' | 'rear' {
  const f = u.formation;
  const fx = Math.sin(f.facing);
  const fz = Math.cos(f.facing);
  const dx = ax - u.center.x;
  const dz = az - u.center.z;
  const along = dx * fx + dz * fz;
  const lat = Math.abs(dx * fz - dz * fx);
  const halfW = (Math.max(1, Math.min(f.cols, u.aliveCount)) - 1) * (f.sx ?? 1.2) * 0.5;
  const t = Math.tan((90 - CONFIG.spearWall.unitAngle) * DEG); // 60° → 앞으로 1 갈 때 옆으로 0.58 → 측면 경계
  // 정면 부채꼴: 띠 끝에서 바깥으로 unitAngle 까지 (lat - halfW <= along × tan(unitAngle))
  const spread = Math.max(0, lat - halfW);
  if (along > 0 && spread <= along / t) return 'front';
  if (along < 0 && spread <= -along / t) return 'rear';
  return 'flank';
}

/**
 * 창병 foot 이 (ax,az) 에서 오는 돌격을 창벽으로 막을 수 있는 세기 (0 = 못 막음).
 *  1) 부대 정면 ±unitAngle 안에서 오는 돌격
 *  2) 그 병사가 공격자 쪽을 ±soldierAngle 안으로 보고, 창을 다 내린 상태 (방향 전환 후 setTime)
 *  3) 부대 상태 배율 (unitWallMul)
 * needReady=false: 이미 맞붙은 뒤 근접 반격 (창을 다시 내릴 필요 없음)
 */
export function braceStrength(foot: Soldier, ax: number, az: number, needReady = true): number {
  if (foot.stance !== 'spear' || !foot.alive || foot.downed) return 0;
  const m = unitWallMul(foot.unit);
  if (m <= 0) return 0;
  if (unitSide(foot.unit, ax, az) !== 'front') return 0;
  const dx = ax - foot.position.x;
  const dz = az - foot.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const cos = (dx * Math.sin(foot.heading) + dz * Math.cos(foot.heading)) / d;
  if (cos < Math.cos(CONFIG.spearWall.soldierAngle * DEG)) return 0;
  // 창벽진: 진형째 창을 내리고 있으므로 개별 준비 시간 대신 진행도로
  if (needReady && !foot.braceReady && foot.unit.wallP <= 0) return 0;
  return m;
}
