/**
 * 전술 교본 밸런스 자동 검증 (브라우저 없이): npm run sim:tactics [-- --runs 10] [-- ch2]
 * 장마다 '올바른 전술'과 '잘못된 전술'을 스크립트로 둬서 N판씩 돌리고 승률을 보고한다.
 * 목표: 올바른 전술 승률 80% 이상, 잘못된 전술 20% 이하.
 */
import * as THREE from 'three';
import { Battle } from '../src/core/Battle';
import { generateTerrain } from '../src/core/Terrain';
import { TACTICS } from '../src/tutorial/tactics';
import { TacticsRunner } from '../src/tutorial/tactics/Runner';
import type { TacticsChapter } from '../src/tutorial/tactics/types';
import { STRATS, Strategy } from './strats';

function runOnce(ch: TacticsChapter, st: Strategy) {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 2000, 0);
  const battle = new Battle(scene);
  const run = new TacticsRunner(ch, (team, type, x, z, facing, size) => battle.addUnit(team, type, x, z, facing, size));
  const dt = 0.05;
  const limit = ch.simLimit ?? 600;
  while (!run.result && battle.time < limit) {
    st.act(run.ctx, dt);
    battle.step(dt, cam);
    run.update(dt, battle.time);
    run.newHints.length = 0;
  }
  return { win: run.result === 'win', timeout: !run.result, time: battle.time, loss: run.lossRatio(), stars: run.stars() };
}

const args = process.argv.slice(2);
const ri = args.indexOf('--runs');
const RUNS = ri >= 0 ? Number(args[ri + 1]) : 10;
const only = args.filter((a, i) => /^ch\d$/.test(a) && args[i - 1] !== '--runs');
const onlyStrat = args.indexOf('--good') >= 0 ? true : args.indexOf('--bad') >= 0 ? false : null;

let ok = true;
const t0 = Date.now();
for (const e of TACTICS) {
  const ch = e.chapter;
  if (!ch || (only.length && !only.includes(ch.id))) continue;
  generateTerrain(ch.map);
  console.log(`\n제${ch.num}장 · ${ch.title}`);
  for (const st of STRATS[ch.id] ?? []) {
    if (onlyStrat !== null && st.good !== onlyStrat) continue;
    const rs = Array.from({ length: RUNS }, () => runOnce(ch, st));
    const wins = rs.filter((r) => r.win).length;
    const rate = wins / RUNS;
    const pass = st.good ? rate >= 0.8 : rate <= 0.2;
    if (!pass) ok = false;
    const avg = (f: (r: (typeof rs)[0]) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    const to = rs.filter((r) => r.timeout).length;
    console.log(
      `  ${pass ? '✅' : '❌'} [${st.good ? '올바른' : '잘못된'} 전술] ${st.name}: 승률 ${Math.round(rate * 100)}% (${wins}/${RUNS})` +
        ` · 평균 ${avg((r) => r.time).toFixed(0)}초 · 아군 손실 ${Math.round(avg((r) => r.loss) * 100)}%` +
        (wins ? ` · 별 ${(rs.filter((r) => r.win).reduce((a, r) => a + r.stars, 0) / wins).toFixed(1)}` : '') +
        (to ? ` · 시간 초과 ${to}` : ''),
    );
  }
}
console.log(`\n${ok ? '모든 목표 통과' : '목표 미달 있음'} (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
process.exitCode = ok ? 0 : 1;
