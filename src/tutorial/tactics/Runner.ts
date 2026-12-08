/**
 * 전술 교본 한 판 진행 (DOM 없음): 배치 → 매 스텝 적 스크립트·힌트·승패 판정.
 * Game(화면)과 시뮬레이션 스크립트(sim/tactics.ts)가 같이 쓴다.
 */
import type { UnitTypeId } from '../../core/config';
import { getHeight } from '../../core/Terrain';
import { formationFromCenter } from '../../units/Formation';
import type { Team } from '../../units/Materials';
import { Unit } from '../../units/Unit';
import { resetTutorialMods, tutorialMods } from '../mods';
import { down, Placement, TacCtx, TacHint, TacticsChapter } from './types';

export type AddUnitFn = (team: Team, type: UnitTypeId, x: number, z: number, facing: number, size: number) => Unit;

/** 손실률 → 별 (★★★ 30% 미만 / ★★ 60% 미만 / ★ 승리) */
export function tacticsStars(victory: boolean, lossRatio: number): number {
  if (!victory) return 0;
  return lossRatio < 0.3 ? 3 : lossRatio < 0.6 ? 2 : 1;
}

export class TacticsRunner {
  readonly ctx: TacCtx;
  result: 'win' | 'lose' | null = null;
  /** 새로 켜진 힌트 (화면이 가져감) */
  readonly newHints: TacHint[] = [];
  private shown = new Map<string, number>();
  private active = new Set<string>();
  private start = 0;

  constructor(readonly ch: TacticsChapter, add: AddUnitFn) {
    // 장 전용 배율 (끝나면 Game/시뮬레이션이 resetTutorialMods 로 복구)
    resetTutorialMods();
    if (ch.mods?.staminaDrain) tutorialMods.staminaDrain = ch.mods.staminaDrain;
    if (ch.mods?.staminaRecover) tutorialMods.staminaRecover = ch.mods.staminaRecover;
    const place = (team: Team, p: Placement) => {
      const u = add(team, p.type, p.x, p.z, p.facing, p.size);
      const cols = p.cols ?? u.baseCols;
      u.teleportTo(formationFromCenter(p.x, p.z, p.facing, cols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
      return u;
    };
    const player = ch.player.map((p) => place('blue', p));
    const enemy = ch.enemy.map((p) => place('red', p));
    this.start = player.reduce((a, u) => a + u.aliveCount, 0);
    this.ctx = { time: 0, player, enemy, mem: {}, height: getHeight };
    const pick = ch.rangedPick;
    Unit.rangedPick = pick ? (a, l) => pick(a, l, this.ctx) : null;
  }

  /** 시뮬레이션 한 스텝 뒤 호출 (battle.step 과 같은 dt) */
  update(dt: number, time: number) {
    if (this.result) return;
    const c = this.ctx;
    c.time = time;
    this.ch.enemyAI(c, dt);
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
    if (c.enemy.every(down)) this.result = 'win';
    else if (this.ch.lost ? this.ch.lost(c) : c.player.every(down)) this.result = 'lose';
  }

  /** 아군 손실률 (0~1) */
  lossRatio() {
    const alive = this.ctx.player.reduce((a, u) => a + u.aliveCount, 0);
    return 1 - alive / Math.max(1, this.start);
  }

  stars() {
    return tacticsStars(this.result === 'win', this.lossRatio());
  }
}
