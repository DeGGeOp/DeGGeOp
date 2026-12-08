/**
 * 돌진 방향 진단 로그 (브라우저 없이): npm run sim:facing [-- 아이디 일부]
 * tests/facing-*.ts 를 한 판씩 돌려 첫 접촉 직전 1초 ~ 직후 1초 동안
 * 몇몇 병사(앞줄·뒷줄)의 상태·목표·속도 방향·바라보는 방향을 프레임 단위로 출력하고,
 * 등을 보인 순간마다 그때의 상태를 집계한다. --hold: 상대는 대기(돌진을 받음), --runs N, --log: 프레임 로그
 */
import { CONFIG } from '../src/core/config';
import { BattleRunner } from '../src/battle/BattleRunner';
import { backTurned, facingOpts } from '../src/battle/facingTests';
import { TESTS } from '../src/battle/tests';
import type { Soldier } from '../src/units/Soldier';
import { simulate } from './harness';

const only = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--runs');
const verbose = process.argv.includes('--log');
facingOpts.foeHolds = process.argv.includes('--hold');
CONFIG.movement.facing.legacy = process.argv.includes('--legacy');
const ri = process.argv.indexOf('--runs');
const RUNS = ri >= 0 ? Number(process.argv[ri + 1]) : 6;
const deg = (r: number) => Math.round((((r * 180) / Math.PI + 540) % 360) - 180);

