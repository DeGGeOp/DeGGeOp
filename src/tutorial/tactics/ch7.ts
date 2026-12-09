/**
 * 제7장 · 거짓 후퇴
 * 가파른 언덕 위에 적 검방패병 30×4 + 창병 30×1 (정면으로 치면 지는 규모). 아군 쪽으로 완만한 평지,
 * 양옆 숲에 아군 기병 20×2 가 숨어 있음 (숲 은폐).
 * 적 AI: 언덕에서 버티며 올라오는 부대만 맞받아침. 맞붙었던 상대가 등을 돌려 물러나면 패주로 착각해
 * 달려서 언덕을 내려와 쫓음 — 병사마다 가장 가까운 아군을 쫓느라 대열이 흩어짐(받는 피해·사기 하락 증가),
 * '이동 중'이라 방어를 못 하고 스태미나도 빠짐. 너무 일찍(맞붙기 전) 물러나거나 60m 넘게 멀어지면
 * 추격을 포기하고 언덕으로 돌아감. 아군이 돌아서 맞서면 멈춰 싸우지만 대열 정비에 시간이 걸림.
 * 이 장의 배율은 이 파일에만 있고 일반 게임 CONFIG 는 그대로.
 */
import type { Unit } from '../../units/Unit';
import { fieldMap } from './maps';
import { dist, down, inMelee, nearestUnit, TacCtx, TacticsChapter } from './types';

/** 밸런스 조정은 여기서 */
/** 언덕 (x, z, 반경, 높이) — 2장처럼 가파름 */
const HILL: [number, number, number, number] = [0, 72, 40, 13];
/** 적 자리 (언덕 앞 어깨) */
const POSTS: [number, number][] = [
  [-30, 62],
  [-15, 60],
  [0, 59],
  [15, 60],
  [30, 62],
];
/** 아군이 적 자리에서 이 거리 안에 오면 맞받아침 (m) */
const COUNTER_RANGE = 24;
/** 맞받아친 적은 자리에서 이 이상 쫓아 내려가지 않음 (추격 상태가 아니면, m) */
const LEASH = 30;
/** 이 시간 이상 맞붙어 싸운 뒤 상대가 물러나야 '패주'로 착각 (초) */
const CONTACT_MIN = 2.5;
/** 추격 중 가장 가까운 아군이 이보다 멀면 포기하고 언덕으로 (m) */
const GIVE_UP = 60;
/** 추격으로 흩어진 대열: 받는 피해·사기 하락 배율 */
const CHASE_TAKEN = 2.2;
const CHASE_MORALE = 2.5;
/** 추격하다 맞붙은 뒤 대열을 다시 정비하기까지 (초) — 그동안 위 배율 유지 */
const REFORM = 25;
/** 후퇴 지점 (아군 평지 가운데) */
const MARKER = { x: 0, z: -18, r: 12 };
/** 이 장 근접 피해·사기 하락 속도 (약 3분 판) — 이 장 부대에만 */
const MELEE_PACE = 0.2;
const MORALE_PACE = 0.25;
/** 언덕 자리를 지키는 적(대기·맞받아침)이 받는 피해·사기 하락 배율 — 진형을 갖춘 고지 */
const HILL_GUARD = 0.75;
/** 패주한 적이 사라지는 시간 (초) */
const FLEE_GONE = 5;

type EState = 'hold' | 'counter' | 'chase' | 'fight' | 'return';

const swords = (c: TacCtx) => c.player.filter((u) => !u.isCavalry);
const cavalry = (c: TacCtx) => c.player.filter((u) => u.isCavalry);
/** 적이 볼 수 있는(숲에 숨지 않은) 싸울 수 있는 아군 */
const visible = (c: TacCtx) => c.player.filter((u) => !down(u) && !u.hidden);

function setPace(e: Unit, mode: 'hill' | 'chase' | 'plain') {
  const k = mode === 'hill' ? HILL_GUARD : 1;
  e.hitTakenMul = MELEE_PACE * (mode === 'chase' ? CHASE_TAKEN : k);
  e.moraleLossMul = MORALE_PACE * (mode === 'chase' ? CHASE_MORALE : k);
}

