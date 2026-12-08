/**
 * 전투 한 판 진행 (DOM 없음): BattleSetup 대로 배치 → 매 스텝 스크립트·AI·승패 판정.
 * 화면(Game)과 시뮬레이션(sim/tactics.ts, sim/tests.ts)이 같이 쓴다.
 * 전술 교본(TacticsRunner)은 이걸 상속해 힌트·별점을 더한다.
 */
import { EnemyAI } from '../ai/EnemyAI';
import type { UnitTypeId } from '../core/config';
import { getHeight } from '../core/Terrain';
import { resetTutorialMods, tutorialMods } from '../tutorial/mods';
import { formationFromCenter } from '../units/Formation';
import type { Team } from '../units/Materials';
import { Unit } from '../units/Unit';
import { addBonus, techBonus } from '../tech/StatModifier';
import { BattleCtx, BattleSetup, down, headcount, Placement } from './BattleSetup';

export type AddUnitFn = (team: Team, type: UnitTypeId, x: number, z: number, facing: number, size: number) => Unit;

export class BattleRunner {
  readonly ctx: BattleCtx;
  result: 'win' | 'lose' | null = null;
  /** 결과 이유 (예: '시간 종료') */
  reason = '';
  /** 시작 병력 (배치가 끝난 뒤 다시 셈) */
  start0 = { blue: 0, red: 0 };
  /** [돌격!] 을 눌렀는지 (테스트) */
  charged = false;
  private ais: EnemyAI[] = [];
  private begun = false;

  constructor(
    readonly setup: BattleSetup,
    add: AddUnitFn,
  ) {
    // 전투 전용 배율 (끝나면 Game/시뮬레이션이 resetTutorialMods 로 복구)
    resetTutorialMods();
    const o = setup.options ?? {};
    if (o.staminaDrain) tutorialMods.staminaDrain = o.staminaDrain;
    if (o.staminaRecover) tutorialMods.staminaRecover = o.staminaRecover;
    tutorialMods.noStamina = o.stamina === false;
    tutorialMods.noConceal = o.conceal === false;
    const place = (team: Team, p: Placement) => {
      const u = add(team, p.type, p.x, p.z, p.facing, p.size);
      const cols = p.cols ?? u.baseCols;
      u.teleportTo(formationFromCenter(p.x, p.z, p.facing, cols, u.aliveCount, u.type.spacingX, u.type.spacingZ));
      if (p.ability && u.ability && !u.abilityOn) u.toggleAbility();
      const tech = team === 'blue' ? setup.tech?.player : setup.tech?.enemy;
      const b = addBonus(tech ? techBonus(tech, p.type) : {}, p.bonus ?? {});
      if (Object.keys(b).length) u.applyBonus(b);
      return u;
    };
    const player = setup.player.map((p) => place('blue', p));
    const enemy = setup.enemy.map((p) => place('red', p));
    this.ctx = { time: 0, player, enemy, mem: {}, height: getHeight };
    this.start0 = { blue: headcount(player), red: headcount(enemy) };
    const pick = setup.rangedPick;
    Unit.rangedPick = pick ? (a, l) => pick(a, l, this.ctx) : null;
    if (!setup.deploy) this.begin();
  }

  /** 전투 시작 (배치 단계가 있으면 [전투 시작] 때). 시작 병력을 다시 세고 AI 를 켬 */
  begin() {
    if (this.begun) return;
    this.begun = true;
    this.start0 = { blue: headcount(this.ctx.player), red: headcount(this.ctx.enemy) };
    if (this.setup.ai && (this.setup.ai.startOn ?? 'start') === 'start') this.startAI();
  }

  /** 테스트의 [돌격!] (한 번만) */
  charge() {
    if (this.charged) return;
    this.charged = true;
    this.setup.charge?.(this.ctx);
    if (this.setup.ai?.startOn === 'charge') this.startAI();
  }

  private startAI() {
    const ai = this.setup.ai;
    if (!ai || this.ais.length) return;
    const all = () => [...this.ctx.player, ...this.ctx.enemy];
    const pat = ai.patience ?? 35;
    const diff = ai.difficulty ?? 'normal';
    this.ais.push(new EnemyAI('red', all, pat, diff));
    if (ai.player) this.ais.push(new EnemyAI('blue', all, pat, diff));
  }

  /** 시뮬레이션 한 스텝 뒤 호출 (battle.step 과 같은 dt) */
  update(dt: number, time: number) {
    if (this.result) return;
    const c = this.ctx;
    c.time = time;
    this.setup.update?.(c, dt);
    for (const ai of this.ais) ai.update(dt);
    this.judge();
  }

  protected judge() {
    const c = this.ctx;
    const s = this.setup;
    if (s.won ? s.won(c) : c.enemy.every(down)) this.result = 'win';
    else if (s.lost ? s.lost(c) : c.player.every(down)) this.result = 'lose';
    const lim = s.options?.timeLimit ?? 0;
    if (!this.result && lim > 0 && c.time >= lim) {
      // 시간 종료: 남은 병력 비율이 높은 쪽 승리 (같으면 패배)
      const b = headcount(c.player.filter((u) => !down(u))) / Math.max(1, this.start0.blue);
      const r = headcount(c.enemy.filter((u) => !down(u))) / Math.max(1, this.start0.red);
      this.result = b > r ? 'win' : 'lose';
      this.reason = '시간 종료';
    }
  }

  /** 아군 손실률 (0~1) */
  lossRatio() {
    return 1 - headcount(this.ctx.player) / Math.max(1, this.start0.blue);
  }

  /** 측정값 한 줄 (없으면 '') */
  measure() {
    return this.setup.measure?.(this.ctx) ?? '';
  }
}