for (const t of TESTS) {
  if (!t.id.startsWith('facing-') || (only.length && !only.some((o) => t.id.includes(o)))) continue;
  const causes = new Map<string, number>();
  const agg = { side: 0, back: 0, ignWin: 0, ignAll: 0, movWin: 0, contact: 0, n: 0, blueLoss: 0, win: 0 };
  let lastMeasure = '';
  for (let run_i = 0; run_i < RUNS; run_i++) {
  const vlog = verbose && run_i === 0;
  const frames: string[] = [];
  const prev = new Map<Soldier, { x: number; z: number }>();
  let contact: number | null = null;
  const watch: Soldier[] = [];
  const { run } = simulate(t, (add) => new BattleRunner(t, add), {
    limit: 30,
    act: (c, _dt, r) => {
      if (c.time >= 1 && !r.charged) r.charge();
    },
    after: (r, b) => {
      const c = r.ctx;
      const blue = c.player.flatMap((u) => u.soldiers);
      const red = c.enemy.flatMap((u) => u.soldiers);
      if (!watch.length) {
        // 앞줄 가운데·끝, 둘째 줄, 맨 뒷줄
        const a = c.player[0].soldiers;
        const cols = c.player[0].formation.cols;
        for (const i of [Math.floor(cols / 2), 0, cols + 2, a.length - 3]) if (a[i]) watch.push(a[i]);
      }
      const near = (s: Soldier, foes: Soldier[]) => {
        let best: Soldier | null = null;
        let bd = 4;
        for (const e of foes) {
          if (!e.alive) continue;
          const d = Math.hypot(e.position.x - s.position.x, e.position.z - s.position.z);
          if (d < bd) [bd, best] = [d, e];
        }
        return best;
      };
      if (contact === null && blue.some((s) => s.alive && red.some((e) => e.alive && Math.hypot(e.position.x - s.position.x, e.position.z - s.position.z) < s.reachTo(e) + 0.4))) contact = b.time;
      const inWin = contact === null || b.time <= contact + 3;
      for (const [own, foes] of [
        [blue, red],
        [red, blue],
      ] as const)
        for (const s of own) {
          const p = prev.get(s);
          const vx = p ? (s.position.x - p.x) / 0.05 : 0;
          const vz = p ? (s.position.z - p.z) / 0.05 : 0;
          prev.set(s, { x: s.position.x, z: s.position.z });
          if (!inWin || !s.alive || s.lieAmount > 0.3) continue;
          const e = near(s, foes);
          if (!e || !backTurned(s, e)) continue;
          // 등 보인 순간의 원인 분류
          const v = Math.hypot(vx, vz);
          const velBack = v > 0.2 && (vx * (e.position.x - s.position.x) + vz * (e.position.z - s.position.z)) < 0;
          let goalBack = false;
          if (s.goal) goalBack = (s.goal.x - s.position.x) * (e.position.x - s.position.x) + (s.goal.z - s.position.z) * (e.position.z - s.position.z) < 0;
          const key = `${s.navState}${s.target ? '+목표' + (s.target === e ? '(가까운 적)' : '(다른 적)') : ''}${goalBack ? ' · 목표 위치가 적 반대편' : ''}${velBack ? ' · 속도가 적 반대' : ''}`;
          causes.set(key, (causes.get(key) ?? 0) + 1);
          if (vlog && s.target && s.target !== e && own === blue)
            console.log(`   [${b.time.toFixed(2)}] ${s.navState} 목표 적 ${Math.hypot(s.target.position.x - s.position.x, s.target.position.z - s.position.z).toFixed(1)}m 방향 ${deg(Math.atan2(s.target.position.x - s.position.x, s.target.position.z - s.position.z))}° / 가장 가까운 적 ${Math.hypot(e.position.x - s.position.x, e.position.z - s.position.z).toFixed(1)}m 방향 ${deg(Math.atan2(e.position.x - s.position.x, e.position.z - s.position.z))}° · 바라봄 ${deg(s.heading)}° · 자기 위치 z ${(s.position.z - c.player[0].center.z).toFixed(1)} (부대 중심 기준)`);
        }
      if (vlog && contact === null ? b.time > 1 : contact !== null && b.time <= contact + 1) {
        const line = watch.map((s) => {
          const p = prev.get(s)!;
          const e = near(s, red);
          const tgt = s.target ? `T${deg(Math.atan2(s.target.position.x - s.position.x, s.target.position.z - s.position.z))}` : '-';
          const g = s.goal ? `G${deg(Math.atan2(s.goal.x - s.position.x, s.goal.z - s.position.z))}/${Math.hypot(s.goal.x - s.position.x, s.goal.z - s.position.z).toFixed(1)}` : '-';
          return `${s.navState.padEnd(7)} h${deg(s.heading)} v${s.speed.toFixed(1)} ${tgt} ${g}${e && backTurned(s, e) ? ' ◀등' : ''}`;
        });
        frames.push(`${b.time.toFixed(2)} ${line.join(' | ')}`);
      }
    },
  });
  const fm = run.ctx.mem.facing;
  if (fm && fm.contact !== null) {
    agg.n++;
    agg.side += fm.side.size;
    agg.back += fm.back.size;
    agg.ignWin += fm.ignWin;
    agg.movWin += fm.movWin;
    agg.contact += fm.contact;
  }
  if (fm) agg.ignAll += fm.ignAll;
  if (run.result === 'win') agg.win++;
  lastMeasure = run.measure();
  if (vlog) {
    console.log(`\n   (1판 로그) ${lastMeasure}`);
    const k = frames.findIndex((f) => contact !== null && Number(f.split(' ')[0]) >= contact - 1);
    console.log('   시간 | 앞줄 가운데 | 앞줄 끝 | 둘째 줄 | 뒷줄   (h=바라보는 각, 0=+Z 적 방향, v=속도, T=목표 적 방향, G=목표 위치 방향/거리)');
    for (const f of frames.slice(Math.max(0, k))) console.log('   ' + f);
  }
  }
  const a = (v: number) => (agg.n ? v / agg.n : 0).toFixed(1);
  console.log(`\n== ${t.title}${facingOpts.foeHolds ? ' [상대 대기]' : ''}${CONFIG.movement.facing.legacy ? ' [수정 전]' : ''} (${RUNS}판, 접촉한 판 ${agg.n})\n   접촉 순간 평균: 옆으로 돈(90°+) 병사 ${a(agg.side)}명 · 등 보인(120°+) 병사 ${a(agg.back)}명 · 등 방어 무시 ${a(agg.ignWin)}회 · 이동 중 방어 무시 ${a(agg.movWin)}회 | 전투 전체 등 방어 무시 평균 ${(agg.ignAll / RUNS).toFixed(1)}회 · 아군 승 ${agg.win}/${RUNS}`);
  const tot = [...causes.values()].reduce((a, b) => a + b, 0);
  console.log(`   등 보인 병사·프레임 ${tot} — 상태별:`);
  for (const [k, v] of [...causes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`     ${String(v).padStart(4)}  ${k}`);
}
