/**
 * 3. 개울 다리 — 농민 창병 3, 농민 낫병 2 가 2부대씩 시차를 두고 다리를 건너 진격.
 * 다리 출구를 막고 싸우면 적은 한 번에 몇 명씩만 덤빔 (전술 교본 '화력 집중' 맵의 축소판: 개울 폭 9m, 다리 폭 4.5m).
 */
import { bridgeLocal, bridges } from '../../core/Terrain';
import type { BattleCtx } from '../../battle/BattleSetup';
import { dist, down, inMelee, nearestUnit } from '../../battle/BattleSetup';
import type { Unit } from '../../units/Unit';
import type { CampaignStage } from './types';
import { CREEK_BRIDGE, MAP_CREEK } from './maps';

/** 1파 출발 시각 (초) — 그동안 배치·대기 */
const FIRST_GO = 20;
/** 다음 파도: 앞 파도 선두가 맞붙고 WAVE_DELAY 초 뒤, 또는 앞 파도 시간 WAVE_MAX 초가 지나면 */
const WAVE_DELAY = 25;
const WAVE_MAX = 55;
/** 파도 구성 (적 부대 번호) */
const WAVES = [
  [0, 1],
  [2, 3],
  [4],
];
const EXIT_Z = CREEK_BRIDGE.z - CREEK_BRIDGE.length / 2;
const COLUMN_COLS = 3;

/** 출구 앞을 막고 있는 아군 부대 */
function blockers(c: BattleCtx) {
  return c.player.filter((u) => !down(u) && !u.type.ranged && dist(u.center, { x: CREEK_BRIDGE.x, z: EXIT_Z }) < 16);
}

export function onCreekBridge(u: Unit) {
  const b = bridges()[0];
  if (!b) return false;
  const l = bridgeLocal(b, u.center.x, u.center.z);
  return Math.abs(l.lx) < b.hw + 3 && Math.abs(l.lz) < b.hl + 5;
}

function enemyScript(c: BattleCtx, dt: number) {
  const m = c.mem;
  if (!m.init) {
    m.init = true;
    m.state = new Map<Unit, 'wait' | 'cross' | 'fight'>();
    m.wave = 0;
    m.waveAt = [] as number[];
    m.contact = [] as (number | undefined)[];
  }
  const state: Map<Unit, 'wait' | 'cross' | 'fight'> = m.state;
  const live = c.player.filter((u) => !down(u));
  if (!live.length) return;

  // 파도 출발
  const launch = (w: number) => {
    m.waveAt[w] = c.time;
    WAVES[w].forEach((k, j) => {
      const e = c.enemy[k];
      if (!e || down(e)) return;
      state.set(e, 'cross');
      // 같은 파도 두 부대는 종대로 연달아 (뒤 부대는 조금 늦게 다리 입구로)
      setTimeout0(m, c.time + j * 4, () => {
        if (down(e)) return;
        e.orderMove(CREEK_BRIDGE.x, EXIT_Z - 10, COLUMN_COLS);
      });
    });
  };
  runTimers(m, c.time);
  if (m.wave === 0 && c.time >= FIRST_GO) launch(m.wave++);
  const w = m.wave - 1;
  if (w >= 0 && m.wave < WAVES.length) {
    const cur = WAVES[w].map((k) => c.enemy[k]).filter(Boolean);
    if (m.contact[w] === undefined && cur.some((e) => inMelee(e))) m.contact[w] = c.time;
    const due = (m.contact[w] !== undefined && c.time - m.contact[w] >= WAVE_DELAY) || c.time - m.waveAt[w] >= WAVE_MAX || cur.every(down);
    if (due) launch(m.wave++);
  }

  m.tick = (m.tick ?? 0) - dt;
  if (m.tick > 0) return;
  m.tick = 0.5;
  const block = blockers(c);
  for (const e of c.enemy) {
    if (down(e)) continue;
    const st = state.get(e) ?? 'wait';
    if (st === 'cross') {
      if (e.center.z < EXIT_Z + 1 || inMelee(e)) state.set(e, 'fight');
      continue;
    }
    if (st === 'fight') {
      // 출구가 막혀 있으면 막는 부대와, 뚫렸으면 가장 가까운 아군과 싸움
      const near = nearestUnit(block.length ? block : live, e.center) ?? nearestUnit(live, e.center);
      if (!near) continue;
      const cur = e.attackTarget && !down(e.attackTarget) ? e.attackTarget : null;
      if (!cur || (!inMelee(e) && cur !== near)) e.orderAttack(near);
    }
  }
}

/** 간단한 예약 실행 (BattleCtx.mem 에 저장) */
function setTimeout0(m: Record<string, any>, at: number, fn: () => void) {
  (m.timers ??= [] as { at: number; fn: () => void }[]).push({ at, fn });
}
function runTimers(m: Record<string, any>, now: number) {
  const ts: { at: number; fn: () => void }[] = m.timers ?? [];
  for (let i = ts.length - 1; i >= 0; i--) {
    if (ts[i].at <= now) {
      const t = ts.splice(i, 1)[0];
      t.fn();
    }
  }
}

export const STAGE3: CampaignStage = {
  id: 3,
  title: '개울 다리',
  story: ['반란군이 개울 다리를 건너 성읍을 노린다.', '다리를 막아라.'],
  goal: '다리를 건너오는 농민군 5부대를 모두 무찌르세요',
  hint: '다리 출구를 막으면 적은 한 번에 몇 명씩만 싸울 수 있습니다.',
  epilogue: ['성읍을 지켜 낸 정규군.', '성주가 활 잘 쏘는 사냥꾼들을 보내왔다.'],
  reward: { gold: 900, unlock: ['archer'] },
  recruit: true,
  maxUnits: 5,
  node: { x: 700, y: 300 },
  battle: {
    id: 'campaign-3',
    title: '개울 다리',
    map: MAP_CREEK,
    camera: { x: 0, z: -22, distance: 70, yaw: Math.PI },
    // 적 쪽 강둑에 집결 (이 순서로 파도: 창·창 / 낫·창 / 낫)
    enemy: [
      { type: 'peasantSpear', size: 25, x: -14, z: 36, facing: Math.PI },
      { type: 'peasantSpear', size: 25, x: 14, z: 36, facing: Math.PI },
      { type: 'peasantScythe', size: 25, x: -20, z: 56, facing: Math.PI },
      { type: 'peasantSpear', size: 25, x: 20, z: 56, facing: Math.PI },
      { type: 'peasantScythe', size: 25, x: 0, z: 74, facing: Math.PI },
    ],
    deploy: { zone: { x0: -40, x1: 40, z0: -55, z1: -12 } },
    update: enemyScript,
    measure: (c) => `파도 ${c.mem.wave ?? 0}/${WAVES.length} 출발`,
    simLimit: 420,
  },
  // 생존 창병·검방패병 + 보상 800 으로 검방패병 1부대 더
  simArmy: [
    { type: 'spear', size: 27, xp: 14 },
    { type: 'sword', size: 27, xp: 12 },
    { type: 'sword', size: 30 },
  ],
};
