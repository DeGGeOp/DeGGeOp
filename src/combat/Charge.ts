import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';

/**
 * 기병 돌격 충돌.
 *  - 빠르게 달리는 기병의 가슴 앞에 적 보병이 있으면 충돌.
 *  - 대기 명령으로 정렬해 말 쪽을 바라보는 창병 → 창벽: 기병이 큰 피해를 입고 멈춤 (돌파 실패).
 *  - 그 외 → 보병이 큰 피해 + 옆/뒤로 튕겨 넘어짐, 기병은 속도가 줄어듦
 *    (돌파 중이면 조금만 줄어 계속 뚫고 나감).
 * 반환: 충돌 결과 (없으면 null)
 */
export function resolveChargeImpact(cav: Soldier, foot: Soldier, time: number): 'hit' | 'braced' | null {
  const c = CONFIG.cavalry;
  const b = CONFIG.breakthrough;
  // 같은 병사를 연달아 치지 않음
  if (time - foot.chargedT < (cav.unit.breaking ? 2.5 : 1)) return null;
  // 돌진력: 속도 × 지형/내리막 배율
  const k = Math.min(1.6, cav.speed / cav.maxSpeed) * cav.chargeMul;
  foot.chargedT = time;

  const fx = Math.sin(foot.heading);
  const fz = Math.cos(foot.heading);
  const dx = cav.position.x - foot.position.x;
  const dz = cav.position.z - foot.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const facing = (fx * dx + fz * dz) / d;
  const braced =
    foot.stance === 'spear' && foot.unit.order === 'hold' && foot.unit.formed && facing > c.braceFacing && !foot.downed;

  if (braced) {
    cav.speed *= c.braceStop;
    cav.unit.stopBreakthrough();
    cav.takeHit(c.braceDamage * k * foot.unit.efficiency * (0.85 + Math.random() * 0.3), foot, 1.5, 'charge', true);
    foot.takeHit(c.chargeDamage * 0.4 * k, cav, 0.6, 'melee', true);
    cav.unit.drainHorse(CONFIG.stamina.horse.chargeImpact * 1.5);
    return 'braced';
  }

  const bonus = cav.type.bonusVs[foot.type.id] ?? 1;
  // 이미 쓰러진 병사: 말발굽에 밟힘 (피해는 작게, 다시 넘어뜨리진 않음)
  if (foot.lieAmount > 0.3) {
    foot.takeHit(c.chargeDamage * k * CONFIG.momentum.trampleMul * bonus * (0.85 + Math.random() * 0.3), cav, 0.3, 'charge', true);
    cav.speed *= 0.97;
    return 'hit';
  }
  const dmg =
    c.chargeDamage * k * cav.unit.horseEfficiency * bonus * (cav.unit.breaking ? b.damageMul : 1) * (0.85 + Math.random() * 0.3);
  foot.takeHit(dmg, cav, c.chargeKnockback * k, 'charge', true);
  if (foot.alive) {
    // 기병 진행 방향 기준 옆으로 튕겨내고 넘어뜨림
    const hx = Math.sin(cav.heading);
    const hz = Math.cos(cav.heading);
    const lat = -dx * -hz + -dz * hx; // 기병 기준 왼쪽(+)/오른쪽(-)에 있는지
    const side = lat >= 0 ? 1 : -1;
    const sp = b.sidePush * k;
    foot.push((-hz * side * 1.0 + hx * 0.5) * sp, (hx * side * 1.0 + hz * 0.5) * sp);
    const [r0, r1] = b.knockdownRate;
    foot.knockdown(cav, 1 / (r0 + Math.random() * (r1 - r0)));
    foot.unit.loseMorale(b.moraleHit);
  }
  cav.speed *= cav.unit.breaking ? b.speedLossPerHit : c.speedLossPerHit;
  cav.unit.drainHorse(CONFIG.stamina.horse.chargeImpact);
  return 'hit';
}
