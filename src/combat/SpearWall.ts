import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';
import type { Unit } from '../units/Unit';

const DEG = Math.PI / 180;

/**
 * 부대 상태에 따른 창벽 세기: 대기 진형 완성 1, 근접전이 freshMelee 초 넘게 이어지면(진형 깨짐) engagedMul, 그 외 0
 */
export function unitWallMul(u: Unit): number {
  if (u.type.weapon !== 'spear' || u.routing || !u.alive) return 0;
  const fighting = u.engaged || u.fightingCount > 0;
  // 대기 진형 완성: 막 맞붙은 순간(돌격을 받는 순간)까지는 100%, 근접전이 이어지면 진형이 흐트러져 절반
  if (u.order === 'hold' && u.formed && (!fighting || u.meleeT < CONFIG.spearWall.freshMelee)) return 1;
  if (fighting) return CONFIG.spearWall.engagedMul;
  return 0;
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
 *  3) 부대 상태 배율 (대기 진형 1, 근접전 중 0.5)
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
  if (needReady && !foot.braceReady) return 0;
  return m;
}
