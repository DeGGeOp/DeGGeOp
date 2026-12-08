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
  let anvilBreak = -1;
  while (!run.result && battle.time < limit) {
    st.act(run.ctx, dt);
    if (anvilBreak < 0 && run.ctx.player.some((u) => !u.isCavalry && !u.type.ranged && u.routing)) anvilBreak = battle.time;
    battle.step(dt, cam);
    run.update(dt, battle.time);
    run.newHints.length = 0;
  }
  // 궁병 화살: 남은 비율 (궁병이 없으면 -1)
  const arch = run.ctx.player.filter((u) => u.type.ranged);
  const full = arch.reduce((a, u) => a + u.size * (u.type.ranged?.ammo ?? 0), 0);
  const ammo = full ? arch.reduce((a, u) => a + u.ammoLeft, 0) / full : -1;
  const life: number[] = run.ctx.mem.life ?? [];
  const wave2: number = run.ctx.mem.wave2At ?? -1;
  return { wave2, life: life.length ? life.reduce((a, b) => a + b, 0) / life.length : -1, chased: !!run.ctx.mem.chaseStarted, anvilBreak, arrive: run.ctx.mem.s6_arrive ?? -1, win: run.result === 'win', timeout: !run.result, time: battle.time, loss: run.lossRatio(), stars: run.stars(), ammo };
}

const args = process.argv.slice(2);
const ri = args.indexOf('--runs');
const RUNS = ri >= 0 ? Number(args[ri + 1]) : 10;
const only = args.filter((a, i) => /^ch\d$/.test(a) && args[i - 1] !== '--runs');
const onlyStrat = args.indexOf('--good') >= 0 ? true : args.indexOf('--bad') >= 0 ? false : null;

/** 평균 시각 (없는 판 제외), 없으면 '없음' */
const fmtT = (v: number[]) => {
  const ok = v.filter((x) => x >= 0);
  return ok.length ? `${(ok.reduce((a, b) => a + b, 0) / ok.length).toFixed(0)}초(${ok.length}판)` : '없음';
};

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
    const pass = st.compare ? true : st.good ? rate >= 0.8 : rate <= 0.2;
    if (!pass) ok = false;
    const avg = (f: (r: (typeof rs)[0]) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    const to = rs.filter((r) => r.timeout).length;
    console.log(
      `  ${st.compare ? '🔸' : pass ? '✅' : '❌'} [${st.compare ? '비교' : st.good ? '올바른' : '잘못된'} 전술] ${st.name}: 승률 ${Math.round(rate * 100)}% (${wins}/${RUNS})` +
        ` · 평균 ${avg((r) => r.time).toFixed(0)}초 · 아군 손실 ${Math.round(avg((r) => r.loss) * 100)}%` +
        (wins ? ` · 별 ${(rs.filter((r) => r.win).reduce((a, r) => a + r.stars, 0) / wins).toFixed(1)}` : '') +
        (rs[0].ammo >= 0 ? ` · 남은 화살 ${Math.round(avg((r) => r.ammo) * 100)}% (바닥난 판 ${rs.filter((r) => r.ammo < 0.03).length})` : '') +
        (to ? ` · 시간 초과 ${to}` : '') +
        (ch.id === 'ch5' ? ` · 적 출발→패주 평균 ${fmtT(rs.map((r) => r.life))} · 2파 출발 ${fmtT(rs.map((r) => r.wave2 ?? -1))}` : '') +
        (ch.id === 'ch7' ? ` · 적 추격 발생 ${rs.filter((r) => r.chased).length}판` : '') +
        (ch.id === 'ch6' ? ` · 첫 보병 패주 ${fmtT(rs.map((r) => r.anvilBreak))} · 기병 도착 ${fmtT(rs.map((r) => r.arrive))}` : ''),
    );
  }
}
console.log(`\n${ok ? '모든 목표 통과' : '목표 미달 있음'} (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
process.exitCode = ok ? 0 : 1;
