/**
 * 캠페인 스테이지 밸런스 (브라우저 없이): npm run sim:campaign [-- --runs 20] [-- 스테이지 번호]
 * 스테이지마다 기본 편성(simArmy)으로 여러 번 싸워 승률·평균 전투 시간·아군 손실을 보고.
 *  - 1·2스테이지: 아군도 AI(보통)가 지휘
 *  - 3스테이지: 아군 보병이 다리 출구 앞에 한 줄로 서서 건너오는 적을 맞받아 침 (기본 플레이)
 */
import { BattleRunner } from '../src/battle/BattleRunner';
import { BattleCtx, dist, down, headcount, nearestUnit } from '../src/battle/BattleSetup';
import { STAGES, stageSetup } from '../src/campaign/stages';
import { CREEK_BRIDGE } from '../src/campaign/stages/maps';
import { formationFromCenter } from '../src/units/Formation';
import { simulate } from './harness';

const args = process.argv.slice(2);
const ri = args.indexOf('--runs');
const RUNS = ri >= 0 ? Number(args[ri + 1]) : 10;
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--runs').map(Number);

/** 3스테이지 기본 플레이: 출구 앞 반원에 보병을 세우고, 가까이 온 적을 공격 */
function holdExit(c: BattleCtx) {
  const m = c.mem;
  const exitZ = CREEK_BRIDGE.z - CREEK_BRIDGE.length / 2;
  const inf = c.player.filter((u) => !u.type.ranged);
  if (!m.placed) {
    m.placed = true;
    const n = inf.length;
    inf.forEach((u, i) => {
      const x = (i - (n - 1) / 2) * 13;
      u.orderHold(formationFromCenter(x, exitZ - 7 - Math.abs(x) * 0.25, 0, u.baseCols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
    });
  }
  m.t = (m.t ?? 0) + 1;
  if (m.t % 10) return;
  for (const u of c.player) {
    if (down(u)) continue;
    const e = nearestUnit(c.enemy, u.center);
    if (e && dist(e.center, u.center) < 14 && u.attackTarget !== e) u.orderAttack(e);
  }
}

let ok = true;
for (const st of STAGES) {
  if (only.length && !only.includes(st.id)) continue;
  const army = st.simArmy.map((a, i) => ({ uid: i + 1, type: a.type, size: a.size, xp: a.xp ?? 0 }));
  const outs: { win: boolean; time: number; loss: number; enemyLoss: number }[] = [];
  for (let k = 0; k < RUNS; k++) {
    const setup = stageSetup(st, army, null);
    if (setup.ai) setup.ai = { ...setup.ai, player: true };
    const { run, time } = simulate(setup, (add) => new BattleRunner(setup, add), {
      limit: setup.simLimit ?? 300,
      act: st.id === 3 ? (c) => holdExit(c) : undefined,
    });
    outs.push({
      win: run.result === 'win',
      time,
      loss: 1 - headcount(run.ctx.player) / Math.max(1, run.start0.blue),
      enemyLoss: 1 - headcount(run.ctx.enemy) / Math.max(1, run.start0.red),
    });
  }
  const avg = (f: (o: (typeof outs)[number]) => number) => outs.reduce((a, o) => a + f(o), 0) / outs.length;
  const wr = avg((o) => (o.win ? 1 : 0));
  const t = avg((o) => o.time);
  const army0 = st.simArmy.map((a) => `${a.type} ${a.size}`).join(', ');
  console.log(
    `${st.id}. ${st.title} [${army0}] — 승률 ${Math.round(wr * 100)}% · 평균 ${Math.floor(t / 60)}분 ${Math.round(t % 60)}초 · 아군 손실 ${Math.round(avg((o) => o.loss) * 100)}% · 적 손실 ${Math.round(avg((o) => o.enemyLoss) * 100)}% · ${outs.map((o) => (o.win ? '승' : '패')).join('')}`,
  );
  if (!wr) ok = false;
}
process.exitCode = ok ? 0 : 1;