function enemyAI(c: TacCtx, dt: number) {
  const m = c.mem;
  if (!m.init) {
    m.init = true;
    m.st = new Map<Unit, EState>();
    m.contact = new Map<Unit, number>();
    m.reform = new Map<Unit, number>();
    m.foeD = new Map<Unit, number>();
    m.routT = new Map<Unit, number>();
    for (const e of c.enemy) {
      e.rallies = 99;
      setPace(e, 'hill');
    }
    for (const u of c.player) {
      u.hitTakenMul = MELEE_PACE;
      u.moraleLossMul = MORALE_PACE;
    }
  }
  const st: Map<Unit, EState> = m.st;

  for (const e of c.enemy) {
    if (!e.alive || !e.routing) continue;
    const t = (m.routT.get(e) ?? 0) + dt;
    m.routT.set(e, t);
    if (t > FLEE_GONE) for (const s of e.soldiers) if (s.alive) s.leave();
  }
  // 맞붙어 있던 시간 누적 (언덕 위에서)
  for (const e of c.enemy) if (!down(e) && inMelee(e)) m.contact.set(e, (m.contact.get(e) ?? 0) + dt);

  m.tick = (m.tick ?? 0) - dt;
  if (m.tick > 0) return;
  m.tick = 0.25;
  const vis = visible(c);
  c.enemy.forEach((e, i) => {
    if (down(e)) return;
    const post = { x: POSTS[i][0], z: POSTS[i][1] };
    const s = st.get(e) ?? 'hold';
    const near = nearestUnit(vis, e.center);
    const nd = near ? dist(near.center, e.center) : Infinity;

    if (s === 'hold') {
      const climber = nearestUnit(vis, post);
      if (climber && dist(climber.center, post) < COUNTER_RANGE) {
        st.set(e, 'counter');
        e.orderAttack(climber);
      }
      return;
    }
    if (s === 'counter') {
      const foe = e.attackTarget && !down(e.attackTarget) ? e.attackTarget : null;
      const prev = m.foeD.get(e) ?? Infinity;
      const fd = foe ? dist(foe.center, e.center) : Infinity;
      m.foeD.set(e, fd);
      // 상대가 등을 돌려 멀어짐 (맞붙지 않은 채 거리가 벌어짐)
      const withdrawing = foe && !inMelee(e) && !inMelee(foe) && fd > 7 && fd > prev + 0.2;
      if (withdrawing) {
        if ((m.contact.get(e) ?? 0) >= CONTACT_MIN) {
          // 패주로 착각 → 달려서 추격 (대열이 흩어짐)
          st.set(e, 'chase');
          m.chaseStarted = true;
          setPace(e, 'chase');
          e.setRunning(true);
          e.orderAttack(near ?? foe);
        } else {
          m.tooEarly = true;
          st.set(e, 'return');
          e.orderMove(post.x, post.z);
        }
        return;
      }
      // 언덕 아래로는 멀리 쫓지 않음
      if (!foe || (!inMelee(e) && dist(e.center, post) > LEASH)) {
        if (near && dist(near.center, post) < COUNTER_RANGE) e.orderAttack(near);
        else {
          st.set(e, 'return');
          e.orderMove(post.x, post.z);
        }
      }
      return;
    }
    if (s === 'chase' || s === 'fight') {
      if (!near || nd > GIVE_UP) {
        if (s === 'chase') m.tooFar = true;
        st.set(e, 'return');
        e.setRunning(false);
        setPace(e, 'hill');
        e.orderMove(post.x, post.z);
        return;
      }
      // 물러나는 아군의 등을 따라잡아 친 건 '재교전'이 아님 — 후퇴 지점 근처에서 맞붙어야 함
      if (s === 'chase' && inMelee(e) && dist(e.center, MARKER) < MARKER.r + 25) {
        // 아군이 돌아서 맞섬 → 멈춰 싸우지만 대열 정비에 시간이 걸림
        st.set(e, 'fight');
        e.setRunning(false);
        m.reform.set(e, c.time + REFORM);
        m.reengaged = true;
      }
      if (s === 'fight' && c.time > (m.reform.get(e) ?? 0)) setPace(e, 'plain');
      // 병사마다 가장 가까운 아군을 쫓음 → 부대 단위로는 가장 가까운 아군으로 계속 바꿈
      const cur = e.attackTarget && !down(e.attackTarget) ? e.attackTarget : null;
      if (!cur || (!inMelee(e) && cur !== near)) e.orderAttack(near);
      return;
    }
    if (s === 'return') {
      if (dist(e.center, post) < 5) {
        st.set(e, 'hold');
        m.contact.set(e, 0);
      } else if (e.order !== 'move') e.orderMove(post.x, post.z);
      // 돌아가는 길에 덤비면 맞받아침
      const climber = nearestUnit(vis, post);
      if (climber && dist(climber.center, post) < COUNTER_RANGE && dist(climber.center, e.center) < 12) {
        st.set(e, 'counter');
        e.orderAttack(climber);
      }
    }
  });
}

