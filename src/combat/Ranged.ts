import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';
import type { Arrow } from './Projectiles';
import { unitSide } from './SpearWall';

/** 방패 대형이 막아 낸 화살 수 (테스트 측정용) */
export const testudoArrowStats = { blocked: 0 };

/**
 * 화살 명중 처리.
 *  1) 검방패병 방패: 정면에서 온 화살은 높은 확률로 막음 (측면은 낮게, 뒤는 못 막음)
 *  2) 갑옷: 방어 기술에 비례해 튕겨 나감
 *  3) 피해 = 화살 피해 × 쏜 부대 스태미나 효율 × 상성 × (0.85~1.15)
 */
export function resolveArrowHit(a: Arrow, def: Soldier) {
  const c = CONFIG.projectiles;
  const att = a.shooter;
  const r = att.type.ranged;
  if (!r || !def.alive) return;
  // 관통력 (테크 + 쇠뇌 볼트 고정값): 갑옷 판정의 방어력을 그만큼 깎음.
  // 볼트는 방패도 일부 뚫음: 막기 확률 × (1 − 관통력 × shieldPierce)
  const pen = Math.min(0.95, att.unit.stats.penetration + (r.penetration ?? 0));
  const shieldKeep = a.bolt ? 1 - pen * CONFIG.crossbow.shieldPierce : 1;
  if (def.shielded) {
    const hv = Math.hypot(a.vx, a.vz) || 1;
    // 화살이 날아오는 방향과 병사 정면의 내적 (> 0 이면 정면에서 옴)
    const front = -(a.vx * Math.sin(def.heading) + a.vz * Math.cos(def.heading)) / hv;
    const p = front > 0.3 ? c.shieldFront : front > -0.3 ? c.shieldSide : 0;
    if (Math.random() < p * shieldKeep) {
      def.onDefended(att, true);
      return;
    }
  }
  // 방패 대형: 정면·머리 위 -80%, 측면 -50%, 후방은 그대로 (일반 방패 막기와 별개로 한 번 더)
  const tp = def.unit.testudoP;
  if (tp > 0 && def.shielded) {
    const t = CONFIG.abilities.testudo;
    const hv = Math.hypot(a.vx, a.vz) || 1;
    const top = Math.atan2(-a.vy, hv) > (t.arrowTopPitch * Math.PI) / 180;
    const side = unitSide(def.unit, att.position.x, att.position.z);
    const k = side === 'rear' ? 0 : top || side === 'front' ? t.arrowFront : side === 'flank' ? t.arrowSide : 0;
    if (Math.random() < k * tp * shieldKeep) {
      testudoArrowStats.blocked++;
      def.onDefended(att, true);
      return;
    }
  }
  if (Math.random() < (def.unit.stats.defense * (1 - pen)) / c.armorDivisor) return;
  const bonus = att.type.bonusVs[def.type.cls] ?? 1;
  // 등 뒤로 날아온 화살은 더 아픔
  const fromBehind = (a.vx * Math.sin(def.heading) + a.vz * Math.cos(def.heading)) / (Math.hypot(a.vx, a.vz) || 1) > 0.5;
  // 창벽진: 움직이지 못하고 빽빽이 모여 있어 화살에 취약
  const wallMul = 1 + (def.unit.wallCfg.arrowTakenMul - 1) * def.unit.wallP;
  const dmg = r.damage * att.unit.stats.damageMul * att.unit.efficiency * bonus * wallMul * (fromBehind ? CONFIG.flank.arrowRearMul : 1) * (0.85 + Math.random() * 0.3);
  def.unit.loseMorale(CONFIG.morale.arrowHit * (fromBehind ? 2 : 1));
  def.takeHit(dmg, att, -0.6, 'arrow');
}
