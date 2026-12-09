import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';
import { braceStrength, unitSide } from './SpearWall';

/** 마지막 충돌이 적 부대의 정면/측면/후방 중 어디였는지 (돌파 시작 시 후방 사기 충격용) */
/** 디버그 통계 */
export const chargeStats = { braced: 0, hit: 0, trample: 0 };

export let lastChargeSide: 'front' | 'flank' | 'rear' = 'front';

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
  cav.unit.markAttack(foot.unit, true);

  const dx = cav.position.x - foot.position.x;
  const dz = cav.position.z - foot.position.z;
  // 돌진 피해 배율 × 쐐기대형 보너스
  const mul = c.cavalryChargeMultiplier * (1 + CONFIG.abilities.wedge.chargeDamage * cav.unit.wedgeP) * cav.unit.ambushMul;
  // 창벽: 부대 정면에서, 기병 쪽을 보고 창을 내린 창병만 (일반 대기 절반, 창벽진 진행도만큼)
  const wp = foot.unit.wallP;
  // 쐐기대형: 창벽진이 아닌 (일반 대기) 창벽을 송곳처럼 꿰뚫음
  const pierce = CONFIG.abilities.wedge.pierce * cav.unit.wedgeP * (1 - wp);
  const brace = braceStrength(foot, cav.position.x, cav.position.z) * (1 - pierce);
  if (brace > 0) {
    cav.speed *= 1 - (1 - c.braceStop) * brace;
    // 약한 창벽은 확률적으로만 막음 → 못 막으면 창에 찔리면서도 그대로 덮쳐 돌파 (아래 일반 돌격으로)
    const held = brace >= 1 || wp > 0 || Math.random() < brace;
    if (held) cav.unit.stopBreakthrough();
    // 세게 달려들수록 창에 깊이 꿰뚫림 → 반격 피해에도 돌진 배율 적용, 막아 낸 창병은 배율 없이
    cav.takeHit(c.braceDamage * mul * brace * k * foot.unit.efficiency * (0.85 + Math.random() * 0.3), foot, 1.5, 'charge', true);
    if (held) {
      // 창벽진: 받는 돌격 피해 감소 + 막아 낸 만큼(× 반사 배율) 기병에게 되돌림
      const a = foot.unit.wallCfg;
      foot.takeHit(c.chargeDamage * 0.4 * k * (1 - a.chargeReduce * wp), cav, 0.6, 'melee', true);
      if (wp > 0 && cav.alive) {
        const full = c.chargeDamage * mul * k * cav.unit.horseEfficiency * (cav.type.bonusVs[foot.type.cls] ?? 1);
        cav.takeHit(full * a.chargeReduce * a.reflectCavalry * wp * (0.85 + Math.random() * 0.3), foot, 1, 'charge', true);
      }
      cav.unit.drainHorse(CONFIG.stamina.horse.chargeImpact * 1.5);
      lastChargeSide = 'front';
      chargeStats.braced++;
      return 'braced';
    }
    if (!cav.alive) return 'braced';
  }
  // 측면·후방 돌격: 피해·사기 하락 보너스 (창병 부대가 바라보는 방향 기준)
  const side = unitSide(foot.unit, cav.position.x, cav.position.z);
  lastChargeSide = side;
  const sw = CONFIG.spearWall;
  const sideMul = side === 'front' ? 1 : sw.chargeSideMul[side];
  const sideMorale = side === 'front' ? 1 : sw.chargeSideMorale[side] * (1 + (foot.unit.wallCfg.sideMoraleMul - 1) * foot.unit.wallP);

  const bonus = cav.type.bonusVs[foot.type.cls] ?? 1;
  // 이미 쓰러진 병사: 말발굽에 밟힘 (피해는 작게, 다시 넘어뜨리진 않음)
  if (foot.lieAmount > 0.3) {
    foot.takeHit(c.chargeDamage * mul * k * CONFIG.momentum.trampleMul * bonus * (0.85 + Math.random() * 0.3), cav, 0.3, 'charge', true);
    cav.speed *= 0.97;
    chargeStats.trample++;
    return 'hit';
  }
  // 방패 대형 정면: 돌격 피해 감소
  const shell = side === 'front' ? 1 - CONFIG.abilities.testudo.chargeReduce * foot.unit.testudoP : 1;
  const dmg =
    shell * c.chargeDamage * mul * sideMul * k * cav.unit.horseEfficiency * bonus * (cav.unit.breaking ? b.damageMul : 1) * foot.unit.hitTakenMul * (0.85 + Math.random() * 0.3);
  foot.takeHit(dmg, cav, c.chargeKnockback * k * shell, 'charge', true);
  // 방패 대형 정면: 맞댄 방패에 부딪혀 말이 느려지고, 방패병은 버티고 서 있을 수 있음
  const held = shell < 1 && Math.random() < CONFIG.abilities.testudo.knockResist * foot.unit.testudoP;
  if (shell < 1) cav.speed *= 1 - CONFIG.abilities.testudo.chargeStop * foot.unit.testudoP;
  if (foot.alive && !held) {
    // 기병 진행 방향 기준 옆으로 튕겨내고 넘어뜨림
    const hx = Math.sin(cav.heading);
    const hz = Math.cos(cav.heading);
    const lat = -dx * -hz + -dz * hx; // 기병 기준 왼쪽(+)/오른쪽(-)에 있는지
    const side = lat >= 0 ? 1 : -1;
    const sp = b.sidePush * k;
    foot.push((-hz * side * 1.0 + hx * 0.5) * sp, (hx * side * 1.0 + hz * 0.5) * sp);
    const [r0, r1] = b.knockdownRate;
    foot.knockdown(cav, 1 / (r0 + Math.random() * (r1 - r0)));
    foot.unit.loseMorale(b.moraleHit * sideMorale);
  }
  cav.speed *= cav.unit.breaking ? b.speedLossPerHit : c.speedLossPerHit;
  cav.unit.drainHorse(CONFIG.stamina.horse.chargeImpact);
  chargeStats.hit++;
  return 'hit';
}
