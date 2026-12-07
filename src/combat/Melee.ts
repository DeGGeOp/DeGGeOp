import { CONFIG } from '../core/config';
import { Soldier } from '../units/Soldier';

/**
 * 근접 타격 판정.
 * 명중률 = 기본 + (공격 기술 - 방어 기술)/100, 범위 제한.
 * 피해 = 기본 피해 × 병과 상성 배율 × (0.85~1.15).
 */
export function resolveMeleeHit(att: Soldier, def: Soldier) {
  if (!att.alive || !def.alive) return;
  const dx = def.position.x - att.position.x;
  const dz = def.position.z - att.position.z;
  // 휘두르는 사이 상대가 멀어졌으면 빗나감
  if (dx * dx + dz * dz > (att.reachDist + 0.5) ** 2) return;

  const c = CONFIG.combat;
  const atkEff = att.unit.efficiency;
  const defEff = def.unit.efficiency;
  const attack = att.type.attack * atkEff;
  const defense = def.type.defense * defEff;
  const chance = Math.min(c.maxHitChance, Math.max(c.minHitChance, c.baseHitChance + (attack - defense) / 100));
  if (Math.random() > chance) return;

  const bonus = att.type.bonusVs[def.type.id] ?? 1;
  const dmg = att.type.damage * bonus * atkEff * (0.85 + Math.random() * 0.3);
  def.takeHit(dmg, att);
}
