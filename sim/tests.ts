/**
 * 테스트 프리셋 자동 실행 (브라우저 없이): npm run sim:tests [-- --runs 3] [-- 아이디 일부]
 * tests/*.ts 를 모두 돌려 양측 손실·소요 시간·측정값을 보고하고, 프리셋에 expect 가 있으면 판정한다.
 * 전투는 1초에 [돌격!] 을 누른 것과 같다.
 */
import { BattleRunner } from '../src/battle/BattleRunner';
import { headcount } from '../src/battle/BattleSetup';
import { TEST_CATEGORIES, TestOutcome } from '../src/battle/TestPreset';
import { TESTS } from '../src/battle/tests';
import { simulate } from './harness';

const args = process.argv.slice(2);
const ri = args.indexOf('--runs');
const RUNS = ri >= 0 ? Number(args[ri + 1]) : 3;
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--runs');

let ok = true;
const t0 = Date.now();
let cat = '';
for (const t of TESTS) {
  if (only.length && !only.some((o) => t.id.includes(o))) continue;
  if (t.category !== cat) {
    cat = t.category;
    console.log(`\n[${TEST_CATEGORIES.find((c) => c.id === cat)?.label}]`);
  }
  const outs: TestOutcome[] = [];
  for (let i = 0; i < RUNS; i++) {
    const { run, time } = simulate(t, (add) => new BattleRunner(t, add), {
      limit: t.simLimit ?? 120,
      act: (c, _dt, r) => {
        if (c.time >= 1 && !r.charged) r.charge();
      },
    });
    outs.push({
      result: run.result,
      time,
      blueLoss: 1 - headcount(run.ctx.player) / Math.max(1, run.start0.blue),
      redLoss: 1 - headcount(run.ctx.enemy) / Math.max(1, run.start0.red),
      measure: run.measure(),
      ctx: run.ctx,
    });
  }
  const fails = t.expect ? outs.map((o) => t.expect!(o)).filter((x): x is string => !!x) : [];
  const wr = outs.filter((o) => o.result === 'win').length / outs.length;
  if (t.winRate && (wr < t.winRate[0] || wr > t.winRate[1])) fails.push(`아군 승률 ${Math.round(wr * 100)}% (목표 ${t.winRate.map((v) => Math.round(v * 100)).join('~')}%)`);
  if (fails.length) ok = false;
  const avg = (f: (o: TestOutcome) => number) => outs.reduce((a, o) => a + f(o), 0) / outs.length;
  const res = (o: TestOutcome) => (o.result === 'win' ? '승' : o.result === 'lose' ? '패' : '끝까지');
  const mark = !t.expect && !t.winRate ? '🔸' : fails.length ? '❌' : '✅';
  console.log(
    `  ${mark} ${t.title} — 아군 손실 ${Math.round(avg((o) => o.blueLoss) * 100)}% · 적 손실 ${Math.round(avg((o) => o.redLoss) * 100)}% · 평균 ${avg((o) => o.time).toFixed(0)}초 · 결과 ${outs.map(res).join('/')}` + (outs.length > 1 ? ` · 아군 승률 ${Math.round(wr * 100)}%` : ''),
  );
  for (const o of outs.slice(0, 5)) if (o.measure) console.log(`       ${o.measure}`);
  if (fails.length) console.log(`       문제: ${[...new Set(fails)].join(', ')} (${t.winRate ? '승률 판정' : `${fails.length}/${RUNS}판`})`);
}
console.log(`\n${ok ? '판정 있는 테스트 모두 통과' : '문제 있는 테스트 있음'} (🔸 = 판정 없이 결과만, ${((Date.now() - t0) / 1000).toFixed(0)}초)`);
process.exitCode = ok ? 0 : 1;
