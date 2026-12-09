import { CONFIG } from '../core/config';
import { Clip } from '../animations/Clip';
import { executionStats, pickExecution } from '../animations/executions';
import { Soldier } from '../units/Soldier';
import { braceStrength, unitSide } from './SpearWall';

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

/** 공격자가 맞는 병사의 정면/측면/후방 중 어디에 있는지 (맞는 병사가 바라보는 방향 기준) */
export function attackSide(def: Soldier, ax: number, az: number): 'front' | 'flank' | 'rear' {
  const dx = ax - def.position.x;
  const dz = az - def.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const cos = (dx * Math.sin(def.heading) + dz * Math.cos(def.heading)) / d;
  const f = CONFIG.flank;
  if (cos >= Math.cos((f.frontAngle * Math.PI) / 180)) return 'front';
  if (cos <= Math.cos((f.rearAngle * Math.PI) / 180)) return 'rear';
  return 'flank';
}

/** 방어 무시로 들어간 타격 (디버그 표시용, 렌더러가 비움) */
export const ignoreHits: { x: number; y: number; z: number }[] = [];
export const ignoreStats = { moving: 0, back: 0, total: 0 };
/** 방어 무시 타격 관찰 (테스트 측정용, 없으면 무시) */
export const ignoreHooks: { on: ((def: Soldier, kind: 'moving' | 'back') => void) | null } = { on: null };

/** 근접 공격이 방어를 무시하는지: 교전 자세 아닌 이동 중, 또는 등 뒤 120° 에서 들어옴 */
export function defenseIgnored(def: Soldier, ax: number, az: number): 'moving' | 'back' | null {
  const dx = ax - def.position.x;
  const dz = az - def.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const cos = (dx * Math.sin(def.heading) + dz * Math.cos(def.heading)) / d;
  if (cos <= Math.cos((CONFIG.defenseIgnore.rearAngle * Math.PI) / 180)) return 'back';
  if (def.exposedMoving) return 'moving';
  return null;
}

/**
 * 근접 타격 판정 (공격 클립의 hitTime 순간 호출).
 * 명중률 = 기본 + (공격 기술 - 방어 기술)/100, 범위 제한.
 * 피해 = 기본 피해 × 병과 상성 × 공격 변형 배율 × (0.85~1.15).
 * 빗나가면 방어자가 막기/피하기 모션을 재생.
 */
