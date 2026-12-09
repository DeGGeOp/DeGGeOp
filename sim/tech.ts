/**
 * 테크 수치 조정용 (브라우저 없이): npm run sim:tech [-- --runs 20]
 * '테크 비교' 테스트(검방패병 30 vs 30, 아군만 공격력·방어력 최대)를 단계당 수치·규칙을 바꿔 가며 돌려 승률을 보고한다.
 * 목표: 테크 최대 쪽 승률 약 80~90%.
 */
import { BattleRunner } from '../src/battle/BattleRunner';
import { headcount } from '../src/battle/BattleSetup';
import { TESTS } from '../src/battle/tests';
import { STAT_RULES } from '../src/tech/StatModifier';
import { TECH } from '../src/tech/TechTree';
import { simulate } from './harness';

const args = process.argv.slice(2);
const ri = args.indexOf('--runs');
const RUNS = ri >= 0 ? Number(args[ri + 1]) : 20;
const t = TESTS.find((x) => x.id === 'tech-compare')!;
const nodes = TECH.nodes.filter((n) => n.page === 'infantry' && (n.stat === 'attack' || n.stat === 'defense'));
const orig = nodes.map((n) => ({ ...n.effects }));

function run(label: string, perLevel: number | null, toDamage: number) {
  nodes.forEach((n, i) => {
    n.effects = perLevel === null ? { ...orig[i] } : { [n.stat!]: perLevel };
  });
  STAT_RULES.attackToDamage = toDamage;
  let wins = 0;
  let bl = 0;
  let rl = 0;
  let time = 0;
  for (let i = 0; i < RUNS; i++) {
    const { run: r, time: tm } = simulate(t, (add) => new BattleRunner(t, add), {
      limit: t.simLimit ?? 240,
      act: (c, _dt, rr) => {
        if (c.time >= 1 && !rr.charged) rr.charge();
      },
    });
    if (r.result === 'win') wins++;
    bl += 1 - headcount(r.ctx.player) / r.start0.blue;
    rl += 1 - headcount(r.ctx.enemy) / r.start0.red;
    time += tm;
  }
  const rate = wins / RUNS;
  console.log(
    `  ${rate >= 0.8 && rate <= 0.9 ? '✅' : rate > 0.9 ? '⬆' : '⬇'} ${label}: 테크 쪽 승률 ${Math.round(rate * 100)}% (${wins}/${RUNS}) · 손실 테크 ${Math.round((bl / RUNS) * 100)}% / 기본 ${Math.round((rl / RUNS) * 100)}% · 평균 ${(time / RUNS).toFixed(0)}초`,
  );
}

console.log(`테크 비교 (검방패병 30 vs 30, 공격력·방어력 5단계) — ${RUNS}판씩`);
run('대조군: 테크 없음', 0, 1);
for (const p of [0.01, 0.02, 0.03, 0.04]) run(`단계당 +${Math.round(p * 100)}% (최대 +${Math.round(p * 500)}%), 공격력 → 명중+피해`, p, 1);
for (const p of [0.02, 0.03, 0.04]) run(`단계당 +${Math.round(p * 100)}% (최대 +${Math.round(p * 500)}%), 공격력 → 명중만`, p, 0);
run('현재 데이터 (data/techtree.json)', null, 1);
