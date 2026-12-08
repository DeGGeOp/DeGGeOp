/**
 * 전술 교본 한 판 진행 (DOM 없음): BattleRunner + 힌트·별점.
 * Game(화면)과 시뮬레이션 스크립트(sim/tactics.ts)가 같이 쓴다.
 */
import { AddUnitFn, BattleRunner } from '../../battle/BattleRunner';
import { TacHint, TacticsChapter } from './types';

export type { AddUnitFn } from '../../battle/BattleRunner';

/** 손실률 → 별 (★★★ 30% 미만 / ★★ 60% 미만 / ★ 승리) */
export function tacticsStars(victory: boolean, lossRatio: number): number {
  if (!victory) return 0;
  return lossRatio < 0.3 ? 3 : lossRatio < 0.6 ? 2 : 1;
}

export class TacticsRunner extends BattleRunner {
  /** 새로 켜진 힌트 (화면이 가져감) */
  readonly newHints: TacHint[] = [];
  private shown = new Map<string, number>();
  private active = new Set<string>();

  constructor(
    readonly ch: TacticsChapter,
    add: AddUnitFn,
  ) {
    super(ch, add);
  }

  update(dt: number, time: number) {
    if (this.result) return;
    const c = this.ctx;
    c.time = time;
    this.ch.update?.(c, dt);
    for (const h of this.ch.hints) {
      const on = h.when(c);
      const n = this.shown.get(h.id) ?? 0;
      if (on && !this.active.has(h.id) && n < (h.repeat ? (h.maxShows ?? 2) : 1)) {
        this.shown.set(h.id, n + 1);
        this.newHints.push(h);
      }
      if (on) this.active.add(h.id);
      else this.active.delete(h.id);
    }
    this.judge();
  }

  stars() {
    return tacticsStars(this.result === 'win', this.lossRatio());
  }
}