export function resolveMeleeHit(att: Soldier, def: Soldier, clip: Clip) {
  // 이번 공격에 실린 모멘텀 (한 번 쓰면 소모)
  const mom = att.attackMomentum;
  att.attackMomentum = 0;
  if (!att.alive || !def.alive || att.exec || def.exec) return;
  // 누운 적은 몸통(등 뒤쪽)까지 거리로 판정
  const dx = def.hitX - att.position.x;
  const dz = def.hitZ - att.position.z;
  const reach = att.reachTo(def) * (clip.meta.reachMul ?? 1) + att.pokeBonus + 0.5;
  // 휘두르는 사이 상대가 멀어졌으면 허공을 가름
  if (dx * dx + dz * dz > reach * reach) return;
  // 공격하면 은폐가 풀림 (+ 숨어 있다 첫 공격이면 매복)
  att.unit.markAttack(def.unit, true);

  const c = CONFIG.combat;
  const m = CONFIG.momentum;
  const kType = att.stance === 'dagger' ? m.factor.archer : (m.factor[att.type.cls] ?? 0.3);
  // 돌진력: 지형(숲·습지·여울에서 약해짐) × 내리막 보너스
  let momK = kType * mom * att.chargeMul * (att.mounted ? CONFIG.cavalry.cavalryChargeMultiplier * (1 + CONFIG.abilities.wedge.chargeDamage * att.unit.wedgeP) : 1);

  // 창벽 반격: 대기 진형의 창병 정면으로 달려들면 공격자가 먼저 꿰뚫림
  const brace = mom >= m.braceMin && att.stance !== 'spear' ? braceStrength(def, att.position.x, att.position.z, false) : 0;
  if (brace > 0) {
    att.takeHit(def.type.damage * m.braceCounter * mom * brace * (att.mounted ? CONFIG.cavalry.cavalryChargeMultiplier : 1) * def.unit.efficiency, def, 1.2, 'melee');
    momK *= 1 - brace; // 돌진력이 꺾임 (근접전 중 절반 창벽은 절반만)
    if (!att.alive) return;
  }

  const atkEff = att.unit.efficiency;
  const defEff = def.unit.efficiency;
  // 고지 우위: 상대보다 높은 곳에서 싸우면 공격/방어 +10%
  const sc = CONFIG.terrain.slope;
  const dh = att.position.y - def.position.y;
  const attHigh = dh >= sc.meleeHighDiff || (dh > 0 && att.unit.highGround > 0) ? 1 + sc.highGroundBonus : 1;
  const defHigh = -dh >= sc.meleeHighDiff || (dh < 0 && def.unit.highGround > 0) ? 1 + sc.highGroundBonus : 1;
  const attack = att.unit.stats.attack * atkEff * att.unit.moraleMul * attHigh * att.unit.ambushMul;
  // 상대가 공격 중이면 방어가 약해짐, 패주 중이면 거의 무방비
  // 지형 방어 배율 (습지 -10%, 여울 -20%)
  // 관통력: 상대 실효 방어 = 방어 × (1 − 관통력)
  const defense =
    (1 - att.unit.stats.penetration) *
    def.unit.stats.defense * defEff * def.unit.moraleMul * def.tDefense * defHigh * (def.attacking ? 0.75 : 1) * (def.unit.routing ? CONFIG.rout.defenseMul : 1);
  // 측면/후방 보너스
  const side = attackSide(def, att.position.x, att.position.z);
  const fl = CONFIG.flank;
  const sideHit = side === 'front' ? 0 : fl.hitBonus[side];
  const sideDmg = side === 'front' ? 1 : fl.damageMul[side];
  // 방패 막기 (테크 「방패 막기」·대방패병) + 방패 대형 정면 추가 막기 — 등 뒤 공격엔 무효
  const tp = def.unit.testudoP;
  const defFront = tp > 0 && unitSide(def.unit, att.position.x, att.position.z) === 'front';
  const block = side === 'rear' || !def.shielded ? 0 : def.unit.stats.block + (defFront ? CONFIG.abilities.testudo.frontBlock * tp : 0);
  const chance = Math.max(
    block > 0 ? c.minHitChance : 0,
    Math.min(
      c.maxHitChance,
      Math.max(c.minHitChance, c.baseHitChance + (attack - defense) / 100) + (def.downed ? m.downedHitBonus : 0) + momK * 0.3 + sideHit,
    ) - block,
  );
  // 누워 있는 적은 막지 못함 (일어나는 중에도 맞음)
  const lying = def.lieAmount > 0.3;
  // 방어 무시: 이동 중이거나 등을 보이면 방어력·막기 확률·막기 모션 모두 0 → 무조건 명중
  const ign = lying ? null : defenseIgnored(def, att.position.x, att.position.z);
  if (ign) {
    ignoreStats[ign]++;
    ignoreStats.total++;
    ignoreHooks.on?.(def, ign);
    if (CONFIG.debug.defenseIgnore && ignoreHits.length < 200) ignoreHits.push({ x: def.position.x, y: def.position.y + def.bodyHeight * 0.6, z: def.position.z });
  }
  if (!lying && !ign && Math.random() > chance) {
    def.onDefended(att);
    return;
  }
  const bonus = att.type.bonusVs[def.type.cls] ?? 1;
  // 모멘텀 보너스: 1 + 가속계수 × (속도 / 최대 속도)
  let dmg = att.type.damage * att.unit.stats.damageMul * bonus * sideDmg * (lying ? m.downedDamageMul : 1) * (clip.meta.damageMul ?? 1) * atkEff * att.unit.ambushMul * def.unit.hitTakenMul * (1 + momK) * (0.85 + Math.random() * 0.3);
  // 측면·후방: 사기 하락 (파이크 방진은 옆·뒤가 무방비 → 더 크게)
  if (side !== 'front') def.unit.loseMorale((side === 'rear' ? CONFIG.morale.rearHit : CONFIG.morale.flankHit) * (1 + (def.unit.wallCfg.sideMoraleMul - 1) * def.unit.wallP));
  // 창벽진 정면으로 달려든 돌격(모멘텀 공격): 피해 감소 + 막아 낸 만큼 반사 (기병 2배, 보병 1배)
  const wp = def.unit.wallP;
  if (wp > 0 && mom >= m.braceMin && unitSide(def.unit, att.position.x, att.position.z) === 'front') {
    const a = def.unit.wallCfg;
    const blocked = dmg * a.chargeReduce * wp;
    dmg -= blocked;
    att.takeHit(blocked * (att.mounted ? a.reflectCavalry : a.reflectInfantry), def, 0.8, 'melee');
    if (!att.alive) return;
  }
  // 방패 대형: 정면 돌격 피해 감소 · 대형 안에서 찌르는 앞줄은 피해 감소
  if (defFront && mom >= m.braceMin) dmg *= 1 - CONFIG.abilities.testudo.chargeReduce * tp;
  const atp = att.unit.testudoP;
  if (atp > 0) dmg *= 1 - (1 - CONFIG.abilities.testudo.damageMul) * atp;
  if (dmg >= def.hp && momK < 0.3 && tryExecution(att, def)) return;
  // 가로베기로 마무리하면 머리가 날아갈 수 있음
  const cause = clip.name === 'sword-slash' ? 'slash' : 'melee';
  def.takeHit(dmg, att, (clip.meta.knockback ?? 0) + momK * 3, cause);
  // 파이크 방진의 찌르기: 정면 보병은 맞을 때마다 파이크 거리 쪽으로 밀려남 (쉽게 붙지 못함)
  const aw = att.unit.wallP;
  if (aw > 0 && def.alive && !def.mounted && !att.pikeClose && att.unit.wallCfg.hitPush > 0 && unitSide(att.unit, def.position.x, def.position.z) === 'front') {
    const d = Math.hypot(dx, dz) || 1;
    const k = att.unit.wallCfg.hitPush * aw;
    def.push((dx / d) * k, (dz / d) * k);
  }
  // 강한 모멘텀 공격 → 넘어뜨림
  if (def.alive && momK >= m.knockdownAt && Math.random() < momK * m.knockdownChance) def.knockdown(att);
}
