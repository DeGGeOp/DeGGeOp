import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';

/**
 * 기병 돌격 충돌.
 *  - 빠르게 달리는 기병의 가슴 앞에 적 보병이 있으면 충돌.
 *  - 대기 명령으로 정렬해 말 쪽을 바라보는 창병 → 창벽: 기병이 큰 피해를 입고 멈춤.
 *  - 그 외 → 보병이 큰 피해 + 넉백(날아감), 기병은 속도가 줄어듦.
 * 반환: 충돌이 일어났으면 true
 */
export function resolveChargeImpact(cav: Soldier, foot: Soldier, time: number): boolean {
  const c = CONFIG.cavalry;
  if (time - foot.chargedT < 1) return false;
  const k = Math.min(1.6, cav.speed / (cav.type.walkSpeed * (cav.type.runMultiplier ?? 1)));
  foot.chargedT = time;

  const fx = Math.sin(foot.heading);
  const fz = Math.cos(foot.heading);
  const dx = cav.position.x - foot.position.x;
  const dz = cav.position.z - foot.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const facing = (fx * dx + fz * dz) / d;
  const braced = foot.stance === 'spear' && foot.unit.order === 'hold' && foot.unit.formed && facing > c.braceFacing;

  if (braced) {
    cav.speed *= c.braceStop;
    cav.takeHit(c.braceDamage * k * foot.unit.efficiency * (0.85 + Math.random() * 0.3), foot, 1.5, 'charge');
    foot.takeHit(c.chargeDamage * 0.4 * k, cav, 0.6, 'melee');
    cav.unit.drainHorse(CONFIG.stamina.horse.chargeImpact * 1.5);
    return true;
  }

  const bonus = cav.type.bonusVs[foot.type.id] ?? 1;
  const dmg = c.chargeDamage * k * cav.unit.horseEfficiency * bonus * (0.85 + Math.random() * 0.3);
  foot.takeHit(dmg, cav, c.chargeKnockback * k, 'charge');
  cav.speed *= c.speedLossPerHit;
  cav.unit.drainHorse(CONFIG.stamina.horse.chargeImpact);
  return true;
}
