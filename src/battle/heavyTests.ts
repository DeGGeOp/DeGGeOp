/**
 * [병과] 대방패병 시나리오 도우미 (tests/unit-heavy-*.ts 가 씀).
 * 대방패병 30명 = 검방패병 45명과 같은 비용.
 */
import { UNIT_TYPES } from '../core/config';
import { testudoArrowStats } from '../combat/Ranged';
import type { Unit } from '../units/Unit';
import type { BattleCtx } from './BattleSetup';
import { OZ } from './TestPreset';

export const EZ = OZ + 12;
/** 대방패병 1부대와 같은 비용의 검방패병 인원 */
export const SWORD_EQ = Math.round((UNIT_TYPES.heavyShield.unitSize * UNIT_TYPES.heavyShield.cost) / UNIT_TYPES.sword.cost);

const alive = (us: Unit[]) => us.reduce((a, u) => a + u.aliveCount, 0);

/**
 * 화살 측정: 근접전에 닿기 전(다가가는 동안) 잃은 병사 수 + 방패 대형이 막은 화살 수.
 * walker = 걸어가는 쪽 (player / enemy)
 */
export function approachMeter(walker: 'player' | 'enemy', label = '접근 중 손실') {
  return {
    update: (c: BattleCtx) => {
      const us = c[walker];
      if (c.mem.n0 === undefined) {
        c.mem.n0 = alive(us);
        c.mem.b0 = testudoArrowStats.blocked;
      }
      if (!c.mem.contact && us.some((u) => u.fightingCount > 0)) {
        c.mem.contact = c.time;
        c.mem.lostAt = c.mem.n0 - alive(us);
      }
    },
    measure: (c: BattleCtx) => {
      const lost = c.mem.contact ? c.mem.lostAt : (c.mem.n0 ?? 0) - alive(c[walker]);
      return `${label} ${lost}명${c.mem.contact ? ` (근접 ${c.mem.contact.toFixed(0)}초)` : walker === 'player' ? ' (근접 못 함)' : ''} · 방패 대형이 막은 화살 ${testudoArrowStats.blocked - (c.mem.b0 ?? 0)}발`;
    },
  };
}

/** 접근 중 손실 비율 (판정용) */
export const approachLoss = (c: BattleCtx) => (c.mem.contact ? c.mem.lostAt : (c.mem.n0 ?? 0) - alive(c.player)) / Math.max(1, c.mem.n0 ?? 1);

/**
 * 병사 1명당 비율: 교전 병사·초(맞붙어 싸우던 병사 수 × 시간)당 처치·전사.
 * 대방패병이 더 오래 버티는지(전사율 ↓), 더 느리게 죽이는지(처치율 ↓) 비교.
 */
export function rateMeter() {
  return {
    update: (c: BattleCtx) => {
      const dt = c.time - (c.mem.t ?? c.time);
      c.mem.t = c.time;
      const p = alive(c.player);
      const e = alive(c.enemy);
      c.mem.pn0 ??= p;
      c.mem.en0 ??= e;
      // 교전이 시작된 뒤만 셈
      if ([...c.player, ...c.enemy].some((u) => u.fightingCount > 0)) c.mem.fight = true;
      if (!c.mem.fight) return;
      // 실제로 맞붙어 싸우는 병사만 (뒷줄 대기 병사는 빼고)
      c.mem.ps = (c.mem.ps ?? 0) + c.player.reduce((a, u) => a + u.fightingCount, 0) * dt;
      c.mem.es = (c.mem.es ?? 0) + c.enemy.reduce((a, u) => a + u.fightingCount, 0) * dt;
    },
    measure: (c: BattleCtx) => rateText(c),
  };
}

export function rates(c: BattleCtx) {
  const pd = (c.mem.pn0 ?? 0) - alive(c.player);
  const ed = (c.mem.en0 ?? 0) - alive(c.enemy);
  const ps = Math.max(1, c.mem.ps ?? 1);
  const es = Math.max(1, c.mem.es ?? 1);
  return { pKill: ed / ps, pDie: pd / ps, eKill: pd / es, eDie: ed / es, pd, ed };
}

function rateText(c: BattleCtx) {
  const r = rates(c);
  const f = (v: number) => (v * 100).toFixed(2);
  return `교전 100병사·초당 — 아군: 처치 ${f(r.pKill)} · 전사 ${f(r.pDie)} | 적: 처치 ${f(r.eKill)} · 전사 ${f(r.eDie)} (전사 ${r.pd} : ${r.ed})`;
}

/** 기력 기록: 10초마다 양쪽 첫 부대의 기력 */
export function staminaMeter() {
  return {
    update: (c: BattleCtx) => {
      const k = Math.floor(c.time / 15);
      const log = (c.mem.log ??= [] as string[]);
      if (k > 0 && log.length < k && k <= 8) {
        const p = c.player[0];
        const e = c.enemy[0];
        log.push(`${k * 15}초 ${Math.round(p.stamina)}/${Math.round(p.stats.staminaMax)}·${Math.round(e.stamina)}/${Math.round(e.stats.staminaMax)}`);
      }
    },
    measure: (c: BattleCtx) => `기력 (아군·적): ${(c.mem.log ?? []).join(' → ')}`,
  };
}
