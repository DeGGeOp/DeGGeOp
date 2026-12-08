import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';
import type { Arrow } from './Projectiles';

/**
 * 화살 명중 처리.
 *  1) 검병 방패: 정면에서 온 화살은 높은 확률로 막음 (측면은 낮게, 뒤는 못 막음)
 *  2) 갑옷: 방어 기술에 비례해 튕겨 나감
 *  3) 피해 = 화살 피해 × 쏜 부대 스태미나 효율 × 상성 × (0.85~1.15)
 */
export function resolveArrowHit(a: Arrow, def: Soldier) {
  const c = CONFIG.projectiles;
  const att = a.shooter;
  const r = att.type.ranged;
  if (!r || !def.alive) return;
  if (def.stance === 'sword') {
    const hv = Math.hypot(a.vx, a.vz) || 1;
    // 화살이 날아오는 방향과 병사 정면의 내적 (> 0 이면 정면에서 옴)
    const front = -(a.vx * Math.sin(def.heading) + a.vz * Math.cos(def.heading)) / hv;
    const p = front > 0.3 ? c.shieldFront : front > -0.3 ? c.shieldSide : 0;
    if (Math.random() < p) {
      def.onDefended(att, true);
      return;
    }
  }
  if (Math.random() < def.unit.stats.defense / c.armorDivisor) return;
  const bonus = att.type.bonusVs[def.type.id] ?? 1;
  // 등 뒤로 날아온 화살은 더 아픔
  const fromBehind = (a.vx * Math.sin(def.heading) + a.vz * Math.cos(def.heading)) / (Math.hypot(a.vx, a.vz) || 1) > 0.5;
  // 창벽진: 움직이지 못하고 빽빽이 모여 있어 화살에 취약
  const wallMul = 1 + (CONFIG.abilities.spearWall.arrowTakenMul - 1) * def.unit.wallP;
  const dmg = r.damage * att.unit.stats.damageMul * att.unit.efficiency * bonus * wallMul * (fromBehind ? CONFIG.flank.arrowRearMul : 1) * (0.85 + Math.random() * 0.3);
  def.unit.loseMorale(CONFIG.morale.arrowHit * (fromBehind ? 2 : 1));
  def.takeHit(dmg, att, -0.6, 'arrow');
}
