/**
 * 커스텀 배틀 AI 난이도 확인 (브라우저 없이): npm run sim:ai [-- --runs 4]
 * 같은 군대끼리 '보통' 아군 AI 와 난이도별 적 AI 를 싸움 붙여 적 승률을 본다.
 */
import { BattleRunner } from '../src/battle/BattleRunner';
import { AiDifficulty } from '../src/battle/BattleSetup';
import { customSetup, defaultCustom } from '../src/battle/custom';
import { EnemyAI } from '../src/ai/EnemyAI';
import { simulate } from './harness';

const args = process.argv.slice(2);
const ri = args.indexOf('--runs');
const RUNS = ri >= 0 ? Number(args[ri + 1]) : 4;

for (const diff of ['easy', 'normal', 'hard'] as AiDifficulty[]) {
  let red = 0;
  let time = 0;
  for (let i = 0; i < RUNS; i++) {
    const cfg = { ...defaultCustom(), difficulty: diff, timeLimit: 10 as const };
    const setup = customSetup(cfg);
    let blueAI: EnemyAI | null = null;
    const { run, time: t } = simulate(setup, (add) => new BattleRunner(setup, add), {
      limit: 700,
      act: (c, dt) => {
        // 아군은 '보통' AI 가 지휘
        blueAI ??= new EnemyAI('blue', () => [...c.player, ...c.enemy], 35, 'normal');
        blueAI.update(dt);
      },
    });
    if (run.result === 'lose') red++;
    time += t;
  }
  console.log(`적 AI ${diff}: 적 승률 ${Math.round((red / RUNS) * 100)}% (${red}/${RUNS}) · 평균 ${(time / RUNS).toFixed(0)}초 (아군 = 보통 AI)`);
}
