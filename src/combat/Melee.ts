import { CONFIG } from '../core/config';
import { Clip } from '../animations/Clip';
import { executionStats, pickExecution } from '../animations/executions';
import { Soldier } from '../units/Soldier';

/** 마무리 일격이면 확률적으로 처형 연출 시작. 시작했으면 true */
function tryExecution(att: Soldier, def: Soldier): boolean {
  const x = CONFIG.combat.execution;
  if (!CONFIG.effects.executions || executionStats.active >= x.maxActive) return false;
  // 카메라에서 너무 먼 곳(애니메이션 LOD 최하)은 연출 생략
  if (att.lodStride > 2 || att.exec || def.exec || att.mounted || def.mounted) return false;
  if (Math.random() > x.chance) return false;
  const ed = pickExecution(att.stance, CONFIG.effects.decapitation);
  if (!ed) return false;
  att.beginExecution(def, ed);
  return true;
}

/**
 * 근접 타격 판정 (공격 클립의 hitTime 순간 호출).
 * 명중률 = 기본 + (공격 기술 - 방어 기술)/100, 범위 제한.
 * 피해 = 기본 피해 × 병과 상성 × 공격 변형 배율 × (0.85~1.15).
 * 빗나가면 방어자가 막기/피하기 모션을 재생.
 */
export function resolveMeleeHit(att: Soldier, def: Soldier, clip: Clip) {
  if (!att.alive || !def.alive || att.exec || def.exec) return;
  const dx = def.position.x - att.position.x;
  const dz = def.position.z - att.position.z;
  const reach = att.reachTo(def) * (clip.meta.reachMul ?? 1) + att.pokeBonus + 0.5;
  // 휘두르는 사이 상대가 멀어졌으면 허공을 가름
  if (dx * dx + dz * dz > reach * reach) return;

  const c = CONFIG.combat;
  const atkEff = att.unit.efficiency;
  const defEff = def.unit.efficiency;
  const attack = att.type.attack * atkEff;
  // 상대가 공격 중이면 방어가 약해짐
  const defense = def.type.defense * defEff * (def.attacking ? 0.75 : 1);
  const chance = Math.min(c.maxHitChance, Math.max(c.minHitChance, c.baseHitChance + (attack - defense) / 100));
  if (Math.random() > chance) {
    def.onDefended(att);
    return;
  }
  const bonus = att.type.bonusVs[def.type.id] ?? 1;
  const dmg = att.type.damage * bonus * (clip.meta.damageMul ?? 1) * atkEff * (0.85 + Math.random() * 0.3);
  if (dmg >= def.hp && tryExecution(att, def)) return;
  // 가로베기로 마무리하면 머리가 날아갈 수 있음
  const cause = clip.name === 'sword-slash' ? 'slash' : 'melee';
  def.takeHit(dmg, att, clip.meta.knockback ?? 0, cause);
}
