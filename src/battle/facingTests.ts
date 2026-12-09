/**
 * [조작] 돌진 방향 확인 — 부대가 적에게 달려들어 부딪히는 순간 병사들이 뒤를 돌아보는지 측정.
 * tests/facing-*.ts 가 이 함수로 판을 만든다 (걷기 / 달리기, 병과별).
 * 측정: 접촉 순간(첫 접촉 -0.5초 ~ +3초) 가장 가까운 적(4m 안)에게 등을 보인 병사 수,
 *       같은 구간과 전투 전체의 '등 뒤 방어 무시' 타격 수.
 */
import { MAP_BORDER_FIELD } from '../core/MapDef';
import { CONFIG, UnitTypeId } from '../core/config';
import { ignoreHooks } from '../combat/Melee';
import type { BattleCtx } from './BattleSetup';
import { defineTest, OX, OZ, TestPreset, unit } from './TestPreset';
import type { Soldier } from '../units/Soldier';

/** sim:facing --hold: 상대는 공격하지 않고 제자리 대기 (돌진 받는 쪽) */
export const facingOpts = { foeHolds: false };

const WINDOW_PRE = 0.5;
const WINDOW_POST = 3;
const NEAR = 4;

interface Mem {
  contact: number | null;
  back: Set<Soldier>;
  /** 가장 가까운 적에게서 90° 넘게 돌아선 병사 (옆을 보임) */
  side: Set<Soldier>;
  backFrames: number;
  frames: number;
  ignWin: number;
  ignAll: number;
  movWin: number;
  /** 접촉 전 기록 (첫 접촉이 정해지면 구간 안 것만 셈) */
  pending: { t: number; s: Soldier; back: boolean }[];
}

function nearestFoe(s: Soldier, foes: Soldier[]): [Soldier | null, number] {
  let best: Soldier | null = null;
  let bd = NEAR;
  for (const e of foes) {
    if (!e.alive) continue;
    const d = Math.hypot(e.position.x - s.position.x, e.position.z - s.position.z);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return [best, bd];
}

/** 가장 가까운 적 방향과 바라보는 방향 사이 각 (cos) */
export function facingCos(s: Soldier, e: Soldier) {
  const dx = e.position.x - s.position.x;
  const dz = e.position.z - s.position.z;
  const d = Math.hypot(dx, dz) || 1;
  return (dx * Math.sin(s.heading) + dz * Math.cos(s.heading)) / d;
}

/** 가장 가까운 적에게 등을 보이는지 (방어 무시 '등' 판정과 같은 각도) */
export function backTurned(s: Soldier, e: Soldier) {
  const dx = e.position.x - s.position.x;
  const dz = e.position.z - s.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const cos = (dx * Math.sin(s.heading) + dz * Math.cos(s.heading)) / d;
  return cos <= Math.cos((CONFIG.defenseIgnore.rearAngle * Math.PI) / 180);
}

export function facingMeter() {
  return {
    update: (c: BattleCtx) => {
      const m: Mem = (c.mem.facing ??= { contact: null, back: new Set(), side: new Set(), backFrames: 0, frames: 0, ignWin: 0, ignAll: 0, movWin: 0, pending: [] });
      if (!c.mem.hooked) {
        c.mem.hooked = true;
        ignoreHooks.on = (_def, kind) => {
          const inWin = m.contact !== null ? c.time <= m.contact + WINDOW_POST : true;
          if (kind === 'back') {
            m.ignAll++;
            if (inWin) m.ignWin++;
          } else if (inWin) m.movWin++;
        };
      }
      const blue = c.player.flatMap((u) => u.soldiers);
      const red = c.enemy.flatMap((u) => u.soldiers);
      if (m.contact === null) {
        for (const s of blue) {
          if (!s.alive) continue;
          const [e, d] = nearestFoe(s, red);
          if (e && d < s.reachTo(e) + 0.4) {
            m.contact = c.time;
            break;
          }
        }
      }
      if (m.contact !== null && c.time > m.contact + WINDOW_POST) return;
      for (const [own, foes] of [
        [blue, red],
        [red, blue],
      ] as const) {
        for (const s of own) {
          if (!s.alive || s.lieAmount > 0.3) continue;
          const [e] = nearestFoe(s, foes);
          if (!e) continue;
          m.frames++;
          const cos = facingCos(s, e);
          if (cos >= 0) continue;
          const back = backTurned(s, e);
          if (m.contact === null) m.pending.push({ t: c.time, s, back });
          else {
            m.side.add(s);
            if (back) {
              m.back.add(s);
              m.backFrames++;
            }
          }
        }
      }
      if (m.contact !== null && m.pending.length) {
        for (const p of m.pending)
          if (p.t >= m.contact - WINDOW_PRE) {
            m.side.add(p.s);
            if (p.back) {
              m.back.add(p.s);
              m.backFrames++;
            }
          }
        m.pending.length = 0;
      }
    },
    measure: (c: BattleCtx) => {
      const m: Mem | undefined = c.mem.facing;
      if (!m) return '';
      if (m.contact === null) return '아직 접촉 전';
      return `접촉 ${m.contact.toFixed(1)}초 · 그 순간 옆으로 돈(90°+) 병사 ${m.side.size}명 · 등 보인(120°+) 병사 ${m.back.size}명 (${(m.backFrames * 0.05).toFixed(1)}병사·초) · 등 방어 무시 접촉 구간 ${m.ignWin}회 / 전체 ${m.ignAll}회 · 이동 중 방어 무시 접촉 구간 ${m.movWin}회`;
    },
  };
}

const LABEL: Partial<Record<UnitTypeId, string>> = { sword: '검방패병', spear: '창병', pike: '파이크병', cavalry: '기병', archer: '궁병(단검)' };

/** 공격 부대 type 이 같은 병과 1부대에게 돌진 (run: 달리기). 양쪽 다 [돌격!] 때 서로를 공격 */
export function facingTest(type: UnitTypeId, run: boolean, order: number, foe: UnitTypeId = type): TestPreset {
  const meter = facingMeter();
  return defineTest({
    id: `facing-${type}-${run ? 'run' : 'walk'}`,
    category: 'control',
    order,
    title: `${LABEL[type]} 돌진 방향 확인 (${run ? '달리기' : '걷기'})`,
    desc: `${LABEL[type]} 1부대 vs ${LABEL[foe]} 1부대, [돌격!] = 서로 공격 명령${run ? ' + 달리기' : ''}. 디버그: 파란 선 = 바라보는 방향, 초록 = 이동 방향, 빨강 = 목표 위치, 글자 = 상태. 측정: 부딪히는 순간 등 보인 병사 수, 등 방어 무시 피해 수`,
    map: MAP_BORDER_FIELD,
    camera: { x: OX, z: OZ + 12, distance: 19, yaw: -Math.PI / 2 - 0.5 },
    player: [unit(type, OX, OZ - 6, 0)],
    enemy: [unit(foe, OX, OZ + 30, Math.PI)],
    debug: ['facing'],
    charge: (c) => {
      const a = c.player[0];
      const b = c.enemy[0];
      a.orderAttack(b);
      if (!facingOpts.foeHolds) b.orderAttack(a);
      if (run) {
        a.setRunning(true);
        b.setRunning(true);
      }
      // 궁병은 화살 없이 단검으로 돌진
      for (const u of [a, b]) if (u.type.ranged) for (const s of u.soldiers) s.ammo = 0;
    },
    update: meter.update,
    measure: meter.measure,
    simLimit: 40,
  });
}