export const CH7: TacticsChapter = {
  id: 'ch7',
  num: 7,
  title: '거짓 후퇴',
  desc: '언덕 위의 적은 공격하기 어렵습니다.\n도망치는 척해서 적을 언덕에서 끌어내리고,\n쫓아오느라 흐트러진 적을 되돌아서 치세요.',
  lesson: '거짓 후퇴로 적을 끌어내려 흐트러진 대열 치기',
  goal: '적 5부대를 모두 무찌르세요 (검방패병 3부대가 모두 패주하면 패배)',
  loseHint: '잠깐 맞붙은 뒤 [대기]로 표시된 지점까지 물러나고, 돌아서서 맞선 뒤 숲 속 기병으로 덮치세요.',
  map: fieldMap('언덕 아래 들판', 17, {
    hills: [HILL],
    flatRadius: 150,
    relief: 0.12,
    forests: [
      { x: -46, z: -14, rx: 13, rz: 15 },
      { x: 46, z: -14, rx: 13, rz: 15 },
    ],
  }),
  camera: { x: 0, z: 14, distance: 105, yaw: Math.PI + 0.3 },
  player: [
    { type: 'sword', size: 30, x: -20, z: 8, facing: 0, label: '' },
    { type: 'sword', size: 30, x: 0, z: 8, facing: 0, label: '검방패병 30 × 3' },
    { type: 'sword', size: 30, x: 20, z: 8, facing: 0, label: '' },
    { type: 'cavalry', size: 20, x: -46, z: -14, facing: 0.6, label: '기병 (숲 매복)' },
    { type: 'cavalry', size: 20, x: 46, z: -14, facing: -0.6, label: '기병 (숲 매복)' },
  ],
  enemy: POSTS.map(([x, z], i) => ({
    type: i === 2 ? ('spear' as const) : ('sword' as const),
    size: 30,
    x,
    z,
    facing: Math.PI,
    label: i === 1 ? '검방패병 30 × 4' : i === 2 ? '창병 30' : '',
  })),
  diagram: {
    view: [-75, -38, 75, 95],
    arrows: [
      { from: [0, 14], to: [0, 46], team: 'blue' },
      { from: [0, 40], to: [0, -12], team: 'blue', dashed: true },
      { from: [0, 56], to: [0, -2], team: 'red', dashed: true },
      { from: [-44, -8], to: [-14, 2], team: 'blue', dashed: true },
      { from: [44, -8], to: [14, 2], team: 'blue', dashed: true },
    ],
  },
  hints: [
    {
      id: 'start',
      text: '언덕 위의 적을 정면으로 공격하면 집니다.\n잠깐 싸우는 척하다가 물러나서 적을 끌어내리세요.',
      when: (c) => c.time > 0.3,
      duration: 9,
    },
    {
      id: 'retreat',
      text: '지금 후퇴하세요!\n[대기]로 표시된 지점까지 물러나세요.',
      when: (c) => {
        const ok = c.enemy.some((e) => (c.mem.contact?.get(e) ?? 0) >= 3);
        if (ok) c.mem.showMarker = true;
        return ok;
      },
      duration: 8,
      arrow: () => ({ x: MARKER.x, z: MARKER.z }),
    },
    {
      id: 'early',
      text: '적과 먼저 맞붙어야 패주로 착각합니다.',
      when: (c) => !!c.mem.tooEarly && !c.mem.chaseStarted,
      duration: 7,
    },
    {
      id: 'chase',
      text: '적이 언덕을 내려옵니다.\n진형이 흐트러지고 있어요!',
      when: (c) => !!c.mem.chaseStarted,
      duration: 6,
    },
    {
      id: 'turn',
      text: '돌아서세요!\n[대기]로 적을 바라보는 진형을 짜세요.',
      when: (c) => !!c.mem.chaseStarted && swords(c).filter((u) => !down(u) && dist(u.center, MARKER) < MARKER.r + 8).length >= 2,
      duration: 7,
    },
    {
      id: 'ambush',
      text: '숲 속 기병으로 흩어진 적을 덮치세요!',
      when: (c) => !!c.mem.reengaged,
      duration: 8,
      arrow: (c) => {
        const e = c.enemy.find((u) => !down(u) && c.mem.st?.get(u) === 'fight');
        return e ? { x: e.center.x, z: e.center.z } : null;
      },
    },
    {
      id: 'far',
      text: '너무 멀어요!\n적이 추격을 포기하고 있습니다.',
      when: (c) => !!c.mem.tooFar,
      duration: 7,
    },
  ],
  update: enemyAI,
  lost: (c) => swords(c).every(down),
  marker: (c) => (c.mem.showMarker && !c.mem.reengaged ? { ...MARKER, label: '후퇴 지점' } : null),
  simLimit: 600,
};

/** 시뮬레이션용 */
export const CH7_GEOM = { MARKER, POSTS, cavalry, swords };
